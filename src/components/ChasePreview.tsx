'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import film from '@/film/Film.module.css';
import type { Chase, Quality } from '@/film/real/engine';
import styles from './ChasePreview.module.css';

/** The camera rests on the first shot, then travels past the car to this film position. */
const END = 1.42;
const CHOICES: [value: Quality | '', label: string][] = [['', 'Automatic'], ['high', 'High'], ['middle', 'Medium'], ['low', 'Light']];
const NAMES: Record<Quality, string> = { high: 'high', middle: 'medium', low: 'light' };

/** Test page for the realistic version of the chase. It is not linked from the site. */
export default function ChasePreview({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const engine = useRef<Chase | null>(null);
  const [quality, setQuality] = useState<Quality | ''>('');
  const [state, setState] = useState<'waiting' | 'ready' | 'failed'>('waiting');
  const [paused, setPaused] = useState(false);
  const [moves, setMoves] = useState(false);
  const [report, setReport] = useState('');

  useEffect(() => {
    const host = root.current!;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // A canvas can't change its graphics engine, so every quality gets a new one.
    const canvas = document.createElement('canvas');
    canvas.className = film.canvas;
    canvas.setAttribute('aria-hidden', 'true');
    holder.current!.append(canvas);
    let chase: Chase | null = null;
    let gone = false;
    let held = 0;

    const onScroll = () => {
      const share = Math.min(1, Math.max(0, window.scrollY / (host.offsetHeight - window.innerHeight)));
      const t = 1 + (END - 1) * Math.min(1, Math.max(0, (share - 0.08) / 0.92));
      chase?.seek(reduce ? (share > 0.5 ? END : 1) : t);
      chase?.play(!document.hidden);
      host.style.setProperty('--show', String(Math.min(1, Math.max(0, 1 - (share - 0.1) / 0.2))));
    };
    const onPoint = (e: PointerEvent) => chase?.point((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const dir = e.key === 'ArrowLeft' ? -1 : 1;
      const choosing = (e.target as HTMLElement).closest?.('select');
      if (e.type === 'keydown' && !choosing) held = dir;
      else if (held === dir) held = 0;
      chase?.steer(held);
    };

    const start = async () => {
      try {
        const { createChase } = await import('@/film/real/engine');
        if (gone) return;
        const made = await createChase(canvas, {
          still: reduce,
          quality: quality || undefined,
          webgl: new URLSearchParams(window.location.search).has('webgl'),
        });
        if (gone) return made.dispose();
        chase = engine.current = made;
        setState('ready');
        setMoves(!reduce);
        onScroll();
      } catch (error) {
        console.error(error);
        if (!gone) setState('failed');
      }
    };
    void start();

    const meter = window.setInterval(() => {
      if (chase) setReport(`${NAMES[chase.quality]}, ${chase.backend}${chase.fps ? `, ${Math.round(chase.fps)} frames a second` : ''}`);
    }, 1000);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pointermove', onPoint, { passive: true });
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    document.addEventListener('visibilitychange', onScroll);
    return () => {
      gone = true;
      window.clearInterval(meter);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pointermove', onPoint);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      document.removeEventListener('visibilitychange', onScroll);
      chase?.dispose();
      engine.current = null;
      canvas.remove();
      setPaused(false);
      setState('waiting');
    };
  }, [quality]);

  return (
    <div ref={root} className={`${film.film} ${state === 'ready' ? film.ready : ''}`} data-header="light">
      <div ref={holder} />
      {children}
      <main id="main">
        <section className={`${film.stop} ${film.chase}`} aria-labelledby="chase-title">
          <div className={film.pin}>
            <picture>
              <source media="(max-aspect-ratio: 9/10)" srcSet="/film/real/still-tall.webp?v=2" />
              <img src="/film/real/still-wide.webp?v=2" alt="" className={film.still} fetchPriority="high" />
            </picture>
            <div className={`${film.words} ${styles.words}`}>
              <h1 id="chase-title" className={film.title}>
                FatalChase
              </h1>
              <p className={film.body}>
                {state === 'failed'
                  ? 'This browser can’t run the 3D version, so you see a still picture of it.'
                  : 'A test of the realistic look. Scroll to move the camera past the car.'}
              </p>
              <p className={`${film.body} ${film.quiet} ${film.steer}`}>
                <span className={film.mouse}>Move your mouse or use the left and right arrow keys to steer.</span>
                <span className={film.touch}>Slide your finger sideways to steer.</span>
              </p>
              <div className={film.actions}>
                <Link href="/#work" className={film.button}>
                  See the current version
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>
      <section className={styles.tools} aria-label="Test controls">
        <label>
          Picture quality
          <select value={quality} onChange={(e) => setQuality(e.target.value as Quality | '')}>
            {CHOICES.map(([value, label]) => (
              <option key={label} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <span>{state === 'waiting' ? 'Loading the scene' : state === 'failed' ? 'Still picture' : report}</span>
        {moves && (
          <button
            type="button"
            onClick={() => {
              engine.current?.hush(!paused);
              setPaused(!paused);
            }}
          >
            {paused ? 'Play motion' : 'Pause motion'}
          </button>
        )}
        <p className={styles.credit}>
          Silver car: changed from{' '}
          <a href="https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept">Car Concept</a> by Eric Chadwick,
          Darmstadt Graphics Group, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
        </p>
      </section>
    </div>
  );
}
