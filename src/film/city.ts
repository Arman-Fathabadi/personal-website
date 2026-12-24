import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  MathUtils,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Points,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Repeatable pseudo-random numbers, so the city looks the same on every visit. */
export function random(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** A soft round light. Shared by every lamp, headlight and siren. */
export function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.12, 'rgba(255,255,255,.62)');
  r.addColorStop(0.35, 'rgba(255,255,255,.16)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

const LAMP_GAP = 24;

/**
 * Towers, signs and street lamps on both sides of the road. The strip is `length` long and
 * loops, so the drive through it can go on for as long as the visitor stays.
 */
export function buildCity(length: number, detail: number, glow: CanvasTexture) {
  const group = new Group();
  const rnd = random(77);
  const night = { value: 1 };

  type Block = { x: number; z: number; w: number; h: number; d: number; wait: number };
  const blocks: Block[] = [];
  for (const side of [-1, 1]) {
    for (const [near, low, high, step] of [[13, 9, 30, 13], [34, 24, 62, 19], [66, 40, 96, 27]] as const) {
      for (let z = 0; z < length; z += step * (0.85 + rnd() * 0.5) * detail) {
        const w = step * (0.55 + rnd() * 0.35);
        const tall = low + (high - low) * rnd() ** 1.6;
        blocks.push({ x: side * (near + w / 2 + rnd() * 6), z, w, h: tall, d: step * (0.6 + rnd() * 0.3), wait: rnd() * 0.55 });
      }
    }
  }

  const box = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  box.setAttribute('aSeed', new InstancedBufferAttribute(new Float32Array(blocks.map(() => rnd())), 1));
  const wall = new MeshStandardMaterial({ color: '#0d1330', roughness: 0.6, metalness: 0.2 });
  wall.onBeforeCompile = (s) => {
    s.uniforms.uNight = night;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSeed;\nflat varying float vSeed;\nvarying vec3 vAt;\nvarying vec3 vFace;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vSeed = aSeed;
        vFace = normal;
        vAt = position * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        flat varying float vSeed;
        varying vec3 vAt;
        varying vec3 vFace;
        uniform float uNight;
        float h2(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1)) + vSeed * 91.7) * 23758.55); }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (abs(vFace.y) < 0.5) {
          vec2 uv = vec2(abs(vFace.x) > 0.5 ? vAt.z : vAt.x, vAt.y - 4.2) / vec2(1.15 + vSeed * 0.8, 1.75 + vSeed * 0.5);
          vec2 cell = floor(uv);
          vec2 f = fract(uv);
          float blur = max(fwidth(uv.x), fwidth(uv.y));
          float pane = step(0.14, f.x) * step(f.x, 0.86) * step(0.2, f.y) * step(f.y, 0.78);
          // Whole floors stay lit late in some offices; elsewhere it is one window here and there.
          float office = step(0.86, h2(vec2(cell.y, 3.0)));
          float lit = max(office * step(0.12, h2(cell)), step(0.66, h2(cell)));
          float w = mix(pane * lit, 0.2, smoothstep(0.4, 1.2, blur));
          vec3 tone = mix(vec3(1.0, 0.66, 0.3), vec3(0.6, 0.78, 1.0), step(0.6, fract(vSeed * 7.3 + h2(vec2(cell.y, 9.0)) * 0.4)));
          float level = mix(0.18 + 0.75 * h2(cell + 4.0), 0.55, office);
          vec3 light = tone * w * level + vec3(0.02, 0.03, 0.07) * pane;
          light *= step(0.0, uv.y);
          // Shopfronts along the pavement.
          float shop = step(0.6, vAt.y) * step(vAt.y, 3.3) * step(0.35, fract(vSeed * 13.7));
          float bay = step(0.05, fract(uv.x * 0.4));
          vec3 sign = mix(vec3(1.0, 0.55, 0.25), mix(vec3(1.0, 0.16, 0.3), vec3(0.2, 0.75, 1.0), step(0.5, fract(vSeed * 31.0))), step(0.55, fract(vSeed * 17.0)));
          light += sign * shop * bay * (0.35 + 0.5 * h2(vec2(floor(uv.x * 0.4), 1.0)));
          totalEmissiveRadiance += light * uNight;
        }`,
      );
  };
  const towers = new InstancedMesh(box, wall, blocks.length);
  towers.frustumCulled = false;

  // Plain lit signs on the nearest towers.
  const near = blocks.filter((b) => Math.abs(b.x) < 30);
  const signs = near.filter((_, i) => i % 3 === 0).map((b) => ({
    x: Math.sign(b.x) * (Math.abs(b.x) - b.w / 2 - 0.5),
    y: 5 + rnd() * Math.max(2, b.h - 14),
    z: b.z + (rnd() - 0.5) * b.d * 0.6,
    h: 3.5 + rnd() * 6,
    wait: b.wait,
  }));
  const signMesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: '#ffffff' }), signs.length);
  const tones = ['#ff2f45', '#ffb02e', '#38d5ff', '#ff5b2e', '#f4f0ff'].map((h) => new Color(h));
  signs.forEach((_, i) => signMesh.setColorAt(i, tones[Math.floor(rnd() * tones.length)]));
  signMesh.frustumCulled = false;

  // Street lamps: a pole with an arm over the road.
  const count = Math.floor(length / LAMP_GAP) * 2;
  const pole = mergeGeometries([
    new CylinderGeometry(0.07, 0.11, 7.4, 8).translate(0, 3.7, 0),
    new CylinderGeometry(0.05, 0.05, 2.6, 6).rotateZ(Math.PI / 2 - 0.12).translate(1.25, 7.5, 0),
    new BoxGeometry(0.9, 0.09, 0.26).translate(2.6, 7.64, 0),
  ]);
  const poles = new InstancedMesh(pole, new MeshStandardMaterial({ color: '#1a2147', roughness: 0.5, metalness: 0.5 }), count);
  poles.frustumCulled = false;

  const lampAt = new Float32BufferAttribute(new Float32Array(count * 3), 3);
  const lampGeometry = new BufferGeometry().setAttribute('position', lampAt);
  const lamps = new Points(lampGeometry, glowMaterial(glow, '#ffb060', 6.5, night));
  lamps.frustumCulled = false;

  group.add(towers, signMesh, poles, lamps);

  const m = new Matrix4();
  const q = new Quaternion();
  const flip = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
  const p = new Vector3();
  const v = new Vector3();

  /**
   * `from` is the near end of the strip in world z, `run` how far the loop has scrolled, and
   * `rise` how much of the city has come up out of the ground, from 0 to 1.
   */
  const place = (from: number, run: number, rise: number) => {
    const up = (wait: number) => Math.max(0.0001, MathUtils.smoothstep(rise, wait, wait + 0.45));
    const at = (z: number) => from - ((((z - run) % length) + length) % length);
    blocks.forEach((b, i) => {
      towers.setMatrixAt(i, m.compose(p.set(b.x, 0, at(b.z)), q, v.set(b.w, b.h * up(b.wait), b.d)));
    });
    signs.forEach((s, i) => {
      const grown = up(s.wait);
      signMesh.setMatrixAt(i, m.compose(p.set(s.x, s.y * grown, at(s.z)), q, v.set(1.1, s.h * grown, 0.22)));
    });
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1;
      const z = at(Math.floor(i / 2) * LAMP_GAP + (side > 0 ? LAMP_GAP / 2 : 0));
      poles.setMatrixAt(i, m.compose(p.set(side * 7.6, 0, z), side < 0 ? q : flip, v.set(1, up(0.3), 1)));
      lampAt.setXYZ(i, side * 5, 7.5 * up(0.3), z);
    }
    towers.instanceMatrix.needsUpdate = signMesh.instanceMatrix.needsUpdate = poles.instanceMatrix.needsUpdate = true;
    lampAt.needsUpdate = true;
  };
  return { group, night, place };
}

/** Additive point light. `size` is its width in metres. */
export function glowMaterial(map: CanvasTexture, color: string, size: number, strength: { value: number }) {
  return new ShaderMaterial({
    uniforms: { uMap: { value: map }, uColor: { value: new Color(color) }, uSize: { value: size }, uStrength: strength, uHeight: glowHeight },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: `
      uniform float uSize, uHeight;
      varying float vFar;
      void main() {
        vec4 at = modelViewMatrix * vec4(position, 1.0);
        vFar = -at.z;
        gl_Position = projectionMatrix * at;
        gl_PointSize = uSize * projectionMatrix[1][1] * uHeight * 0.5 / max(0.5, -at.z);
      }`,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform vec3 uColor;
      uniform float uStrength;
      varying float vFar;
      void main() {
        float a = texture2D(uMap, gl_PointCoord).a;
        vec3 c = mix(uColor, vec3(1.0), a * a * 0.7);
        // Added straight in display values, which keeps the falloff soft to the edge.
        gl_FragColor = vec4(c * a * uStrength * exp(-vFar * 0.006), 1.0);
      }`,
  });
}

/** Drawing height in device pixels, which point sizes depend on. */
export const glowHeight = { value: 800 };
