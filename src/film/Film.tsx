'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Film as Engine, Quality } from './engine';
import type { Graph } from './expression';
import type { Sound } from './sound';
import styles from './Film.module.css';

/** Share of the screen height you can scroll at a stop before the camera sets off. */
const HOLD = 0.3;

/** Stretches of the film that are bright enough for dark text: at the top, where the menu is, and at the bottom, where the buttons are. */
const BRIGHT_TOP = [[0, 0.5], [1.62, 3.44]];
const BRIGHT_BOTTOM = [[1.62, 3.44]];
/** Where the blue table of the calculator gives way to the warm one of the week. */
const WARM = 2.47;

const near = (t: number, stop: number) => {
  const d = Math.min(1, Math.max(0, (Math.abs(t - stop) - 0.035) / 0.09));
  return 1 - d * d * (3 - 2 * d);
};

type Controls = {
  /** Draws a function next to the calculator. False when it has no value on that paper. */
  plot(graph: Graph): boolean;
  /** Fills the three weeks after this one, or empties them again. */
  plan(on: boolean): void;
};
const FilmContext = createContext<Controls>({ plot: () => true, plan: () => {} });
export const useFilm = () => useContext(FilmContext);

/**
 * Runs the 3D film behind the page. Sections marked `data-stop="2"` are where it rests at film
 * position 2; scrolling between two of them moves the camera from one to the next. Sections
 * marked `data-cover` hide the film, which cuts to the next stop behind them. The header takes
 * the background of any `data-tone` section it is on top of. Add `?quality=high`, `middle` or `low`
 * to the address to choose how much the graphics chip has to do, or `?webgl` to do without WebGPU.
 */
