const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const ts = require('typescript');

const repoRoot = path.resolve(__dirname, '..');
const loaded = new Map();
function load(file) {
  const filename = path.resolve(repoRoot, file);
  if (loaded.has(filename)) return loaded.get(filename).exports;
  const m = new Module(filename, module);
  loaded.set(filename, m);
  m.filename = filename;
  m.paths = module.paths;
  m.require = (name) => {
    if (name.startsWith('.')) return load(path.resolve(path.dirname(filename), name + '.ts'));
    if (name.startsWith('@/')) return load(path.resolve(repoRoot, 'src', name.slice(2) + '.ts'));
    return require(name);
  };
  const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  m._compile(compiled.outputText, filename);
  return m.exports;
}

// ---------------------------------------------------------------------------
// 1. latex-math-span.ts
// ---------------------------------------------------------------------------
const { findMathSpanAt } = load('src/lib/latex-math-span.ts');

{
  const doc = 'Before $x^2 + 1$ after.';
  const start = doc.indexOf('$x^2');
  const end = doc.indexOf('$ after') + 1;
  assert.equal(findMathSpanAt(doc, start - 1), null);
  assert.equal(findMathSpanAt(doc, end + 1), null);
  for (const pos of [start, start + 3, end]) {
    const span = findMathSpanAt(doc, pos);
    assert.ok(span, `Expected inline math at pos ${pos}`);
    assert.equal(span.kind, 'inline');
    assert.equal(span.display, false);
    assert.equal(span.expression, 'x^2 + 1');
    assert.equal(span.from, start);
    assert.equal(span.to, end);
  }

  // Display $$...$$ and empty $$
  const dispDoc = 'Text $$E = mc^2$$ end';
  const dispSpan = findMathSpanAt(dispDoc, dispDoc.indexOf('mc^2'));
  assert.ok(dispSpan);
  assert.equal(dispSpan.kind, 'display');
  assert.equal(dispSpan.display, true);
  assert.equal(dispSpan.expression, 'E = mc^2');

  assert.equal(findMathSpanAt('Empty $$ not inline', 7), null);

  // \(...\) and \[...\]
  const parenDoc = String.raw`Inline \(a + b\) and display \[\int_0^1 x\,dx\] here.`;
  const parenSpan = findMathSpanAt(parenDoc, parenDoc.indexOf('a + b'));
  assert.ok(parenSpan);
  assert.equal(parenSpan.kind, 'inline');
  assert.equal(parenSpan.display, false);
  assert.equal(parenSpan.expression, 'a + b');

  const bracketSpan = findMathSpanAt(parenDoc, parenDoc.indexOf('\\int_0^1'));
  assert.ok(bracketSpan);
  assert.equal(bracketSpan.kind, 'display');
  assert.equal(bracketSpan.display, true);
  assert.equal(bracketSpan.expression, '\\int_0^1 x\\,dx');

  // Environments: equation, align, gather, multline (+ starred)
  const envCases = [
    { env: 'equation', body: '\\label{eq:one} a = b', expected: 'a = b' },
    { env: 'equation*', body: 'c = d \\tag{*}', expected: 'c = d' },
    { env: 'align', body: 'x &= 1 \\label{eq:a} \\\\\ny &= 2', expected: '\\begin{aligned}\nx &= 1  \\\\\ny &= 2\n\\end{aligned}' },
    { env: 'align*', body: 'u &= v', expected: '\\begin{aligned}\nu &= v\n\\end{aligned}' },
    { env: 'gather', body: 'p = 1 \\\\\nq = 2', expected: '\\begin{gathered}\np = 1 \\\\\nq = 2\n\\end{gathered}' },
    { env: 'gather*', body: 'r = 3', expected: '\\begin{gathered}\nr = 3\n\\end{gathered}' },
    { env: 'multline', body: 'm_1 + m_2 \\\\\n+ m_3', expected: '\\begin{gathered}\nm_1 + m_2 \\\\\n+ m_3\n\\end{gathered}' },
    { env: 'multline*', body: 'k = 0', expected: '\\begin{gathered}\nk = 0\n\\end{gathered}' },
    { env: 'displaymath', body: 'z^2 = 1', expected: 'z^2 = 1' },
  ];
  for (const tc of envCases) {
    const tex = `\\begin{${tc.env}}${tc.body}\\end{${tc.env}}`;
    const span = findMathSpanAt(tex, Math.floor(tex.length / 2));
    assert.ok(span, `Expected env math span for ${tc.env}`);
    assert.equal(span.kind, 'env');
    assert.equal(span.display, true);
    assert.equal(span.envName, tc.env);
    assert.equal(span.expression, tc.expected);
  }

  // Escaped \$, % comments, unclosed $, literal envs
  const escapedDoc = String.raw`Price is \$50 and \$60 total.`;
  assert.equal(findMathSpanAt(escapedDoc, escapedDoc.indexOf('50')), null);

  const commentDoc = '% $ignored + math$\nReal $a=1$';
  assert.equal(findMathSpanAt(commentDoc, commentDoc.indexOf('ignored')), null);
  const realSpan = findMathSpanAt(commentDoc, commentDoc.indexOf('a=1'));
  assert.ok(realSpan);
  assert.equal(realSpan.expression, 'a=1');

  assert.equal(findMathSpanAt('Unclosed $x + y', 12), null);
  assert.equal(findMathSpanAt('Line $x + y\n\nNext paragraph$', 8), null);
  assert.equal(findMathSpanAt('Inline $x before $$y$$', 9), null);
  assert.equal(findMathSpanAt('\\begin{verbatim}$not_math$\\end{verbatim}', 18), null);

  console.log('PASS latex-math-span detection (delimiters, environments, label stripping, escaped $, comments, unclosed)');
}

