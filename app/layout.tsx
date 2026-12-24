import type { Metadata, Viewport } from 'next';
import { Encode_Sans, Montagu_Slab } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

const shop = Montagu_Slab({ subsets: ['latin', 'vietnamese'], axes: ['opsz'], display: 'swap', variable: '--font-shop' });
const tool = Encode_Sans({ subsets: ['latin', 'vietnamese'], display: 'swap', variable: '--font-tool' });

export const metadata: Metadata = {
  title: "Status Red: don't say it's fixed until it is",
  description:
    "English practice for IT students. Repair a candle shop's checkout while the client is on the phone, and tell her the truth. When you say it works, she tries to pay.",
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0C4046',
  // The keyboard of an Android phone makes the page lower, and the layout for low windows starts.
  interactiveWidget: 'resizes-content',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The motion setting is written on this element by the browser, not by the server.
    <html lang="en" className={`${shop.variable} ${tool.variable}`} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