export default function Film({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const waiting = useRef<Graph | null>(null);
  const planned = useRef(false);
  const [ready, setReady] = useState(false);
  const [flat, setFlat] = useState(false);
  const [paused, setPaused] = useState(false);
  const [moves, setMoves] = useState(false);
  const sound = useRef<Sound | null>(null);
  const [loud, setLoud] = useState(false);

  useEffect(() => {
    const host = root.current!;
    const stops = [...host.querySelectorAll<HTMLElement>('[data-stop]')];
    const covers = [...host.querySelectorAll<HTMLElement>('[data-cover]')];
    const header = host.querySelector<HTMLElement>('header')!;
    const tones = [...host.querySelectorAll<HTMLElement>('[data-tone]')].map((element) => {
      const [r, g, b] = getComputedStyle(element).backgroundColor.match(/\d+/g)!.map(Number);
      // Not quite opaque: Chrome cuts a strip off the canvas under a fully opaque fixed header.
      return { element, color: `rgb(${r} ${g} ${b} / 0.99)`, dark: r * 0.3 + g * 0.6 + b * 0.1 < 128 };
    });
    const value = (s: HTMLElement) => Number(s.dataset.stop);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let film: Engine | null = null;
    let gone = false;
    let held = 0;

    const position = () => {
      const y = window.scrollY;
      const h = window.innerHeight;
      let i = 0;
      while (i < stops.length - 1 && y >= stops[i + 1].offsetTop) i++;
      const from = value(stops[i]);
      if (i === stops.length - 1) return from;
      const to = value(stops[i + 1]);
      const cover = covers.find((c) => c.offsetTop > stops[i].offsetTop && c.offsetTop < stops[i + 1].offsetTop);
      if (cover) return y >= cover.offsetTop ? to : from;
      const start = stops[i].offsetTop + h * HOLD;
      const share = Math.min(1, Math.max(0, (y - start) / (stops[i + 1].offsetTop - start)));
      return from + (to - from) * (reduce.matches ? Math.round(share) : share);
    };

    /** `seen` is the moment on screen, which waits at the edge of a scene while the next one is loading. */
    let seen = 0;
    const words = (t: number) => {
      let still = 0;
      // After a jump, the picture of the stop stands in until its scene has loaded.
      const late = Math.abs(t - seen) > 0.3;
      for (const s of stops) {
        still = Math.max(still, near(t, value(s)));
        s.toggleAttribute('data-late', late && near(t, value(s)) > 0);
        // Words leave with the camera, or before they would scroll up into the header.
        const leaving = s.firstElementChild!.getBoundingClientRect().top < 0;
        const top = s.querySelector('h1, h2')!.getBoundingClientRect().top;
        const clear = leaving ? Math.min(1, Math.max(0, (top - 60) / 50)) : 1;
        s.style.setProperty('--show', (near(t, value(s)) * clear).toFixed(3));
      }
      // The header is see-through over a scene and solid over a page, so text never runs into it.
      const scene = Math.round(t);
      const over = (x: number, y: number) => (s: HTMLElement) => {
        const r = s.getBoundingClientRect();
        return x >= r.left && x < r.right && y >= r.top && y < r.bottom;
      };
      const tone = tones.find(({ element }) => over(80, 52)(element) || over(window.innerWidth - 80, 52)(element));
      header.style.backgroundColor = tone?.color ?? '';
      const at = late && still > 0 ? t : seen;
      const within = (stretches: number[][]) => stretches.some(([from, to]) => at >= from && at < to);
      host.dataset.header = (tone?.dark ?? !within(BRIGHT_TOP)) ? 'light' : 'dark';
      if (within(BRIGHT_BOTTOM)) host.dataset.bright = at < WARM ? 'blue' : 'warm';
      else delete host.dataset.bright;
      host.style.setProperty('--between', (tone ? 0 : 1 - still).toFixed(3));
      host.dataset.scene = String(scene);
      // On phones the buttons are at the top, elsewhere at the bottom.
      const low = window.innerWidth > 640 ? window.innerHeight - 24 : 82;
      host.toggleAttribute('data-covered', covers.some(over(window.innerWidth - 40, low)));
    };

    const onScroll = () => {
      if (!film) return;
      film.seek(position());
      const y = window.scrollY;
      const hidden = covers.some((c) => y >= c.offsetTop && y + window.innerHeight <= c.offsetTop + c.offsetHeight);
      film.play(!hidden && !document.hidden);
      sound.current?.hush(hidden || document.hidden);
      words(film.t);
    };

    const start = async () => {
      try {
        const { createFilm } = await import('./engine');
        if (gone) return;
        const query = new URLSearchParams(window.location.search);
        const made = await createFilm(canvas.current!, {
          still: reduce.matches,
          at: position(),
          reach: [value(stops[0]), value(stops[stops.length - 1])],
          quality: (query.get('quality') as Quality) || undefined,
          webgl: query.has('webgl'),
          onFrame: (t, shown) => {
            seen = shown;
            words(t);
            if (film) sound.current?.follow(film);
          },
        });
        if (gone) return made.dispose();
        film = made;
      } catch {
        return setFlat(true); // No 3D here: the still pictures stay.
      }
      engine.current = film;
      if (waiting.current) film.plot(waiting.current);
      if (planned.current) film.plan(true);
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
      const typing = (e.target as HTMLElement).closest?.('input, textarea');
      if (e.type === 'keydown' && !typing) held = dir;
      else if (held === dir) held = 0;
      film?.steer(held);
    };
    // Tabbing to a link that has faded out brings its stop back.
    const onFocus = (e: FocusEvent) => {
      const stop = (e.target as HTMLElement).closest<HTMLElement>('[data-stop]');
      if (!stop || !film || covers.length === 0) return;
      if (near(film.t, value(stop)) < 0.9) window.scrollTo(0, stop.offsetTop);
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
      sound.current?.stop();
      sound.current = null;
    };
  }, []);

  const controls = useMemo<Controls>(
    () => ({
      plot(graph) {
        if (engine.current) return engine.current.plot(graph);
        waiting.current = graph;
        return true;
      },
      plan(on) {
        planned.current = on;
        engine.current?.plan(on);
      },
    }),
    [],
  );

  const listen = async () => {
    const on = !loud;
    setLoud(on);
    // The sound is made in the browser, so there is nothing to load until someone asks for it.
    if (on && !sound.current) sound.current = (await import('./sound')).createSound();
    sound.current?.play(on);
    if (on && engine.current) sound.current?.follow(engine.current);
  };

  return (
    <FilmContext.Provider value={controls}>
      <div ref={root} className={`${styles.film} ${ready ? styles.ready : ''} ${flat ? styles.flat : ''}`}>
        <noscript>
          <style>{`.${styles.stop} { height: 100vh !important } .${styles.live} { display: none }`}</style>
        </noscript>
        <canvas ref={canvas} className={styles.canvas} aria-hidden="true" />
        {moves && <div className={styles.hush} aria-hidden="true" />}
        {children}
        {moves && (
          <div className={styles.controls}>
            <button type="button" className={styles.control} onClick={() => void listen()}>
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="currentColor">
                <path d="M1 5.5h3L8 2v12l-4-3.5H1z" />
                {loud ? (
                  <path d="M10 5.2a4 4 0 0 1 0 5.6M12 3a7 7 0 0 1 0 10" fill="none" stroke="currentColor" strokeWidth="1.6" />
                ) : (
                  <path d="m10.5 6 4 4m0-4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" />
                )}
              </svg>
              <span className={styles.controlLabel}>{loud ? 'Turn sound off' : 'Turn sound on'}</span>
            </button>
            <button
              type="button"
              className={styles.control}
              onClick={() => {
                engine.current?.hush(!paused);
                setPaused(!paused);
              }}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="currentColor">
                {paused ? <path d="M3 1.5v13l11-6.5z" /> : <path d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z" />}
              </svg>
              <span className={styles.controlLabel}>{paused ? 'Play motion' : 'Pause motion'}</span>
            </button>
          </div>
        )}
      </div>
    </FilmContext.Provider>
  );
}
