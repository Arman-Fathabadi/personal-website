import type { Metadata } from 'next';
import ChasePreview from '@/components/ChasePreview';
import Header from '@/components/Header';

export const metadata: Metadata = {
  title: 'Realistic chase, test scene | Arman Fathabadi',
  robots: { index: false, follow: false },
};

export default function Preview() {
  return (
    <ChasePreview>
      <Header light />
    </ChasePreview>
  );
}
