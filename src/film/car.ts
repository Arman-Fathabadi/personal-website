import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  TorusGeometry,
  Vector3,
  BackSide,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/** An original coupe, modelled in code. Units are metres, nose towards -z, wheels on y = 0. */

const WHEEL_Z = 1.36;
const WHEEL_R = 0.35;
const ARCH_R = 0.42;

type Key = [z: number, halfWidth: number, bottom: number, top: number];

// Side and plan shape of the body from nose to tail.
const BODY: Key[] = [
  [-2.31, 0, 0.43, 0.43],
  [-2.3, 0.4, 0.34, 0.51],
  [-2.26, 0.66, 0.27, 0.55],
  [-2.15, 0.84, 0.23, 0.6],
  [-1.85, 0.93, 0.2, 0.685],
  [-1.36, 0.98, 0.2, 0.785],
  [-0.8, 0.95, 0.2, 0.84],
  [0, 0.93, 0.2, 0.87],
  [0.7, 0.96, 0.2, 0.9],
  [1.36, 1.02, 0.2, 0.92],
  [1.85, 1.0, 0.23, 0.88],
  [2.12, 0.93, 0.3, 0.83],
  [2.24, 0.76, 0.38, 0.77],
  [2.28, 0.42, 0.46, 0.7],
  [2.29, 0, 0.57, 0.57],
];

// Cabin: half width at its base and roof height.
const CABIN: Key[] = [
  [-0.98, 0.5, 0.72, 0.8],
  [-0.85, 0.7, 0.72, 0.87],
  [-0.4, 0.78, 0.72, 1.08],
  [0.05, 0.8, 0.72, 1.23],
  [0.4, 0.8, 0.72, 1.27],
  [0.8, 0.79, 0.72, 1.23],
  [1.3, 0.75, 0.72, 1.08],
  [1.75, 0.66, 0.72, 0.92],
  [1.95, 0.5, 0.72, 0.84],
];

function sampleKeys(keys: Key[], count: number): Key[] {
  const a = new CatmullRomCurve3(keys.map((k) => new Vector3(k[0], k[1], 0)), false, 'centripetal');
  const b = new CatmullRomCurve3(keys.map((k) => new Vector3(k[0], k[2], k[3])), false, 'centripetal');
  return Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    const p = a.getPoint(t);
    const q = b.getPoint(t);
    return [p.x, p.y, q.y, q.z];
  });
}

const bump = (v: number, at: number, spread: number) => Math.exp(-(((v - at) / spread) ** 2));

