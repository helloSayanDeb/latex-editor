// Paths use Git separators. Keep this policy shared with source-based updates.
const common = new Set([
  'README.md', 'LICENSE', 'package.json', 'package-lock.json', 'next.config.ts',
  'tsconfig.json', 'START-HERE.txt',
  'scripts/crawl4ai-bridge.py', 'scripts/install-ledger.cjs', 'scripts/install-settings.cjs',
  'scripts/launch-local.cjs', 'scripts/maintenance.cjs', 'scripts/maintenance/bootstrap-source.cjs',
  'scripts/maintenance/distribution.cjs', 'scripts/select-engine.cjs', 'scripts/setup-banner.cjs',
  'scripts/setup-core.cjs', 'scripts/setup-terminal.cjs', 'scripts/setup-wizard.cjs',
  'scripts/sync-pdf-assets.cjs', 'scripts/uninstall-wizard.cjs', 'scripts/update-source.cjs',
  'scripts/workspace-install.cjs',
]);

const unix = ['bootstrap.sh','setup.sh','scripts/uninstall-unix.sh','scripts/maintenance/uninstall-managed.cjs'];
const installers = {
  win32: new Set([
    'Vezquill Setup.cmd','bootstrap.ps1','scripts/installer/miktex-archives.cjs',
    'scripts/installer/setup-shortcut.cjs','scripts/miktex-portable.cjs',
    'scripts/miktex-windows-binaries.lock.json','scripts/miktex-windows-config.lock.json',
    'scripts/miktex-windows-latex.lock.json','scripts/setup-node.ps1','scripts/setup-shortcut.ps1',
    'scripts/setup-windows.ps1','scripts/uninstall-runtime.ps1','scripts/uninstall-windows.ps1',
  ]),
  darwin: new Set([
    ...unix,'Vezquill Setup.command','scripts/bootstrap-record.jxa','scripts/setup-record.jxa',
    'scripts/installer/mac-launcher.cjs','scripts/installer/mac-package-state.cjs',
  ]),
  linux: new Set(unix),
};

function included(file, platform) {
  if (!Object.hasOwn(installers,platform)) throw new Error('Unsupported desktop platform: '+platform);
  return common.has(file) || /^(src|public)\//.test(file) || installers[platform].has(file);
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

module.exports = {included, desktopText, installers};
