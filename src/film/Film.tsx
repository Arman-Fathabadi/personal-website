'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Film as Engine, Quality, Room } from './engine';
import type { Graph } from './expression';
import type { Sound } from './sound';
import styles from './Film.module.css';

/** Share of the screen height you can scroll at a stop before the camera sets off. */
const HOLD = 0.3;

/** Stretches of the film that are bright enough for dark text: at the top, where the menu is, and at the bottom, where the buttons are. */
const BRIGHT_TOP = [[0, 0.5], [1.6, 3.44], [4.43, 5.28]];
const BRIGHT_BOTTOM = [[1.6, 3.44], [4.405, 4.84], [5.16, 5.28]];
/** Where the blue table of the calculator gives way to the warm one of the week. */
const WARM = 2.47;
/** From here on the coin, and then the sun, turns everything gold. */
const GOLD = 4;
/** The last scene. */
const END = 7;

/** After this many milliseconds without scrolling, pointing or typing, the film draws half as often. */
const QUIET = 20_000;
const SIGNS = ['scroll', 'pointermove', 'pointerdown', 'keydown'] as const;

/** How often the film starts again after the browser took its graphics away. After that the still pictures stay. */
const RESTARTS = 2;

/** Height of the menu, in pixels: the picture keeps clear of it on phones. */
const MENU = 60;

/**
 * What the words of each stop leave free on phones and upright tablets: everything between the menu and the words, or beside
 * them when the phone is on its side. Everywhere else the scenes are composed around the words already.
 */
function measure(stops: HTMLElement[], canvas: HTMLCanvasElement) {
  const [w, h] = [canvas.clientWidth || 1, canvas.clientHeight || 1];
  const rooms: (Room | undefined)[] = [];
  const upright = w < h * 0.9;
  if (!upright && h > 480) return rooms;
  // Beside the words, the picture has to end where the browser's bar may begin.
  let low = 1;
  // All but the photo, which has to reach the lower edge.
  const about = stops.find((s) => s.dataset.stop === '5');
  for (const s of stops) {
    const words = s.querySelector<HTMLElement>('[data-words]');
    if (!words) continue;
    const [box, frame] = [words, words.parentElement!].map((e) => e.getBoundingClientRect());
    low = Math.min(low, (box.bottom - frame.top) / h);
    rooms[Number(s.dataset.stop)] = upright
      ? { left: 0.03, right: 0.97, top: MENU / h, bottom: (box.top - frame.top - 34) / h }
      : { left: (box.right - frame.left + 8) / w, right: 0.98, top: MENU / h, bottom: s === about ? 1 : low };
  }
  return rooms;
}

