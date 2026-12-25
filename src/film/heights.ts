import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGFormat, type Node, type TextureNode } from 'three/webgpu';
import { floor, float, fract, int, mix, texture, uniform, vec2 } from 'three/tsl';
import type { Graph } from './expression';

type F = Node<'float'>;
type V2 = Node<'vec2'>;

/** Fits any function into the same height, 1 at the top and -1 at the bottom, and notes where it has no value. */
function sample(graph: Graph, half: number, n: number, time: number, out: Uint16Array) {
  const values = new Float64Array(n * n);
  const finite: number[] = [];
  for (let j = 0, k = 0; j < n; j++) {
    // Rows run from the far edge of the paper, where y is largest, to the near one.
    const y = (1 - (2 * j) / (n - 1)) * half;
    for (let i = 0; i < n; i++, k++) {
      const v = graph.value(((2 * i) / (n - 1) - 1) * half, y, time);
      values[k] = v;
      if (Number.isFinite(v) && k % 3 === 0) finite.push(v);
    }
  }
  finite.sort((a, b) => a - b);
  const at = (share: number) => finite[Math.round(share * (finite.length - 1))] ?? 0;
  let low = at(0);
  let high = at(1);
  // Functions that shoot off somewhere, like 1/x, are scaled to where most of the values are.
  if (high - low > 5 * (at(0.95) - at(0.05))) {
    low = at(0.05);
    high = at(0.95);
  }
  const middle = (low + high) / 2;
  const reach = (high - low) / 2 || 1;
  const one = DataUtils.toHalfFloat(1);
  for (let k = 0; k < n * n; k++) {
    const h = (values[k] - middle) / reach;
    const real = Math.abs(h) <= 1.15;
    out[k * 2] = real ? DataUtils.toHalfFloat(h) : 0;
    out[k * 2 + 1] = real ? one : 0;
  }
}

/** Cubic filtering with four samples, so that slopes come out round. */
const smoothly = (map: TextureNode<'vec4'>, at: V2, n: number) => {
  const q = at.mul(n).sub(0.5).toVar();
  const f = fract(q).toVar();
  const i = floor(q).toVar();
  const g = f.oneMinus();
  const w0 = g.mul(g).mul(g).div(6);
  const w1 = f.mul(f).mul(f.mul(3).sub(6)).add(4).div(6);
  const w3 = f.mul(f).mul(f).div(6);
  const left = w0.add(w1).toVar();
  const right = left.oneMinus().toVar();
  const a = i.add(w1.div(left)).sub(0.5).div(n).toVar();
  const b = i.add(w3.div(right)).add(1.5).div(n).toVar();
  const tap = (x: F, y: F) => map.sample(vec2(x, y)).level(int(0)).rg;
  return tap(a.x, a.y).mul(left.x).add(tap(b.x, a.y).mul(right.x)).mul(left.y).add(tap(a.x, b.y).mul(left.x).add(tap(b.x, b.y).mul(right.x)).mul(right.y));
};

/** A function of x and y as a map of heights. A new function spreads from the middle and takes over from the last one. */
export function buildHeights(half: number, n: number) {
  const maps = [0, 1].map(() => {
    const t = new DataTexture(new Uint16Array(n * n * 2), n, n, RGFormat, HalfFloatType);
    t.magFilter = t.minFilter = LinearFilter;
    return t;
  });
  const old = texture(maps[0]) as TextureNode<'vec4'>;
  const fresh = texture(maps[1]) as TextureNode<'vec4'>;
  const turn = uniform(1);
  let shown: Graph | null = null;
  let turning = 1;
  const fill = (graph: Graph, time: number) => {
    const target = fresh.value as DataTexture;
    sample(graph, half, n, time, target.image.data as Uint16Array);
    target.needsUpdate = true;
  };
  return {
    /** Height from -1 to 1 at a place given in units of x and -y. Where the function has no value it is -1. */
    at(p: V2) {
      const place = p.div(half * 2).add(0.5).mul((n - 1) / n).add(0.5 / n).toVar();
      const turned = turn.mul(2).sub(p.length().div(half)).clamp(0, 1).toVar();
      const eased = turned.mul(turned).mul(turned.mul(-2).add(3));
      const v = mix(smoothly(old, place, n), smoothly(fresh, place, n), eased).toVar();
      return mix(float(-1), v.x.div(v.y.max(0.001)), v.y.sub(0.35).div(0.55).clamp(0, 1));
    },
    plot(graph: Graph, now: boolean, time: number) {
      // The current shape becomes the starting point.
      if (shown) [old.value, fresh.value] = [fresh.value, old.value];
      fill(graph, time);
      shown = graph;
      turning = turn.value = now ? 1 : 0;
    },
    /** Moves on by `dt` seconds. */
    step(dt: number, time: number) {
      if (turning < 1) turning = turn.value = Math.min(1, turning + dt / 1.5);
      if (shown?.moves && dt) fill(shown, time);
    },
    dispose() {
      for (const t of maps) t.dispose();
    },
  };
}
