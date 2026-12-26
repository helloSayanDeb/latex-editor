import {readRequestText,acquireJob} from '@/lib/request-limits';
import { version, vezquillBuild } from '../../../../package.json';

const GITHUB_HEADERS = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'Vezquill-update-check',
};
const SHA_RE = /^[a-f0-9]{40}$/;

async function ghJson(url: string): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: GITHUB_HEADERS,
    });
    if (!res.ok) return null;
    const data = JSON.parse(await readRequestText(res,512*1024));
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function resolveTagCommitSha(tag: string, targetCommitish: unknown): Promise<string> {
  const targetSha = typeof targetCommitish === 'string' && SHA_RE.test(targetCommitish) ? targetCommitish : '';
  const refData = await ghJson(
    `https://api.github.com/repos/helloSayanDeb/latex-editor/git/ref/tags/${encodeURIComponent(tag)}`
  );
  let obj = refData?.object as { type?: unknown; sha?: unknown } | undefined;
  for (let depth = 0; depth < 3 && obj && typeof obj.sha === 'string' && SHA_RE.test(obj.sha); depth++) {
    if (obj.type === 'commit') return obj.sha;
    if (obj.type === 'tag') {
      const peeled = await ghJson(`https://api.github.com/repos/helloSayanDeb/latex-editor/git/tags/${obj.sha}`);
      obj = peeled?.object as { type?: unknown; sha?: unknown } | undefined;
      continue;
    }
    break;
  }
  return targetSha;
}

// Explicit dashboard action only. Never transmit the installation ID or project data.
export async function POST() {
  if (!process.env.VEZQUILL_SESSION_TOKEN) return new Response(null, { status: 404 });
  const releaseLock=acquireJob('updates',1);
  if(!releaseLock)return Response.json({error:'Already checking updates.'},{status:429});
  try {
    const result = await fetch('https://api.github.com/repos/helloSayanDeb/latex-editor/releases/latest', {
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      headers: GITHUB_HEADERS,
    });
    if (!result.ok) {
      return Response.json(
        {
          ok: false,
          error: [403, 429].includes(result.status)
            ? 'GitHub request limit reached. Try again later.'
            : result.status === 404
              ? 'No published release found.'
              : 'GitHub releases are unavailable.',
        },
        { status: 503 }
      );
    }
    const release = JSON.parse(await readRequestText(result,512*1024));
    const tag = release.tag_name;
    if (typeof tag !== 'string' || !/^v?\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(tag)) throw Error();
    const available = tag.replace(/^v/, '');
    const installed = version.split('.').map(Number);
    const diff = available.split('.').map((n, i) => Number(n) - installed[i]).find(n => n !== 0) ?? 0;
    const suffix = { win32: 'Windows.zip', darwin: 'macOS.tar.gz', linux: 'Linux.tar.gz' }[process.platform as string];
    const asset = Array.isArray(release.assets)
      ? release.assets.find((item: { name: string; digest?: string }) => item.name === 'Vezquill-' + available + '-' + suffix)
      : undefined;

    // The label belongs to the individual platform archive. Unnumbered releases are build 1.
    const availableBuild = Number(/\(Build ([1-9]\d{0,7})\)$/.exec(asset?.label || '')?.[1] || 1);
    const rev = process.env.VEZQUILL_REVISION || '';
    const isCommitRev = SHA_RE.test(rev);
    const installedDigest = process.env.VEZQUILL_ASSET_DIGEST || '';
    const assetDigest = typeof asset?.digest === 'string' && /^sha256:[a-f0-9]{64}$/.test(asset.digest) ? asset.digest : '';
    const assetHash = assetDigest ? assetDigest.slice(7, 47) : '';
    const releaseCommitSha = await resolveTagCommitSha(tag, release.target_commitish);

    let compareAheadBy = 0;
    let compareRevision = '';
    let isIdenticalToMain = false;
    if (diff === 0 && isCommitRev) {
      const cmp = await ghJson(
        `https://api.github.com/repos/helloSayanDeb/latex-editor/compare/${rev}...main`
      );
      if (cmp && typeof cmp.status === 'string' && typeof cmp.ahead_by === 'number') {
        if (cmp.status === 'identical' && cmp.ahead_by === 0) {
          isIdenticalToMain = true;
        } else if (
          (cmp.status === 'ahead' || cmp.status === 'diverged') &&
          cmp.ahead_by > 0 &&
          Array.isArray(cmp.commits) &&
          cmp.commits.length > 0
        ) {
          compareAheadBy = cmp.ahead_by;
          const lastSha =
            cmp.commits.length >= cmp.ahead_by
              ? (cmp.commits.at(-1) as { sha?: unknown } | undefined)?.sha
              : undefined;
          if (typeof lastSha === 'string' && SHA_RE.test(lastSha)) {
            compareRevision = lastSha;
          } else {
            const mainHead = await ghJson('https://api.github.com/repos/helloSayanDeb/latex-editor/commits/main');
            if (typeof mainHead?.sha === 'string' && SHA_RE.test(mainHead.sha)) compareRevision = mainHead.sha;
          }
        }
      } else if (releaseCommitSha) {
        // Guard legacy receipts (e.g. truncated ZIP digest in revision) without causing false positives.
        const mainHead = await ghJson('https://api.github.com/repos/helloSayanDeb/latex-editor/commits/main');
        const mainSha = typeof mainHead?.sha === 'string' && SHA_RE.test(mainHead.sha) ? mainHead.sha : '';
        if (mainSha && mainSha !== rev && mainSha !== releaseCommitSha) {
          compareRevision = mainSha;
        }
      }
    }

    const sameDigest = Boolean(installedDigest && assetDigest && installedDigest === assetDigest);
    const legacyDigestMatch = Boolean(assetHash && assetHash === rev);
    const commitMatch = Boolean(releaseCommitSha && releaseCommitSha === rev);
    const differentBuild =
      diff === 0 && availableBuild > vezquillBuild &&
      process.env.VEZQUILL_MANAGED === '1' &&
      !sameDigest &&
      !isIdenticalToMain &&
      (installedDigest && assetDigest
        ? installedDigest !== assetDigest
        : Boolean(assetHash) && !legacyDigestMatch && !commitMatch);

    const releaseMatchesMain = Boolean(differentBuild && releaseCommitSha && releaseCommitSha === compareRevision);
    const mainUpdate = Boolean(diff === 0 && compareRevision && !releaseMatchesMain);

    return Response.json({
      ok: true,
      available, availableBuild,
      newer: diff > 0,
      installable: Boolean(assetDigest && suffix && asset?.browser_download_url ===
        'https://github.com/helloSayanDeb/latex-editor/releases/download/'+tag+'/'+asset.name),
      differentBuild,
      mainUpdate,
      ...(mainUpdate && compareAheadBy > 0 ? { mainAheadBy: compareAheadBy } : {}),
      ...(mainUpdate ? { mainRevision: compareRevision } : {}),
      notes: typeof release.body === 'string' ? release.body.slice(0, 6000) : '',
    });
  } catch {
    return Response.json(
      { ok: false, error: 'Cannot reach GitHub releases. Check your connection or try again later.' },
      { status: 503 }
    );
  } finally {releaseLock();}
}
