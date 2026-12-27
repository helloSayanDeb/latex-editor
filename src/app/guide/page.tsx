import type { Metadata } from 'next';
import { GuideClient } from '@/components/site/GuideClient';

export const metadata: Metadata = {
  title: 'User Guide — Vezquill',
  description:
    'Step-by-step handbook covering Vezquill installation, TeX compilers, shortcuts, backups, local AI models, Crawl4AI, updates, and safe removal.',
};

export default function GuidePage() {
  return <GuideClient />;
}
