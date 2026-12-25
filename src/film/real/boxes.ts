import { InstancedBufferAttribute, InstancedMesh, Matrix4, Color, type Node, type Texture } from 'three/webgpu';
import { abs, attribute, clamp, dot, float, floor, fract, mix, normalize, normalLocal, positionGeometry, smoothstep, step, texture, vec2, vec3, fwidth } from 'three/tsl';
import { outdoors, type Air } from './day';
import { Solid } from './solid';

/** A 20-foot shipping container, a little smaller than life so that a week of them fits the picture. Its long side runs along z. */
export const LONG = 5.36;
export const HIGH = 2.3;
export const DEEP = 2.16;

const [FRAME, SHEET, ROOF, DOOR, BAR] = [0, 1, 2, 3, 4];

function shape(fine: boolean) {
  const s = new Solid();
  const [x, y, z] = [DEEP / 2, HIGH / 2, LONG / 2];
  const post = 0.13;
  // Frame: four posts, rails along every edge, and the castings that cranes hold on to.
  for (const a of [-1, 1]) {
    for (const c of [-1, 1]) s.box([post, HIGH, post], [a * (x - post / 2), 0, c * (z - post / 2)], FRAME);
    for (const b of [-1, 1]) {
      const h = b > 0 ? 0.1 : 0.15;
      s.box([0.1, h, LONG - post * 2], [a * (x - 0.05), b * (y - h / 2), 0], FRAME);
      s.box([DEEP - post * 2, h, 0.1], [0, b * (y - h / 2), a * (z - 0.05)], FRAME);
      if (fine) for (const c of [-1, 1]) s.box([0.17, 0.11, 0.17], [a * (x - 0.08), b * (y - 0.05), c * (z - 0.08)], BAR);
    }
  }
  // Corrugated walls: flat, slope in, flat, slope out.
  const [low, high] = [-y + 0.14, y - 0.09];
  const waves = fine ? 18 : 0;
  for (const a of [-1, 1]) {
    const line: [number, number][] = [];
    const from = -z + post;
    const pitch = (LONG - post * 2) / Math.max(waves, 1);
    if (waves) {
      for (let i = 0; i < waves; i++) line.push([from + i * pitch, 0.075], [from + (i + 0.28) * pitch, 0.075], [from + (i + 0.5) * pitch, 0.02], [from + (i + 0.78) * pitch, 0.02]);
      line.push([z - post, 0.075]);
    } else line.push([from, 0.045], [z - post, 0.045]);
    for (let i = 0; i + 1 < line.length; i++) {
      const [[z0, d0], [z1, d1]] = [line[i], line[i + 1]];
      if (a > 0) s.face([x - d1, low, z1], [x - d0, low, z0], [x - d0, high, z0], [x - d1, high, z1], SHEET);
      else s.face([-x + d0, low, z0], [-x + d1, low, z1], [-x + d1, high, z1], [-x + d0, high, z0], SHEET);
    }
  }
  s.face([-x + 0.08, y - 0.045, z - 0.08], [x - 0.08, y - 0.045, z - 0.08], [x - 0.08, y - 0.045, -z + 0.08], [-x + 0.08, y - 0.045, -z + 0.08], ROOF);
  // One end is two doors with locking bars; the other is a plain wall.
  s.face([x - 0.1, low, -z + 0.07], [-x + 0.1, low, -z + 0.07], [-x + 0.1, high, -z + 0.07], [x - 0.1, high, -z + 0.07], DOOR);
  s.face([-x + 0.1, low, z - 0.07], [x - 0.1, low, z - 0.07], [x - 0.1, high, z - 0.07], [-x + 0.1, high, z - 0.07], DOOR);
  if (fine) {
    s.box([0.03, HIGH - 0.3, 0.05], [0, 0, z - 0.05], FRAME);
    for (const c of [-0.75, -0.28, 0.28, 0.75]) {
      s.box([0.045, HIGH - 0.24, 0.045], [c, 0, z - 0.03], BAR);
      s.box([0.24, 0.05, 0.03], [c + (c < 0 ? 0.13 : -0.13), -0.25, z - 0.02], BAR);
    }
  }
  return s.build();
}

export type Crate = { at: [number, number, number]; color: string; mark: number };

