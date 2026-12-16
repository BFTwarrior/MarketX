import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import './globals.css';
import './terminalControls.css';
import './responsiveDialogs.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'Market X',
  description:
    'Market X is an institutional charting and risk-aware MT5 execution workspace with replay, Smart Money Concepts, journaling, alerts, and analytics.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // The terminal boots on the light workspace, so the browser chrome should
  // match that surface instead of following the OS color preference.
  themeColor: '#ffffff',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // A nonce is unique per request, so the root must not be statically cached.
  await connection();
  return (
    <html lang="en" className="theme-light" suppressHydrationWarning>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
