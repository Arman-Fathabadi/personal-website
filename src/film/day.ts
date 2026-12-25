import {
  BackSide, Color, DataTexture, DirectionalLight, LinearFilter, LinearMipmapLinearFilter, MathUtils, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, NoColorSpace,
  RepeatWrapping, SphereGeometry, Vector3, type Node, type Texture,
} from 'three/webgpu';
import {
  Fn, asin, atan, cameraPosition, clamp, dot, exp, float, log2, max, min, mix, normalize, output, positionWorld, pow, reflect, smoothstep, texture, transformNormalToView, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { random } from './random';

type F = Node<'float'>;
type V3 = Node<'vec3'>;

/** How the surroundings light and show up in a surface. The night street and every daytime scene have their own. */
export type Air = {
  /** What a surface with this normal mirrors at `p`. */
  gleam(p: V3, n: V3, rough?: F): V3;
  /** Soft light from all around, as the brightness of a white matt surface. */
  fill(p: V3, n: V3): V3;
  /** The colour of something at `p` once the air in between has had its say. */
  haze(color: V3, p: V3): V3;
};

/** Degrees above the horizon that the sky pictures cover. Same numbers as in art/skies.py. */
const TOP = 62;
const LOW = -1;

/** Soft light of each sky: nine smooth terms per colour, printed by art/skies.py. */
const LIGHT = {
  sunset: [[0.299, 0.269, 0.34], [0.247, 0.243, 0.346], [-0.199, -0.15, -0.132], [0.06, 0.053, 0.061], [0.014, 0.016, 0.027], [-0.085, -0.071, -0.074], [0.033, 0.021, 0.011], [-0.053, -0.044, -0.039], [0.012, 0.003, -0.012]],
  noon: [[0.334, 0.507, 0.899], [0.206, 0.335, 0.666], [0.253, 0.324, 0.43], [-0.163, -0.216, -0.304], [-0.096, -0.129, -0.188], [0.144, 0.19, 0.269], [0.044, 0.06, 0.083], [-0.158, -0.208, -0.295], [0.067, 0.094, 0.134]],
  last: [[0.368, 0.432, 0.523], [0.232, 0.313, 0.447], [-0.222, -0.196, -0.124], [0.021, 0.001, -0.025], [0.014, 0.009, -0.002], [-0.109, -0.106, -0.082], [0.06, 0.058, 0.047], [-0.026, -0.02, -0.005], [0.06, 0.052, 0.035]],
} as const;
export type SkyName = keyof typeof LIGHT;

export type DaySpec = {
  sky: SkyName;
  /** Multiplies the photograph, and how colourful it is left. */
  tint: [number, number, number];
  color: number;
  /** Brightness that the photograph levels off at, so that the sky round the sun keeps its colour. */
  cap: number;
  /** Ridges far away on the horizon: height in degrees and colour before the haze. */
  hills?: { high: number; color: string; seed: number; clear: number };
  /** Where the sun stands, in degrees right of the road and above the horizon. */
  sunTurn: number;
  sunLift: number;
  sun: string;
  /** Strength of the direct light. */
  power: number;
  /** Radius of the visible disc in degrees, its brightness, and the strength of the glow round it. */
  disc: number;
  body: number;
  glow: number;
  /** Colour of the open ground, as it shows up in paint and lights things from below. */
  ground: string;
  /** Colour and half width of the road in those reflections; no road if left out. */
  road?: { color: string; half: number };
  /** Share of a view that turns to air over one metre. */
  thick: number;
  /** Metres of height over which the air clears. */
  layer: number;
  /** For a sky in which the sun sets and rises: everything about it can change while the film runs. */
  moves?: boolean;
};

/** One moment of a moving sky. Everything else is as in `DaySpec`. */
export type Hour = {
  turn: number;
  lift: number;
  /** Colour of the sun, strength of its light, and of its disc and the glow round it. */
  sun: Color;
  power: number;
  body: number;
  glow: number;
  /** Tints the sky at the horizon and high above, and everything it lights. */
  low: Vector3;
  high: Vector3;
  /** As in `DaySpec`; low once the sun is down, or the spot where it stood in the photograph would still shine. */
  cap: number;
};

export async function loadSky(file: (name: string) => Promise<Texture>, name: SkyName, small: boolean) {
  const map = await file(`sky-${name}${small ? '-small' : ''}`);
  map.wrapS = RepeatWrapping;
  map.colorSpace = NoColorSpace;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  return map;
}

/** Outline of three ridges, one behind the other, all the way round. */
function ridges(seed: number) {
  const size = 1024;
  const rand = random(seed);
  const data = new Uint8Array(size * 4);
  for (let layer = 0; layer < 3; layer++) {
    const line = new Float32Array(size);
    for (let wave = 11 + layer * 4, high = 1; wave <= 400; wave *= 2, high *= 0.5) {
      const points = Array.from({ length: wave }, () => rand());
      for (let i = 0; i < size; i++) {
        const at = (i / size) * wave;
        const k = at % 1;
        const ease = wave < 24 ? k * k * (3 - 2 * k) : k;
        line[i] += high * (points[Math.floor(at)] * (1 - ease) + points[Math.ceil(at) % wave] * ease);
      }
    }
    const low = Math.min(...line);
    const span = Math.max(...line) - low;
    for (let i = 0; i < size; i++) data[i * 4 + layer] = ((line[i] - low) / span) * 255;
  }
  const map = new DataTexture(data, size, 1);
  map.wrapS = RepeatWrapping;
  map.magFilter = map.minFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

const tone = (hex: string) => {
  const c = new Color(hex);
  return new Vector3(c.r, c.g, c.b);
};
const constant = (v: Vector3) => vec3(v.x, v.y, v.z);
const LUMA = vec3(0.2126, 0.7152, 0.0722);

/** Everything a photographed sky does to a scene: the dome itself, the sun, soft light, reflections and haze. */
export function buildDay(map: Texture, spec: DaySpec) {
  const turn = (spec.sunTurn * Math.PI) / 180;
  const lift = (spec.sunLift * Math.PI) / 180;
  const toSun = new Vector3(Math.sin(turn) * Math.cos(lift), Math.sin(lift), -Math.cos(turn) * Math.cos(lift));
  const sunColor = tone(spec.sun);
  const { moves = false } = spec;
  const sun = moves ? uniform(sunColor) : constant(sunColor);
  const towards = moves ? uniform(toSun) : constant(toSun);
  const rise = moves ? uniform(spec.sunLift) : null;
  const level = rise ?? float(spec.sunLift);
  /** Turns the photograph with the sun, as a share of the full circle. */
  const swing = moves ? uniform(0) : null;
  /** Where the sun of the photograph is. */
  const shot = moves ? uniform(toSun.clone()) : null;
  const body = moves ? uniform(spec.body) : null;
  const glowing = moves ? uniform(spec.glow) : null;
  const shining = body ?? float(spec.body);
  const glows = glowing ?? float(spec.glow);
  const cap = moves ? uniform(spec.cap) : null;
  const low = moves ? uniform(new Vector3(1, 1, 1)) : null;
  const high = moves ? uniform(new Vector3(1, 1, 1)) : null;
  /** Extra thickness of the air, for changing from one scene to the next. */
  const dense = uniform(1);

  const grade = (c: V3) => mix(vec3(dot(c, LUMA)), c, spec.color).max(0).mul(vec3(...spec.tint));
  const width = (map.image as { width: number }).width;
  const photo = (d: V3, lod: F) => {
    const round = atan(d.x, d.z.negate()).div(2 * Math.PI).add(0.5);
    const u = swing ? round.sub(swing) : round;
    const v = asin(clamp(d.y, -1, 1)).mul(180 / Math.PI).sub(LOW).div(TOP - LOW);
    const code = texture(map, vec2(u, clamp(v, 0.004, 0.996))).level(lod).rgb;
    const q = code.mul(code);
    const color = q.mul(1.5).div(q.oneMinus().max(0.036));
    return { color: color.div(color.div(cap ?? float(spec.cap)).add(1)), v };
  };
  /** Light coming from direction `d`, without the sun's disc. */
  const skyAt = Fn(([d, lod]: [V3, F]) => {
    const { color, v } = photo(d, lod);
    // The picture ends at 62 degrees; above that its own soft average carries on.
    const above = photo(vec3(d.x, max(d.y, 0.8), d.z), float(7)).color;
    const out = grade(mix(color, above, smoothstep(0.86, 0.99, v)));
    return low && high ? out.mul(mix(low, high, smoothstep(0, 0.42, d.y))) : out;
  });

  const l = LIGHT[spec.sky].map(([r, g, b]) => vec3(r, g, b));
  const soft = (n: V3) =>
    l[0].add(l[1].mul(n.y)).add(l[2].mul(n.z)).add(l[3].mul(n.x)).add(l[4].mul(n.x.mul(n.y))).add(l[5].mul(n.y.mul(n.z)))
      .add(l[6].mul(n.z.mul(n.z).mul(3).sub(1))).add(l[7].mul(n.x.mul(n.z))).add(l[8].mul(n.x.mul(n.x).sub(n.y.mul(n.y))));
  const flat = LIGHT[spec.sky].reduce((sum, c, i) => sum.addScaledVector(new Vector3(...c), [1, 1, 0, 0, 0, 0, -1, 0, -1][i]), new Vector3());
  const luma = flat.dot(new Vector3(0.2126, 0.7152, 0.0722));
  flat.lerpVectors(new Vector3(luma, luma, luma), flat, spec.color).multiply(new Vector3(...spec.tint));
  // Open ground under sun and sky, as it looks from anywhere above it.
  const lit = (hex: string) => tone(hex).multiply(flat.clone().addScaledVector(sunColor, (spec.power * Math.max(Math.sin(lift), 0.02)) / Math.PI));
  const ground = constant(lit(spec.ground));
  const road = spec.road ? constant(lit(spec.road.color)) : ground;

  const mood = low && high ? low.add(high).mul(0.5) : null;
  const fill = Fn(([, n]: [V3, V3]) => {
    const out = grade(soft(n).max(0)).add(ground.mul(n.y.mul(-0.5).add(0.5).pow(1.5)));
    return mood ? out.mul(mood) : out;
  });

  const lodOf = (rough: F) => log2(max(rough.mul(rough).mul(width / 5), 1)).min(8);
  const gleam = Fn(([p, r, rough]: [V3, V3, F]) => {
    const wide = rough.mul(rough).mul(0.7).add(0.004);
    const over = normalize(vec3(r.x, max(r.y, 0.004), r.z));
    const up = behind(over, skyAt(over, lodOf(rough)), rough.mul(rough).mul(30).add(0.05));
    const halo = pow(clamp(dot(r, towards), 0, 1), 60).mul(glows);
    // Where a downward ray lands decides whether it meets the road or the open ground.
    const k = p.y.max(0.02).div(max(r.y.negate(), 0.01));
    const x = p.x.add(r.x.mul(k)).abs();
    const reach = k.mul(wide).add(0.12);
    const half = spec.road?.half ?? 0;
    const lies = mix(road, ground, smoothstep(float(half).sub(reach), float(half).add(reach), x));
    const down = mood ? lies.mul(mood) : lies;
    // Right below, the thing itself keeps the light away.
    const shade = smoothstep(0.15, 1.6, k.mul(vec2(r.x, r.z).length())).mul(0.8).add(0.2);
    return mix(down.mul(shade), up.add(sun.mul(halo)), smoothstep(wide.negate(), wide, r.y));
  });

  const haze = Fn(([color, p]: [V3, V3]) => {
    const away = p.sub(cameraPosition).toVar();
    const d = away.length();
    const dir = away.div(d).toVar();
    const height = exp(max(p.y.add(cameraPosition.y).mul(0.5), 0).div(-spec.layer));
    const amount = exp(d.mul(spec.thick).mul(dense).mul(height).negate()).oneMinus();
    return mix(color, veil(dir), amount);
  });
  /** What a view turns into when there is a lot of air in it. */
  const veil = (dir: V3) => {
    const near = clamp(dot(normalize(vec3(dir.x, 0, dir.z)), normalize(vec3(toSun.x, 0, toSun.z))), 0, 1);
    return skyAt(normalize(vec3(dir.x, 0.035, dir.z)), float(5.5)).add(sun.mul(pow(near, 14).mul(glows.mul(0.35))));
  };

  const ridge = spec.hills ? ridges(spec.hills.seed) : null;
  /** The sky with the ridges in front of it. */
  const behind = Fn(([d, color, spread]: [V3, V3, F]) => {
    if (!ridge || !spec.hills) return color;
    const line = texture(ridge, vec2(atan(d.x, d.z.negate()).div(2 * Math.PI).add(0.5), 0.5)).level(float(0)).rgb;
    const lift = asin(clamp(d.y, -1, 1)).mul(180 / Math.PI);
    const air_ = veil(d).toVar();
    const rock = constant(tone(spec.hills.color)).mul(fill(d, vec3(0, 0.6, 0.8)));
    const out = color.toVar();
    for (const [k, high, thin] of [[2, 1, 0.16], [1, 0.62, 0.42], [0, 0.3, 0.75]] as const) {
      const top = [line.x, line.y, line.z][k].pow(1.7).mul(high * 1.25).add(0.03).mul(spec.hills.high);
      // Haze lies thickest at the foot.
      const seen = smoothstep(0, spec.hills.high * 0.6, lift).mul(0.5).add(0.5).mul(thin * spec.hills.clear);
      out.assign(mix(out, mix(air_, rock, seen), smoothstep(spread.negate(), spread, top.sub(lift))));
    }
    return out;
  });

  const dome = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false });
  dome.colorNode = Fn(() => {
    const d = normalize(positionWorld.sub(cameraPosition)).toVar();
    const a = asin(clamp(d.sub(towards).length().mul(0.5), 0, 1)).mul((2 * 180) / Math.PI).toVar();
    const base = skyAt(d, float(0)).toVar();
    // Low light has more air to get through, so a big sun is redder and dimmer towards the ground.
    const over = smoothstep(level.sub(spec.disc), level.add(spec.disc), asin(d.y).mul(180 / Math.PI));
    const round = smoothstep(spec.disc * 1.015 + 0.03, spec.disc * 0.985 - 0.03, a);
    const disc = mix(sun.mul(sun).mul(0.55), sun, over).mul(round).mul(shining);
    // Clouds would show through a big disc, and once it has moved on, so would the sun of the photograph.
    if (shot) base.assign(mix(base, skyAt(d, float(5.5)), max(round, smoothstep(0.17, 0.05, d.sub(shot).length()))));
    const off = a.sub(spec.disc).max(0);
    const halo = exp(off.div(-1.8)).mul(1.2).add(exp(off.div(-9)).mul(0.35)).mul(glows);
    return vec4(behind(d, base.add(disc).add(sun.mul(halo)).min(60), float(0.02)), 1);
  })();
  const sky = new Mesh(new SphereGeometry(1200, 48, 24), dome);
  sky.renderOrder = -10;
  sky.frustumCulled = false;

  const lamp = new DirectionalLight(spec.sun, spec.power);
  lamp.castShadow = true;
  lamp.shadow.bias = -0.0004;
  /** Lets the shadows cover `half` metres around a spot. */
  const aimSun = (x: number, z: number, half: number) => {
    const cam = lamp.shadow.camera;
    if (cam.right !== half) {
      cam.left = cam.bottom = -half;
      cam.right = cam.top = half;
      cam.near = 1;
      cam.far = half * 6;
      cam.updateProjectionMatrix();
      // One dot of the shadow map covers more ground now, so surfaces must shade themselves less eagerly.
      lamp.shadow.normalBias = Math.max(0.035, half * 0.0032);
    }
    lamp.target.position.set(x, 0, z);
    lamp.position.copy(lamp.target.position).addScaledVector(toSun, half * 3);
    if (moves) lamp.position.y = Math.max(lamp.position.y, half * 0.16);
    lamp.target.updateMatrixWorld();
  };

  /** Turns the sky to another hour. Only for a sky that `moves`. */
  const pass = (hour: Hour) => {
    if (!cap || !low || !high || !swing || !shot || !rise || !body || !glowing) return;
    const [a, b] = [(hour.turn * Math.PI) / 180, (hour.lift * Math.PI) / 180];
    toSun.set(Math.sin(a) * Math.cos(b), Math.sin(b), -Math.cos(a) * Math.cos(b));
    sunColor.set(hour.sun.r, hour.sun.g, hour.sun.b);
    shot.value.set(Math.sin(a) * Math.cos(lift), Math.sin(lift), -Math.cos(a) * Math.cos(lift));
    rise.value = hour.lift;
    swing.value = (hour.turn - spec.sunTurn) / 360;
    body.value = hour.body;
    glowing.value = hour.glow;
    cap.value = hour.cap;
    low.value.copy(hour.low);
    high.value.copy(hour.high);
    lamp.color.copy(hour.sun);
    // Light fades while the disc sinks behind the horizon, and never comes from below.
    lamp.intensity = hour.power * MathUtils.smoothstep(hour.lift, -spec.disc * 0.8, spec.disc * 0.4);
  };

  const air: Air = {
    gleam: (p, n, rough = float(0.04)) => gleam(p, reflect(eyeLine(), n), rough),
    fill: (p, n) => fill(p, n),
    haze: (c, p) => haze(c, p),
  };
  return { air, sky, lamp, aimSun, pass, dense, toSun, skyAt, veil, towards, sun, dispose: () => ridge?.dispose() };
}
export type Day = ReturnType<typeof buildDay>;

