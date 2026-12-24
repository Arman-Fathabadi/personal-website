// The shape of the track, as plain maths with no 3D library. The server uses it to draw
// the still picture and the browser uses it to build the 3D scene, so the two line up.

export type Vec = readonly [x: number, y: number, z: number];

export interface Sample {
  p: Vec;
  /** Unit direction of travel. */
  t: Vec;
  /** Unit vector to the right of travel, always level. */
  n: Vec;
  /** Signed curvature. Positive bends to the right. */
  k: number;
}

export const ROAD_HALF = 0.95;
export const ROAD_THICK = 0.16;
/** Direction sunlight travels. */
export const SUN: Vec = [0.5, -1, 0.28];

// Control points of the circuit: a figure eight whose second pass climbs over the first.
const CONTROL: Vec[] = [
  [-6.2, 0, 4.4],
  [-2.2, 0, 2.3],
  [2.6, 0, -2.4],
  [7.2, 0, -4.7],
  [11.9, 0, -3.6],
  [13.4, 0, 0.3],
  [10.6, 0, 3.6],
  [6.6, 0.6, 3.4],
  [3.2, 1.7, 1.9],
  [-0.6, 2.4, -0.9],
  [-4.4, 1.6, -3.8],
  [-9.2, 0.3, -4.9],
  [-13, 0, -2.9],
  [-12.7, 0, 0.6],
  [-13, 0, 3.4],
  [-10.6, 0, 5.3],
];

const add = (a: Vec, b: Vec, s = 1): Vec => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec): Vec => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

function spline(u: number): Vec {
  const n = CONTROL.length;
  const i = Math.floor(u);
  const f = u - i;
  const [a, b, c, d] = [-1, 0, 1, 2].map((o) => CONTROL[(i + o + n) % n]);
  const axis = (k: 0 | 1 | 2) =>
    0.5 *
    (2 * b[k] +
      (c[k] - a[k]) * f +
      (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f +
      (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f);
  return [axis(0), Math.max(0, axis(1)), axis(2)];
}

function build(count: number) {
  const fine = Array.from({ length: 4000 }, (_, i) => spline((i / 4000) * CONTROL.length));
  const along = [0];
  for (let i = 1; i <= fine.length; i++) {
    along.push(along[i - 1] + Math.hypot(...add(fine[i % fine.length], fine[i - 1], -1)));
  }
  const length = along[fine.length];

  const points: Vec[] = [];
  for (let i = 0, j = 0; i < count; i++) {
    const target = (i / count) * length;
    while (along[j + 1] < target) j++;
    const f = (target - along[j]) / (along[j + 1] - along[j]);
    const a = fine[j];
    points.push(add(a, add(fine[(j + 1) % fine.length], a, -1), f));
  }

  const at = (i: number) => points[(i + count) % count];
  const tangents = points.map((_, i) => unit(add(at(i + 1), at(i - 1), -1)));
  const step = length / count;
  const bend = tangents.map((_, i) => {
    const a = tangents[(i - 3 + count) % count];
    const b = tangents[(i + 3) % count];
    return (a[0] * b[2] - a[2] * b[0]) / (6 * step);
  });

  const samples: Sample[] = points.map((p, i) => ({
    p,
    t: tangents[i],
    n: unit([-tangents[i][2], 0, tangents[i][0]]),
    k: bend[i],
  }));
  return { samples, length };
}

export const SAMPLE_COUNT = 720;
export const { samples: track, length: trackLength } = build(SAMPLE_COUNT);

/** Position on the circuit, blended between samples. `s` is distance and may wrap. */
export function sampleAt(s: number): Sample {
  const u = ((((s / trackLength) % 1) + 1) % 1) * SAMPLE_COUNT;
  const i = Math.floor(u) % SAMPLE_COUNT;
  const f = u - Math.floor(u);
  const a = track[i];
  const b = track[(i + 1) % SAMPLE_COUNT];
  const mix = (x: Vec, y: Vec) => add(x, add(y, x, -1), f);
  return { p: mix(a.p, b.p), t: unit(mix(a.t, b.t)), n: unit(mix(a.n, b.n)), k: a.k + (b.k - a.k) * f };
}

/** Where a lap starts and ends. */
export const START = trackLength * 0.075;

export const edge = (s: Sample, side: number, lift = 0): Vec => add(add(s.p, s.n, side), [0, 1, 0], lift);

export interface View {
  azimuth: number;
  elevation: number;
}

// Wide screens look along the short side of the circuit. Tall ones turn it end-on so it stays large.
export const VIEWS: Record<'wide' | 'tall', View> = {
  wide: { azimuth: -0.16, elevation: 0.62 },
  tall: { azimuth: -1.12, elevation: 0.8 },
};

export function axes({ azimuth: a, elevation: e }: View) {
  const right: Vec = [Math.cos(a), 0, -Math.sin(a)];
  const away: Vec = [-Math.sin(a), 0, -Math.cos(a)];
  const up: Vec = [away[0] * Math.sin(e), Math.cos(e), away[2] * Math.sin(e)];
  return { right, away, up };
}

/** Parallel projection onto the picture, with y pointing down as in SVG. */
export function project(p: Vec, view: View): [number, number] {
  const { right, up } = axes(view);
  return [dot(p, right), -dot(p, up)];
}

export function frame(view: View) {
  const pts = track.flatMap((s) => [
    project(edge(s, ROAD_HALF, ROAD_THICK), view),
    project(edge(s, -ROAD_HALF), view),
  ]);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const pad = 0.7;
  const x = Math.min(...xs) - pad;
  const y = Math.min(...ys) - pad;
  return { x, y, w: Math.max(...xs) + pad - x, h: Math.max(...ys) + pad - y };
}

/** The line leaving the circuit and heading down the page. */
export function exitLine(view: View): Vec[] {
  // The line carries straight on where the road is already heading down the page.
  const { right, away } = axes(view);
  const start = track
    .filter((s) => dot(s.p, right) > 2)
    .reduce((best, s) => (dot(s.t, away) < dot(best.t, away) ? s : best));
  const top = ROAD_THICK + 0.012;
  const out: Vec[] = [];
  let onRoad = true;
  for (let d = 0; d < 60; d += d < 8 ? 0.1 : 4) {
    const flat = add(start.p, away, -d);
    const under = track.filter((s) => Math.hypot(s.p[0] - flat[0], s.p[2] - flat[2]) < ROAD_HALF);
    const road = under.length ? Math.max(...under.map((s) => s.p[1])) + top : null;
    if (onRoad && road === null) {
      // Down the side of the road.
      onRoad = false;
      out.push([flat[0], out[out.length - 1][1], flat[2]]);
    }
    out.push([flat[0], onRoad ? road! : 0.012, flat[2]]);
  }
  return out;
}
