import type { Shot } from '@/data/projects';
import Recording from './Recording';
import styles from './Shots.module.css';

/** The real app, next to each other at the same height. */
export default function Shots({ shots }: { shots: Shot[] }) {
  return (
    <div className={styles.shots}>
      {shots.map((shot) => (
        <figure key={shot.src} className={shot.width < shot.height ? styles.tall : undefined} style={{ flexGrow: shot.width / shot.height }}>
          {shot.video ? (
            <Recording {...shot} />
          ) : (
            // The pictures are already as small as they get, and the site is plain files, so there is nothing for next/image to do.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shot.src} width={shot.width} height={shot.height} alt={shot.alt} loading="lazy" />
          )}
          <figcaption>{shot.caption}</figcaption>
        </figure>
      ))}
    </div>
  );
}
