import {
  Color, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, RenderTarget, RepeatWrapping, Vector3, Vector4, type Node, type Texture,
} from 'three/webgpu';
import {
  Fn, If, abs, atan, cameraPosition, clamp, dot, exp, float, floor, fract, log2, max, min, mix, normalize, positionWorld, pow, reflect, round,
  sign, smoothstep, sqrt, step, texture, uniform, vec2, vec3,
} from 'three/tsl';

type F = Node<'float'>;
type V2 = Node<'vec2'>;
type V3 = Node<'vec3'>;

/** The street repeats after this many metres, so every pattern on it has to divide this. */
export const LOOP = 288;
export const ROAD_HALF = 7.2;
export const WALK = 4;
export const FRONT = ROAD_HALF + WALK;
export const LAMP_GAP = 24;
export const LAMP_X = 5.6;
export const LAMP_Y = 7.7;
const LAMP = new Color('#ffd9b4');
const LAMP3 = vec3(LAMP.r, LAMP.g, LAMP.b);

/** Values the engine changes from frame to frame. */
export const live = {
  /** Metres the street has moved towards the back of the car. */
  shift: uniform(0),
  time: uniform(0),
  red: uniform(new Vector3(0, 2, 10)),
  blue: uniform(new Vector3(0, 2, 10)),
  redPower: uniform(0),
  bluePower: uniform(0),
  /** Headlights that shine up the street: x, height, z and strength of each police car, then of the hero. */
  beams: Array.from({ length: 4 }, () => uniform(new Vector4(0, 0.7, 1e4, 0))),
  spray: uniform(1),
  /** 1 while the house fronts are being photographed flat, straight on and without haze. */
  flat: uniform(0),
  /** Pixels per metre in those photographs. */
  grain: uniform(14.2),
};
export const RED = vec3(1, 0.03, 0.07);
export const BLUE = vec3(0.05, 0.16, 1);
const BEAM = vec3(0.86, 0.93, 1);

/** Position along the street, which is what buildings, lamps and road markings stick to. */
export const street = (p: V3) => p.z.sub(live.shift);

/** Height of the part of the house fronts that is kept as a picture. */
export const WALL_H = 36;
const sheet = () => {
  const t = new RenderTarget(4096, 512, {
    type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: false,
  });
  t.texture.wrapS = RepeatWrapping;
  return t;
};
/**
 * Both sides of the street as flat pictures, left and right. Paint, glass and pavement look up in them what they
 * reflect and which light falls on them, so reflections slide past exactly as the real street does.
 */
export const fronts = [sheet(), sheet()];
const front = (right: F, s: F, y: F, lod: F) => {
  const v = y.div(WALL_H).oneMinus();
  return mix(
    texture(fronts[0].texture, vec2(s.div(LOOP).oneMinus(), v)).level(lod).rgb,
    texture(fronts[1].texture, vec2(s.div(LOOP), v)).level(lod).rgb,
    right,
  );
};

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
      const cone = smoothstep(0.05, 0.75, dir.y);
      sum.addAssign(max(dot(n, dir), 0).mul(cone).div(l2.add(1)));
    }
  }
  return LAMP3.mul(sum.mul(190));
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

/** Strength of one pair of headlights at a point in front of it. */
const beamAt = (p: V3, b: Node<'vec4'>) => {
  const q = p.sub(b.xyz);
  const ahead = q.z.negate();
  const off = vec2(q.x.mul(0.8), q.y.add(ahead.mul(0.045))).length().div(ahead.max(0.4));
  return smoothstep(0.42, 0.06, off).mul(step(0.1, ahead)).mul(b.w).div(ahead.mul(ahead).add(6));
};
/** The police headlights on house fronts and parked cars; the road and the hero get real lights with shadows. */
export const beamLight = Fn(([p, n]: [V3, V3]) => {
  const sum = float(0).toVar();
  for (const b of live.beams) sum.addAssign(beamAt(p, b).mul(max(dot(n, normalize(b.xyz.sub(p))), 0)));
  return BEAM.mul(sum);
});

