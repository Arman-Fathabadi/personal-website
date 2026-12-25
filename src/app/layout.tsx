import type { Metadata, Viewport } from 'next';
import { Anybody, Atkinson_Hyperlegible_Next } from 'next/font/google';
import Counter from '@/components/Counter';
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
  openGraph: { type: 'website', title, description, images: [{ url: `/share/home.jpg?v=${process.env.SHARE_EDITION}`, width: 1200, height: 630, alt: 'The name Arman in giant letters on a salt flat at sunset, with a silver car driving towards them' }] },
  twitter: { card: 'summary_large_image' },
};

/** Tells search engines who the site is about. */
const person = {
  '@context': 'https://schema.org',
  '@type': 'Person',
  name: 'Arman Fathabadi',
  url: site.url,
  sameAs: [site.github, site.linkedin],
  description: 'Computer science student and developer',
  affiliation: { '@type': 'CollegeOrUniversity', name: 'Toronto Metropolitan University', url: 'https://www.torontomu.ca' },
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
        <Counter />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(person) }} />
      </body>
    </html>
  );
}
