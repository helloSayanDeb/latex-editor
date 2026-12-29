'use strict';
// Guarded annotated tag update helper. Dry-run by default; never moves a tag
// without matching --expected-prev and verified staged release assets.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { validateRelease } = require('./validate.cjs');

const SHA_RE = /^[a-f0-9]{40}$/;

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true }).trim();
}

function readTagState(tag, cwd) {
  const ref = 'refs/tags/' + tag;
  try {
    const objectSha = git(['rev-parse', '--verify', ref], cwd);
    const commitSha = git(['rev-parse', '--verify', `${ref}^{commit}`], cwd);
    return { ref, objectSha, commitSha };
  } catch {
    return null;
  }
}

function runGuardedTagUpdate({
  repoRoot = path.resolve(__dirname, '../..'),
  tag,
  targetCommit,
  expectedPrevCommit,
  assetsDir,
  rollbackOut,
  message,
  apply = false,
  push = false,
} = {}) {
  if (!tag || !/^v\d+\.\d+\.\d+$/.test(tag)) throw new Error('Invalid tag name: ' + String(tag));
  if (!SHA_RE.test(String(targetCommit || ''))) throw new Error('Invalid --target commit SHA.');
  if (expectedPrevCommit && !SHA_RE.test(expectedPrevCommit)) throw new Error('Invalid --expected-prev commit SHA.');
  if (!assetsDir) throw new Error('--assets directory is required before updating a release tag.');

  if (git(['status', '--porcelain'], repoRoot)) {
    throw new Error('Working tree must be clean before updating a release tag.');
  }
  const pkg = JSON.parse(git(['show', `${targetCommit}:package.json`], repoRoot));
  const expectedTag = 'v' + pkg.version;
  if (tag !== expectedTag) throw new Error(`Tag ${tag} does not match target package.json version ${pkg.version}.`);

  const assetCheck = validateRelease({
    assetsDir,
    revision: targetCommit,
    version: pkg.version,
    build: pkg.vezquillBuild,
    tag,
    resolvedTagCommit: targetCommit,
    requireTagMatch: true,
    requireGithub: false,
  });
  if (!assetCheck.ok) {
    throw new Error('Staged assets failed validation:\n' + assetCheck.errors.map(e => '  - ' + e).join('\n'));
  }

  const prev = readTagState(tag, repoRoot);
  if (prev && !expectedPrevCommit) {
    throw new Error(`Tag ${tag} already exists (${prev.commitSha}). Pass --expected-prev ${prev.commitSha} to authorize replacing it.`);
  }
  if (prev && prev.commitSha !== expectedPrevCommit) {
    throw new Error(`Tag ${tag} moved unexpectedly: current ${prev.commitSha} !== expected ${expectedPrevCommit}.`);
  }
  if (!prev && expectedPrevCommit) {
    throw new Error(`Tag ${tag} does not exist locally, but --expected-prev ${expectedPrevCommit} was provided.`);
  }

  const plan = {
    tag,
    version: pkg.version,
    build: pkg.vezquillBuild,
    targetCommit,
    previousTag: prev,
    assetsDir: path.resolve(assetsDir),
    rollbackFile: rollbackOut ? path.resolve(rollbackOut) : path.join(repoRoot, 'tmp', `tag-rollback-${tag}-${Date.now()}.json`),
    applied: false,
    pushed: false,
  };

  if (!apply) return plan;

  fs.mkdirSync(path.dirname(plan.rollbackFile), { recursive: true });
  fs.writeFileSync(plan.rollbackFile, JSON.stringify({ recordedAt: new Date().toISOString(), ...plan }, null, 2) + '\n', 'utf8');

  const tagMsg = message || `Vezquill ${pkg.version} Build ${pkg.vezquillBuild}`;
  git(['tag', '-fa', tag, targetCommit, '-m', tagMsg], repoRoot);
  const updated = readTagState(tag, repoRoot);
  if (!updated || updated.commitSha !== targetCommit) {
    throw new Error(`Post-update tag verification failed for ${tag}. Rollback metadata saved at ${plan.rollbackFile}`);
  }
  plan.applied = true;

  if (push) {
    const lease = prev ? `--force-with-lease=refs/tags/${tag}:${prev.objectSha}` : null;
    const pushArgs = lease ? ['push', lease, 'origin', `refs/tags/${tag}`] : ['push', 'origin', `refs/tags/${tag}`];
    git(pushArgs, repoRoot);
    plan.pushed = true;
  }
  return plan;
}

function main() {
  const args = process.argv.slice(2);
  const getArg = flag => {
    const idx = args.indexOf(flag);
    return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : null;
  };
  const repoRoot = path.resolve(__dirname, '../..');
  const targetCommit = getArg('--target') || git(['rev-parse', 'HEAD'], repoRoot);
  const pkg = JSON.parse(git(['show', `${targetCommit}:package.json`], repoRoot));
  const result = runGuardedTagUpdate({
    repoRoot,
    tag: getArg('--tag') || 'v' + pkg.version,
    targetCommit,
    expectedPrevCommit: getArg('--expected-prev'),
    assetsDir: getArg('--assets'),
    rollbackOut: getArg('--rollback-out'),
    message: getArg('--message'),
    apply: args.includes('--apply'),
    push: args.includes('--push'),
  });
  console.log(JSON.stringify(result, null, 2));
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error(err.message || err);
    process.exitCode = 1;
  }
}

module.exports = { readTagState, runGuardedTagUpdate };
