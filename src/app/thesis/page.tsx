import type { Metadata } from 'next';
import Link from 'next/link';
import CutMat from '@/components/CutMat';
import Header from '@/components/Header';
import NoiseChart from '@/components/NoiseChart';
import page from '@/components/Page.module.css';
import { site } from '@/data/site';
import { thesis } from '@/data/thesis';
import styles from './thesis.module.css';

const title = 'Thesis: quantum computing with errors, by Arman Fathabadi';
const description =
  'How deep should a quantum circuit be when every step can go wrong? Solve the puzzle behind my computer science thesis and compare your answer with the quantum one.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/thesis/' },
  openGraph: { type: 'article', title, description, images: [{ url: `/share/home.jpg?v=${process.env.SHARE_EDITION}`, width: 1200, height: 630, alt: '' }] },
};

export default function Thesis() {
  return (
    <>
      <Header light />
      <main id="main">
        <section className={styles.table}>
          <div className={styles.words}>
            <h1 className={page.heading}>
              My thesis
              <br /> is a puzzle
            </h1>
            <p className={page.large}>
              Tap the pins to put them on two sides. Every thread between the sides gets cut. How many can you cut?
            </p>
          </div>
          <CutMat />
        </section>

        <div className={`${page.section} ${styles.paper} ${page.story}`}>
          <p className={page.opener}>
            In theory, a longer quantum program finds better cuts. In a real quantum computer, every extra step can also go wrong. I’m testing how
            long is still worth it.
          </p>
          <section>
            <h2 className={page.subheading}>The puzzle</h2>
            <p>
              It is called Max-Cut: split a network into two groups so that as many connections as possible run between them. With six pins, an
              ordinary computer tries every split in a tenth of a millisecond. But each new pin doubles the number of splits, so large networks need
              shortcuts.
            </p>
          </section>
          <section>
            <h2 className={page.subheading}>The quantum way</h2>
            <p>
              The algorithm I test, QAOA, starts with all splits at once and makes the good ones more likely, layer by layer. Each reading gives
              one split. On six pins, a random split is a best one 3% of the time. After one layer it’s 8%, after three layers 15%.
            </p>
          </section>
          <section>
            <h2 className={page.subheading}>What I’ve found so far</h2>
            <div>
              <p>
                Without errors, three layers do best. At 2% errors they fall behind a single layer, and from 4% on a single layer beats everything
                else.
              </p>
              <NoiseChart />
            </div>
          </section>
          <section>
            <h2 className={page.subheading}>What comes next</h2>
            <p>
              So far these are simulations of small networks, not runs on a quantum computer. By April 2027 I want a rule that looks at the errors
              of a machine and picks the right number of layers.
            </p>
          </section>
          <section>
            <h2 className={page.subheading}>The details</h2>
            <p>
              “{thesis.title}”, computer science thesis at Toronto Metropolitan University, 2026 to 2027. Built with Python, Qiskit and Qiskit Aer.
            </p>
          </section>
        </div>
        <footer className={`${page.ember} ${page.foot}`}>
          <a href={thesis.source}>Source code</a>
          <Link href="/#contact">Write to me</Link>
          <Link href="/at-a-glance/">At a glance</Link>
          <a href={site.github}>GitHub</a>
          <a href={site.linkedin}>LinkedIn</a>
        </footer>
      </main>
    </>
  );
}
