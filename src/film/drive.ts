import type { Drive } from './shot';

/** A weight on a spring with a damper: `hz` swings a second, `calm` 1 settles without swinging. */
function spring(hz: number, calm: number) {
  const k = (2 * Math.PI * hz) ** 2;
  const c = 2 * calm * 2 * Math.PI * hz;
  let at = 0;
  let v = 0;
  return {
    get at() {
      return at;
    },
    pull(to: number, dt: number) {
      v += (k * (to - at) - c * v) * dt;
      at += v * dt;
      return at;
    },
    rest() {
      at = v = 0;
    },
  };
}
const within = (x: number, most: number) => Math.min(most, Math.max(-most, x));
/** Side force the tyres can take before they slide, in metres per second squared. */
const GRIP = 11;

/** The weight of the car: it leans out of corners, squats when it speeds up and floats over the road. */
export function buildDrive() {
  const now: Drive = { x: 0, yaw: 0, steer: 0, roll: 0, pitch: 0, heave: 0, slip: 0 };
  const roll = spring(1.5, 0.32);
  const pitch = spring(1.7, 0.35);
  const heave = spring(1.9, 0.3);
  const lag = spring(0.7, 0.9);
  let v = 0;
  let camera = 0;
  let last = 0;
  return {
    now,
    /** How far the camera has fallen behind the car, sideways and along the road. */
    get trailing() {
      return { x: camera, z: lag.at };
    },
    /** `want` is the place across the road the driver steers for. */
    step(dt: number, want: number, speed: number, time: number) {
      if (!dt) return;
      const pace = Math.min(speed / 34, 1.6);
      const push = within((speed - last) / dt, 14);
      last = speed;
      const steps = Math.max(1, Math.ceil(dt / 0.008));
      const h = dt / steps;
      let side = 0;
      for (let i = 0; i < steps; i++) {
        side = within((want - now.x) * 9 - v * 5.2, GRIP);
        v += side * h;
        now.x += v * h;
        // Joints and patches in the road, felt more the faster it goes.
        const t = time + i * h;
        const bumps = (Math.sin(t * 11.3) * Math.sin(t * 2.9) + Math.sin(t * 17.9 + 1) * 0.5) * 0.007 * pace;
        roll.pull(side * 0.0046 + Math.sin(t * 7.1) * 0.0016 * pace, h);
        pitch.pull(push * 0.0021 + Math.sin(t * 9.7) * 0.0012 * pace, h);
        heave.pull(bumps - Math.abs(side) * 0.0011, h);
        lag.pull(push * 0.045, h);
      }
      now.roll = roll.at;
      now.pitch = pitch.at;
      now.heave = heave.at;
      now.yaw += (Math.atan2(-v, Math.max(speed, 14)) * 0.95 - now.yaw) * (1 - Math.exp(-dt * 9));
      now.steer += (within(-side * 0.022 - v * 0.012, 0.35) - now.steer) * (1 - Math.exp(-dt * 14));
      now.slip = Math.max(0, (Math.abs(side) - GRIP * 0.55) / (GRIP * 0.45)) * Math.min(pace, 1);
      camera += (now.x - camera) * (1 - Math.exp(-dt * 2.6));
    },
    /** Stands still in the middle of its lane. */
    rest() {
      for (const s of [roll, pitch, heave, lag]) s.rest();
      v = camera = last = 0;
      Object.assign(now, { x: 0, yaw: 0, steer: 0, roll: 0, pitch: 0, heave: 0, slip: 0 });
    },
  };
}
