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
  await connection();
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="icon" type="image/svg+xml" href="/favicon.svg?v=20261028-amber" />
      </head>
      <body className="dot-grid-bg text-slate-100 antialiased">
        <BackupSession>
          <CursorProvider />
          {children}
        </BackupSession>
      </body>
    </html>
  );
}
