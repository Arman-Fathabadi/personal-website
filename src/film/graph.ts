import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  FloatType,
  Group,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RGFormat,
} from 'three';
import type { Graph } from './expression';

/** Metres of ground for one unit of x or y. */
const UNIT = 16;
const HALF_WIDTH = 210;
const MIDDLE = -21;
const HEIGHT = 14;

/** Fits any function into the same height: 1 is the top, -1 the bottom, undefined points have no ground. */
function sample(graph: Graph, cols: number, rows: number, halfX: number, halfY: number, time: number, out: Float32Array) {
  const n = cols * rows;
  const values = new Float64Array(n);
  const finite: number[] = [];
  for (let j = 0, k = 0; j < rows; j++) {
    const y = (1 - (2 * j) / (rows - 1)) * -halfY;
    for (let i = 0; i < cols; i++, k++) {
      const v = graph.value(((2 * i) / (cols - 1) - 1) * halfX, y, time);
      values[k] = v;
      if (Number.isFinite(v) && k % 7 === 0) finite.push(v);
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
  const half = (high - low) / 2 || 1;
  for (let k = 0; k < n; k++) {
    const h = (values[k] - middle) / half;
    out[k * 2] = Number.isFinite(h) ? MathUtils.clamp(h, -1.15, 1.15) : 0;
    out[k * 2 + 1] = Math.abs(h) <= 1.15 ? 1 : 0;
  }
  return finite.length > 0;
}

/**
 * A stretch without ground between `from` and `to` (world z), where the road becomes a bridge
 * over the graph of a function of x and y.
 */
export function buildGraph(from: number, to: number, small: boolean) {
  const group = new Group();
  const length = from - to;
  const step = small ? 3 : 2;
  const cols = Math.round((HALF_WIDTH * 2) / step) + 1;
  const rows = Math.round(length / step) + 1;
  const data = [new Float32Array(cols * rows * 2), new Float32Array(cols * rows * 2)];
  const maps = data.map((d) => new DataTexture(d, cols, rows, RGFormat, FloatType));
  const uniforms = {
    uOld: { value: maps[0] },
    uNew: { value: maps[1] },
    uTurn: { value: 1 },
    uCentre: { value: 0 },
  };

  const material = new MeshStandardMaterial({ roughness: 0.78, side: DoubleSide });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uOld, uNew;
        uniform float uTurn, uCentre;
        varying float vHeight;
        varying float vDefined;
        varying vec2 vPlace;
        // The new shape spreads outwards from under the car.
        float turned(vec2 p) { return smoothstep(0.0, 1.0, uTurn * 2.2 - length(p - vec2(0.0, uCentre)) * 0.0065); }
        vec2 ground(ivec2 at) {
          at = clamp(at, ivec2(0), ivec2(${cols - 1}, ${rows - 1}));
          vec2 p = (vec2(at) * ${step.toFixed(1)}) * vec2(1.0, -1.0) + vec2(${(-HALF_WIDTH).toFixed(1)}, ${from.toFixed(1)});
          return mix(texelFetch(uOld, at, 0).rg, texelFetch(uNew, at, 0).rg, turned(p));
        }`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `ivec2 cell = ivec2(round(uv * vec2(${cols - 1}.0, ${rows - 1}.0)));
        vec2 here = ground(cell);
        float dx = ground(cell + ivec2(1, 0)).x - ground(cell - ivec2(1, 0)).x;
        float dz = ground(cell - ivec2(0, 1)).x - ground(cell + ivec2(0, 1)).x;
        vec3 objectNormal = normalize(vec3(-dx * ${HEIGHT.toFixed(1)}, ${(2 * step).toFixed(1)}, -dz * ${HEIGHT.toFixed(1)}));`,
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = position;
        transformed.y += here.x * ${HEIGHT.toFixed(1)};
        vHeight = here.x;
        vDefined = here.y;
        vPlace = position.xz;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHeight;\nvarying float vDefined;\nvarying vec2 vPlace;')
      .replace(
        '#include <color_fragment>',
        `if (vDefined < 0.5) discard;
        float h = vHeight * 0.5 + 0.5;
        vec3 low = vec3(0.012, 0.09, 0.15);
        vec3 sea = vec3(0.02, 0.33, 0.36);
        vec3 warm = vec3(0.98, 0.30, 0.16);
        vec3 peak = vec3(1.0, 0.80, 0.52);
        vec3 tone = mix(low, sea, smoothstep(0.0, 0.42, h));
        tone = mix(tone, warm, smoothstep(0.40, 0.72, h));
        tone = mix(tone, peak, smoothstep(0.70, 1.0, h));
        // Height lines, as on a hiking map.
        float level = h * 14.0 + 0.5;
        float line = 1.0 - smoothstep(0.5, 1.6, abs(fract(level - 0.5) - 0.5) / max(fwidth(level), 0.0001));
        tone = mix(tone, vec3(1.0, 0.93, 0.8), line * 0.42 * (1.0 - smoothstep(0.35, 0.9, fwidth(level))));
        diffuseColor.rgb = tone;`,
      );
  };
  const surface = new Mesh(new PlaneGeometry(HALF_WIDTH * 2, length, cols - 1, rows - 1).rotateX(-Math.PI / 2), material);
  surface.position.set(0, MIDDLE, (from + to) / 2);
  surface.receiveShadow = true;
  surface.frustumCulled = false;

  const pale = new MeshStandardMaterial({ color: '#ffe9d2', roughness: 0.7 });
  const deck = new Mesh(new BoxGeometry(11, 0.9, length), pale);
  deck.position.set(0, -0.47, (from + to) / 2);
  deck.castShadow = deck.receiveShadow = true;
  const kerbs = [-1, 1].map((side) => {
    const kerb = new Mesh(new BoxGeometry(0.34, 0.5, length), pale);
    kerb.position.set(side * 5.33, 0.2, (from + to) / 2);
    kerb.castShadow = kerb.receiveShadow = true;
    return kerb;
  });
  const legs = Math.floor(length / 40) * 2;
  const pillars = new InstancedMesh(new CylinderGeometry(0.75, 0.95, 60, 20), pale, legs);
  const m = new Matrix4();
  for (let i = 0; i < legs; i++) pillars.setMatrixAt(i, m.makeTranslation(i % 2 ? 3.4 : -3.4, -30.6, from - 20 - Math.floor(i / 2) * 40));
  pillars.castShadow = true;
  pillars.frustumCulled = false;

  // The land's cut edges, seen only from the bridge.
  const cliff = new MeshStandardMaterial({ roughness: 1 });
  const near = new Mesh(new PlaneGeometry(1400, 90).rotateY(Math.PI), cliff);
  near.position.set(0, -45, from);
  const far = new Mesh(new PlaneGeometry(1400, 90), cliff);
  far.position.set(0, -45, to);
  // Shows through where a function has no value.
  const water = new Mesh(new PlaneGeometry(1400, length).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: '#0b4a55', roughness: 0.4 }));
  water.position.set(0, MIDDLE - HEIGHT * 1.2, (from + to) / 2);
  water.receiveShadow = true;
  group.add(surface, water, deck, ...kerbs, pillars, near, far);

  let shown: Graph | null = null;
  let turning = 1;
  const halfX = HALF_WIDTH / UNIT;
  const halfY = length / 2 / UNIT;
  const fill = (graph: Graph, time: number) => {
    const target = uniforms.uNew.value;
    const some = sample(graph, cols, rows, halfX, halfY, time, target.image.data as Float32Array);
    target.needsUpdate = true;
    return some;
  };

  const swap = () => {
    const old = uniforms.uOld.value;
    uniforms.uOld.value = uniforms.uNew.value;
    uniforms.uNew.value = old;
  };

  return {
    group,
    /** Colour of the cut edges, which follows the ground. */
    cliff: cliff.color as Color,
    /** Shows a new function. Returns false when it has no value anywhere on the ground. */
    plot(graph: Graph, time: number, now: boolean) {
      // The current shape becomes the starting point.
      if (shown) swap();
      const some = fill(graph, time);
      if (!some && shown) {
        swap();
        return false;
      }
      shown = graph;
      turning = now ? 1 : 0;
      uniforms.uTurn.value = turning;
      return some;
    },
    /** `centre` is the car's world z; `time` drives functions that use t. */
    move(dt: number, time: number, centre: number) {
      uniforms.uCentre.value = centre;
      if (turning < 1) {
        turning = Math.min(1, turning + dt / 1.6);
        uniforms.uTurn.value = turning;
      }
      if (shown?.moves && dt) fill(shown, time);
    },
    dispose() {
      for (const map of maps) map.dispose();
    },
  };
}
