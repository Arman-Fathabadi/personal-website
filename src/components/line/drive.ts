import { START, sampleAt, trackLength } from './track';

// How the car drives. One input, like a slot car: hold to go, let go to slow down.
// Take a bend too fast and it slides, then leaves the road and is put back on the line.

const TOP_SPEED = 17;
const THRUST = 13;
const COAST = 8.5;
const GRIP = 30;
const SLIDE_AT = 0.7;
const LOSE_AT = 1.45;
const OFF_TIME = 1.15;
const RETURN_TIME = 0.45;

export interface CarPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
}

export type DriveEvent = { type: 'lap'; seconds: number } | { type: 'off' };

export class Drive {
  throttle = false;
  speed = 0;
  /** 0 when gripping, 1 when about to leave the road. */
  slide = 0;
  pose: CarPose;
  private s = START - 7;
  private lapStart = -1;
  private clock = 0;
  private yawOffset = 0;
  private drift = 0;
  private rolling = true;
  private off: null | { t: number; vx: number; vz: number; vy: number; spin: number } = null;
  private from: CarPose | null = null;

  constructor(private emit: (e: DriveEvent) => void) {
    this.pose = this.onRoad();
  }

  /** True while anything is still moving, so the scene knows when it can stop drawing. */
  get active() {
    return this.throttle || this.speed > 0.01 || this.rolling || this.off !== null || Math.abs(this.yawOffset) > 0.002;
  }

  get isOff() {
    return this.off !== null;
  }

  get speedRatio() {
    return Math.min(1, this.speed / TOP_SPEED);
  }

  step(dt: number) {
    this.clock += dt;
    if (this.off) return this.stepOff(dt);

    if (this.throttle) {
      this.rolling = false;
      if (this.lapStart < 0) this.lapStart = this.clock;
      this.speed += THRUST * (1 - this.speed / (TOP_SPEED * 1.08)) * dt;
    } else if (this.rolling) {
      // The one unprompted movement: the car rolls up to the start line and stops.
      const left = START - 1.4 - this.s;
      this.speed = Math.min(6, Math.sqrt(Math.max(0, left) * 9));
      if (left < 0.02) {
        this.rolling = false;
        this.speed = 0;
      }
    } else {
      this.speed = Math.max(0, this.speed - COAST * dt);
    }

    const before = this.s;
    this.s += this.speed * dt;
    const line = (v: number) => Math.floor((v - START) / trackLength);
    if (line(this.s) > line(before) && this.s - START > trackLength * 0.5) {
      this.emit({ type: 'lap', seconds: this.clock - this.lapStart });
      this.lapStart = this.clock;
    }

    const { k } = sampleAt(this.s);
    const load = (this.speed * this.speed * Math.abs(k)) / GRIP;
    this.slide = clamp((load - SLIDE_AT) / (LOSE_AT - SLIDE_AT));
    const ease = 1 - Math.exp(-9 * dt);
    this.yawOffset += (-Math.sign(k) * this.slide * 0.55 - this.yawOffset) * ease;
    this.drift += (-Math.sign(k) * this.slide * 0.4 - this.drift) * ease;
    this.pose = this.onRoad();
    if (load > LOSE_AT) this.leaveRoad();
  }

  private onRoad(): CarPose {
    const { p, t, n } = sampleAt(this.s);
    return {
      x: p[0] + n[0] * this.drift,
      y: p[1],
      z: p[2] + n[2] * this.drift,
      yaw: Math.atan2(t[0], t[2]) + this.yawOffset,
      pitch: -Math.asin(t[1]),
      roll: this.yawOffset * 0.22,
    };
  }

  private leaveRoad() {
    const { t, k } = sampleAt(this.s);
    this.off = {
      t: 0,
      vx: t[0] * this.speed * 0.62,
      vz: t[2] * this.speed * 0.62,
      vy: 1.6,
      spin: -Math.sign(k) * 7.5,
    };
    this.from = null;
    this.emit({ type: 'off' });
  }

  private stepOff(dt: number) {
    const off = this.off!;
    off.t += dt;
    this.speed = Math.max(0, this.speed - 20 * dt);
    this.slide = 0;
    if (off.t < OFF_TIME) {
      const drag = Math.exp(-2.6 * dt);
      off.vx *= drag;
      off.vz *= drag;
      off.spin *= drag;
      off.vy -= 16 * dt;
      const y = Math.max(-0.14, this.pose.y + off.vy * dt);
      this.pose = {
        ...this.pose,
        x: this.pose.x + off.vx * dt,
        y,
        z: this.pose.z + off.vz * dt,
        yaw: this.pose.yaw + off.spin * dt,
        pitch: this.pose.pitch * drag,
        roll: this.pose.roll * drag,
      };
      return;
    }
    // Lifted back onto the line where it came off.
    this.from ??= this.pose;
    this.speed = 0;
    this.yawOffset = 0;
    this.drift = 0;
    const f = clamp((off.t - OFF_TIME) / RETURN_TIME);
    const e = f * f * (3 - 2 * f);
    const to = this.onRoad();
    const turn = Math.atan2(Math.sin(to.yaw - this.from.yaw), Math.cos(to.yaw - this.from.yaw));
    const mix = (a: number, b: number) => a + (b - a) * e;
    this.pose = {
      x: mix(this.from.x, to.x),
      y: mix(this.from.y, to.y) + Math.sin(f * Math.PI) * 1.1,
      z: mix(this.from.z, to.z),
      yaw: this.from.yaw + turn * e,
      pitch: mix(this.from.pitch, to.pitch),
      roll: mix(this.from.roll, to.roll),
    };
    if (f === 1) this.off = null;
  }
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
