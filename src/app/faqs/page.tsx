import type { Metadata } from 'next';
import {
  FaqsClient,
  type GitHubIssueSummary,
} from '@/components/site/FaqsClient';

export const metadata: Metadata = {
  title: 'FAQs & Issues — Vezquill',
  description:
    'Frequently asked questions covering Vezquill installation, compilers, package recovery, SyncTeX, backups, local AI models, and open GitHub issues.',
};

interface RawGitHubIssue {
  number?: unknown;
  title?: unknown;
  html_url?: unknown;
  pull_request?: unknown;
  user?: {
    login?: unknown;
  } | null;
}

async function fetchOpenIssues(): Promise<{
  issues: GitHubIssueSummary[];
  status: 'ready' | 'offline';
}> {
  try {
    const res = await fetch(
      'https://api.github.com/repos/helloSayanDeb/latex-editor/issues?state=open&per_page=8',
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Vezquill-Website',
        },
        next: { revalidate: 300 },
        signal: AbortSignal.timeout(3500),
      }
    );
    if (!res.ok) {
      return { issues: [], status: 'offline' };
    }
    const raw = (await res.json()) as unknown;
    if (!Array.isArray(raw)) {
      return { issues: [], status: 'offline' };
    }
    const issues: GitHubIssueSummary[] = [];
    for (const item of raw as RawGitHubIssue[]) {
      if (item.pull_request) continue;
      if (
        typeof item.number !== 'number' ||
        typeof item.title !== 'string' ||
        typeof item.html_url !== 'string' ||
        !item.html_url.startsWith('https://')
      ) {
        continue;
      }
      issues.push({
        number: item.number,
        title: item.title,
        html_url: item.html_url,
        login: typeof item.user?.login === 'string' ? item.user.login : '',
      });
    }
    return { issues, status: 'ready' };
  } catch {
    return { issues: [], status: 'offline' };
  }
}

export default async function FaqsPage() {
  const { issues, status } = await fetchOpenIssues();
  return <FaqsClient initialIssues={issues} issuesStatus={status} />;
}
