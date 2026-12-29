'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const Module = require('node:module');
const ts = require('typescript');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { validateRelease, EXPECTED_PLATFORMS } = require('../tools/release/validate.cjs');
const { runGuardedTagUpdate } = require('../tools/release/guarded-tag.cjs');

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function loadTS(file) {
  const filename = path.resolve(file);
  const m = new Module(filename, module);
  m.filename = filename;
  m.paths = module.paths;
  m.require = name =>
    name.endsWith('.json')
      ? require(path.resolve(path.dirname(filename), name))
      : name.startsWith('.')
        ? loadTS(path.resolve(path.dirname(filename), name + '.ts'))
        : name.startsWith('@/')
          ? loadTS(path.resolve('src', name.slice(2) + '.ts'))
          : require(name);
  m._compile(
    ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText,
    filename
  );
  return m.exports;
}

function makeFixtureAssets(rootDir, { version = '2.0.11', build = 7, revision = 'a'.repeat(40), startBuild = build, startRev = revision } = {}) {
  const stage = path.join(rootDir, 'src-stage');
  const assets = path.join(rootDir, 'assets');
  fs.mkdirSync(assets, { recursive: true });
  const sums = [];
  const ghAssets = [];

  for (const [, label, ext] of EXPECTED_PLATFORMS) {
    const folderName = `Vezquill-${version}-${label}`;
    const bundleDir = path.join(stage, folderName);
    fs.mkdirSync(path.join(bundleDir, 'scripts'), { recursive: true });
    const files = {
      'package.json': JSON.stringify({ name: 'vezquill', version, vezquillBuild: build }, null, 2) + '\n',
      'package-lock.json': '{}\n',
      'START-HERE.txt': `Vezquill ${version}\nSource revision ${startRev}\nBuild ${startBuild}\n`,
      'scripts/setup-wizard.cjs': '// fixture\n',
      'scripts/update-source.cjs': '// fixture\n',
    };
    const manifestLines = [];
    for (const [rel, body] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
      const full = path.join(bundleDir, rel);
      fs.writeFileSync(full, body, 'utf8');
      manifestLines.push(`${sha256(Buffer.from(body, 'utf8'))}  ./${rel}`);
    }
    fs.writeFileSync(path.join(bundleDir, '.vezquill-source.sha256'), manifestLines.join('\n') + '\n', 'utf8');

    const archiveName = `${folderName}.${ext}`;
    const archivePath = path.join(assets, archiveName);
    const tarFlags = ext === 'zip' ? ['-a', '-cf'] : ['-czf'];
    execFileSync('tar', [...tarFlags, archivePath, '-C', stage, folderName], { windowsHide: true });
    const bytes = fs.readFileSync(archivePath);
    const digest = sha256(bytes);
    sums.push(`${digest}  ${archiveName}`);
    ghAssets.push({
      name: archiveName,
      label: `${label} archive (Build ${build})`,
      size: bytes.length,
      digest: `sha256:${digest}`,
      browser_download_url: `https://github.com/helloSayanDeb/latex-editor/releases/download/v${version}/${archiveName}`,
    });
  }

  const sumsPath = path.join(assets, 'SHA256SUMS.txt');
  const sumsText = sums.join('\n') + '\n';
  fs.writeFileSync(sumsPath, sumsText, 'utf8');
  const sumsBytes = fs.readFileSync(sumsPath);
  ghAssets.push({
    name: 'SHA256SUMS.txt',
    label: `SHA-256 checksums (Build ${build})`,
    size: sumsBytes.length,
    digest: `sha256:${sha256(sumsBytes)}`,
    browser_download_url: `https://github.com/helloSayanDeb/latex-editor/releases/download/v${version}/SHA256SUMS.txt`,
  });

  const githubRelease = {
    tag_name: `v${version}`,
    name: `Vezquill ${version} (Build ${build})`,
    target_commitish: 'main',
    assets: ghAssets,
  };
  return { assets, githubRelease };
}

