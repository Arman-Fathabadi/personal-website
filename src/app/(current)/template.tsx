'use client';

import { Inter, Fira_Code } from 'next/font/google'
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import SocialSidebar from '@/components/SocialSidebar';
import EmailSidebar from '@/components/EmailSidebar';
import ScrollProgressBar from '@/components/ScrollProgressBar';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
})

const firaCode = Fira_Code({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-fira-code',
})

export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${inter.variable} ${firaCode.variable} current-site font-sans flex flex-col min-h-screen selection:bg-lightest-navy selection:text-lightest-slate relative`}>
      <ScrollProgressBar />
      <Navbar />
      <SocialSidebar />
      <EmailSidebar />
      <main className="flex-1 w-full flex flex-col items-center">
        {children}
      </main>
      <Footer />
    </div>
  );
}