import './globals.css'
import { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Arman Fathabadi | Portfolio',
  description: 'Professional portfolio website of Arman Fathabadi showcasing projects, skills, and experience.',
  icons: {
    icon: '/brand-icon.ico',
  },
  openGraph: {
    title: 'Arman Fathabadi | Portfolio',
    description: 'Professional portfolio website of Arman Fathabadi showcasing projects, skills, and experience.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Arman Fathabadi | Portfolio',
    description: 'Professional portfolio website of Arman Fathabadi showcasing projects, skills, and experience.',
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="icon" href="/brand-icon.ico" sizes="any" />
      </head>
      <body suppressHydrationWarning>
        {children}
      </body>
    </html>
  )
}
