import { Vector3 } from 'three';

/** One camera pose. `at` and `look` are metres from the car: x right, y up, z behind. */
export type Pose = {
  t: number;
  at: [number, number, number];
  look: [number, number, number];
  fov: number;
  /** Moves the picture sideways and up, as a share of the screen, to leave room for text. */
  shift: [number, number];
};

const values = (p: Pose) => [...p.at, ...p.look, p.fov, ...p.shift];

/** Smooth curve through every pose (cubic Hermite with uneven spacing), so nothing stops at a key. */
export function samplePose(path: Pose[], t: number, at: Vector3, look: Vector3) {
  const n = path.length;
  const x = Math.min(path[n - 1].t, Math.max(path[0].t, t));
  let i = 0;
  while (i < n - 2 && x > path[i + 1].t) i++;
  const a = path[i];
  const b = path[i + 1];
  const va = values(a);
  const vb = values(b);
  const vp = values(path[Math.max(0, i - 1)]);
  const vn = values(path[Math.min(n - 1, i + 2)]);
  const h = b.t - a.t;
  const u = (x - a.t) / h;
  const u2 = u * u;
  const u3 = u2 * u;
  const out = va.map((p0, k) => {
    const p1 = vb[k];
    // Rest at the first and last pose.
    const m0 = i === 0 ? 0 : ((p1 - vp[k]) / (b.t - path[i - 1].t)) * h;
    const m1 = i === n - 2 ? 0 : ((vn[k] - p0) / (path[i + 2].t - a.t)) * h;
    return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * m1;
  });
  at.set(out[0], out[1], out[2]);
  look.set(out[3], out[4], out[5]);
  return { fov: out[6], shiftX: out[7], shiftY: out[8] };
}

export const WIDE: Pose[] = [
  { t: 0, at: [-2.7, 1.95, 8.8], look: [-3.7, 2.7, -14], fov: 49, shift: [0.03, -0.075] },
  { t: 0.22, at: [-1.4, 1.5, 8.4], look: [-0.6, 2.2, -14], fov: 50, shift: [0, 0] },
  { t: 0.42, at: [0, 1.75, 7.2], look: [0, 1.5, -14], fov: 58, shift: [0, 0] },
  { t: 0.6, at: [0.6, 1.7, 6.4], look: [0, 1.4, -14], fov: 62, shift: [0, 0] },
  { t: 0.72, at: [5, 2.2, 3.6], look: [-0.6, 0.9, -3.6], fov: 60, shift: [0, 0] },
  { t: 0.83, at: [6.8, 2.3, -2.6], look: [-0.8, 0.8, -0.2], fov: 56, shift: [0, 0] },
  { t: 1, at: [3.9, 1.15, -8.4], look: [-0.9, 1.7, 6], fov: 46, shift: [0.13, 0] },
];

export const TALL: Pose[] = [
  { t: 0, at: [-1.7, 2.3, 10.5], look: [-0.9, 4.1, -14], fov: 71, shift: [0, 0.075] },
  { t: 0.22, at: [-1.2, 1.7, 10], look: [-0.4, 3, -14], fov: 60, shift: [0, 0.04] },
  { t: 0.42, at: [0, 1.75, 8.4], look: [0, 1.6, -14], fov: 66, shift: [0, 0] },
  { t: 0.6, at: [0.5, 1.8, 7.4], look: [0, 1.4, -14], fov: 68, shift: [0, 0] },
  { t: 0.72, at: [4.8, 2.6, 4.6], look: [-0.3, 0.9, -2.6], fov: 70, shift: [0, 0.02] },
  { t: 0.83, at: [6.8, 2.8, -3.4], look: [-0.6, 0.8, 0], fov: 68, shift: [0, 0.06] },
  { t: 1, at: [3.4, 1.7, -11], look: [-2, 2.2, 8], fov: 58, shift: [0, 0.14] },
];
