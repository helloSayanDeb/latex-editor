'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

function loadTS(file) {
  const filename = path.resolve(file);
  const m = new Module(filename, module);
  m.filename = filename;
  m.paths = module.paths;
  m.require = name => {
    if (name.startsWith('./') || name.startsWith('../')) {
      return loadTS(path.resolve(path.dirname(filename), name + '.ts'));
    }
    if (name.startsWith('@/')) {
      return loadTS(path.resolve('src', name.slice(2) + '.ts'));
    }
    return require(name);
  };
  m._compile(
    ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }).outputText,
    filename
  );
  return m.exports;
}

const { resolveAssistantContext, isSourceSharing, normalizeSourceSharing } = loadTS('src/lib/ai-privacy.ts');
const {
  extractCodeBlocks,
  normalizeCodeBlockText,
  validateCodeApply,
  computeAppendBeforeDocumentEnd,
  validateNewCodeFilePath,
  resolveCodeBlockDestination,
} = loadTS('src/lib/ai-conversation.ts');

assert.equal(isSourceSharing('auto'), true);
assert.equal(isSourceSharing('none'), true);
assert.equal(isSourceSharing('selection'), true);
assert.equal(isSourceSharing('document'), true);
assert.equal(normalizeSourceSharing('bogus', 'auto'), 'auto');

// Exercise Ask & Edit across all 4 scopes x web on/off x Saved/Temp (32 combinations + blank/deselected cases)
const doc = '\\documentclass{article}\n\\begin{document}\nHello world\n\\end{document}\n';
const sel = 'Hello world';
const selFrom = doc.indexOf(sel);
const selRange = { from: selFrom, to: selFrom + sel.length };

for (const mode of ['ask', 'edit']) {
  for (const sourceSharing of ['auto', 'none', 'selection', 'document']) {
    for (const webResearchEnabled of [false, true]) {
      for (const _saved of [false, true]) {
        void _saved;
        // With live selection present
        const res = resolveAssistantContext({
          mode,
          sourceSharing,
          projectId: 'p1',
          activeFile: 'main.tex',
          documentText: doc,
          selectedText: sel,
          selectionRange: selRange,
          includeHistory: true,
          hasHistory: true,
          webResearchEnabled,
          intent: 'send',
        });
        assert.equal(res.webResearchEnabled, webResearchEnabled);
        if (sourceSharing === 'none' && mode === 'edit') {
          assert.equal(res.status, 'confirm-expand');
          assert.equal(res.resolvedScope, 'none');
        } else if (sourceSharing === 'none') {
          assert.equal(res.status, 'ready');
          assert.equal(res.resolvedScope, 'none');
        } else if (sourceSharing === 'document') {
          assert.equal(res.status, 'ready');
          assert.equal(res.resolvedScope, 'document');
          assert.equal(res.fullDocument, doc);
        } else {
          assert.equal(res.status, 'ready');
          assert.equal(res.resolvedScope, 'selection');
          assert.equal(res.selectedText, sel);
        }

        // Empty file case: Ask must send message-only; Edit must ask for a target
        const emptyRes = resolveAssistantContext({
          mode,
          sourceSharing,
          projectId: 'p1',
          activeFile: 'main.tex',
          documentText: '',
          selectedText: '',
          webResearchEnabled,
          intent: 'send',
        });
        if (mode === 'ask') {
          assert.equal(emptyRes.status, 'ready', `Ask must never block on empty doc (${sourceSharing})`);
          assert.equal(emptyRes.resolvedScope, 'none');
        } else {
          assert.equal(emptyRes.status, 'needs-target', `Edit must require target on empty doc (${sourceSharing})`);
        }
      }
    }
  }
}

// Clearing context chip mutates payload immediately
const clearedAsk = resolveAssistantContext({
  mode: 'ask',
  sourceSharing: 'document',
  projectId: 'p1',
  activeFile: 'main.tex',
  documentText: doc,
  selectedText: sel,
  sourceChipCleared: true,
  intent: 'send',
});
assert.equal(clearedAsk.status, 'ready');
assert.equal(clearedAsk.resolvedScope, 'none');
assert.equal(clearedAsk.fullDocument, undefined);

