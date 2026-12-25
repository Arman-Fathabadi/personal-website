import styles from '@/film/Film.module.css';

/** What a scene looks like before 3D loads, or where it can't run. */
export default function Still({ stop, eager, real, className = styles.still }: { stop: number; eager?: boolean; real?: boolean; className?: string }) {
  const at = (shape: string) => (real ? `/film/real/still-${stop}-${shape}.webp?v=1` : `/film/${stop}-${shape}.webp`);
  return (
    <picture>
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