/** Light that shop windows and signs spill onto whatever stands near them. */
export const shopLight = Fn(([p, n]: [V3, V3]) => {
  const s = street(p);
  const sum = vec3(0).toVar();
  for (const side of [-1, 1]) {
    const d = float(FRONT).sub(p.x.mul(side)).max(0.15);
    const h = float(5);
    const seen = h.div(sqrt(d.mul(d).add(h.mul(h))));
    const up = float(1).sub(d.div(sqrt(d.mul(d).add(h.mul(h)))));
    // Close to the window you see its own colours, further away the average of several.
    const lod = log2(d.mul(live.grain).max(1)).clamp(3, 7);
    const light = front(float(side > 0 ? 1 : 0), s, float(2.1), lod);
    sum.addAssign(light.mul(max(n.x.mul(side), 0).mul(seen).add(max(n.y, 0).mul(up).mul(0.6))));
  }
  return sum.mul(Math.PI / 2);
});

/** What little light the clouds give everything. */
export const ambient = Fn(([n]: [V3]) => mix(vec3(0.022, 0.02, 0.022), vec3(0.03, 0.038, 0.055), n.y.mul(0.5).add(0.5)));

export const streetLight = (p: V3, n: V3) => lampLight(p, n).add(sirenLight(p, n)).add(shopLight(p, n)).add(ambient(n)).div(Math.PI);

/** Haze: thin near the ground, coloured by the lamps low down and by the clouds high up. */
export const HAZE_LOW = vec3(0.034, 0.026, 0.027);
export const HAZE_HIGH = vec3(0.012, 0.016, 0.028);
export const haze = Fn(([color, p]: [V3, V3]) => {
  const d = p.sub(cameraPosition).length();
  const thick = exp(p.y.max(0).mul(-0.012)).mul(0.0115);
  const amount = exp(d.mul(thick).negate()).oneMinus().mul(live.flat.oneMinus());
  return mix(color, mix(HAZE_LOW, HAZE_HIGH, smoothstep(0, 60, p.y)), amount);
});

/**
 * Light that the wet air itself throws towards the eye: halos round the lamps, coloured mist round the sirens and
 * the beams of the headlights. `dir` has length one and `far` is the distance to whatever the pixel shows.
 */
export const mist = (eye: V3, dir: V3, far: F, noise: F, steps: number) => {
  const glow = (at: V3, core: number) => {
    const o = at.sub(eye);
    const t = dot(o, dir);
    const h = sqrt(max(dot(o, o).sub(t.mul(t)), 0).add(core * core));
    return { t, sum: atan(far.sub(t).div(h)).add(atan(t.div(h))).max(0).div(h) };
  };
  const sum = vec3(0).toVar();
  const go = dir.z.greaterThan(0).select(1, -1).toVar();
  const from = floor(eye.z.sub(live.shift).div(LAMP_GAP)).toVar();
  for (const side of [-1, 1]) for (let i = -1; i < 8; i++) {
    const at = vec3(side * LAMP_X, LAMP_Y, from.add(go.mul(i)).mul(LAMP_GAP).add(side > 0 ? LAMP_GAP / 2 : 0).add(live.shift)).toVar();
    const { t, sum: air } = glow(at, 0.45);
    // Lamps throw most of their light down.
    const low = at.sub(eye.add(dir.mul(clamp(t, 0, far)))).toVar();
    const down = smoothstep(-0.35, 0.9, low.y.div(low.length().add(0.3))).mul(0.85).add(0.15);
    sum.addAssign(LAMP3.mul(air.mul(down).mul(exp(t.abs().mul(-0.02))).mul(0.034)));
  }
  sum.addAssign(RED.mul(glow(live.red, 0.3).sum.mul(live.redPower)).add(BLUE.mul(glow(live.blue, 0.3).sum.mul(live.bluePower))).mul(0.0022));
  // Beams: a few steps along the view, denser near the eye.
  const reach = min(far, 46);
  const beams = float(0).toVar();
  for (let i = 0; i < steps; i++) {
    const a = float(i).add(noise).div(steps).toVar();
    const p = eye.add(dir.mul(a.mul(a).mul(reach))).toVar();
    for (const b of live.beams) beams.addAssign(beamAt(p, b).mul(a));
  }
  // Droplets scatter forwards, so a beam is brightest when it points at you.
  const towards = dir.z.mul(0.5).add(0.5);
  sum.addAssign(BEAM.mul(beams.mul(reach).mul(2 / steps).mul(pow(towards, 6).mul(0.0045).add(0.0006))));
  return sum;
};

