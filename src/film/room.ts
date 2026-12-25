import {
  BackSide, Color, DirectionalLight, Mesh, MeshBasicNodeMaterial, SphereGeometry, Vector3, type Node, type Texture,
} from 'three/webgpu';
import { Fn, cameraPosition, clamp, dot, float, length, max, mix, normalize, positionWorld, reflect, smoothstep, step, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { eyeLine, type Air } from './day';

type F = Node<'float'>;
type V3 = Node<'vec3'>;

export type RoomSpec = {
  /** Colours of what surrounds the table. The table melts into the wall far away. */
  ceiling: string;
  wall: string;
  table: string;
  /** Distance from the middle at which that starts, and where it is complete. */
  fade: [from: number, to: number];
  /** Direction of the window that lights and shows up in things: degrees right of straight ahead, and above the horizon. */
  window: { turn: number; lift: number; bright: number };
  /** Strength of the glow on the wall behind a low sun. */
  glow?: number;
  /** Picture of the light that falls through that window, and how many units it covers. */
  pattern?: { map: Texture; size: number };
};

const colour = (hex: string) => {
  const c = new Color(hex);
  return vec3(c.r, c.g, c.b);
};
/** Unit vector for degrees right of straight ahead (-z) and above the horizon. */
export const heading = (turn: number, lift: number, out = new Vector3()) => {
  const [a, b] = [(turn * Math.PI) / 180, (lift * Math.PI) / 180];
  return out.set(Math.sin(a) * Math.cos(b), Math.sin(b), -Math.cos(a) * Math.cos(b));
};

/** A bright room with a table: soft light from the walls, a window, and a sun that can move. Counterpart of `buildDay`. */
export function buildRoom(spec: RoomSpec) {
  const toSun = uniform(heading(spec.window.turn, spec.window.lift));
  /** Colour times strength of the sun, and strength of all the light that has no direction. */
  const sun = uniform(new Vector3(3, 3, 3));
  const level = uniform(1);
  /** Colour of the soft light: white by day, warmer in the evening. */
  const tint = uniform(new Vector3(1, 1, 1));
  /** The same for the wall behind everything. */
  const backdrop = uniform(new Vector3(1, 1, 1));
  const across = uniform(new Vector3(1, 0, 0));
  const upwards = uniform(new Vector3(0, 1, 0));
  const middle = uniform(new Vector3());

  const [ceiling, wall, table] = [colour(spec.ceiling), colour(spec.wall), colour(spec.table)];
  const ahead = heading(spec.window.turn, spec.window.lift);
  const side = new Vector3(0, 1, 0).cross(ahead).normalize();
  const over = new Vector3().crossVectors(ahead, side);
  const fixed = (v: Vector3) => vec3(v.x, v.y, v.z);

  const walls = (r: V3) => {
    const plain = mix(wall, ceiling, smoothstep(0.02, 0.8, r.y));
    if (!spec.glow) return plain;
    const near = clamp(dot(r, toSun), 0, 1);
    return plain.add(sun.mul(near.pow(5).mul(0.35).add(near.pow(40)).mul(spec.glow)));
  };
  const gleam = Fn(([r, rough]: [V3, F]) => {
    const wide = rough.mul(rough).mul(0.9).add(0.02).toVar();
    const base = mix(table.mul(0.55), walls(r), smoothstep(wide.negate(), wide, r.y));
    const front = dot(r, fixed(ahead)).toVar();
    const at = vec2(dot(r, fixed(side)), dot(r, fixed(over))).div(max(front, 0.05)).toVar();
    const out = max(at.x.abs().sub(0.34), at.y.abs().sub(0.5)).toVar();
    const pane = smoothstep(wide, wide.negate(), out).mul(step(0, front));
    // Smooth things show the bars between the panes.
    const bars = max(smoothstep(0.035, 0.012, at.x.abs()), smoothstep(0.03, 0.01, at.y.abs().sub(0.17).abs())).mul(smoothstep(0.3, 0.12, rough)).mul(0.8);
    const weak = float(0.05).div(wide.add(0.05)).add(0.12);
    return base.add(pane.mul(bars.oneMinus()).mul(spec.window.bright).mul(weak.min(1))).mul(tint).mul(level);
  });
  const fill = Fn(([n]: [V3]) => {
    const up = n.y.mul(0.5).add(0.5);
    const near = clamp(dot(n, fixed(ahead)).mul(0.5).add(0.5), 0, 1);
    return mix(table.mul(0.42), ceiling.mul(0.62), up).add(near.mul(near).mul(0.3)).mul(tint).mul(level);
  });
  const air: Air = {
    gleam: (_, n, rough = float(0.04)) => gleam(reflect(eyeLine(), n), rough),
    fill: (_, n) => fill(n),
    haze: (c, p) => mix(c, walls(eyeLine()).mul(backdrop), smoothstep(spec.fade[0], spec.fade[1], length(p.xz))),
  };

  const lamp = new DirectionalLight('#ffffff', 1);
  const shine = (() => {
    if (!spec.pattern) return sun;
    const from = positionWorld.sub(middle);
    const at = vec2(dot(from, across), dot(from, upwards)).div(spec.pattern.size).add(0.5).toVar();
    const inside = step(0, at.x).mul(step(at.x, 1)).mul(step(0, at.y)).mul(step(at.y, 1));
    return sun.mul(texture(spec.pattern.map, at).r.mul(inside));
  })();
  (lamp as DirectionalLight & { colorNode: Node }).colorNode = shine;
  lamp.castShadow = true;
  lamp.shadow.bias = -0.0004;
  /** Points the sun, with sharp shadows for `half` units around a spot. */
  const aimSun = (turn: number, lift: number, at: Vector3, half: number) => {
    const cam = lamp.shadow.camera;
    if (cam.right !== half) {
      cam.left = cam.bottom = -half;
      cam.right = cam.top = half;
      cam.near = 1;
      cam.far = half * 6;
      cam.updateProjectionMatrix();
      lamp.shadow.normalBias = half * 0.0024;
    }
    heading(turn, lift, toSun.value);
    across.value.set(0, 1, 0).cross(toSun.value).normalize();
    upwards.value.crossVectors(toSun.value, across.value);
    middle.value.copy(at);
    lamp.target.position.copy(at);
    lamp.position.copy(at).addScaledVector(toSun.value, half * 3);
    lamp.target.updateMatrixWorld();
  };

  const paint = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false });
  paint.colorNode = vec4(walls(normalize(positionWorld.sub(cameraPosition))).mul(backdrop), 1);
  const shell = new Mesh(new SphereGeometry(900, 24, 12), paint);
  shell.renderOrder = -10;
  shell.frustumCulled = false;

  return { air, lamp, shell, aimSun, toSun, sun, level, tint, backdrop };
}
export type Room = ReturnType<typeof buildRoom>;
