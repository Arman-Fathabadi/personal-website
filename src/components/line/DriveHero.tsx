'use client';

import { useEffect, useRef, useState } from 'react';
import type { TrackScene } from './scene';
import { buttonClass } from '@/components/ui/Button';
import styles from './DriveHero.module.css';

const BEST_KEY = 'best-lap';

interface Props {
  /** The headline. Its line breaks are part of the design, so nothing wraps on its own. */
  headline: React.ReactNode;
  /** Introduction and actions, shown between the headline and the track. */
  children: React.ReactNode;
  /** The server-drawn track, shown until the 3D one is ready. */
  still: React.ReactNode;
}

export default function DriveHero({ headline, children, still }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const scene = useRef<TrackScene | null>(null);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState('Ease off before the tight bends.');

  useEffect(() => {
    const h1 = heading.current!;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let stopped = false;
    let rest = 70;
    let widest = 70;

    // The widest setting at which every line still fits beside the page edge.
    const measure = () => {
      const keep = h1.style.fontStretch;
      h1.style.fontStretch = '';
      rest = widest = parseFloat(getComputedStyle(h1).fontStretch);
      const text = h1.firstElementChild as HTMLElement;
      const style = getComputedStyle(h1);
      const room = h1.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      let low = rest;
      let high = 150;
      for (let i = 0; i < 7; i++) {
        const mid = (low + high) / 2;
        h1.style.fontStretch = `${mid}%`;
        if (text.offsetWidth <= room) low = mid;
        else high = mid;
      }
      widest = low;
      h1.style.fontStretch = keep;
    };

    const start = async () => {
      if (motion.matches || scene.current) return;
      const [{ createTrackScene }] = await Promise.all([import('./scene'), document.fonts.ready]);
      if (stopped || scene.current || !canvas.current) return;
      measure();
      try {
        scene.current = createTrackScene(
          canvas.current,
          (ratio) => {
            h1.style.fontStretch = `${(rest + (widest - rest) * ratio).toFixed(1)}%`;
          },
          (event) => {
            if (event.type === 'off') return setMessage('Too fast for that bend.');
            const best = Math.min(event.seconds, readBest());
            saveBest(best);
            setMessage(
              best === event.seconds
                ? `${event.seconds.toFixed(1)} seconds, your best lap.`
                : `${event.seconds.toFixed(1)} seconds. Your best is ${best.toFixed(1)}.`,
            );
          },
          (exitFromRight) => controls.current?.style.setProperty('--exit', `${Math.round(exitFromRight)}px`),
        );
        setReady(true);
      } catch {
        // No WebGL: the still drawing stays.
      }
    };

    const stop = () => {
      scene.current?.dispose();
      scene.current = null;
      h1.style.fontStretch = '';
      setReady(false);
    };
    const onMotion = () => (motion.matches ? stop() : void start());
    const release = () => scene.current?.setThrottle(false);

    // Let the text paint before fetching the 3D code.
    const idle = window.setTimeout(start, 200);
    window.addEventListener('resize', measure);
    window.addEventListener('blur', release);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    motion.addEventListener('change', onMotion);
    return () => {
      stopped = true;
      window.clearTimeout(idle);
      window.removeEventListener('resize', measure);
      window.removeEventListener('blur', release);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      motion.removeEventListener('change', onMotion);
      stop();
    };
  }, []);

  const go = (on: boolean) => scene.current?.setThrottle(on);
  const isDriveKey = (key: string) => key === ' ' || key === 'Enter' || key === 'ArrowUp';

  return (
    <section className={styles.hero}>
      <h1 ref={heading} className={styles.headline}>
        <span>{headline}</span>
      </h1>
      <div className={styles.intro}>{children}</div>
      <div className={styles.stage} data-ready={ready}>
        <div className={styles.still}>{still}</div>
        <canvas ref={canvas} className={styles.canvas} aria-hidden="true" />
      </div>
      <div ref={controls} className={styles.controls} data-ready={ready}>
        <button
          type="button"
          className={`${buttonClass('secondary')} ${styles.drive}`}
          onPointerDown={(e) => e.button === 0 && go(true)}
          onKeyDown={(e) => {
            if (!isDriveKey(e.key)) return;
            e.preventDefault();
            go(true);
          }}
          onKeyUp={(e) => isDriveKey(e.key) && go(false)}
          onBlur={() => go(false)}
          onContextMenu={(e) => e.preventDefault()}
        >
          Hold to drive
        </button>
        <p role="status" className={styles.message}>
          {message}
        </p>
      </div>
    </section>
  );
}

// Storage can be blocked, in which case best laps last only for this one.
function readBest() {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || Infinity;
  } catch {
    return Infinity;
  }
}

function saveBest(seconds: number) {
  try {
    localStorage.setItem(BEST_KEY, String(seconds));
  } catch {}
}
