'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { parseBundleInfo } = require('../../scripts/update-source.cjs');

const SHA_RE = /^[a-f0-9]{40}$/;
const SHA256_RE = /^[a-f0-9]{64}$/;
const LABEL_BUILD_RE = /\(Build ([1-9]\d{0,7})\)$/;
const REPO = 'helloSayanDeb/latex-editor';
const EXPECTED_PLATFORMS = [
  ['win32', 'Windows', 'zip'],
  ['darwin', 'macOS', 'tar.gz'],
  ['linux', 'Linux', 'tar.gz'],
];

const sha256File = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function parseChecksums(text) {
  const map = new Map();
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const match = /^([a-f0-9]{64})\s+\*?(.+)$/.exec(line);
    if (!match) throw new Error('Invalid SHA256SUMS.txt line: ' + line);
    if (map.has(match[2])) throw new Error('Duplicate SHA256SUMS.txt entry: ' + match[2]);
    map.set(match[2], match[1]);
  }
  return map;
}

function validateRelease({
  assetsDir,
  revision,
  version,
  build,
  tag = version ? 'v' + version : undefined,
  resolvedTagCommit = null,
  githubRelease = null,
  requireTagMatch = true,
  requireGithub = false,
  skipArchiveExtract = false,
} = {}) {
  const errors = [];
  const checked = [];
  const fail = msg => errors.push(msg);

  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) {
    fail('Invalid package version: ' + String(version));
  }
  if (!Number.isSafeInteger(build) || build < 1 || build >= 1e8) {
    fail('Invalid package vezquillBuild: ' + String(build));
  }
  if (typeof revision !== 'string' || !SHA_RE.test(revision)) {
    fail('Invalid intended commit SHA: ' + String(revision));
  }
  const expectedTag = 'v' + version;
  if (tag !== expectedTag) {
    fail(`Tag mismatch: expected ${expectedTag}, got ${String(tag)}`);
  }
  if (requireTagMatch) {
    if (!resolvedTagCommit || !SHA_RE.test(resolvedTagCommit)) {
      fail(`Missing or invalid resolved commit for tag ${expectedTag}`);
    } else if (resolvedTagCommit !== revision) {
      fail(`Stale tag ${expectedTag}: resolves to ${resolvedTagCommit}, expected ${revision}`);
    }
  } else if (resolvedTagCommit && resolvedTagCommit !== revision) {
    fail(`Stale tag ${expectedTag}: resolves to ${resolvedTagCommit}, expected ${revision}`);
  }

  const assetNames = EXPECTED_PLATFORMS.map(([, label, ext]) => `Vezquill-${version}-${label}.${ext}`);
  const localHashes = new Map();
  const localSizes = new Map();

  if (assetsDir) {
    const absAssets = path.resolve(assetsDir);
    const sumsFile = path.join(absAssets, 'SHA256SUMS.txt');
    let sumsMap = null;
    if (!fs.existsSync(sumsFile)) {
      fail('Missing SHA256SUMS.txt in ' + absAssets);
    } else {
      try {
        sumsMap = parseChecksums(fs.readFileSync(sumsFile, 'utf8'));
        localHashes.set('SHA256SUMS.txt', sha256File(sumsFile));
        localSizes.set('SHA256SUMS.txt', fs.statSync(sumsFile).size);
        checked.push('SHA256SUMS.txt parsed');
      } catch (err) {
        fail(err.message);
      }
    }

    const extractBase = skipArchiveExtract ? null : fs.mkdtempSync(path.join(os.tmpdir(), 'vezquill-val-'));
    try {
      for (const [, label, ext] of EXPECTED_PLATFORMS) {
        const name = `Vezquill-${version}-${label}.${ext}`;
        const archive = path.join(absAssets, name);
        if (!fs.existsSync(archive)) {
          fail('Missing platform archive: ' + name);
          continue;
        }
        const actualHash = sha256File(archive);
        const actualSize = fs.statSync(archive).size;
        localHashes.set(name, actualHash);
        localSizes.set(name, actualSize);
        if (sumsMap) {
          const expectedHash = sumsMap.get(name);
          if (!expectedHash) fail(`SHA256SUMS.txt is missing entry for ${name}`);
          else if (expectedHash !== actualHash) fail(`Checksum mismatch for ${name}: expected ${expectedHash}, got ${actualHash}`);
        }
        if (extractBase) {
          const dest = path.join(extractBase, label);
          fs.mkdirSync(dest, { recursive: true });
          execFileSync('tar', ['-xf', archive, '-C', dest], { encoding: 'utf8', windowsHide: true });
          const rootName = `Vezquill-${version}-${label}`;
          const bundleDir = path.join(dest, rootName);
          if (!fs.existsSync(bundleDir)) {
            fail(`Unexpected root folder in ${name}; expected ${rootName}`);
            continue;
          }
          let info;
          try {
            info = parseBundleInfo(bundleDir);
          } catch (err) {
            fail(`Manifest verification failed for ${name}: ${err.message}`);
            continue;
          }
          if (!info) {
            fail(`Incomplete bundle metadata or manifest in ${name}`);
            continue;
          }
          if (info.version !== version) fail(`Package version mismatch in ${name}: got ${info.version}, expected ${version}`);
          if (info.revision !== revision) fail(`START-HERE.txt revision mismatch in ${name}: got ${info.revision}, expected ${revision}`);
          const pkg = JSON.parse(fs.readFileSync(path.join(bundleDir, 'package.json'), 'utf8'));
          if (pkg.vezquillBuild !== build) fail(`package.json vezquillBuild mismatch in ${name}: got ${pkg.vezquillBuild}, expected ${build}`);
          const startText = fs.readFileSync(path.join(bundleDir, 'START-HERE.txt'), 'utf8');
          const startBuildMatch = /^Build ([1-9]\d{0,7})$/m.exec(startText);
          if (!startBuildMatch || Number(startBuildMatch[1]) !== build) {
            fail(`START-HERE.txt Build mismatch in ${name}: got ${startBuildMatch ? startBuildMatch[1] : 'missing'}, expected ${build}`);
          }
          checked.push(`${name} manifest, revision, version & build verified`);
        }
      }
      if (sumsMap) {
        for (const key of sumsMap.keys()) {
          if (!assetNames.includes(key)) fail(`Unexpected extra entry in SHA256SUMS.txt: ${key}`);
        }
      }
    } finally {
      if (extractBase) fs.rmSync(extractBase, { recursive: true, force: true });
    }
  } else if (!requireGithub) {
    fail('Provide assetsDir or githubRelease to validate.');
  }

  if (requireGithub && !githubRelease) {
    fail('Missing GitHub release metadata.');
  }
  if (githubRelease) {
    if (githubRelease.tag_name !== expectedTag) {
      fail(`GitHub release tag_name mismatch: got ${String(githubRelease.tag_name)}, expected ${expectedTag}`);
    }
    const assets = Array.isArray(githubRelease.assets) ? githubRelease.assets : [];
    const expectedGhNames = [...assetNames, 'SHA256SUMS.txt'];
    for (const name of expectedGhNames) {
      const asset = assets.find(item => item && item.name === name);
      if (!asset) {
        fail(`Missing GitHub release asset: ${name}`);
        continue;
      }
      const label = typeof asset.label === 'string' ? asset.label.trim() : '';
      const labelMatch = LABEL_BUILD_RE.exec(label);
      if (!labelMatch) {
        fail(`Missing or invalid (Build N) label for GitHub asset ${name}: "${label}"`);
      } else if (Number(labelMatch[1]) !== build) {
        fail(`Wrong build in GitHub asset label for ${name}: "${label}" (expected Build ${build})`);
      }
      const digest = typeof asset.digest === 'string' ? asset.digest : '';
      if (!/^sha256:[a-f0-9]{64}$/.test(digest)) {
        fail(`Missing or invalid sha256 digest for GitHub asset ${name}: "${digest}"`);
      } else if (localHashes.has(name) && digest !== 'sha256:' + localHashes.get(name)) {
        fail(`GitHub digest mismatch for ${name}: got ${digest}, expected sha256:${localHashes.get(name)}`);
      }
      if (localSizes.has(name) && typeof asset.size === 'number' && asset.size !== localSizes.get(name)) {
        fail(`GitHub asset size mismatch for ${name}: got ${asset.size}, expected ${localSizes.get(name)}`);
      }
      const expectedUrl = `https://github.com/${REPO}/releases/download/${expectedTag}/${name}`;
      if (asset.browser_download_url && asset.browser_download_url !== expectedUrl) {
        fail(`Unexpected GitHub download URL for ${name}: ${asset.browser_download_url}`);
      }
      checked.push(`GitHub asset ${name} label/digest verified`);
    }
  }

  return { ok: errors.length === 0, errors, checked };
}

