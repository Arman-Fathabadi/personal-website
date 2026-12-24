import {
  ROAD_HALF,
  ROAD_THICK,
  START,
  SUN,
  VIEWS,
  type Sample,
  type Vec,
  edge,
  exitLine,
  frame,
  project,
  sampleAt,
  track,
} from './track';

// A drawing of the track, made on the server. It shows before the 3D version loads, and stays
// for anyone without JavaScript or WebGL, or who prefers reduced motion.

const EVERY = 4;
const HIGH = 0.3;

export default function TrackStill({ view: name, className }: { view: 'wide' | 'tall'; className?: string }) {
  const view = VIEWS[name];
  const box = frame(view);
  const path = (pts: Vec[], close = true) =>
    pts
      .map((p, i) => {
        const [x, y] = project(p, view);
        return `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`;
      })
      .join('') + (close ? 'Z' : '');

  const samples = track.filter((_, i) => i % EVERY === 0);
  const bridge = samples.map((s) => s.p[1] > HIGH);
  const from = bridge.findIndex((b, i) => b && !bridge[(i - 1 + samples.length) % samples.length]);
  const count = bridge.filter(Boolean).length;
  const slice = (start: number, n: number) =>
    Array.from({ length: n }, (_, i) => samples[(start + i) % samples.length]);
  const upper = slice(from, count + 1);
  // Runs a little way under the bridge at both ends so no seam shows.
  const lower = slice(from + count - 3, samples.length - count + 7);

  const ribbon = (run: Sample[], half: number, lift: number) => [
    ...run.map((s) => edge(s, half, lift)),
    ...run.map((s) => edge(s, -half, lift)).reverse(),
  ];
  const ground = ([x, y, z]: Vec): Vec => [x + (SUN[0] / -SUN[1]) * y, 0, z + (SUN[2] / -SUN[1]) * y];

  const shadow = (run: Sample[]) => path(ribbon(run, ROAD_HALF, ROAD_THICK).map(ground));

  // The top may run longer than the sides, to cover where they stop.
  const road = (run: Sample[], top = run) => (
    <>
      <path d={path(ribbon(run, ROAD_HALF, 0))} fill="#b4c1cf" />
      <path d={path(ribbon(top, ROAD_HALF, ROAD_THICK))} fill="var(--headlight)" />
      <path
        d={path(ribbon(top, 0.065, ROAD_THICK))}
        fill="var(--cobalt)"
      />
    </>
  );

  const car = sampleAt(START - 1.4);
  const block = (l0: number, l1: number, w: number, y0: number, y1: number) => {
    const at = (l: number, side: number, y: number): Vec => {
      const e = edge(car, side, ROAD_THICK + y);
      return [e[0] + car.t[0] * l, e[1], e[2] + car.t[2] * l];
    };
    const corners = [l0, l1].flatMap((l) => [-w, w].flatMap((s) => [y0, y1].map((y) => project(at(l, s, y), view))));
    return hull(corners)
      .map((p) => p.map((v) => v.toFixed(2)).join(','))
      .join(' ');
  };

  return (
    <svg
      className={className}
      viewBox={[box.x, box.y, box.w, box.h].map((v) => v.toFixed(2)).join(' ')}
      preserveAspectRatio="xMidYMin meet"
      aria-hidden="true"
    >
      <clipPath id={`road-${name}`}>
        <path d={path(ribbon(lower, ROAD_HALF, ROAD_THICK))} />
      </clipPath>
      <path d={shadow(lower)} fill="#bcc7d2" />
      <path d={shadow(upper)} fill="#bcc7d2" />
      {road(lower)}
      <path d={shadow(upper)} fill="var(--ink)" opacity={0.18} clipPath={`url(#road-${name})`} />
      {road(upper, slice(from - 3 + samples.length, count + 7))}
      <path d={path(exitLine(view), false)} fill="none" stroke="var(--cobalt)" strokeWidth={0.13} />
      <polygon points={block(-1, 1, 0.45, 0.1, 0.45)} fill="var(--brake)" />
      <polygon points={block(-0.6, 0.3, 0.36, 0.45, 0.78)} fill="var(--ink)" />
    </svg>
  );
}

function hull(points: [number, number][]) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (pts: [number, number][]) => {
    const out: [number, number][] = [];
    for (const p of pts) {
      while (out.length > 1) {
        const [a, b] = out.slice(-2);
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}
