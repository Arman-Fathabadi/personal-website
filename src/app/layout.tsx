import type { Metadata, Viewport } from 'next';
import { Anybody, Atkinson_Hyperlegible_Next } from 'next/font/google';
import { site } from '@/data/site';
import './globals.css';

const anybody = Anybody({
  subsets: ['latin'],
  axes: ['wdth'],
  display: 'swap',
  variable: '--font-anybody',
});

const atkinson = Atkinson_Hyperlegible_Next({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-atkinson',
});

const title = 'Arman Fathabadi, computer science student and developer';
const description = `Games, apps and tools by Arman Fathabadi, a computer science student at Toronto Metropolitan University looking for a ${site.internshipTerm} internship.`;

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title,
  description,
  icons: { icon: '/brand-icon.ico' },
  openGraph: { type: 'website', title, description, images: [{ url: `/share/home.jpg?v=${process.env.SHARE_EDITION}`, width: 1200, height: 630, alt: 'The name Arman in giant letters on a salt flat at sunset, with a silver car driving towards them' }] },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = { themeColor: '#2a0719', viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${anybody.variable} ${atkinson.variable}`}>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
