export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.VEZQUILL_RUN_ID) {
    const { lockWorkspace } = await import('./lib/workspace-lock');
    lockWorkspace();
    const { ensureLifecycleWatchdog } = await import('./lib/server-lifecycle');
    ensureLifecycleWatchdog();
  }
}
