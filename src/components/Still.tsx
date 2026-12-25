import styles from '@/film/Film.module.css';

/** What a scene looks like before 3D loads, or where it can't run. */
export default function Still({ stop, eager, className = styles.still }: { stop: number; eager?: boolean; className?: string }) {
  const at = (shape: string) => `/film/still-${stop}-${shape}.webp?v=3`;
  return (
    <picture>
      {/* Seen upright on a tablet, the picture for phones would cut off the chin. */}
      {stop === 5 && <source media="(max-aspect-ratio: 9/10) and (min-width: 40rem)" srcSet={at('tablet')} />}
      <source media="(max-aspect-ratio: 9/10)" srcSet={at('tall')} />
      <source media="(max-aspect-ratio: 158/100)" srcSet={at('square')} />
      <img
        src={at('wide')}
        alt=""
        className={className}
        loading={eager ? 'eager' : 'lazy'}
        fetchPriority={eager ? 'high' : 'auto'}
      />
    </picture>
  );
}
