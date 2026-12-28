import './build8.css';
import { BackupSession } from '@/components/BackupSession';
import { CursorProvider } from '@/components/CursorProvider';
import type { Metadata } from 'next';
import { connection } from 'next/server';
import './globals.css';
import './utilities.css';
import './workspace.css';
import './theme.css';
import './premium.css';
import './controls.css';
import './motion.css';
import './vezquill-glass.css';
import 'katex/dist/katex.min.css';

export const metadata: Metadata = {
  title: 'Vezquill — High-Performance LaTeX Workstation',
  description:
    'Modern, offline-first personal LaTeX workstation with responsive PDF preview, local AI assistant, and multi-engine compilation.',
  icons: {
    icon: '/favicon.svg?v=20261028-amber',
    shortcut: '/favicon.svg?v=20261028-amber',
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const isPublicShowcase = Boolean(process.env.VERCEL) || process.env.VEZQUILL_PUBLIC_SHOWCASE === '1';
  if (!isPublicShowcase) {
    await connection();
  }
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preload" href="/fonts/site/inter.ttf" as="font" type="font/ttf" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/site/montserrat.ttf" as="font" type="font/ttf" crossOrigin="anonymous" />
      </head>
      <body
        className={isPublicShowcase ? 'antialiased' : 'dot-grid-bg text-slate-100 antialiased'}
        style={isPublicShowcase ? { fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, system-ui, sans-serif", background: '#000', color: '#f5f5f7' } : undefined}
      >
        <BackupSession>
          <CursorProvider />
          {children}
        </BackupSession>
      </body>
    </html>
  );
}
