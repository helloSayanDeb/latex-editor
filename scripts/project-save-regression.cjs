const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');

require.extensions['.ts'] = (module, file) => {
  const source = fs.readFileSync(file, 'utf8');
  const compilerOptions = { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true };
  module._compile(ts.transpileModule(source, { compilerOptions }).outputText, file);
};

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vezquill-save-test-'));
process.env.VEZQUILL_DATA_DIR = root;
const { saveProject, getProject, listSnapshots } = require('../src/lib/project-store.ts');
try {
  saveProject('paper', { files: { 'main.tex': 'Original', 'lib/refs.bib': 'Reference' } });
  const original = getProject('paper');
  const revised = { files: { 'main.tex': 'Edited', 'notes.tex': 'New file' } };
  for (const operation of ['writeFileSync', 'renameSync']) {
    const perform = fs[operation];
    fs[operation] = function (file, ...args) {
      if (path.basename(file) === 'new-1') throw new Error('Injected save failure');
      return perform.call(fs, file, ...args);
    };
    try { assert.throws(() => saveProject('paper', revised), /Injected save failure/); }
    finally { fs[operation] = perform; }
    assert.deepEqual(getProject('paper'), original);
  }

  const project = path.join(root, 'projects', 'paper');
  const interrupted = path.join(root, 'projects', '.save-paper');
  fs.mkdirSync(interrupted);
  fs.writeFileSync(path.join(interrupted, 'project'), 'paper');
  fs.writeFileSync(path.join(interrupted, 'plan.json'), JSON.stringify([{ name: 'main.tex', existed: true }]));
  fs.renameSync(path.join(project, 'main.tex'), path.join(interrupted, 'old-0'));
  fs.writeFileSync(path.join(project, 'main.tex'), 'Interrupted');
  assert.deepEqual(getProject('paper'), original);
  assert.equal(saveProject('paper', revised).revision, original.metadata.revision + 1);
  assert.deepEqual(getProject('paper').files, revised.files);
  // Simulate a restart after both files were replaced and a third-party editor
  // wrote to one of them. Recovery must not roll back just half the project.
  const hash=text=>require('node:crypto').createHash('sha256').update(text).digest('hex');
  fs.mkdirSync(interrupted);
  fs.writeFileSync(path.join(interrupted,'project'),'paper');
  const plan=Object.entries(revised.files).map(([name,content],i)=>{
    fs.renameSync(path.join(project,name),path.join(interrupted,'old-'+i));
    fs.writeFileSync(path.join(project,name),i===0?'external':'partial');
    return {name,existed:true,before:hash(content),after:hash('partial')};
  });
  fs.writeFileSync(path.join(interrupted,'plan.json'),JSON.stringify(plan));
  assert.throws(()=>getProject('paper'),/External edit/);
  assert.equal(fs.readFileSync(path.join(project,'main.tex'),'utf8'),'external');
  assert.equal(fs.readFileSync(path.join(project,'notes.tex'),'utf8'),'partial');
  fs.writeFileSync(path.join(project,'main.tex'),'partial');
  assert.deepEqual(getProject('paper').files,revised.files);
  assert(listSnapshots('paper').items.some(item=>item.name==='Before file removal' && item.files['lib/refs.bib']==='Reference'));
  console.log('PASS multi-file save rollback, restart recovery and retry');
} finally {
  try { globalThis.vezquillWorkspaceLock?.close(); delete globalThis.vezquillWorkspaceLock; } catch {}
  if (path.dirname(root) === os.tmpdir() && path.basename(root).startsWith('vezquill-save-test-')) {
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 15, retryDelay: 100 });
  }
}
