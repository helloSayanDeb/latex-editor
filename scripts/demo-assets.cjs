// Public website only. Guided desktop setup omits dev dependencies and runs
// sync-pdf-assets.cjs directly, so it does not install a second TeX engine.
const fs = require('node:fs');
const path = require('node:path');
const {gzipSync} = require('node:zlib');
let root;
try {
  root = path.dirname(require.resolve('texlive/package.json'));
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND' || process.env.VERCEL || process.env.VEZQUILL_PUBLIC_SHOWCASE === '1') throw error;
  console.log('Local build without browser TeX demo. Install dev dependencies to build the public showcase.');
  process.exit(0);
}
const out = path.resolve('public/vendor/tex-demo');
fs.mkdirSync(out,{recursive:true});
for(const file of ['pdftex-worker.js','LICENSE']) fs.copyFileSync(path.join(root,file),path.join(out,file));
const files = {};
for (const name of fs.readFileSync(path.join(root,'texlive.lst'),'utf8').split(/\r?\n/)) {
  if (!name.startsWith('/') || name.endsWith('/.') || name.includes('..')) continue;
  if (!/\/(ls-R|texmf\.cnf|latex\.fmt|pdftex\.map)$/.test(name)
      && !name.startsWith('/texmf-dist/tex/latex/base/')
      && !name.startsWith('/texmf-dist/tex/latex/amsmath/')
      && !/^\/texmf-dist\/fonts\/(tfm|type1)\/public\/(amsfonts\/)?(cm|cmextra)\//.test(name)) continue;
  files[name] = fs.readFileSync(path.join(root,'texlive',name)).toString('base64');
}
const data=gzipSync(JSON.stringify(files),{level:9});
fs.writeFileSync(path.join(out,'article.gz'),data);
console.log('Browser TeX resources:',Object.keys(files).length,'files,',data.length,'compressed bytes');
