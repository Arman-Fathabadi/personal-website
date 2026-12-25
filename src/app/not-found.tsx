import type { Metadata } from 'next';
import Link from 'next/link';
import CarCredit from '@/components/CarCredit';
import Header from '@/components/Header';
import page from '@/components/Page.module.css';
import Still from '@/components/Still';
import film from '@/film/Film.module.css';

export const metadata: Metadata = { title: 'Page not found | Arman Fathabadi' };

export default function NotFound() {
  return (
    <>
      <Header light />
      <main id="main" className={page.lost}>
        <Still stop={7} eager />
        <h1 className={page.heading}>This road ends here</h1>
        <p className={page.large}>There is no page at this address.</p>
        <Link href="/" className={film.button}>
          Go to the start
        </Link>
        <CarCredit />
      </main>
    </>
  );
}
