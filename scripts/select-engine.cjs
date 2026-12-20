/**
 * Resolves and optionally persists the default LaTeX compiler engine
 * from CLI arguments (`--engine`) or `VEZQUILL_ENGINE`.
 */
const fs = require('node:fs');
const path = require('node:path');

const SUPPORTED_ENGINES = ['pdflatex', 'xelatex', 'lualatex'];

function parseEngineFlag(args) {
  const index = args.findIndex(arg => arg === '--engine' || arg.startsWith('--engine='));
  if (index < 0) {
    return process.env.VEZQUILL_ENGINE;
  }
  const flag = args[index];
  const value = flag.includes('=') ? flag.slice('--engine='.length) : args[index + 1];
  if (!value) {
    throw new Error('Use --engine pdflatex, xelatex or lualatex.');
  }
  return value;
}

function persistDefaultEngine(engine) {
  const dataDir = process.env.VEZQUILL_DATA_DIR || path.resolve(__dirname, '..');
  const settingsFile = path.join(dataDir, 'vezquill-settings.json');
  let current = {};
  try {
    current = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
  } catch {
    // Settings file may not exist on first launch.
  }
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
  const updated = { ...current, defaultEngine: engine };
  const file=settingsFile;
  if(fs.lstatSync(file,{throwIfNoEntry:false})?.isSymbolicLink())throw Error('Invalid settings path.');
 const tmp=file+'.'+require('node:crypto').randomUUID();
 fs.writeFileSync(tmp,JSON.stringify(updated,null,2),{flag:'wx',mode:0o600,flush:true});
 try {fs.renameSync(tmp,file);}finally{fs.rmSync(tmp,{force:true});}
}

async function selectEngine(args = process.argv.slice(3)) {
  const chosen = parseEngineFlag(Array.isArray(args) ? args : []);
  if (!chosen) {
    return chosen;
  }
  if (!SUPPORTED_ENGINES.includes(chosen)) {
    throw new Error('Unsupported engine. Choose pdflatex, xelatex or lualatex.');
  }
  persistDefaultEngine(chosen);
  return chosen;
}

module.exports = { selectEngine };