/** Many containers in one mesh. `open` is the share of sky they see, by world height. */
export function buildCrates(crates: Crate[], maps: { marks: Texture; street: Texture; asphalt: Texture }, air: Air, fine: boolean) {
  const g = shape(fine);
  const tint = new Float32Array(crates.length * 4);
  const c = new Color();
  crates.forEach(({ color, mark }, i) => {
    c.set(color);
    tint.set([c.r, c.g, c.b, mark], i * 4);
  });
  g.setAttribute('tint', new InstancedBufferAttribute(tint, 4));

  const own = attribute('tint', 'vec4') as unknown as Node<'vec4'>;
  const part = attribute('part', 'float') as unknown as Node<'float'>;
  const p = positionGeometry;
  const n = normalize(normalLocal);
  const is = (k: number) => step(abs(part.sub(k)), 0.5);
  const side = is(SHEET);
  // Every container has its own dirt.
  const seed = fract(own.w.mul(0.37).add(own.x.mul(7.1)).add(own.z.mul(3.3)));
  const at = mix(vec2(p.x, p.y), vec2(p.z, p.y), step(0.5, side.add(step(0.5, abs(n.x))))).add(seed.mul(31)).toVar();
  const dirt = texture(maps.street, at.div(4.7)).toVar();
  const streak = texture(maps.street, vec2(at.x.div(1.9), at.y.div(13))).toVar();
  const speck = texture(maps.asphalt, at.div(1.3)).b;

  const luma = dot(own.rgb, vec3(0.2126, 0.7152, 0.0722));
  const faded = mix(own.rgb, vec3(luma.mul(1.3).add(0.05)), smoothstep(-0.6, 1.1, p.y.div(HIGH / 2)).mul(0.16).add(dirt.g.mul(0.12)));
  // The lettering reads from left to right on both long sides.
  const along = p.z.mul(step(0, n.x).mul(2).sub(1)).negate().div(LONG).add(0.5);
  const up = p.y.div(HIGH).add(0.5);
  // Values passed between vertices come out a hair off, so round them first.
  const mark = floor(own.w.add(0.5)).toVar();
  const row = floor(mark.add(0.5).div(2)).toVar();
  const col = mark.sub(row.mul(2));
  const inkAt = vec2(along.clamp(0.01, 0.99).add(col).div(2), up.clamp(0.01, 0.99).add(float(3).sub(row)).div(4));
  const ink = texture(maps.marks, inkAt).r.mul(side).mul(step(-0.5, own.w)).mul(smoothstep(0.08, 0.3, speck.mul(0.5).add(dirt.r.mul(0.6))));
  const inkColor = mix(vec3(0.78, 0.77, 0.74), vec3(0.03, 0.05, 0.09), step(0.42, luma));
  const painted = mix(faded, inkColor, ink.mul(0.92));

  // Rust starts at the edges and runs down from the top rail.
  const edge = clamp(float(HIGH / 2).sub(abs(p.y)).div(0.5), 0, 1).oneMinus().mul(0.22);
  const run = smoothstep(0.55, 0.85, streak.g).mul(smoothstep(-1.1, 0.9, p.y)).mul(0.24);
  const worn = dirt.r.mul(0.55).add(speck.mul(0.28)).add(edge).add(run).add(is(FRAME).mul(0.1)).add(is(BAR).mul(0.12)).toVar();
  const rust = smoothstep(0.78, 0.92, worn).mul(0.9).toVar();
  const rusty = mix(vec3(0.17, 0.062, 0.024), vec3(0.075, 0.032, 0.018), speck);
  const soot = smoothstep(0.35, 0.8, streak.r).mul(0.22).add(smoothstep(-0.4, -1.1, p.y).mul(0.18));
  const color = mix(painted.mul(is(BAR).mul(0.35).oneMinus()).mul(soot.oneMinus()), rusty, rust);
  // Light reaches the grooves less well.
  const groove = side.mul(smoothstep(DEEP / 2 - 0.02, DEEP / 2 - 0.075, abs(p.x))).mul(0.34);
  const ribs = is(DOOR).add(is(ROOF)).mul(step(0.5, fract(mix(p.y, p.z, is(ROOF)).mul(4.2)))).mul(smoothstep(0.6, 0.2, fwidth(p.y.add(p.z).mul(4.2)))).mul(0.12);
  const material = outdoors(air, {
    color,
    rough: mix(float(0.46).add(dirt.g.mul(0.2)), 0.9, rust),
    normal: n,
    open: groove.oneMinus().mul(ribs.oneMinus()).mul(smoothstep(-0.98, -0.2, n.y).mul(0.75).add(0.25)),
  });
  const mesh = new InstancedMesh(g, material, crates.length);
  const m = new Matrix4();
  crates.forEach(({ at: [a, b, d] }, i) => mesh.setMatrixAt(i, m.makeTranslation(a, b, d)));
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}
