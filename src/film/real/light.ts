import { Color, Vector3, type Node, type Texture } from 'three/webgpu';
import {
  Fn, abs, cameraPosition, clamp, dot, exp, float, fract, max, mix, normalize, positionWorld, pow, reflect, round, sign,
  smoothstep, step, texture, uniform, vec2, vec3,
} from 'three/tsl';

type F = Node<'float'>;
type V2 = Node<'vec2'>;
type V3 = Node<'vec3'>;

/** The street repeats after this many metres, so every pattern on it has to divide this. */
export const LOOP = 288;
export const ROAD_HALF = 7.2;
export const WALK = 4;
export const LAMP_GAP = 24;
export const LAMP_X = 5.6;
export const LAMP_Y = 7.7;
const LAMP = new Color('#ffc692');

/** Values the engine changes from frame to frame. */
export const live = {
  /** Metres the street has moved towards the back of the car. */
  shift: uniform(0),
  time: uniform(0),
  red: uniform(new Vector3(0, 2, 10)),
  blue: uniform(new Vector3(0, 2, 10)),
  redPower: uniform(0),
  bluePower: uniform(0),
  spray: uniform(1),
};
export const RED = vec3(1, 0.03, 0.07);
export const BLUE = vec3(0.05, 0.16, 1);

/** Position along the street, which is what buildings, lamps and road markings stick to. */
export const street = (p: V3) => p.z.sub(live.shift);

/** Light from the four nearest street lamps. They stand at a fixed gap, so no light objects are needed. */
export const lampLight = Fn(([p, n]: [V3, V3]) => {
  const s = street(p);
  const sum = float(0).toVar();
  for (const side of [-1, 1]) {
    const off = side > 0 ? LAMP_GAP / 2 : 0;
    const near = round(s.sub(off).div(LAMP_GAP)).mul(LAMP_GAP).add(off);
    const next = near.add(sign(s.sub(near)).mul(LAMP_GAP));
    for (const z of [near, next]) {
      const d = vec3(float(side * LAMP_X).sub(p.x), float(LAMP_Y).sub(p.y), z.sub(s));
      const l2 = dot(d, d);
      const dir = d.div(l2.sqrt());
      const cone = smoothstep(0.12, 0.8, dir.y);
      sum.addAssign(max(dot(n, dir), 0).mul(cone).div(l2.add(1)));
    }
  }
  return vec3(LAMP.r, LAMP.g, LAMP.b).mul(sum.mul(190));
});

const pulse = (p: V3, n: V3, at: V3, color: V3, power: F) => {
  const d = at.sub(p);
  const l2 = dot(d, d);
  return color.mul(max(dot(n, d.div(l2.sqrt())).mul(0.85).add(0.15), 0).mul(power).div(l2.add(3)));
};
/** Light from the police cars' light bars. */
export const sirenLight = Fn(([p, n]: [V3, V3]) =>
  pulse(p, n, live.red, RED, live.redPower).add(pulse(p, n, live.blue, BLUE, live.bluePower)),
);

/** What little light the clouds and shop windows give everything. */
export const ambient = Fn(([n]: [V3]) => mix(vec3(0.05, 0.04, 0.042), vec3(0.05, 0.07, 0.12), n.y.mul(0.5).add(0.5)));

export const streetLight = (p: V3, n: V3) => lampLight(p, n).add(sirenLight(p, n)).add(ambient(n)).div(Math.PI);

/** Haze: thin near the ground, coloured by the lamps low down and by the clouds high up. */
export const HAZE_LOW = vec3(0.046, 0.034, 0.034);
export const HAZE_HIGH = vec3(0.017, 0.021, 0.036);
export const haze = Fn(([color, p]: [V3, V3]) => {
  const d = p.sub(cameraPosition).length();
  const thick = exp(p.y.max(0).mul(-0.012)).mul(0.0105);
  const amount = exp(d.mul(thick).negate()).oneMinus();
  const glow = mix(HAZE_LOW, HAZE_HIGH, smoothstep(0, 60, p.y)).add(
    RED.mul(live.redPower).add(BLUE.mul(live.bluePower)).mul(exp(p.sub(live.blue).length().mul(-0.06))).mul(0.0022),
  );
  return mix(color, glow, amount);
});

/** Light that lamps, windows and sirens throw back from a glossy surface: cheap, sharp and always moving. */
export const gleam = Fn(([p, n]: [V3, V3]) => {
  const r = reflect(normalize(p.sub(cameraPosition)), n).toVar();
  // Follow the reflected ray up to the lamps' height and see whether it meets one.
  const k = float(LAMP_Y).sub(p.y).div(max(r.y, 0.02));
  const x = p.x.add(r.x.mul(k));
  const s = street(p).add(r.z.mul(k));
  const soft = k.mul(0.02).add(0.12);
  const sum = float(0).toVar();
  for (const side of [-1, 1]) {
    const off = side > 0 ? LAMP_GAP / 2 : 0;
    const dz = abs(fract(s.sub(off).div(LAMP_GAP).add(0.5)).sub(0.5)).mul(LAMP_GAP);
    const dx = abs(x.sub(side * LAMP_X));
    sum.addAssign(smoothstep(soft.add(0.75), float(0.75).sub(soft).max(0), dx).mul(smoothstep(soft.add(0.28), 0, dz)));
  }
  const lamps = vec3(LAMP.r, LAMP.g, LAMP.b).mul(sum.mul(step(0.02, r.y)).mul(step(0, k)).mul(exp(k.max(0).mul(-0.03))).mul(16));
  // Shop fronts: a bright broken band at street level on both sides.
  const wall = float(ROAD_HALF + WALK).sub(p.x.mul(sign(r.x))).div(max(abs(r.x), 0.02));
  const wy = p.y.add(r.y.mul(wall));
  const ws = street(p).add(r.z.mul(wall));
  const lit = smoothstep(0.35, 0.7, fract(ws.div(6)).mul(fract(ws.div(16).add(0.3))).add(0.25));
  const panes = smoothstep(0.02, 0.05, abs(fract(ws.div(1.4)).sub(0.5)));
  const shops = vec3(1, 0.74, 0.5).mul(smoothstep(0.3, 0.9, wy).mul(smoothstep(3.9, 3.1, wy)).mul(lit).mul(panes).mul(exp(wall.mul(-0.04))).mul(4.5));
  const spark = (at: V3, color: V3, power: F) =>
    color.mul(pow(max(dot(r, normalize(at.sub(p))), 0), 260).mul(power).mul(0.55));
  return lamps.add(shops).add(spark(live.red, RED, live.redPower)).add(spark(live.blue, BLUE, live.bluePower));
});

/** Unpacks a normal map that keeps x and y in red and green. */
export const bump = (map: Texture, uv: V2) => texture(map, uv).rg.mul(2).sub(1);

export const eyeRay = () => normalize(positionWorld.sub(cameraPosition));
export const fresnel = (n: V3, base: number) => {
  const facing = clamp(dot(n, eyeRay().negate()), 0, 1);
  return pow(facing.oneMinus(), 5).mul(1 - base).add(base);
};
export const hash2 = Fn(([p]: [V2]) => {
  const q = fract(vec3(p.x, p.y, p.x).mul(0.1031)).toVar();
  q.addAssign(dot(q, q.yzx.add(33.33)));
  return fract(q.x.add(q.y).mul(q.z));
});
export const scatter = (p: V2) => vec2(hash2(p), hash2(p.add(17.3)));