export const eyeLine = () => normalize(positionWorld.sub(cameraPosition));

/** Share of light a surface mirrors, softer and weaker the rougher it is (Karis' fit of the split sum). */
export const shine = (n: V3, rough: F, base: V3) => {
  const facing = clamp(dot(n, eyeLine().negate()), 0, 1);
  const r = vec4(-1, -0.0275, -0.572, 0.022).mul(rough).add(vec4(1, 0.0425, 1.04, -0.04));
  const a = min(r.x.mul(r.x), exp(facing.mul(-6.43))).mul(r.x).add(r.y);
  return base.mul(a.mul(-1.04).add(r.z)).add(a.mul(1.04).add(r.w));
};

export type Surface = { color: V3; rough: F; metal?: F; normal: V3; open?: F; extra?: V3; base?: number };
/** A surface under the open sky. The sun and its shadows come from the lamp; the rest of the light is worked out here. */
export function outdoors(air: Air, s: Surface) {
  const m = new MeshStandardNodeMaterial();
  const metal = s.metal ?? float(0);
  const open = s.open ?? float(1);
  m.colorNode = s.color;
  m.roughnessNode = s.rough;
  m.metalnessNode = metal;
  m.normalNode = transformNormalToView(s.normal);
  m.envMapIntensity = 0;
  const f = shine(s.normal, s.rough, mix(vec3(s.base ?? 0.04), s.color, metal));
  const soft = s.color.mul(metal.oneMinus()).mul(air.fill(positionWorld, s.normal));
  m.emissiveNode = soft.add(air.gleam(positionWorld, s.normal, s.rough).mul(f)).mul(open).add(s.extra ?? vec3(0));
  m.outputNode = Fn(() => vec4(air.haze(output.rgb.min(400), positionWorld), 1))();
  return m;
}
