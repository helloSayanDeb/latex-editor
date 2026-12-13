import { version } from '../../../../package.json';

// Explicit dashboard action only. Never transmit the installation ID or project data.
export async function POST() {
  if (!process.env.VEZQUILL_SESSION_TOKEN) return new Response(null, { status: 404 });
  try {
    const result = await fetch('https://api.github.com/repos/helloSayanDeb/latex-editor/releases/latest', {
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000),
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Vezquill-update-check' },
    });
    if (!result.ok) return Response.json({ok:false,error:[403,429].includes(result.status)?'GitHub request limit reached. Try again later.':result.status===404?'No published release found.':'GitHub releases are unavailable.'},{status:503});
    const release=await result.json();
    const tag = release.tag_name;
    if (typeof tag !== 'string' || !/^v?\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(tag)) throw Error();
    const available = tag.replace(/^v/, '');
    const installed = version.split('.').map(Number);
    const diff = available.split('.').map((n,i)=>Number(n)-installed[i]).find(n=>n!==0) ?? 0;
    return Response.json({ ok:true, available, newer:diff>0, notes:typeof release.body==="string"?release.body.slice(0,6000):"" });
  } catch {
    return Response.json({ ok:false, error:'Cannot reach GitHub releases. Check your connection or try again later.' },{status:503});
  }
}