// ---------------------------------------------------------------------------
// 2. latex-table-paste.ts
// ---------------------------------------------------------------------------
const { parseTableClipboard, gridToLatexTabular } = load('src/lib/latex-table-paste.ts');

{
  // HTML table priority & entity decoding
  const htmlGrid = parseTableClipboard({
    text: 'Name & ID\tScore <100>\nAlice Smith\t95\'s "A" !',
    html: '<table><tr><th>Name &amp; ID</th><th>Score &lt;100&gt;</th></tr><tr><td>Alice<br/>Smith</td><td>95&#39;s &quot;A&quot;&nbsp;!</td></tr></table>',
  });
  assert.ok(htmlGrid);
  assert.equal(htmlGrid.sourceFormat, 'html');
  assert.equal(htmlGrid.rowCount, 2);
  assert.equal(htmlGrid.colCount, 2);
  assert.deepEqual(htmlGrid.rows, [
    ['Name & ID', 'Score <100>'],
    ['Alice Smith', '95\'s "A" !'],
  ]);

  for (const text of [
    '\\documentclass[a4paper,11pt]{article}\n\\begin{document}\nA,B\n1,2\n\\end{document}',
    'x, y = 2, 3\nu, v = 4, 5', 'print(a,b)\nprint(c,d)', 'A,B\n1,2,3',
    'Hello, world.\nGoodbye, everyone.', 'A,B\n"bad,2', 'Heading\nA\tB\n1\t2',
  ]) {
    assert.equal(parseTableClipboard({ text }), null);
    assert.equal(parseTableClipboard({ text, html: '<table><tr><td>A</td><td>B</td></tr><tr><td>1</td><td>2</td></tr></table>' }), null);
  }
  // TSV + explicit empty cell
  const tsvGrid = parseTableClipboard({
    text: 'Method\tAccuracy\tNotes\nOurs\t99.1%\t\nBaseline\t91.2%\t100_runs',
  });
  assert.ok(tsvGrid);
  assert.equal(tsvGrid.sourceFormat, 'tsv');
  assert.equal(tsvGrid.rowCount, 3);
  assert.equal(tsvGrid.colCount, 3);
  assert.deepEqual(tsvGrid.rows[1], ['Ours', '99.1%', '']);

  // CSV (RFC-4180 quoted commas & escaped quotes)
  const csvGrid = parseTableClipboard({
    text: '"Model, v2","Cost ($)","Status"\n"Alpha ""Pro""",120,"Ready"\n"Beta",80,"Pending"',
  });
  assert.ok(csvGrid);
  assert.equal(csvGrid.sourceFormat, 'csv');
  assert.deepEqual(csvGrid.rows, [
    ['Model, v2', 'Cost ($)', 'Status'],
    ['Alpha "Pro"', '120', 'Ready'],
    ['Beta', '80', 'Pending'],
  ]);

  // gridToLatexTabular with booktabs (default) and escaping
  const booktabsTex = gridToLatexTabular(tsvGrid);
  assert.equal(
    booktabsTex,
    [
      '\\begin{tabular}{lll}',
      '\\toprule',
      'Method & Accuracy & Notes \\\\',
      '\\midrule',
      'Ours & 99.1\\% &  \\\\',
      'Baseline & 91.2\\% & 100\\_runs \\\\',
      '\\bottomrule',
      '\\end{tabular}',
    ].join('\n')
  );

  // gridToLatexTabular with hline & headerRow=false
  const hlineTex = gridToLatexTabular(
    { rows: [['A & B', '$1'], ['C_1', '50%']], rowCount: 2, colCount: 2, sourceFormat: 'csv' },
    { booktabs: false, headerRow: true }
  );
  assert.equal(
    hlineTex,
    [
      '\\begin{tabular}{ll}',
      '\\hline',
      'A \\& B & \\$1 \\\\ \\hline',
      'C\\_1 & 50\\% \\\\',
      '\\hline',
      '\\end{tabular}',
    ].join('\n')
  );

  const noHeaderBooktabs = gridToLatexTabular(
    { rows: [['a', 'b'], ['c', 'd']], rowCount: 2, colCount: 2, sourceFormat: 'tsv' },
    { booktabs: true, headerRow: false }
  );
  assert.equal(noHeaderBooktabs.includes('\\midrule'), false);

  // Single-cell, 1-row, 1-column, and prose rejection
  assert.equal(parseTableClipboard({ text: 'Hello, world!' }), null);
  assert.equal(parseTableClipboard({ text: 'Just one row, col2, col3' }), null);
  assert.equal(parseTableClipboard({ text: 'Single\nColumn\nOnly' }), null);
  assert.equal(parseTableClipboard({ html: '<table><tr><td>Only</td><td>One Row</td></tr></table>' }), null);
  assert.equal(parseTableClipboard({ text: 'First paragraph of normal LaTeX prose.\nSecond paragraph of normal prose.' }), null);
  assert.equal(parseTableClipboard({ text: 'A single prose sentence, with commas, and no second row.' }), null);

  console.log('PASS latex-table-paste (HTML/TSV/CSV, ragged rejection, entities, escaping, booktabs/hline, prose rejection)');
}