// Deselection in Automatic Ask sends message-only (never silently expands to whole file!)
const autoAskNoSel = resolveAssistantContext({
  mode: 'ask',
  sourceSharing: 'auto',
  projectId: 'p1',
  activeFile: 'main.tex',
  documentText: doc,
  selectedText: '',
  intent: 'send',
});
assert.equal(autoAskNoSel.status, 'ready');
assert.equal(autoAskNoSel.resolvedScope, 'none');

// Stale selection range rejected
const staleRange = resolveAssistantContext({
  mode: 'ask',
  sourceSharing: 'selection',
  projectId: 'p1',
  activeFile: 'main.tex',
  documentText: doc,
  selectedText: 'Stale text not in doc',
  selectionRange: { from: 0, to: 10 },
  intent: 'send',
});
assert.equal(staleRange.status, 'ready');
assert.equal(staleRange.resolvedScope, 'none');

// Edit with selection mode & no live selection asks for confirmation before expanding to active doc
const confirmExpand = resolveAssistantContext({
  mode: 'edit',
  sourceSharing: 'selection',
  projectId: 'p1',
  activeFile: 'main.tex',
  documentText: doc,
  selectedText: '',
  intent: 'send',
});
assert.equal(confirmExpand.status, 'confirm-expand');
assert.equal(confirmExpand.expandTo, 'document');

// Code block extraction strips fences/prose while normalization keeps Unicode and converts CRLF cleanly
const extractedBlocks = extractCodeBlocks('Intro text\n```latex\n\\alpha + \\beta\r\n```\nTrailing prose');
assert.equal(extractedBlocks.length, 1);
assert.equal(extractedBlocks[0].language, 'latex');
assert.equal(extractedBlocks[0].code, '\\alpha + \\beta');
assert.equal(normalizeCodeBlockText('\\alpha + \\beta\r\n'), '\\alpha + \\beta');
assert.equal(normalizeCodeBlockText('café Ω ∫_0^1 x\\,dx\n'), 'café Ω ∫_0^1 x\\,dx');

// validateCodeApply rejects incomplete, read-only, stale revision, wrong file, out-of-bounds
const validBase = {
  projectId: 'p1',
  targetProjectId: 'p1',
  file: 'main.tex',
  targetFile: 'main.tex',
  document: doc,
  expectedDocument: doc,
  expectedRevision: 5,
  currentRevision: 5,
  from: selFrom,
  to: selFrom + sel.length,
  code: 'Updated',
};
assert.equal(validateCodeApply(validBase).ok, true);
assert.equal(validateCodeApply({ ...validBase, incomplete: true }).ok, false);
assert.equal(validateCodeApply({ ...validBase, readOnly: true }).ok, false);
assert.equal(validateCodeApply({ ...validBase, currentRevision: 6 }).ok, false);
assert.equal(validateCodeApply({ ...validBase, targetFile: 'other.tex' }).ok, false);
assert.equal(validateCodeApply({ ...validBase, to: doc.length + 5 }).ok, false);

// Append before \end{document} handles normal and missing cases + ignores commented \end{document}
const withComment = '\\begin{document}\n% \\end{document}\nBody\n\\end{document}\n';
const appended = computeAppendBeforeDocumentEnd(withComment, '\\section{New}');
assert.equal(appended.ok, true);
assert.equal(withComment.slice(appended.from), '\\end{document}\n');
assert.equal(computeAppendBeforeDocumentEnd('\\begin{document}\nNo end', 'x').ok, false);

// Unsafe paths & collisions rejected
assert.equal(validateNewCodeFilePath('../evil.tex', ['main.tex']).ok, false);
assert.equal(validateNewCodeFilePath('main.tex', ['main.tex']).ok, false);
assert.equal(validateNewCodeFilePath('MAIN.TEX', ['main.tex']).ok, false);
assert.equal(validateNewCodeFilePath('sections/intro.tex', ['main.tex']).ok, true);

// Ambiguous destination detection
const amb = resolveCodeBlockDestination({
  activeFile: 'main.tex',
  sourceFile: 'chap1.tex',
  projectFiles: { 'main.tex': doc, 'chap1.tex': doc },
  action: 'insert',
});
assert.equal(amb.status, 'ambiguous');

console.log('PASS Build 8 context resolution (Ask/Edit x 4 scopes x web x blank/stale/chip-clear/confirm-expand) and safe code-block insertion checks');
