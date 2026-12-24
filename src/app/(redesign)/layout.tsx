import { Anybody, Atkinson_Hyperlegible_Next } from 'next/font/google';
import './redesign.css';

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

export default function RedesignLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${anybody.variable} ${atkinson.variable} redesign`}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      {children}
    </div>
  );
}
