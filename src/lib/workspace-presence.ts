export const presencePath = '/api/workspace-presence';
export const presenceMarker = 'vezquill-local-workspace-v1';

export async function workspaceIsRunning(): Promise<boolean> {
  try {
    const response = await fetch('http://localhost:2303' + presencePath, {
      credentials: 'omit', cache: 'no-store', redirect: 'error',
      signal: AbortSignal.timeout(2000),
    });
    return response.ok && response.headers.get('content-type')?.startsWith('application/json') === true
      && (await response.json())?.service === presenceMarker;
  } catch {
    return false;
  }
}