function skin(rows: Vector3[][]) {
  const pos: number[] = [];
  const index: number[] = [];
  const n = rows[0].length;
  rows.forEach((r) => r.forEach((p) => pos.push(p.x, p.y, p.z)));
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < n - 1; j++) {
      const a = i * n + j;
      const b = a + n;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const power = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e;

function bodyGeometry() {
  const around = 72;
  return skin(
    sampleKeys(BODY, 110).map(([z, w, lo, hi]) => {
      const waist = lo + (hi - lo) * 0.55;
      return Array.from({ length: around + 1 }, (_, i) => {
        // Start underneath, go up one side, over the top and down the other.
        const a = -Math.PI / 2 + (i / around) * Math.PI * 2;
        const up = Math.sin(a) > 0;
        const e = up ? 0.62 : 0.4;
        const x = power(Math.cos(a), up ? 0.7 : e) * w;
        let y = waist + power(Math.sin(a), e) * (up ? hi - waist : waist - lo);
        if (up) {
          const side = bump(Math.abs(x), w * 0.76, 0.17);
          y += side * (0.115 * bump(z, -WHEEL_Z, 0.55) + 0.075 * bump(z, WHEEL_Z, 0.62));
        }
        // Tuck the waist in between the wheels so the flanks catch the light.
        const tuck = 1 - 0.07 * bump(z, -0.05, 0.75) * bump(y, 0.48, 0.16);
        return new Vector3(x * tuck, y, z);
      });
    }),
  );
}

function cabinGeometry() {
  const around = 40;
  return skin(
    sampleKeys(CABIN, 60).map(([z, w, lo, hi]) =>
      Array.from({ length: around + 1 }, (_, i) => {
        const a = (i / around) * Math.PI;
        const rise = power(Math.sin(a), 0.62);
        const lean = 1 - 0.3 * rise;
        return new Vector3(power(Math.cos(a), 0.72) * w * lean, lo + rise * (hi - lo), z);
      }),
    ),
  );
}

export type Livery = { paint: string; panel?: string };

/** Paint, glass, lamps and shut lines are drawn in the shader from the position on the car. */
function paintMaterial({ paint, panel }: Livery, lamps: { value: number }, brake: { value: number }) {
  const m = new MeshPhysicalMaterial({
    color: paint,
    roughness: 0.32,
    metalness: 0.15,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
  });
  m.onBeforeCompile = (s) => {
    s.uniforms.uPanel = { value: new Color(panel ?? paint) };
    s.uniforms.uLamps = lamps;
    s.uniforms.uBrake = brake;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCar;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCar = position;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCar;
        uniform vec3 uPanel;
        uniform float uLamps;
        uniform float uBrake;
        float line(float d, float w) { return 1.0 - smoothstep(w, w + max(fwidth(d), 0.002), abs(d)); }
        float inside(float d) { return 1.0 - smoothstep(-0.004, 0.004, d); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 c = vCar;
        float ax = abs(c.x);
        float arch = min(length(vec2(c.y - ${WHEEL_R}, c.z - ${WHEEL_Z})), length(vec2(c.y - ${WHEEL_R}, c.z + ${WHEEL_Z})));
        bool cabin = false;
        #ifdef CABIN
          cabin = true;
        #endif
        if (!cabin && ax > 0.55 && arch < ${ARCH_R}) discard;
        float dark = 0.0;   // rubber and grilles
        float glass = 0.0;
        float tail = 0.0;
        float head = 0.0;
        if (cabin) {
          float roof = inside(max(max(-0.02 - c.z, c.z - 0.86), 1.13 - c.y + 0.1 * ax));
          float pillar = inside(max(0.98 - c.z + (c.y - 0.9) * 0.9, 0.42 - ax));
          float centre = line(c.z - 0.52 + (c.y - 0.9) * 0.12, 0.022) * step(0.45, ax);
          glass = (1.0 - roof) * (1.0 - pillar) * step(0.845, c.y) * (1.0 - centre);
          dark = centre * (1.0 - roof);
        } else {
          diffuseColor.rgb = mix(diffuseColor.rgb, uPanel, inside(max(abs(c.z - 0.05) - 0.86, max(c.y - 0.86, 0.5 - ax))));
          dark = inside(c.y - 0.285 - 0.05 * step(1.9, abs(c.z)));
          dark = max(dark, inside(max(ax - 0.52, max(abs(c.y - 0.37) - 0.055, c.z + 2.0))));
          dark = max(dark, inside(max(ax - 0.62, max(abs(c.y - 0.44) - 0.09, 2.0 - c.z))));
          // Doors, bonnet and boot
          float door = max(abs(c.z - 0.08) - 0.72, abs(c.y - 0.6) - 0.34);
          dark = max(dark, line(door, 0.004) * step(0.6, ax) * 0.8);
          float hood = max(ax - 0.6 - (c.z + 2.0) * 0.05, abs(c.z + 1.45) - 0.55);
          dark = max(dark, line(hood, 0.003) * step(c.z, -0.85) * step(0.55, c.y) * 0.7);
          vec2 l = vec2(ax - 0.71, c.z + 1.9 - (ax - 0.71) * 0.55);
          vec2 q = abs(l) - vec2(0.15, 0.075);
          float lamp = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.03;
          float housing = inside(lamp) * step(c.z, -1.5) * step(0.5, c.y);
          dark = max(dark, housing);
          head = housing * inside(max(abs(l.y + 0.05) - 0.02, abs(l.x) - 0.15));
          tail = inside(max(ax - 0.86, abs(c.y - 0.69) - 0.02)) * step(1.95, c.z);
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.014, 0.02), max(dark, glass));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9), head);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.35, 0.0, 0.01), tail);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.7, dark);
        roughnessFactor = mix(roughnessFactor, 0.04, glass);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.0, 0.93, 0.8) * head * (0.35 + uLamps * 2.6);
        totalEmissiveRadiance += vec3(1.0, 0.02, 0.04) * tail * (0.7 + uBrake * 0.9);`,
      );
  };
  return m;
}

/** Rubber and metal halves of a wheel, each merged into one draw call. */
function wheelParts() {
  const tyre = new TorusGeometry(WHEEL_R - 0.085, 0.085, 14, 44).scale(1, 1, 1.45).rotateY(Math.PI / 2);
  const disc = new CylinderGeometry(WHEEL_R - 0.12, WHEEL_R - 0.12, 0.08, 36).rotateZ(Math.PI / 2);
  const metal: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    metal.push(
      new TorusGeometry(WHEEL_R - 0.128, 0.014, 8, 44).rotateY(Math.PI / 2).translate(side * 0.1, 0, 0),
      new CylinderGeometry(0.045, 0.045, 0.03, 16).rotateZ(Math.PI / 2).translate(side * 0.09, 0, 0),
    );
    for (let i = 0; i < 10; i++) {
      const turn = Math.floor(i / 2) * ((Math.PI * 2) / 5) + (i % 2 ? 0.17 : -0.17);
      metal.push(
        new BoxGeometry(0.03, WHEEL_R - 0.13, 0.03)
          .translate(side * 0.085, (WHEEL_R - 0.13) / 2, 0)
          .rotateX(turn),
      );
    }
  }
  return { rubber: mergeGeometries([tyre, disc]), metal: mergeGeometries(metal) };
}

export type Car = {
  group: Group;
  wheels: Object3D[];
  steer: Object3D[];
  lamps: { value: number };
  brake: { value: number };
};

let shared: { body: BufferGeometry; cabin: BufferGeometry; wheel: ReturnType<typeof wheelParts> } | null = null;

export function buildCar(livery: Livery, options: { wing?: boolean; lightbar?: boolean } = {}): Car {
  shared ??= { body: bodyGeometry(), cabin: cabinGeometry(), wheel: wheelParts() };
  const group = new Group();
  const lamps = { value: 0 };
  const brake = { value: 0 };
  const paint = paintMaterial(livery, lamps, brake);
  const canopy = paintMaterial(livery, lamps, brake);
  canopy.defines = { ...canopy.defines, CABIN: '' };
  canopy.customProgramCacheKey = () => 'cabin';
  paint.customProgramCacheKey = () => 'body';

  const rubber = new MeshStandardMaterial({ color: '#0b0c10', roughness: 0.85 });
  const metal = new MeshStandardMaterial({ color: '#c9ced6', roughness: 0.25, metalness: 0.9 });
  const liner = new MeshStandardMaterial({ color: '#050608', roughness: 1, side: BackSide });

  const add = (g: BufferGeometry, m: MeshStandardMaterial, x = 0, y = 0, z = 0, parent: Object3D = group) => {
    const mesh = new Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  add(shared.body, paint).receiveShadow = true;
  add(shared.cabin, canopy);
  // Fills the hollow shell so you can't see through the arches.
  add(new BoxGeometry(1.24, 0.36, 3.7), rubber, 0, 0.42, 0).castShadow = false;

  if (options.wing) {
    const blade = new RoundedBoxGeometry(1.66, 0.03, 0.27, 2, 0.014);
    add(blade, rubber, 0, 1.12, 2.02).rotation.x = -0.1;
    for (const x of [-0.5, 0.5]) add(new BoxGeometry(0.03, 0.26, 0.13), rubber, x, 0.99, 1.98).rotation.x = -0.25;
  }
  // Mirrors
  for (const x of [-0.93, 0.93]) add(new RoundedBoxGeometry(0.18, 0.11, 0.12, 3, 0.045), rubber, x, 0.96, -0.52);
  if (options.lightbar) add(new RoundedBoxGeometry(1.0, 0.07, 0.2, 2, 0.03), rubber, 0, 1.29, 0.42);

  const wheels: Object3D[] = [];
  const steer: Object3D[] = [];
  // Upper half only, so nothing hangs below the sills.
  const well = new CylinderGeometry(ARCH_R + 0.004, ARCH_R + 0.004, 0.2, 32, 1, false, 0, Math.PI).rotateZ(Math.PI / 2);
  for (const z of [-WHEEL_Z, WHEEL_Z]) {
    for (const side of [-1, 1]) {
      const wall = add(well, liner, side * (z > 0 ? 0.82 : 0.75), WHEEL_R, z);
      wall.castShadow = false;
      const pivot = new Group();
      pivot.position.set(side * (z > 0 ? 0.87 : 0.84), WHEEL_R, z);
      const spin = new Group();
      add(shared.wheel.rubber, rubber, 0, 0, 0, spin);
      add(shared.wheel.metal, metal, 0, 0, 0, spin);
      pivot.add(spin);
      group.add(pivot);
      wheels.push(spin);
      if (z < 0) steer.push(pivot);
    }
  }
  return { group, wheels, steer, lamps, brake };
}

export { WHEEL_R };