function resolveGitTagCommit(ref) {
  const peeled = execFileSync('git', ['rev-parse', '--verify', `${ref}^{commit}`], {
    encoding: 'utf8',
    windowsHide: true,
  }).trim();
  return peeled;
}

async function fetchJson(url) {
  const res = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Vezquill-release-validator' },
  });
  if (!res.ok) throw new Error(`GitHub API HTTP ${res.status} for ${url}`);
  return res.json();
}

async function resolveRemoteTagCommit(tag) {
  const ref = await fetchJson(`https://api.github.com/repos/${REPO}/git/ref/tags/${encodeURIComponent(tag)}`);
  let obj = ref?.object;
  for (let depth = 0; depth < 3 && obj && typeof obj.sha === 'string' && SHA_RE.test(obj.sha); depth++) {
    if (obj.type === 'commit') return obj.sha;
    if (obj.type === 'tag') {
      const tagObj = await fetchJson(`https://api.github.com/repos/${REPO}/git/tags/${obj.sha}`);
      obj = tagObj?.object;
      continue;
    }
    break;
  }
  return null;
}

async function main() {
  const args = process.argv.slice(2);
  const getArg = flag => {
    const idx = args.indexOf(flag);
    return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : null;
  };
  const checkRemote = args.includes('--check-remote');
  const skipTag = args.includes('--skip-tag');
  const repoRoot = path.resolve(__dirname, '../..');
  const revision = getArg('--revision') || execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8', windowsHide: true }).trim();
  const pkg = JSON.parse(execFileSync('git', ['show', `${revision}:package.json`], { cwd: repoRoot, encoding: 'utf8', windowsHide: true }));
  const version = getArg('--version') || pkg.version;
  const build = getArg('--build') ? Number(getArg('--build')) : pkg.vezquillBuild;
  const tag = getArg('--tag') || 'v' + version;
  const assetsDir = getArg('--assets');
  const githubJsonPath = getArg('--github-json');

  let githubRelease = null;
  if (githubJsonPath) {
    githubRelease = JSON.parse(fs.readFileSync(path.resolve(githubJsonPath), 'utf8'));
  } else if (checkRemote) {
    githubRelease = await fetchJson(`https://api.github.com/repos/${REPO}/releases/latest`);
  }

  let resolvedTagCommit = null;
  if (getArg('--resolved-tag-commit')) {
    resolvedTagCommit = getArg('--resolved-tag-commit');
  } else if (checkRemote) {
    resolvedTagCommit = await resolveRemoteTagCommit(tag);
  } else if (!skipTag) {
    try {
      resolvedTagCommit = resolveGitTagCommit('refs/tags/' + tag);
    } catch {
      resolvedTagCommit = null;
    }
  }

  const result = validateRelease({
    assetsDir,
    revision,
    version,
    build,
    tag,
    resolvedTagCommit,
    githubRelease,
    requireTagMatch: !skipTag,
    requireGithub: checkRemote || Boolean(githubJsonPath),
  });

  if (!result.ok) {
    console.error('Release validation FAILED:');
    for (const err of result.errors) console.error('  - ' + err);
    process.exitCode = 1;
    return;
  }
  console.log(`Release validation PASSED for ${tag} (Build ${build}) @ ${revision.slice(0, 10)}:`);
  for (const item of result.checked) console.log('  ✓ ' + item);
}

if (require.main === module) {
  main().catch(err => {
    console.error(err.message || err);
    process.exitCode = 1;
  });
}

module.exports = {
  EXPECTED_PLATFORMS,
  LABEL_BUILD_RE,
  SHA256_RE,
  parseChecksums,
  validateRelease,
  resolveGitTagCommit,
  resolveRemoteTagCommit,
};
