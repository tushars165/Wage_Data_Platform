import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '../src/styles/globals.css';
import '../src/styles/tokens.css';
import '../src/styles/paces.css';
import '../src/styles/auth.css';
import '../src/styles/profile.css';

export const metadata: Metadata = {
  title: 'Wage Data Platform',
  description: 'Supplier wage data management',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#f6f7fb' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" suppressHydrationWarning>
    <head>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      {/* eslint-disable-next-line @next/next/no-page-custom-font -- one font for every page, loaded in the root layout */}
      <link href="https://fonts.googleapis.com/css2?family=Nunito:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
    </head>
    <body><div id="root">{children}</div></body>
  </html>;
}