/** 1 while the film rests at a stop, 0 on the way to another. */
const near = (t: number, [from, until]: number[]) => {
  const d = Math.min(1, Math.max(0, (Math.max(from - t, t - until) - 0.035) / 0.09));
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
 * position 2; scrolling between two of them moves the camera from one to the next. With
 * `data-until="6.35"` as well, the film goes on slowly to that position while the `data-text` in the
 * section scrolls by in front of it. `data-words` marks the words that the picture makes room for on phones. Sections marked `data-cover` hide the film. The header takes
 * the background of any `data-tone` section it is on top of. Add `?quality=high`, `middle` or `low`
 * to the address to choose how much the graphics chip has to do, or `?webgl` to do without WebGPU.
 */
export default function Film({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  // What visitors chose, for a film that starts later or starts again.
  const drawn = useRef<Graph | null>(null);
  const planned = useRef(false);
  const hushed = useRef(false);
  const [ready, setReady] = useState(false);
  const [flat, setFlat] = useState(false);
  /** Counts the starts. Each one gets a new canvas, because a canvas that lost its graphics can't be used again. */
  const [take, setTake] = useState(0);
  const [paused, setPaused] = useState(false);
  const [moves, setMoves] = useState(false);
  const sound = useRef<Sound | null>(null);
  const [loud, setLoud] = useState(false);

  useEffect(() => {
    const host = root.current!;
    const stops = [...host.querySelectorAll<HTMLElement>('[data-stop]')];
    const covers = [...host.querySelectorAll<HTMLElement>('[data-cover]')];
    const texts = [...host.querySelectorAll<HTMLElement>('[data-text]')];
    const letters = [...host.querySelectorAll<HTMLElement>('[data-tone]')];
    const header = host.querySelector<HTMLElement>('header')!;
    const tones = letters.map((element) => {
      const [r, g, b] = getComputedStyle(element).backgroundColor.match(/\d+/g)!.map(Number);
      // Not quite opaque: Chrome cuts a strip off the canvas under a fully opaque fixed header.
      return { element, color: `rgb(${r} ${g} ${b} / 0.99)`, solid: `rgb(${r}, ${g}, ${b})`, dark: r * 0.3 + g * 0.6 + b * 0.1 < 128 };
    });
    const value = (s: HTMLElement) => Number(s.dataset.stop);
    const span = (s: HTMLElement) => [value(s), Number(s.dataset.until ?? s.dataset.stop)];
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let film: Engine | null = null;
    let gone = false;
    let held = 0;

    const position = () => {
      const y = window.scrollY;
      // The browser's own bars come and go while you scroll; the canvas stays as tall as the screen without them.
      const h = canvas.current!.clientHeight;
      let i = 0;
      while (i < stops.length - 1 && y >= stops[i + 1].offsetTop) i++;
      const [from, until] = span(stops[i]);
      if (i === stops.length - 1) return from;
      const to = value(stops[i + 1]);
      const top = stops[i].offsetTop;
      const text = stops[i].querySelector<HTMLElement>('[data-text]');
      const start = text ? top + text.offsetHeight - h * 0.6 : top + h * HOLD;
      if (text && y < start) return reduce.matches ? from : from + ((until - from) * (y - top)) / (start - top);
      const share = Math.min(1, Math.max(0, (y - start) / (stops[i + 1].offsetTop - start)));
      return reduce.matches ? [from, to][Math.round(share)] : until + (to - until) * share;
    };

    // On phones the browser's own bars take the colour of the picture next to them.
    const bars = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    let tint = '';
    const tintBars = (solid?: string) => {
      const key = [solid, host.dataset.header, host.dataset.bright, host.dataset.scene, host.hasAttribute('data-gold')].join();
      if (key === tint) return;
      tint = key;
      const color = solid ?? `rgb(${getComputedStyle(host).getPropertyValue('--veil').trim().split(/\s+/).join(', ')})`;
      if (bars) bars.content = color;
      document.body.style.backgroundColor = color;
    };

    /** `seen` is the moment on screen, which waits at the edge of a scene while the next one is loading. */
    let seen = 0;
    const words = (t: number) => {
      let still = 0;
      // After a jump, the picture of the stop stands in until its scene has loaded.
      const late = Math.abs(t - seen) > 0.3;
      for (const s of stops) {
        const rest = near(t, span(s));
        still = Math.max(still, rest);
        s.toggleAttribute('data-late', late && rest > 0);
        // Words leave with the camera, or before they would scroll up into the header.
        const leaving = s.firstElementChild!.getBoundingClientRect().top < 0;
        const top = s.querySelector('h1, h2')!.getBoundingClientRect().top;
        const clear = leaving ? Math.min(1, Math.max(0, (top - 60) / 50)) : 1;
        s.style.setProperty('--show', (rest * clear).toFixed(3));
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
      const colour = at < WARM ? 'blue' : at < GOLD ? 'warm' : 'gold';
      if (within(BRIGHT_BOTTOM)) host.dataset.bright = colour;
      else delete host.dataset.bright;
      host.toggleAttribute('data-gold', colour === 'gold' && within(BRIGHT_TOP));
      host.toggleAttribute('data-under', texts.some(over(80, 52)));
      // The last scene has no shade of its own at the top, because it would move up with the letter.
      const shade = scene === END ? 1 : 1 - still;
      host.style.setProperty('--between', (tone ? 0 : shade).toFixed(3));
      host.dataset.scene = String(scene);
      // The buttons are at the bottom, on phones under the menu, and on phones on their side next to it.
      const [w, h] = [window.innerWidth, window.innerHeight];
      const [x, y] = h <= 480 && w > h * 0.9 ? [w - 280, 34] : w <= 640 ? [w - 40, 82] : [w - 40, h - 24];
      host.toggleAttribute('data-covered', [...covers, ...texts, ...(y === 82 ? letters : [])].some(over(x, y)));
      tintBars(tone?.solid);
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

    // The still pictures come back at once; the film follows as soon as someone is looking.
    const onLost = () => {
      if (gone) return;
      setReady(false);
      setLoud(false);
      if (take >= RESTARTS) {
        const at = stops.findLast((s) => window.scrollY >= s.offsetTop) ?? stops[0];
        setMoves(false);
        setFlat(true);
        requestAnimationFrame(() => window.scrollTo(0, at.offsetTop));
        return;
      }
      const again = () => {
        if (document.hidden) return;
        document.removeEventListener('visibilitychange', again);
        if (!gone) setTake(take + 1);
      };
      document.addEventListener('visibilitychange', again);
      again();
    };

    let rest = 0;
    const wake = () => {
      window.clearTimeout(rest);
      film?.calm(false);
      rest = window.setTimeout(() => film?.calm(true), QUIET);
    };

    const start = async () => {
      const query = new URLSearchParams(window.location.search);
      // Visitors who ask their browser to save data get the still pictures.
      const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
      if (connection?.saveData && !query.has('quality')) return setFlat(true);
      try {
        const { createFilm } = await import('./engine');
        if (gone) return;
        const made = await createFilm(canvas.current!, {
          still: reduce.matches,
          at: position(),
          reach: [value(stops[0]), value(stops[stops.length - 1])],
          rooms: measure(stops, canvas.current!),
          quality: (query.get('quality') as Quality) || undefined,
          // Where the newer way of drawing broke down, the older one may hold.
          webgl: query.has('webgl') || take > 0,
          onLost,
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
      if (drawn.current) film.plot(drawn.current);
      if (planned.current) film.plan(true);
      if (hushed.current) film.hush(true);
      film.seek(position(), true);
      words(film.t);
      setReady(true);
      setMoves(!reduce.matches);
      onScroll();
      wake();
      room.observe(canvas.current!);
      for (const s of stops) for (const e of s.querySelectorAll('[data-words]')) room.observe(e);
    };

    // Hints and messages make the words longer, and turning the phone changes everything.
    const room = new ResizeObserver(() => film?.frame(measure(stops, canvas.current!)));

    const onPoint = (e: PointerEvent) => {
      // A finger scrolls the page everywhere but in the chase, where it steers.
      if (e.pointerType !== 'mouse' && Math.abs(position() - 1) > 0.5) return;
      film?.point((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
    };
    const onRelease = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') film?.point(0, 0);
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
      if (!stop || !film || stops.length === 1) return;
      if (near(film.t, span(stop)) >= 0.9) return;
      window.scrollTo(0, stop.offsetTop);
      // The contact form is taller than a phone's screen.
      (e.target as HTMLElement).scrollIntoView({ block: 'nearest' });
    };

    // Let the page paint its text and still picture before loading the 3D.
    const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 200));
    idle(() => void start());

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    window.addEventListener('pointermove', onPoint, { passive: true });
    window.addEventListener('pointerup', onRelease);
    window.addEventListener('pointercancel', onRelease);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    document.addEventListener('visibilitychange', onScroll);
    for (const sign of SIGNS) window.addEventListener(sign, wake, { passive: true });
    host.addEventListener('focusin', onFocus);
    return () => {
      gone = true;
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('pointermove', onPoint);
      window.removeEventListener('pointerup', onRelease);
      window.removeEventListener('pointercancel', onRelease);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      document.removeEventListener('visibilitychange', onScroll);
      for (const sign of SIGNS) window.removeEventListener(sign, wake);
      window.clearTimeout(rest);
      host.removeEventListener('focusin', onFocus);
      document.body.style.backgroundColor = '';
      room.disconnect();
      film?.dispose();
      engine.current = null;
      sound.current?.stop();
      sound.current = null;
    };
  }, [take]);

  const controls = useMemo<Controls>(
    () => ({
      plot(graph) {
        if (engine.current && !engine.current.plot(graph)) return false;
        drawn.current = graph;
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
          <style>{`.${styles.stop} { height: 100vh !important } .${styles.evening} { padding-bottom: 0 !important } .${styles.live} { display: none }`}</style>
        </noscript>
        <canvas key={take} ref={canvas} className={styles.canvas} aria-hidden="true" />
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
                hushed.current = !paused;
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