async function test() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vezquill-relval-'));
  const oldFetch = global.fetch;
  const oldEnv = {
    VEZQUILL_SESSION_TOKEN: process.env.VEZQUILL_SESSION_TOKEN,
    VEZQUILL_MANAGED: process.env.VEZQUILL_MANAGED,
    VEZQUILL_REVISION: process.env.VEZQUILL_REVISION,
    VEZQUILL_ASSET_DIGEST: process.env.VEZQUILL_ASSET_DIGEST,
  };
  try {
    const rev = 'a'.repeat(40);
    const staleRev = 'b'.repeat(40);
    const version = '2.0.11';
    const build = 7;

    // 1. Valid release fixture passes cleanly
    const good = makeFixtureAssets(path.join(dir, 'good'), { version, build, revision: rev });
    const passRes = validateRelease({
      assetsDir: good.assets,
      revision: rev,
      version,
      build,
      tag: `v${version}`,
      resolvedTagCommit: rev,
      githubRelease: good.githubRelease,
      requireTagMatch: true,
      requireGithub: true,
    });
    assert.equal(passRes.ok, true, 'Expected valid release to pass: ' + passRes.errors.join('; '));

    // 2. Stale tag fails
    const staleRes = validateRelease({
      assetsDir: good.assets,
      revision: rev,
      version,
      build,
      tag: `v${version}`,
      resolvedTagCommit: staleRev,
      githubRelease: good.githubRelease,
      requireTagMatch: true,
      requireGithub: true,
    });
    assert.equal(staleRes.ok, false);
    assert(staleRes.errors.some(e => /Stale tag/.test(e)));

    // 3. Missing (Build N) label fails
    const missingLabelGh = structuredClone(good.githubRelease);
    missingLabelGh.assets[0].label = 'Windows archive';
    const missingLabelRes = validateRelease({
      assetsDir: good.assets,
      revision: rev,
      version,
      build,
      resolvedTagCommit: rev,
      githubRelease: missingLabelGh,
      requireGithub: true,
    });
    assert.equal(missingLabelRes.ok, false);
    assert(missingLabelRes.errors.some(e => /Missing or invalid \(Build N\) label/.test(e)));

    // 4. Wrong build label fails
    const wrongBuildGh = structuredClone(good.githubRelease);
    wrongBuildGh.assets[1].label = 'macOS archive (Build 6)';
    const wrongBuildRes = validateRelease({
      assetsDir: good.assets,
      revision: rev,
      version,
      build,
      resolvedTagCommit: rev,
      githubRelease: wrongBuildGh,
      requireGithub: true,
    });
    assert.equal(wrongBuildRes.ok, false);
    assert(wrongBuildRes.errors.some(e => /Wrong build/.test(e)));

    // 5. GitHub digest mismatch fails
    const badDigestGh = structuredClone(good.githubRelease);
    badDigestGh.assets[0].digest = 'sha256:' + '0'.repeat(64);
    const badDigestRes = validateRelease({
      assetsDir: good.assets,
      revision: rev,
      version,
      build,
      resolvedTagCommit: rev,
      githubRelease: badDigestGh,
      requireGithub: true,
    });
    assert.equal(badDigestRes.ok, false);
    assert(badDigestRes.errors.some(e => /digest mismatch/i.test(e)));

    // 6. Corrupted SHA256SUMS.txt fails
    const badSumsDir = path.join(dir, 'bad-sums');
    fs.cpSync(good.assets, badSumsDir, { recursive: true });
    fs.writeFileSync(
      path.join(badSumsDir, 'SHA256SUMS.txt'),
      fs.readFileSync(path.join(badSumsDir, 'SHA256SUMS.txt'), 'utf8').replace(/[0-9a-f]{64}/, 'f'.repeat(64)),
      'utf8'
    );
    const badSumsRes = validateRelease({
      assetsDir: badSumsDir,
      revision: rev,
      version,
      build,
      resolvedTagCommit: rev,
    });
    assert.equal(badSumsRes.ok, false);
    assert(badSumsRes.errors.some(e => /Checksum mismatch/.test(e)));

    // 7. START-HERE revision mismatch fails
    const badStart = makeFixtureAssets(path.join(dir, 'bad-start'), {
      version,
      build,
      revision: rev,
      startRev: 'c'.repeat(40),
    });
    const badStartRes = validateRelease({
      assetsDir: badStart.assets,
      revision: rev,
      version,
      build,
      resolvedTagCommit: rev,
    });
    assert.equal(badStartRes.ok, false);
    assert(badStartRes.errors.some(e => /START-HERE\.txt revision mismatch/.test(e)));

    // 8. START-HERE Build mismatch fails
    const badStartBuild = makeFixtureAssets(path.join(dir, 'bad-start-build'), {
      version,
      build,
      revision: rev,
      startBuild: 6,
    });
    const badStartBuildRes = validateRelease({
      assetsDir: badStartBuild.assets,
      revision: rev,
      version,
      build,
      resolvedTagCommit: rev,
    });
    assert.equal(badStartBuildRes.ok, false);
    assert(badStartBuildRes.errors.some(e => /START-HERE\.txt Build mismatch/.test(e)));

    // 9. Guarded tag update refuses stale --expected-prev and writes rollback record on valid disposable repo
    const repo = path.join(dir, 'repo');
    fs.mkdirSync(repo);
    execFileSync('git', ['init', '-b', 'main'], { cwd: repo, windowsHide: true });
    execFileSync('git', ['config', 'user.email', 'test@example.invalid'], { cwd: repo, windowsHide: true });
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: repo, windowsHide: true });
    fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ version, vezquillBuild: 1 }) + '\n');
    execFileSync('git', ['add', 'package.json'], { cwd: repo, windowsHide: true });
    execFileSync('git', ['commit', '-m', 'b1'], { cwd: repo, windowsHide: true });
    const c1 = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8', windowsHide: true }).trim();
    execFileSync('git', ['tag', '-a', `v${version}`, c1, '-m', 'Build 1'], { cwd: repo, windowsHide: true });

    fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ version, vezquillBuild: build }) + '\n');
    execFileSync('git', ['add', 'package.json'], { cwd: repo, windowsHide: true });
    execFileSync('git', ['commit', '-m', 'b7'], { cwd: repo, windowsHide: true });
    const c7 = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8', windowsHide: true }).trim();
    const repoAssets = makeFixtureAssets(path.join(dir, 'repo-assets'), { version, build, revision: c7 });

    assert.throws(
      () =>
        runGuardedTagUpdate({
          repoRoot: repo,
          tag: `v${version}`,
          targetCommit: c7,
          expectedPrevCommit: 'd'.repeat(40),
          assetsDir: repoAssets.assets,
          apply: true,
        }),
      /moved unexpectedly/
    );
    const rollbackFile = path.join(dir, 'rollback.json');
    const updated = runGuardedTagUpdate({
      repoRoot: repo,
      tag: `v${version}`,
      targetCommit: c7,
      expectedPrevCommit: c1,
      assetsDir: repoAssets.assets,
      rollbackOut: rollbackFile,
      apply: true,
    });
    assert.equal(updated.applied, true);
    assert.equal(updated.previousTag.commitSha, c1);
    assert(fs.existsSync(rollbackFile));
    assert.equal(
      execFileSync('git', ['rev-parse', `refs/tags/v${version}^{commit}`], { cwd: repo, encoding: 'utf8', windowsHide: true }).trim(),
      c7
    );

    // 10. Equal or older build cannot replace a newer one via /api/updates
    const { POST: checkUpdates } = loadTS('src/app/api/updates/route.ts');
    const { vezquillBuild: currentPkgBuild, version: currentPkgVersion } = require('../package.json');
    process.env.VEZQUILL_SESSION_TOKEN = 'a'.repeat(64);
    process.env.VEZQUILL_MANAGED = '1';
    process.env.VEZQUILL_REVISION = staleRev;
    delete process.env.VEZQUILL_ASSET_DIGEST;
    const suffix = { win32: 'Windows.zip', darwin: 'macOS.tar.gz', linux: 'Linux.tar.gz' }[process.platform];
    const platformAssetName = `Vezquill-${currentPkgVersion}-${suffix}`;
    const platformUrl = `https://github.com/helloSayanDeb/latex-editor/releases/download/v${currentPkgVersion}/${platformAssetName}`;
    for (const candidateBuild of [Math.max(1, currentPkgBuild - 1), currentPkgBuild]) {
      global.fetch = async url => {
        if (url.endsWith('/releases/latest')) {
          return Response.json({
            tag_name: `v${currentPkgVersion}`,
            target_commitish: 'main',
            assets: [{
              name: platformAssetName,
              label: `Platform archive (Build ${candidateBuild})`,
              digest: 'sha256:' + 'e'.repeat(64),
              browser_download_url: platformUrl,
            }],
          });
        }
        return new Response(null, { status: 404 });
      };
      const body = await (await checkUpdates()).json();
      assert.equal(body.differentBuild, false, `Build ${candidateBuild} must not replace Build ${currentPkgBuild}`);
    }

    // Confirm a strictly higher build IS detected as differentBuild=true
    global.fetch = async url => {
      if (url.endsWith('/releases/latest')) {
        return Response.json({
          tag_name: `v${currentPkgVersion}`,
          target_commitish: 'main',
          assets: [{
            name: platformAssetName,
            label: `Platform archive (Build ${currentPkgBuild + 1})`,
            digest: 'sha256:' + 'f'.repeat(64),
            browser_download_url: platformUrl,
          }],
        });
      }
      if (url.endsWith(`/git/ref/tags/v${currentPkgVersion}`)) {
        return Response.json({ object: { type: 'commit', sha: rev } });
      }
      return new Response(null, { status: 404 });
    };
    const newerRes = await (await checkUpdates()).json();
    assert.equal(newerRes.differentBuild, true);
    assert.equal(newerRes.availableBuild, currentPkgBuild + 1);

    console.log('PASS release validator (valid, stale tag, missing label, wrong build, bad digest, bad checksum, START-HERE mismatch, guarded tag rollback, equal/older build rejected)');
  } finally {
    global.fetch = oldFetch;
    for (const [k, v] of Object.entries(oldEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
