import Link from 'next/link';
import { site } from '@/data/site';
import styles from '@/film/Film.module.css';

/**
 * `home` is where the sections live: empty on the home page itself. `light` is the text colour
 * until the 3D runs, for pages that open on a dark scene.
 */
export default function Header({ home = '/', light }: { home?: string; light?: boolean }) {
  return (
    <header className={`${styles.top} ${light ? styles.light : ''} ${home === '' ? styles.first : ''}`}>
      <Link href="/" className={styles.name}>
        Arman Fathabadi
      </Link>
      <nav aria-label="Main">
        <a href={`${home}#work`}>Work</a>
        <a href={`${home}#about`}>About</a>
        <a href={`${home}#contact`}>Contact</a>
        <Link href="/at-a-glance/" className={styles.wide}>
          At a glance
        </Link>
        {site.resumeUrl && <a href={site.resumeUrl}>Resume</a>}
      </nav>
    </header>
  );
}
