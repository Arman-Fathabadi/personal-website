import { Vector3 } from 'three';

/** Where the car is along the road at each moment of the film. */
const DRIVE: [t: number, z: number][] = [
  [0, 0], [0.12, -6], [0.45, -56], [0.6, -92], [1, -185], [1.2, -230], [1.46, -280], [1.56, -284], [3.42, -940], [3.75, -1050], [4, -1085], [4.5, -1235],
];
export function along(t: number) {
  let i = 0;
  while (i < DRIVE.length - 2 && t > DRIVE[i + 1][0]) i++;
  const [t0, z0] = DRIVE[i];
  const [t1, z1] = DRIVE[i + 1];
  return z0 + (z1 - z0) * Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
}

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

/** The camera of the scenes with the car. The others bring their own path. */
export function samplePose(tall: boolean, t: number, at: Vector3, look: Vector3) {
  if (t > 4) {
    // The car drives on without the camera, which climbs the coins instead.
    const pose = samplePath(tall ? CLIMB_TALL : CLIMB_WIDE, t, at, look);
    at.z -= along(t);
    look.z -= along(t);
    return pose;
  }
  return samplePath(t < 2 ? (tall ? OPENING_TALL : OPENING_WIDE) : tall ? DUNES_TALL : DUNES_WIDE, t, at, look);
}

/** Smooth curve through rows of numbers (cubic Hermite with uneven spacing), so nothing stops at a key. */
export function flow(times: number[], rows: number[][], t: number): number[] {
  const n = rows.length;
  if (n === 1) return rows[0];
  const x = Math.min(times[n - 1], Math.max(times[0], t));
  let i = 0;
  while (i < n - 2 && x > times[i + 1]) i++;
  const va = rows[i];
  const vb = rows[i + 1];
  const vp = rows[Math.max(0, i - 1)];
  const vn = rows[Math.min(n - 1, i + 2)];
  const h = times[i + 1] - times[i];
  const u = (x - times[i]) / h;
  const u2 = u * u;
  const u3 = u2 * u;
  return va.map((p0, k) => {
    const p1 = vb[k];
    // Rest at the first and last row.
    const m0 = i === 0 ? 0 : ((p1 - vp[k]) / (times[i + 1] - times[i - 1])) * h;
    const m1 = i === n - 2 ? 0 : ((vn[k] - p0) / (times[i + 2] - times[i])) * h;
    return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * m1;
  });
}

/** The camera's way through a list of poses. */
export function samplePath(path: Pose[], t: number, at: Vector3, look: Vector3) {
  const out = flow(path.map((p) => p.t), path.map(values), t);
  at.set(out[0], out[1], out[2]);
  look.set(out[3], out[4], out[5]);
  return { fov: out[6], shiftX: out[7], shiftY: out[8] };
}

const OPENING_WIDE: Pose[] = [
  { t: 0, at: [-2.7, 1.95, 8.8], look: [-3.7, 2.7, -14], fov: 49, shift: [0.03, -0.075] },
  { t: 0.22, at: [-1.4, 1.5, 8.4], look: [-0.6, 2.2, -14], fov: 50, shift: [0, 0] },
  { t: 0.42, at: [0, 1.75, 7.2], look: [0, 1.5, -14], fov: 58, shift: [0, 0] },
  { t: 0.6, at: [0.6, 1.7, 6.4], look: [0, 1.4, -14], fov: 62, shift: [0, 0] },
  { t: 0.72, at: [5, 2.2, 3.6], look: [-0.6, 0.9, -3.6], fov: 60, shift: [0, 0] },
  { t: 0.83, at: [6.8, 2.3, -2.6], look: [-0.8, 0.8, -0.2], fov: 56, shift: [0, 0] },
  { t: 1, at: [3.9, 1.15, -8.4], look: [-0.9, 1.7, 6], fov: 46, shift: [0.13, 0] },
  { t: 1.22, at: [5.6, 1.7, -4.5], look: [-1, 1.3, 1], fov: 52, shift: [0.04, 0] },
  { t: 1.42, at: [6.2, 2.2, 4], look: [-0.8, 1.3, -5], fov: 58, shift: [0, 0] },
  { t: 1.56, at: [7.4, 3.05, -1.5], look: [0, 0.86, -1.5], fov: 52, shift: [0, 0] },
];
const DUNES_WIDE: Pose[] = [
  { t: 3.42, at: [3.2, 2.2, 12], look: [1.6, 5.2, -18], fov: 58, shift: [0, 0] },
  { t: 3.5, at: [2, 2.2, 12], look: [2, 6, -18], fov: 60, shift: [0, 0] },
  { t: 3.75, at: [-5, 1.7, 11.5], look: [6, 9, -18], fov: 62, shift: [0.02, 0] },
  { t: 4, at: [-6.4, 1.3, 9.5], look: [9, 11.5, -18], fov: 62, shift: [0.05, -0.04] },
];
/** Up the tallest stack, in metres along the whole road: the camera has let go of the car. */
const CLIMB_WIDE: Pose[] = [
  { t: 4, at: [-6.4, 1.3, -1075.5], look: [9, 11.5, -1103], fov: 62, shift: [0.05, -0.04] },
  { t: 4.13, at: [-1.5, 9, -1081], look: [12.5, 14, -1101], fov: 60, shift: [0.03, -0.02] },
  { t: 4.23, at: [4, 21, -1086], look: [13.6, 28.6, -1100], fov: 58, shift: [0, 0] },
  { t: 4.32, at: [5.2, 26.5, -1088], look: [13.2, 34.6, -1099.5], fov: 55, shift: [0, 0] },
  { t: 4.5, at: [5.6, 29, -1089], look: [12.5, 37.5, -1099], fov: 50, shift: [0, 0] },
];

