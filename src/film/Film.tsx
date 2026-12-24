'use client';

import { useEffect, useRef, useState } from 'react';
import type { Film as Engine } from './engine';
import styles from './Film.module.css';

/** Share of the screen height you can scroll at a stop before the camera sets off. */
const HOLD = 0.2;

const near = (t: number, stop: number) => {
  const d = Math.min(1, Math.max(0, (Math.abs(t - stop) - 0.035) / 0.09));
  return 1 - d * d * (3 - 2 * d);
};

/**
 * Runs the 3D film behind the page. Sections marked `data-stop` are the places it rests at;
 * scrolling between two of them moves the camera from one to the next.
 */
export default function Film({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);
  const [moves, setMoves] = useState(false);

  useEffect(() => {
    const host = root.current!;
    const stops = [...host.querySelectorAll<HTMLElement>('[data-stop]')];
    const header = host.querySelector<HTMLElement>('header')!;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let film: Engine | null = null;
    let gone = false;
    let held = 0;

    const position = () => {
      const y = window.scrollY;
      const h = window.innerHeight;
      let i = 0;
      while (i < stops.length - 1 && y >= stops[i + 1].offsetTop) i++;
      if (i === stops.length - 1) return i;
      const from = stops[i].offsetTop + h * HOLD;
      const t = Math.min(1, Math.max(0, (y - from) / (stops[i + 1].offsetTop - from)));
      return reduce.matches ? i + Math.round(t) : i + t;
    };

    const words = (t: number) => {
      stops.forEach((s, i) => s.style.setProperty('--show', near(t, i).toFixed(3)));
      const at = Math.round(t);
      const last = stops[stops.length - 1];
      const end = last.offsetTop + last.offsetHeight - window.scrollY;
      header.dataset.at = end < 60 ? 'end' : String(at);
      // The pause button would sit on the page below the film.
      host.toggleAttribute('data-leaving', end < window.innerHeight);
    };

    const onScroll = () => {
      if (!film) return;
      film.seek(position());
      const last = stops[stops.length - 1];
      const covered = window.scrollY > last.offsetTop + last.offsetHeight;
      film.play(!covered && !document.hidden);
      words(film.t);
    };

    const start = async () => {
      const { createFilm } = await import('./engine');
      if (gone) return;
      try {
        const made = createFilm(canvas.current!, { still: reduce.matches, onFrame: words });
        await made.warm();
        if (gone) return made.dispose();
        film = made;
      } catch {
        return; // No 3D here: the still pictures stay.
      }
      engine.current = film;
      film.seek(position(), true);
      words(film.t);
      setReady(true);
      setMoves(!reduce.matches);
      onScroll();
    };

    const onPoint = (e: PointerEvent) => {
      film?.point((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const dir = e.key === 'ArrowLeft' ? -1 : 1;
      if (e.type === 'keydown') held = dir;
      else if (held === dir) held = 0;
      film?.steer(held);
    };
    // Tabbing to a link that has faded out brings its stop back.
    const onFocus = (e: FocusEvent) => {
      const stop = (e.target as HTMLElement).closest<HTMLElement>('[data-stop]');
      if (!stop || !film) return;
      if (near(film.t, stops.indexOf(stop)) < 0.9) window.scrollTo(0, stop.offsetTop);
    };

    // Let the page paint its text and still picture before loading the 3D.
    const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 200));
    idle(() => void start());

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    window.addEventListener('pointermove', onPoint, { passive: true });
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    document.addEventListener('visibilitychange', onScroll);
    host.addEventListener('focusin', onFocus);
    return () => {
      gone = true;
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('pointermove', onPoint);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      document.removeEventListener('visibilitychange', onScroll);
      host.removeEventListener('focusin', onFocus);
      film?.dispose();
      engine.current = null;
    };
  }, []);

  return (
    <div ref={root} className={`${styles.film} ${ready ? styles.ready : ''}`}>
      <canvas ref={canvas} className={styles.canvas} aria-hidden="true" />
      {children}
      {moves && (
        <button
          type="button"
          className={styles.pause}
          onClick={() => {
            engine.current?.hush(!paused);
            setPaused(!paused);
          }}
        >
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="currentColor">
            {paused ? <path d="M3 1.5v13l11-6.5z" /> : <path d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z" />}
          </svg>
          <span className={styles.pauseLabel}>{paused ? 'Play motion' : 'Pause motion'}</span>
        </button>
      )}
    </div>
  );
}