/** What a surface at `p` sees in direction `r`: house fronts, lamps, sirens, the wet road and the sky. */
export const seen = Fn(([p, r, rough]: [V3, V3, F]) => {
  const wide = rough.mul(rough).toVar();
  const right = step(0, r.x);
  const k = float(FRONT).sub(p.x.mul(right.mul(2).sub(1))).div(max(abs(r.x), 0.015)).max(0.01).toVar();
  // A ray that meets the wet road first carries on as if the street stood on its head.
  const under = p.y.add(r.y.mul(k)).toVar();
  const y = abs(under).toVar();
  const s = street(p).add(r.z.mul(k));
  const lod = log2(k.mul(wide.mul(1.5).add(0.0012)).mul(live.grain).max(1));
  // A rough surface sees a blurred patch, so near the horizon part of it is street and part of it is road.
  const patch = k.mul(wide).mul(0.8).add(0.004);
  const wet = smoothstep(patch, patch.negate(), under).toVar();
  const wall = front(right, s, y, lod.add(wet.mul(2.5))).mul(smoothstep(WALL_H, WALL_H * 0.7, y)).toVar();
  const sky = mix(HAZE_LOW, HAZE_HIGH.mul(1.5), smoothstep(0, 0.5, r.y));
  const out = mix(sky, wall, exp(k.mul(-0.011)).mul(step(y, WALL_H))).toVar();
  // Lamps
  const up = float(LAMP_Y).sub(p.y).div(max(r.y, 0.02)).toVar();
  const lx = p.x.add(r.x.mul(up));
  const ls = street(p).add(r.z.mul(up));
  const soft = up.max(0).mul(wide.mul(1.2).add(0.004)).add(0.05).toVar();
  const lamps = float(0).toVar();
  for (const side of [-1, 1]) {
    const off = side > 0 ? LAMP_GAP / 2 : 0;
    const dz = abs(fract(ls.sub(off).div(LAMP_GAP).add(0.5)).sub(0.5)).mul(LAMP_GAP);
    const dx = abs(lx.sub(side * LAMP_X));
    lamps.addAssign(smoothstep(soft.add(0.36), float(0.36).sub(soft).max(0), dx).mul(smoothstep(soft.add(0.16), float(0.12).sub(soft).max(0), dz)));
  }
  const spread = float(0.045).div(soft.add(0.36).mul(soft.add(0.12))).min(1);
  out.addAssign(LAMP3.mul(lamps.mul(step(0.02, r.y)).mul(step(0, up)).mul(exp(up.max(0).mul(-0.02))).mul(spread).mul(26)));
  // The road below: pools of lamp light on dark asphalt under the mirror image.
  If(wet.greaterThan(0.001), () => {
    const g = p.add(r.mul(p.y.div(max(r.y.negate(), 0.01))));
    out.mulAssign(wet.mul(-0.72).add(1));
    out.addAssign(lampLight(g, vec3(0, 1, 0)).mul(wet.mul(0.016)));
  });
  const spark = (at: V3, color: V3, power: F, size: number) => {
    const d = at.sub(p);
    const l2 = dot(d, d);
    const lobe = wide.mul(0.7).add(float(size).div(l2.add(0.5))).add(0.0004);
    return color.mul(exp(dot(r, d.div(sqrt(l2))).oneMinus().mul(-2).div(lobe)).div(lobe).div(l2.add(1)).mul(power));
  };
  out.addAssign(spark(live.red, RED, live.redPower, 0.05).add(spark(live.blue, BLUE, live.bluePower, 0.05)).mul(0.09));
  for (const b of live.beams.slice(0, 2)) for (const x of [-0.66, 0.66]) {
    out.addAssign(spark(b.xyz.add(vec3(x, 0, 0)), BEAM, b.w.mul(step(p.z, b.z)), 0.01).mul(0.03));
  }
  return out;
});
/** The same for a mirror-like surface with this normal. */
export const gleam = (p: V3, n: V3, rough: F = float(0.03)) => seen(p, reflect(eyeRay(), n), rough);

/** Unpacks a normal map that keeps x and y in red and green. */
export const bump = (map: Texture, uv: V2) => texture(map, uv).rg.mul(2).sub(1);

export const eyeRay = () =>
  mix(normalize(positionWorld.sub(cameraPosition)), vec3(sign(positionWorld.x), 0, 0), live.flat);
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