const OPENING_TALL: Pose[] = [
  { t: 0, at: [-1.7, 2.3, 10.5], look: [-0.9, 4.1, -14], fov: 71, shift: [0, 0.075] },
  { t: 0.22, at: [-1.2, 1.7, 10], look: [-0.4, 3, -14], fov: 60, shift: [0, 0.04] },
  { t: 0.42, at: [0, 1.75, 8.4], look: [0, 1.6, -14], fov: 66, shift: [0, 0] },
  { t: 0.6, at: [0.5, 1.8, 7.4], look: [0, 1.4, -14], fov: 68, shift: [0, 0] },
  { t: 0.72, at: [4.8, 2.6, 4.6], look: [-0.3, 0.9, -2.6], fov: 70, shift: [0, 0.02] },
  { t: 0.83, at: [6.8, 2.8, -3.4], look: [-0.6, 0.8, 0], fov: 68, shift: [0, 0.06] },
  { t: 1, at: [3.4, 1.7, -11], look: [-2, 2.2, 8], fov: 58, shift: [0, 0.14] },
  { t: 1.22, at: [6, 2.2, -6], look: [-1, 1.4, 1], fov: 64, shift: [0, 0.06] },
  { t: 1.42, at: [6.4, 2.6, 5], look: [-0.8, 1.3, -5], fov: 66, shift: [0, 0] },
  { t: 1.56, at: [7.4, 3.05, -1.5], look: [0, 0.86, -1.5], fov: 64, shift: [0, 0] },
];
const DUNES_TALL: Pose[] = [
  { t: 3.42, at: [3.2, 2.2, 12], look: [1.6, 5.2, -18], fov: 58, shift: [0, 0] },
  { t: 3.5, at: [1, 2.6, 13], look: [2, 7, -18], fov: 68, shift: [0, 0] },
  { t: 3.75, at: [-4, 2, 15], look: [6, 9, -18], fov: 68, shift: [0, 0.05] },
  { t: 4, at: [-7, 2.2, 21], look: [6.5, 9.5, -20], fov: 62, shift: [0, 0.12] },
];
const CLIMB_TALL: Pose[] = [
  { t: 4, at: [-7, 2.2, -1064], look: [6.5, 9.5, -1105], fov: 62, shift: [0, 0.12] },
  { t: 4.13, at: [-2, 9.5, -1074], look: [11, 14, -1101], fov: 60, shift: [0, 0.06] },
  { t: 4.23, at: [3.4, 21, -1084], look: [13.6, 28.6, -1100], fov: 60, shift: [0, 0] },
  { t: 4.32, at: [5, 26.5, -1087], look: [13.2, 34.6, -1099.5], fov: 58, shift: [0, 0] },
  { t: 4.5, at: [5.6, 29, -1089], look: [12.5, 37.5, -1099], fov: 50, shift: [0, 0] },
];
