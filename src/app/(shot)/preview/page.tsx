import type { Metadata } from 'next';
import Link from 'next/link';
import { projects } from '@/data/projects';
import { site } from '@/data/site';
import Film from '@/film/Film';
import styles from '@/film/Film.module.css';

export const metadata: Metadata = {
  title: 'Preview | Arman Fathabadi',
  robots: { index: false, follow: false },
};

const chase = projects.find((p) => p.slug === 'fatal-chase')!;

/** What the scene looks like before 3D loads, or where it can't run. */
function Still({ stop, eager }: { stop: number; eager?: boolean }) {
  return (
    <picture>
      <source media="(max-aspect-ratio: 9/10)" srcSet={`/film/${stop}-tall.webp`} />
      <img
        src={`/film/${stop}-wide.webp`}
        alt=""
        className={styles.still}
        loading={eager ? 'eager' : 'lazy'}
        fetchPriority={eager ? 'high' : 'auto'}
      />
    </picture>
  );
}

export default function Preview() {
  return (
    <Film>
      <header className={styles.top} data-at="0">
        <Link href="/preview" className={styles.name}>
          Arman Fathabadi
        </Link>
        <nav aria-label="Main">
          <a href="#work" className={styles.roomy}>
            Work
          </a>
          <a href={site.github}>GitHub</a>
          <a href={site.linkedin}>LinkedIn</a>
        </nav>
      </header>
      <main id="main">
        <section data-stop className={`${styles.stop} ${styles.opening}`}>
          <div className={styles.pin}>
            <Still stop={0} eager />
            <div className={styles.words}>
              <h1 className={styles.lede}>
                <span className="sr-only">Arman Fathabadi. </span>I build games, apps and tools
              </h1>
              <p className={styles.body}>
                Computer science student at Toronto Metropolitan University, looking for a {site.internshipTerm}{' '}
                internship.
              </p>
              <div className={styles.actions}>
                <a href="#work" className={styles.button}>
                  See my work
                </a>
                <a href={`mailto:${site.email}`} className={styles.link}>
                  Email me
                </a>
              </div>
            </div>
          </div>
        </section>

        <section id="work" data-stop className={`${styles.stop} ${styles.chase}`} aria-labelledby="chase-title">
          <div className={styles.pin}>
            <Still stop={1} />
            <div className={styles.words}>
              <h2 id="chase-title" className={styles.title}>
                FatalChase
              </h2>
              <p className={styles.body}>
                A 3D driving game where the police hunt you down and you try to stay alive. I built it in Unity 6 with
                C#, from the chase AI to the car physics.
              </p>
              <p className={`${styles.body} ${styles.quiet} ${styles.steer}`}>
                <span className={styles.mouse}>Move your mouse or use the left and right arrow keys to steer.</span>
                <span className={styles.touch}>Slide your finger sideways to steer.</span>
              </p>
              <div className={styles.actions}>
                <Link href={`/projects/${chase.slug}`} className={styles.button}>
                  How I built it
                </Link>
                <a href={chase.githubLink} className={styles.link}>
                  Source code
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <aside className={styles.next}>
        <h2>That&apos;s the first two stops</h2>
        <p>
          This page is a test of the new design. Next come Scientific Calculator, PrepTime, Budget Wizer, about and
          contact.
        </p>
      </aside>
    </Film>
  );
}
