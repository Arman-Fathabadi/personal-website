import styles from '@/film/Film.module.css';

/** What a scene looks like before 3D loads, or where it can't run. */
export default function Still({ stop, eager, className = styles.still }: { stop: number; eager?: boolean; className?: string }) {
  return (
    <picture>
      <source media="(max-aspect-ratio: 9/10)" srcSet={`/film/${stop}-tall.webp`} />
      <source media="(max-aspect-ratio: 158/100)" srcSet={`/film/${stop}-square.webp`} />
      <img
        src={`/film/${stop}-wide.webp`}
        alt=""
        className={className}
        loading={eager ? 'eager' : 'lazy'}
        fetchPriority={eager ? 'high' : 'auto'}
      />
    </picture>
  );
}
