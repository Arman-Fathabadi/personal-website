import { BufferAttribute, BufferGeometry, Matrix4, Quaternion, Vector3 } from 'three/webgpu';

type P3 = [number, number, number];

/** Puts simple shapes together into one mesh with hard edges. `part` tells the material what a face belongs to. */
export class Solid {
  private at: number[] = [];
  private facing: number[] = [];
  private parts: number[] = [];

  face(a: P3, b: P3, c: P3, d: P3, part = 0) {
    const u = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const v = new Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    const n = u.cross(v).normalize();
    for (const p of [a, b, c, a, c, d]) this.at.push(...p);
    for (let i = 0; i < 6; i++) {
      this.facing.push(n.x, n.y, n.z);
      this.parts.push(part);
    }
    return this;
  }

  /** A box by its size and the middle of its body, optionally turned by `turn`. */
  box(size: P3, at: P3, part = 0, turn?: Quaternion) {
    const [x, y, z] = size.map((s) => s / 2);
    const m = new Matrix4().compose(new Vector3(...at), turn ?? new Quaternion(), new Vector3(1, 1, 1));
    const p = (a: number, b: number, c: number) => new Vector3(a * x, b * y, c * z).applyMatrix4(m).toArray() as P3;
    this.face(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), part);
    this.face(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), part);
    this.face(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), part);
    this.face(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), part);
    this.face(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), part);
    return this.face(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1), part);
  }

  /** A square bar from one point to another. */
  bar(from: P3, to: P3, thick: number, part = 0) {
    const a = new Vector3(...from);
    const way = new Vector3(...to).sub(a);
    const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), way.clone().normalize());
    return this.box([thick, way.length(), thick], a.addScaledVector(way, 0.5).toArray() as P3, part, turn);
  }

  build() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.at), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.facing), 3));
    g.setAttribute('part', new BufferAttribute(new Float32Array(this.parts), 1));
    return g;
  }
}

/** Distances from the middle outwards: `cell` apart up to `fine`, then further and further apart up to `reach`. */
export function graded(cell: number, fine: number, reach: number) {
  const out = [0];
  for (let step = cell; out[out.length - 1] < reach; ) {
    const last = out[out.length - 1];
    if (last > fine) step *= 1.09;
    out.push(last + step);
  }
  return [...out.slice(1).reverse().map((v) => -v), ...out];
}

/** A sheet of ground over these places; `height` lifts each point and shapes the light on it. Takes a rest now and then. */
export async function ground(xs: number[], zs: number[], rest: () => Promise<void>, height?: (x: number, z: number) => number) {
  const n = xs.length * zs.length;
  const at = new Float32Array(n * 3);
  const facing = height ? new Float32Array(n * 3) : undefined;
  const index: number[] = [];
  const v = new Vector3();
  let k = 0;
  let since = performance.now();
  for (const [j, z] of zs.entries()) {
    if (performance.now() - since > 8) {
      await rest();
      since = performance.now();
    }
    xs.forEach((x, i) => {
      at.set([x, height ? height(x, z) : 0, z], k);
      if (height && facing) {
        const e = 0.6;
        v.set(height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e)).normalize().toArray(facing, k);
      }
      k += 3;
      if (!i || !j) return;
      const d = j * xs.length + i;
      const [a, b, c] = [d - xs.length - 1, d - xs.length, d - 1];
      index.push(a, c, b, b, c, d);
    });
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(at, 3));
  if (facing) g.setAttribute('normal', new BufferAttribute(facing, 3));
  g.setIndex(index);
  return g;
}
