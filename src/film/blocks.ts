import { BufferAttribute, BufferGeometry, Color, DataTexture, InstancedBufferAttribute, LinearFilter, RedFormat, type Node } from 'three/webgpu';
import { attribute, modelWorldMatrix, normalize, normalGeometry, positionGeometry, varying, vec3, vec4 } from 'three/tsl';

export type Block = {
  /** Middle of the underside. */
  at: [x: number, y: number, z: number];
  /** Half width, half depth, height, and radius of the corners seen from above. */
  size: [x: number, z: number, high: number, round: number];
  color: string;
  /** Any number the material wants to know about this block. */
  mark?: number;
};

/**
 * Many boxes with round corners and a soft upper edge in one shape. Each box brings its own size, and corners and edge keep
 * their radius whatever that size is. `rim` is the radius of the upper edge.
 */
export function buildBlocks(blocks: Block[], rim: number, fine: number) {
  const at: number[] = [];
  const facing: number[] = [];
  const arc: number[] = [];
  const index: number[] = [];
  // One upright line of the outline: straight up, then over the edge.
  const line: [level: number, inset: number, drop: number, lift: number][] = [[0, 0, 0, 0]];
  for (let i = 0; i <= fine; i++) {
    const a = ((i / fine) * Math.PI) / 2;
    line.push([1, rim * (1 - Math.cos(a)), rim * (1 - Math.sin(a)), a]);
  }
  const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  const lines: number[] = [];
  corners.forEach(([sx, sz], c) => {
    for (let i = 0; i <= fine + 1; i++) {
      const a = ((c + i / (fine + 1)) * Math.PI) / 2;
      const [x, z] = [Math.cos(a), Math.sin(a)];
      lines.push(at.length / 3);
      for (const [level, inset, drop, lift] of line) {
        at.push(sx, level, sz);
        arc.push(x, z, inset, drop);
        facing.push(x * Math.cos(lift), Math.sin(lift), z * Math.cos(lift));
      }
    }
  });
  const top = at.length / 3;
  at.push(0, 1, 0);
  arc.push(0, 0, 0, 0);
  facing.push(0, 1, 0);
  lines.forEach((a, i) => {
    const b = lines[(i + 1) % lines.length];
    for (let k = 0; k + 1 < line.length; k++) index.push(a + k, a + k + 1, b + k, b + k, a + k + 1, b + k + 1);
    index.push(a + line.length - 1, top, b + line.length - 1);
  });
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  shape.setAttribute('normal', new BufferAttribute(new Float32Array(facing), 3));
  shape.setAttribute('arc', new BufferAttribute(new Float32Array(arc), 4));
  shape.setIndex(index);
  const own = (name: string, value: (b: Block) => number[]) =>
    shape.setAttribute(name, new InstancedBufferAttribute(new Float32Array(blocks.flatMap(value)), 4));
  own('spot', (b) => [...b.at, 0]);
  own('size', (b) => b.size);
  const c = new Color();
  own('tint', (b) => [...c.set(b.color).toArray(), b.mark ?? 0]);

  const curve = attribute('arc', 'vec4') as unknown as Node<'vec4'>;
  const size = attribute('size', 'vec4') as unknown as Node<'vec4'>;
  const spot = attribute('spot', 'vec4') as unknown as Node<'vec4'>;
  const tint = attribute('tint', 'vec4') as unknown as Node<'vec4'>;
  const flat = positionGeometry.xz.mul(size.xy.sub(size.w)).add(curve.xy.mul(size.w.sub(curve.z)));
  /** Place of a point within its box, from the middle of the underside. */
  const local = vec3(flat.x, positionGeometry.y.mul(size.z).sub(curve.w), flat.y);
  return {
    shape,
    count: blocks.length,
    local,
    /** `w` of the spot is free for things that move; change it with `move`. */
    spot,
    size,
    tint,
    /** Direction of the surface before the thing it belongs to is turned, for use in vertices. */
    facing: normalGeometry as Node<'vec3'>,
    normal: normalize(varying(modelWorldMatrix.mul(vec4(normalGeometry, 0)).xyz)),
    move(i: number, value: number) {
      const a = shape.getAttribute('spot') as InstancedBufferAttribute;
      if (Math.abs(a.getW(i) - value) < 1e-5) return;
      a.setW(i, value);
      a.needsUpdate = true;
    },
  };
}

/** How much light reaches a flat surface between things that stand on it: 1 is all of it. Same edges as `area`, a tenth of a unit per dot. */
export function buildContact(things: { x: number; z: number; w: number; d: number }[], area: { w: number; d: number }, soft: number, dot: number) {
  const [cols, rows] = [Math.round(area.w / dot), Math.round(area.d / dot)];
  const dark = new Float32Array(cols * rows);
  // Integral of a soft edge, close enough to a blurred box.
  const edge = (v: number) => 1 / (1 + Math.exp(-3.2 * (v / soft)));
  for (const { x, z, w, d } of things) {
    const reach = soft * 2.5;
    const [i0, i1] = [x - w / 2 - reach, x + w / 2 + reach].map((v) => Math.min(cols, Math.max(0, Math.round((v / area.w + 0.5) * cols))));
    const [j0, j1] = [z - d / 2 - reach, z + d / 2 + reach].map((v) => Math.min(rows, Math.max(0, Math.round((v / area.d + 0.5) * rows))));
    for (let j = j0; j < j1; j++) {
      const pz = ((j + 0.5) / rows - 0.5) * area.d - z;
      const a = edge(pz + d / 2) * edge(d / 2 - pz);
      for (let i = i0; i < i1; i++) {
        const px = ((i + 0.5) / cols - 0.5) * area.w - x;
        const k = j * cols + i;
        dark[k] = 1 - (1 - dark[k]) * (1 - a * edge(px + w / 2) * edge(w / 2 - px));
      }
    }
  }
  const map = new DataTexture(Uint8Array.from(dark, (v) => 255 * (1 - v)), cols, rows, RedFormat);
  map.unpackAlignment = 1;
  map.magFilter = map.minFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}
