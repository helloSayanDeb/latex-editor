import { headers } from 'next/headers';
import Dashboard from '@/components/Dashboard';
import Showcase from './Showcase';

export default async function Home({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const isPublicShowcase = Boolean(process.env.VERCEL) || process.env.VEZQUILL_PUBLIC_SHOWCASE === '1';
  if (isPublicShowcase) return <Showcase />;
  const host = (await headers()).get('host')?.replace(/:\d+$/, '').toLowerCase();
  const local = host && ['localhost', '127.0.0.1', '[::1]'].includes(host);
  return local && (await searchParams).showcase === undefined ? <Dashboard /> : <Showcase />;
}
