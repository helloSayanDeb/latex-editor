// Paths use Git separators. Keep this policy shared with source-based updates.
const common = new Set([
  'README.md', 'LICENSE', 'package.json', 'package-lock.json', 'next.config.ts',
  'tsconfig.json', 'START-HERE.txt',
]);

function included(file, platform) {
  if (common.has(file) || /^(src|public)\//.test(file)) return true;
  if (file === 'Vezquill Setup.command' || file.endsWith('.jxa')) return platform === 'darwin';
  if (file === 'Vezquill Setup.cmd' || file === 'bootstrap.ps1') return platform === 'win32';
  if (['bootstrap.sh','setup.sh','scripts/uninstall-unix.sh'].includes(file)) return platform !== 'win32';
  if (!file.startsWith('scripts/')) return false;
  if (/(-tests?|-regressions?|-audit|-live|qa-check|local-test-session|windows-round-trip|generate-ui-utilities|demo-assets)\.(cjs|js)$/.test(file)) return false;
  if (file.endsWith('.ps1') || file.includes('/miktex-') || file.endsWith('/setup-shortcut.cjs')) return platform === 'win32';
  if (file.includes('/mac-')) return platform === 'darwin';
  return file.endsWith('.cjs') || file === 'scripts/crawl4ai-bridge.py';
}

function desktopText(file, text, version) {
  if (file === 'README.md') {
    return text.replace(/\]\(docs\//g, '](https://github.com/helloSayanDeb/latex-editor/blob/v' + version + '/docs/');
  }
  const pkg = JSON.parse(text);
  if (pkg.scripts) {
    pkg.scripts = {
      setup: pkg.scripts.setup, start: pkg.scripts.start, build: pkg.scripts.build,
      prebuild: 'node scripts/sync-pdf-assets.cjs',
    };
  }
  return JSON.stringify(pkg, null, 2) + '\n';
}

module.exports = {included, desktopText};
