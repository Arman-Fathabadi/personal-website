import type { Metadata } from 'next';
import Home from '@/components/shot/Home';

export const metadata: Metadata = {
  title: 'Preview | Arman Fathabadi',
  robots: { index: false, follow: false },
};

export default function Preview() {
  return <Home />;
}
