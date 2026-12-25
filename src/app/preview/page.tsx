import type { Metadata } from 'next';
import Home from '@/components/Home';
import PreviewTools from '@/components/PreviewTools';

export const metadata: Metadata = {
  title: 'Realistic film, test page | Arman Fathabadi',
  robots: { index: false, follow: false },
};

/** The home page with the realistic film, until it replaces the one at `/`. */
export default function Preview() {
  return (
    <Home real>
      <PreviewTools />
    </Home>
  );
}
