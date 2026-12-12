export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.LEMMATA_RUN_ID) {
    const { lockWorkspace } = await import('./lib/workspace-lock');
    lockWorkspace();
  }
}
