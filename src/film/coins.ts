import { Color, Group, InstancedMesh, LatheGeometry, MathUtils, Matrix4, MeshStandardMaterial, Quaternion, Vector2, Vector3, Euler } from 'three';
import { random } from './city';

/** Coins per stack, nearest first, so the chart climbs from left to right on screen. */
const STACKS = [31, 22, 17, 9, 12, 7];
const RADIUS = 3.7;
const THICK = 0.82;
const APART = 9.6;

const { clamp, lerp, smoothstep } = MathUtils;

/** Giant coins that sort themselves into a bar chart beside the road. */
export function buildCoins(small: boolean) {
  const group = new Group();
  const rnd = random(41);
  const h = THICK / 2;
  const r = RADIUS;
  const profile = [
    [0, -h + 0.07], [r * 0.8, -h + 0.07], [r * 0.83, -h], [r * 0.96, -h], [r, -h + 0.08],
    [r, h - 0.08], [r * 0.96, h], [r * 0.83, h], [r * 0.8, h - 0.07], [0, h - 0.07],
  ].map(([x, y]) => new Vector2(x, y));
  const material = new MeshStandardMaterial({ color: '#ffb400', emissive: '#7a3200', emissiveIntensity: 0.55, roughness: 0.36, metalness: 0.2 });
  material.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCoin;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCoin = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCoin;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Ridges around the edge, faded out before they get too fine to draw.
        float turn = atan(vCoin.z, vCoin.x) * 15.0;
        float edge = smoothstep(${(r * 0.985).toFixed(3)}, ${(r * 0.997).toFixed(3)}, length(vCoin.xz)) * step(abs(vCoin.y), ${(h - 0.07).toFixed(3)});
        float ridge = smoothstep(0.25, 0.75, abs(fract(turn) - 0.5) * 2.0);
        diffuseColor.rgb *= 1.0 - edge * (0.5 * ridge) * (1.0 - smoothstep(0.3, 1.0, fwidth(turn)));`,
      );
  };

  type Coin = { home: Vector3; start: Vector3; spin: Euler; turn: number; wait: number };
  const coins: Coin[] = [];
  const total = STACKS.reduce((a, b) => a + b, 0);
  STACKS.forEach((count, s) => {
    for (let i = 0; i < count; i++) {
      coins.push({
        home: new Vector3((rnd() - 0.5) * 0.26, h + i * THICK, -s * APART + (rnd() - 0.5) * 0.26),
        start: new Vector3((rnd() - 0.5) * 34, 30 + rnd() * 48, -STACKS.length * APART * 0.45 + (rnd() - 0.5) * 74),
        spin: new Euler((rnd() - 0.5) * 9, 0, (rnd() - 0.5) * 9),
        turn: rnd() * Math.PI * 2,
        wait: (i / 31) * 0.55 + rnd() * 0.05,
      });
    }
  });
  const mesh = new InstancedMesh(new LatheGeometry(profile, small ? 36 : 56), material, total);
  const tone = new Color();
  coins.forEach((_, i) => mesh.setColorAt(i, tone.setScalar(0.92 + rnd() * 0.16)));
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  group.add(mesh);

  const m = new Matrix4();
  const flat = new Quaternion();
  const q = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const p = new Vector3();
  const one = new Vector3(1, 1, 1);
  /** `sorted` runs from 0, all coins in the air, to 1, the finished chart. */
  const place = (sorted: number) => {
    coins.forEach((c, i) => {
      const f = clamp((sorted - c.wait) / 0.38, 0, 1);
      const aside = smoothstep(f, 0, 0.75);
      p.set(lerp(c.start.x, c.home.x, aside), lerp(c.start.y, c.home.y, f * f), lerp(c.start.z, c.home.z, aside));
      flat.setFromAxisAngle(up, c.turn);
      q.setFromEuler(c.spin).slerp(flat, smoothstep(f, 0.1, 0.9));
      mesh.setMatrixAt(i, m.compose(p, q, one));
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  return { group, place };
}
