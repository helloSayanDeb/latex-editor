const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');
const {pipeline} = require('node:stream/promises');
const {run,fetchHttps} = require('./setup-core.cjs');
const ledger = require('./install-ledger.cjs');
const {inspect,update,parseBundleInfo} = require('./update-source.cjs');
const manifest = '.vezquill-source.sha256';
const repoApi = 'https://api.github.com/repos/helloSayanDeb/latex-editor';
const api = repoApi + '/releases/latest';
const SHA_RE = /^[a-f0-9]{40}$/;
const GH_HEADERS = {Accept: 'application/vnd.github+json', 'User-Agent': 'Vezquill-update'};
const MAX_ARCHIVE_BYTES = 512 * 1024 * 1024;
const TAR_BIN = process.platform === 'win32'
  ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
  : '/usr/bin/tar';

function compareVersions(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

async function fetchJson(url) {
  try {
    const response = await fetch(url, {redirect: 'error', signal: AbortSignal.timeout(12000), headers: GH_HEADERS});
    if (!response.ok) return null;
    const data = await response.json();
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

async function resolveReleaseCommit(release) {
  const targetSha = typeof release?.target_commitish === 'string' && SHA_RE.test(release.target_commitish) ? release.target_commitish : null;
  if (typeof release?.tag_name !== 'string') return targetSha;
  const refData = await fetchJson(repoApi + '/git/ref/tags/' + encodeURIComponent(release.tag_name));
  let obj = refData?.object;
  for (let depth = 0; depth < 3 && obj && typeof obj.sha === 'string' && SHA_RE.test(obj.sha); depth++) {
    if (obj.type === 'commit') return obj.sha;
    if (obj.type === 'tag') {
      const peeled = await fetchJson(repoApi + '/git/tags/' + obj.sha);
      obj = peeled?.object;
      continue;
    }
    break;
  }
  return targetSha;
}

function assertNoSymlinks(dir) {
  const stack = [dir];
  while (stack.length) {
    const cur = stack.pop();
    const entries = fs.readdirSync(cur, {withFileTypes: true});
    for (const entry of entries) {
      const full = path.join(cur, entry.name);
      const st = fs.lstatSync(full);
      if (st.isSymbolicLink() || entry.isSymbolicLink()) {
        throw Error('Refusing archive containing symbolic link: ' + entry.name);
      }
      if (st.isDirectory()) stack.push(full);
      else if (!st.isFile()) throw Error('Refusing non-regular file in archive: ' + entry.name);
    }
  }
}

function inspectTarArchive(archive, {requireSingleRoot = true} = {}) {
  const listing = execFileSync(TAR_BIN, ['-tf', archive], {
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
  });
  let rootName = null;
  let entryCount = 0;
  for (const rawLine of listing.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line === 'pax_global_header' || line === '.' || line === './') continue;
    if (line.startsWith('/') || line.startsWith('\\') || /^[A-Za-z]:/.test(line) || /[\x00-\x1f]/.test(line)) {
      throw Error('Unsafe path in source archive.');
    }
    const clean = line.replace(/^\.\//, '');
    const parts = clean.split(/[\\/]+/).filter(Boolean);
    if (!parts.length || parts.some(p => p === '..' || p === '.')) {
      throw Error('Invalid traversal path in source archive.');
    }
    entryCount++;
    if (requireSingleRoot) {
      if (!rootName) rootName = parts[0];
      else if (parts[0] !== rootName) throw Error('Unexpected multi-root archive layout.');
    }
  }
  if (!entryCount) throw Error('Empty source archive.');
  const verbose = execFileSync(TAR_BIN, ['-tvf', archive], {
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
  });
  for (const rawLine of verbose.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^[lhcbps]/i.test(line)) throw Error('Refusing archive containing links or special files.');
  }
  return rootName;
}

function writeGeneratedManifest(stage, version, targetRevision) {
  const {included, desktopText} = require('./maintenance/distribution.cjs');
  const startPath = path.join(stage, 'START-HERE.txt');
  if (!fs.existsSync(startPath)) {
    fs.writeFileSync(startPath, `Vezquill ${version}\nSource revision ${targetRevision}\n`);
  } else {
    const existing = fs.readFileSync(startPath, 'utf8');
    if (/^Source revision [a-f0-9]{40}$/m.test(existing)) {
      fs.writeFileSync(startPath, existing.replace(/^Source revision [a-f0-9]{40}$/m, `Source revision ${targetRevision}`));
    } else {
      fs.writeFileSync(startPath, existing.replace(/\s*$/, '\n') + `Source revision ${targetRevision}\n`);
    }
  }
  const files = [];
  const walk = cur => {
    for (const entry of fs.readdirSync(cur, {withFileTypes: true})) {
      const full = path.join(cur, entry.name);
      const st = fs.lstatSync(full);
      if (st.isSymbolicLink()) throw Error('Refusing symbolic link: ' + full);
      if (st.isDirectory()) {
        walk(full);
      } else if (st.isFile()) {
        const rel = path.relative(stage, full).replace(/\\/g, '/');
        if (rel === manifest) continue;
        if (/^(projects|node_modules|\.next|\.git|\.vezquill[^/]*|vezquill-settings\.json)(\/|$)/i.test(rel)) {
          throw Error('Unexpected reserved path in archive: ' + rel);
        }
        if (!included(rel, process.platform)) continue;
        if (rel === 'package.json' || rel === 'README.md') {
          fs.writeFileSync(full, desktopText(rel, fs.readFileSync(full,'utf8'), version));
        }
        files.push({rel, full});
      }
    }
  };
  walk(stage);
  files.sort((a, b) => a.rel.localeCompare(b.rel));
  const lines = files.map(({rel, full}) => {
    const digest = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
    return `${digest}  ./${rel}`;
  });
  fs.writeFileSync(path.join(stage, manifest), lines.join('\n') + '\n');
}

async function downloadTarball(url, file) {
  const stat = fs.lstatSync(file, {throwIfNoEntry: false});
  if (stat && (!stat.isFile() || stat.nlink !== 1)) throw Error('Unexpected update cache entry.');
  const response = await fetchHttps(url, {signal: AbortSignal.timeout(300000), headers: {'User-Agent': 'Vezquill-update'}});
  if (!response.url.startsWith('https://') || !response.ok || !response.body) {
    throw Error('Could not download revision archive (HTTP ' + response.status + ').');
  }
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > MAX_ARCHIVE_BYTES) throw Error('Revision archive exceeds maximum size.');
  let offset = 0;
  await pipeline(response.body, async function*(source) {
    for await (const chunk of source) {
      offset += chunk.length;
      if (offset > MAX_ARCHIVE_BYTES) throw Error('Revision archive exceeds maximum size.');
      yield chunk;
    }
  }, fs.createWriteStream(file, {flags: 'w'}));
}

async function download(asset, file) {
  const size = asset.size;
  if(!Number.isSafeInteger(size)||size<1||size>MAX_ARCHIVE_BYTES||!/^sha256:[a-f0-9]{64}$/.test(asset.digest)) throw Error('Invalid release metadata.');
  const stat=fs.lstatSync(file,{throwIfNoEntry:false});
  if(stat && (!stat.isFile() || stat.nlink!==1)) throw Error('Unexpected update cache entry.');
  let offset=stat?.size||0;
  if(offset!==size){
    const response=await fetchHttps(asset.browser_download_url,{headers:offset && offset<size?{Range:'bytes='+offset+'-'}:{},signal:AbortSignal.timeout(300000)});
    if(!response.url.startsWith('https://') || !(response.status===200 || (response.status===206 && response.headers.get('content-range')==='bytes '+offset+'-'+(size-1)+'/'+size))) throw Error('Download failed. Retry to resume.');
    if(response.status===200)offset=0;
    await pipeline(response.body,async function*(source){
      for await(const chunk of source){
        offset+=chunk.length;
        if(offset>size)throw Error('Release exceeds declared size.');
        yield chunk;
      }
    },fs.createWriteStream(file,{flags:offset?'a':'w'}));
  }
  const bytes=fs.readFileSync(file);
  if(bytes.length<size)throw Error('Incomplete download. Retry to resume.');
  if(bytes.length!==size||'sha256:'+crypto.createHash('sha256').update(bytes).digest('hex')!==asset.digest){
    fs.unlinkSync(file);
    throw Error('Release checksum mismatch. Previous version kept.');
  }
}

async function stageReleaseFromAsset(release, expectedVersion, receipt, root, temp) {
  if (!/^\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(expectedVersion) || ![expectedVersion, 'v' + expectedVersion].includes(release.tag_name)) {
    throw Error('Release changed. Check again.');
  }
  const suffix = {win32: 'Windows.zip', darwin: 'macOS.tar.gz', linux: 'Linux.tar.gz'}[process.platform];
  const name = 'Vezquill-' + expectedVersion + '-' + suffix;
  const asset = release.assets?.find(item => item.name === name);
  if (asset?.browser_download_url !== 'https://github.com/helloSayanDeb/latex-editor/releases/download/' + release.tag_name + '/' + name) {
    throw Error('Missing platform release.');
  }
  const resolvedCommit = await resolveReleaseCommit(release);
  const installedPackage = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const installed = installedPackage.version;
  const publishedBuild = Number(/\(Build ([1-9]\d{0,7})\)$/.exec(asset.label || '')?.[1] || 1);
  const diff = compareVersions(expectedVersion, installed);
  if (diff < 0) throw Error('Choose the current release or a newer version.');
  const alreadyInstalled = !diff && (
    receipt.releaseDigest
      ? receipt.releaseDigest === asset.digest
      : (asset.digest?.slice(7, 47) === receipt.revision || (resolvedCommit && resolvedCommit === receipt.revision))
  );
  if (alreadyInstalled) throw Error('This release build is already installed.');

  const cache = ledger.assertOwned(root, receipt.components.find(c => c.id === 'npm-cache'));
  const archive = path.join(cache, name);
  await download(asset, archive);
  try {
    inspectTarArchive(archive, {requireSingleRoot: false});
    await run(TAR_BIN, ['-xf', archive, '-C', temp]);
  } finally {
    fs.rmSync(archive, {force: true});
  }
  assertNoSymlinks(temp);
  let stage = temp;
  if (!fs.existsSync(path.join(stage, manifest))) {
    const entries = fs.readdirSync(temp, {withFileTypes: true});
    const dirs = entries.filter(d => d.isDirectory() && !d.isSymbolicLink());
    if (entries.length !== 1 || dirs.length !== 1) throw Error('Unexpected release layout.');
    stage = path.join(temp, dirs[0].name);
  }
  const fresh = inspect(stage);
  if (!fresh.files.has('package.json') || JSON.parse(fs.readFileSync(path.join(stage, 'package.json'), 'utf8')).version !== expectedVersion) {
    throw Error('Unexpected release version.');
  }
  const build = JSON.parse(fs.readFileSync(path.join(stage, 'package.json'), 'utf8')).vezquillBuild ?? 1;
  if (build !== publishedBuild) throw Error('Release build number does not match the verified archive.');
  if (!diff && build <= (installedPackage.vezquillBuild ?? 1)) throw Error('Choose a newer build.');
  const startText = fs.existsSync(path.join(stage, 'START-HERE.txt')) ? fs.readFileSync(path.join(stage, 'START-HERE.txt'), 'utf8') : '';
  const startRev = /^Source revision ([a-f0-9]{40})$/m.exec(startText)?.[1] || null;
  const bundle = parseBundleInfo(stage);
  const bundleRev = bundle && startRev && SHA_RE.test(bundle.revision) ? bundle.revision : null;
  const revision = startRev || bundleRev || resolvedCommit || asset.digest.slice(7, 47);
  return {stage, revision, releaseDigest: asset.digest};
}

async function maintain(root, version, targetRevision = null, prepare = undefined) {
  const receipt = ledger.read(root);
  const old = inspect(root, receipt.sourceManifestHash);
  const temp = fs.mkdtempSync(path.join(path.dirname(root), '.vezquill-stage-'));
  try {
    let stage = temp;
    let revision = receipt.revision || old.digest.slice(0, 40);
    let extra = null;
    const installedVersion = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;

    if (targetRevision !== null && targetRevision !== undefined) {
      if (typeof targetRevision !== 'string' || !SHA_RE.test(targetRevision)) {
        throw Error('Invalid target revision.');
      }
      if (receipt.revision === targetRevision) {
        throw Error('This revision is already installed.');
      }
      const commit = await fetchJson(repoApi + '/commits/' + targetRevision);
      if (!commit || commit.sha !== targetRevision) {
        throw Error('Target revision could not be verified.');
      }
      const release = await fetchJson(api);
      const releaseVersion = typeof release?.tag_name === 'string' && /^v?\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(release.tag_name)
        ? release.tag_name.replace(/^v/, '')
        : null;
      const releaseCommit = release ? await resolveReleaseCommit(release) : null;
      const suffix = {win32: 'Windows.zip', darwin: 'macOS.tar.gz', linux: 'Linux.tar.gz'}[process.platform];
      const hasPlatformAsset = Boolean(
        releaseVersion &&
        Array.isArray(release?.assets) &&
        release.assets.some(item => item.name === 'Vezquill-' + releaseVersion + '-' + suffix)
      );
      if (releaseCommit && releaseCommit === targetRevision && releaseVersion && hasPlatformAsset && compareVersions(releaseVersion, installedVersion) >= 0) {
        const staged = await stageReleaseFromAsset(release, releaseVersion, receipt, root, temp);
        stage = staged.stage;
        revision = targetRevision;
        extra = {releaseDigest: staged.releaseDigest};
      } else {
        if (process.env.VEZQUILL_ALLOW_UNVERIFIED_COMMIT_UPDATE !== '1') {
          throw Error('Target revision does not match a SHA-256 verified release asset. Check for a published release instead.');
        }
        const cache = ledger.assertOwned(root, receipt.components.find(c => c.id === 'npm-cache'));
        const archive = path.join(cache, 'vezquill-' + targetRevision.slice(0, 12) + '.tar.gz');
        try {
          await downloadTarball('https://codeload.github.com/helloSayanDeb/latex-editor/tar.gz/' + targetRevision, archive);
          inspectTarArchive(archive);
          await run(TAR_BIN, ['-xf', archive, '-C', temp]);
        } finally {
          fs.rmSync(archive, {force: true});
        }
        assertNoSymlinks(temp);
        const entries = fs.readdirSync(temp, {withFileTypes: true});
        const dirs = entries.filter(d => d.isDirectory() && !d.isSymbolicLink());
        if (entries.length !== 1 || dirs.length !== 1) {
          throw Error('Unexpected archive layout.');
        }
        stage = path.join(temp, dirs[0].name);
        const pkgPath = path.join(stage, 'package.json');
        if (!fs.existsSync(pkgPath)) throw Error('Missing package.json in target revision.');
        const freshVersion = String(JSON.parse(fs.readFileSync(pkgPath, 'utf8')).version || '');
        if (!/^\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(freshVersion)) throw Error('Invalid package version in target revision.');
        if (compareVersions(freshVersion, installedVersion) < 0) {
          throw Error('Refusing downgrade to an older version (' + freshVersion + ' < ' + installedVersion + ').');
        }
        writeGeneratedManifest(stage, freshVersion, targetRevision);
        inspect(stage);
        revision = targetRevision;
        extra = {releaseDigest: null};
      }
    } else if (!version) {
      for (const name of [...old.files.keys(), manifest]) {
        const dest = path.join(stage, name);
        fs.mkdirSync(path.dirname(dest), {recursive: true});
        fs.copyFileSync(path.join(root, name), dest);
      }
    } else {
      const diff = compareVersions(version, installedVersion);
      if (diff < 0) throw Error('Choose the current release or a newer version.');
      const response = await fetch(api, {redirect: 'error', signal: AbortSignal.timeout(12000), headers: GH_HEADERS});
      if (!response.ok) throw Error('Release unavailable.');
      const release = await response.json();
      const staged = await stageReleaseFromAsset(release, version, receipt, root, temp);
      stage = staged.stage;
      revision = staged.revision;
      extra = {releaseDigest: staged.releaseDigest};
    }

    await update(root, stage, revision, prepare, extra);
  } finally {
    fs.rmSync(temp, {recursive: true, force: true, maxRetries: 3});
  }
}
module.exports = {maintain, download};
