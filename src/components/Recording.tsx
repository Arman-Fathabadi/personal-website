'use client';

import { useEffect, useRef, useState } from 'react';
import type { Shot } from '@/data/projects';
import styles from './Shots.module.css';

/** A silent recording of an app. It plays while it can be seen, except for people who asked for less motion or less data. */
export default function Recording({ video, src, width, height, alt }: Shot) {
  const film = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [running, setRunning] = useState(false);
  /** What the visitor chose with the button wins over what the page would do. */
  const chosen = useRef<boolean | null>(null);

  useEffect(() => {
    const el = film.current;
    if (!el) return;
    setReady(true);
    const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches || !!connection?.saveData;
    const seen = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) el.pause();
        else if (chosen.current ?? !calm) el.play().catch(() => {});
      },
      { threshold: 0.5 }
    );
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  const turn = () => {
    const el = film.current;
    if (!el) return;
    chosen.current = el.paused;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  };

  return (
    <>
      <video
        ref={film}
        src={video}
        poster={src}
        width={width}
        height={height}
        aria-label={alt}
        controls={!ready}
        muted
        loop
        playsInline
        preload="none"
        onPlay={() => setRunning(true)}
        onPause={() => setRunning(false)}
      />
      {ready && (
        <button type="button" className={styles.turn} onClick={turn}>
          {running ? 'Pause' : 'Play'}
          <span className="sr-only"> the recording</span>
        </button>
      )}
    </>
  );
}