// ---------------------------------------------------------------------------
// 3. project-outline.ts
// ---------------------------------------------------------------------------
const { buildProjectOutline } = load('src/lib/project-outline.ts');

{
  const files = {
    'chapters/z_conclusion.tex': '% \\section{Commented Out}\n\\section[Short]{Conclusion \\& 100\\% Summary}\n\\subsection{Future Work}',
    'chapters/a_methods.tex': '\\chapter{Methodology}\n\\section*{Acknowledgments}\n\\subsubsection{Ablation Study}',
    'main.tex': '\\part{Foundations}\n\\section{Introduction}\n\\subsection{Motivation}',
    'notes.txt': '\\section{Ignored Non-TeX}',
    'figure.png': 'data:image/png;base64,AAAA',
  };

  const outline = buildProjectOutline(files, 'main.tex');
  assert.deepEqual(outline, [
    { file: 'main.tex', line: 1, level: 0, kind: 'part', title: 'Foundations' },
    { file: 'main.tex', line: 2, level: 2, kind: 'section', title: 'Introduction' },
    { file: 'main.tex', line: 3, level: 3, kind: 'subsection', title: 'Motivation' },
    { file: 'chapters/a_methods.tex', line: 1, level: 1, kind: 'chapter', title: 'Methodology' },
    { file: 'chapters/a_methods.tex', line: 2, level: 2, kind: 'section', title: 'Acknowledgments' },
    { file: 'chapters/a_methods.tex', line: 3, level: 4, kind: 'subsubsection', title: 'Ablation Study' },
    { file: 'chapters/z_conclusion.tex', line: 2, level: 2, kind: 'section', title: 'Conclusion \\& 100\\% Summary' },
    { file: 'chapters/z_conclusion.tex', line: 3, level: 3, kind: 'subsection', title: 'Future Work' },
  ]);

  console.log('PASS project-outline (part..subsubsection, starred/optional, comment stripping, mainFile first)');
}
