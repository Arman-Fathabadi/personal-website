import { Anybody, Atkinson_Hyperlegible_Next } from 'next/font/google';
import './shot.css';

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

export default function ShotLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${anybody.variable} ${atkinson.variable} shot`}>
      <a className="skip" href="#main">
        Skip to content
      </a>
      {children}
    </div>
  );
}
