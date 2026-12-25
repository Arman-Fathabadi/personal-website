import { Mesh, MeshStandardNodeMaterial, PlaneGeometry, type Texture, type UniformNode, type Vector4 } from 'three/webgpu';
import {
  Fn, abs, clamp, exp, float, floor, fract, fwidth, length, max, mix, normalize, positionWorld, reflector, screenUV, sin,
  interleavedGradientNoise, output, screenCoordinate, smoothstep, step, texture, transformNormalToView, vec2, vec3, vec4,
} from 'three/tsl';
import { PAVING, SKINS, skinColor, skinNormal, type Skins } from './skins';
import { bump, fresnel, haze, live, LOOP, ROAD_HALF, scatter, street, streetLight, WALK } from './light';

/** Cross-section of the street, pulled along its length: pavement, kerb, road, kerb, pavement. */
function section() {
  const profile = [[-ROAD_HALF - WALK, 0.14], [-ROAD_HALF - 0.05, 0.14], [-ROAD_HALF, 0.11], [-ROAD_HALF, 0], [0, 0]];
  const full = [...profile, ...profile.slice(0, -1).reverse().map(([x, y]) => [-x, y])];
  const shape = new PlaneGeometry(1, LOOP + 60, full.length - 1, 1).rotateX(-Math.PI / 2);
  const at = shape.attributes.position;
  for (let i = 0; i < at.count; i++) at.setXYZ(i, full[i % full.length][0], full[i % full.length][1], at.getZ(i));
  return shape;
}

export type RoadMaps = { asphalt: Texture; tone: Texture; street: Texture; skins: Skins };
export type Footprint = UniformNode<'vec4', Vector4>;

/**
 * The wet street: worn asphalt with puddles, markings and a kerb, mirroring everything above it.
 * `cars` are the footprints (x, z, half width, half length) that keep light off the ground below them.
 */
export function buildRoad(maps: RoadMaps, cars: Footprint[], mirrorScale: number, taps: number) {
  const p = positionWorld;
  const s = street(p);
  const at = vec2(p.x, s);
  const material = new MeshStandardNodeMaterial();

  const macro = texture(maps.street, at.div(24)).toVar();
  const macro2 = texture(maps.street, at.div(vec2(57.6, 72)).add(0.37)).toVar();
  const fine = texture(maps.asphalt, at.div(2)).toVar();
  const fine2 = texture(maps.asphalt, at.div(4.8).add(0.21)).toVar();
  const side = abs(p.x);
  const road = smoothstep(ROAD_HALF + 0.02, ROAD_HALF - 0.02, side);

  // Tyres polish two tracks per lane, and water settles in them and along the kerb.
  const lane = abs(fract(side.div(3.6)).sub(0.5));
  const track = smoothstep(0.11, 0, abs(lane.sub(0.24)));
  const gutter = smoothstep(ROAD_HALF - 1.3, ROAD_HALF, side).mul(road);
  const level = macro.r.mul(0.55).add(macro2.r.mul(0.45)).add(track.mul(0.05)).add(gutter.mul(0.16)).sub(fine.b.mul(0.07));
  const puddle = smoothstep(0.56, 0.64, level).mul(mix(0.35, 1, road)).toVar();

  // Rings where drops land in the standing water.
  const ripple = Fn(() => {
    const sum = vec2(0).toVar();
    for (const [size, speed, seed] of [[0.32, 1.7, 0], [0.47, 1.35, 31]]) {
      const q = at.div(size);
      const cell = floor(q);
      const beat = live.time.mul(speed).add(scatter(cell.add(seed)).x.mul(9));
      const where = scatter(cell.add(seed).add(floor(beat).mul(7.7))).mul(0.5).add(0.25);
      const d = fract(q).sub(where);
      const r = length(d).max(0.001);
      const age = fract(beat);
      const ring = sin(r.sub(age.mul(0.42)).mul(46)).mul(smoothstep(0.1, 0, abs(r.sub(age.mul(0.42)))));
      sum.addAssign(d.div(r).mul(ring).mul(age.oneMinus()).mul(smoothstep(0.5, 0.3, r)));
    }
    return sum.mul(exp(p.z.abs().mul(-0.05)));
  })();

  const rough = bump(maps.asphalt, at.div(2)).mul(0.55).add(bump(maps.asphalt, at.div(4.8).add(0.21)).mul(0.1));
  const tilt = mix(rough, ripple.mul(0.22), puddle).toVar();
  const paving = vec2(PAVING, SKINS[PAVING][1]);
  const slabs = skinNormal(maps.skins, vec2(s, p.x), paving, vec3(0, 1, 0), vec3(0, 0, 1));
  const normal = normalize(mix(slabs, vec3(tilt.x, 1, tilt.y), road)).toVar();

  // Colour
  const tone = texture(maps.tone, at.div(2)).r;
  const crack = macro.b.mul(macro2.g.mul(0.6).add(0.4));
  const patch = step(0.62, macro2.g).mul(0.12);
  const asphalt = vec3(0.075, 0.074, 0.076)
    .mul(tone.mul(1.5).add(0.25)).mul(macro.g.mul(0.7).add(0.65)).mul(track.mul(-0.22).add(1)).mul(patch.oneMinus())
    .mul(crack.mul(0.75).oneMinus());
  const walk = skinColor(maps.skins, vec2(s, p.x), paving).mul(macro.g.mul(0.8).add(0.4)).mul(0.75);
  // Paint wears off where the stones stand proud.
  const worn = smoothstep(0.2, 0.55, fine2.b.mul(0.5).add(macro.g.mul(0.75)).sub(crack.mul(0.5)));
  const dash = step(abs(side.sub(3.6)), 0.07).mul(step(fract(s.div(9)), 0.4));
  const middle = step(abs(side.sub(0.16)), 0.06);
  const crossing = step(abs(s.add(LOOP).mod(144).sub(72)), 1.6).mul(step(fract(p.x.div(1.2)), 0.5)).mul(step(side, ROAD_HALF - 0.6));
  const mark = max(max(dash, crossing).mul(0.62), middle.mul(0.55)).mul(worn).mul(road);
  const markColor = mix(vec3(0.62, 0.62, 0.58), vec3(0.72, 0.42, 0.05), middle);
  // Round covers in the road every so often.
  const hole = vec2(p.x.sub(1.9), fract(s.div(36)).sub(0.4).mul(36));
  const lid = smoothstep(0.42, 0.4, length(hole));
  const rim = smoothstep(0.03, 0, abs(length(hole).sub(0.4)));
  const tread = step(0.5, fract(hole.x.mul(9))).mul(step(0.5, fract(hole.y.mul(9)))).mul(smoothstep(0.05, 0.01, fwidth(hole.y)));
  let albedo = mix(walk, asphalt, road);
  albedo = mix(albedo, markColor, mark);
  albedo = mix(albedo, vec3(0.05).add(tread.mul(0.05)).sub(rim.mul(0.04)), lid);
  // Wet stone is darker than dry stone.
  albedo = albedo.mul(mix(0.5, 0.2, puddle));

  // Shade under each car
  const shade = Fn(() => {
    const open = float(1).toVar();
    for (const c of cars) {
      const q = abs(p.xz.sub(c.xy)).sub(c.zw).add(0.25);
      const d = length(max(q, 0)).add(max(q.x, q.y).min(0));
      open.mulAssign(smoothstep(-0.25, 0.75, d).mul(0.93).add(0.07));
    }
    return open;
  })().toVar();

  // Reflection: several taps, spread up and down, because a rough wet road smears lights into streaks.
  const mirror = reflector({ resolutionScale: mirrorScale, generateMipmaps: true, bounces: false });
  mirror.target.rotateX(-Math.PI / 2);
  const mirrored = Fn(() => {
    const far = clamp(p.sub(vec3(0)).length().div(60), 0, 1);
    const uv = screenUV.flipX().add(tilt.mul(vec2(0.022, 0.05)).mul(mix(1, 0.3, far)));
    const spread = mix(0.15, 0.006, puddle);
    const lod = mix(float(taps > 4 ? 3.4 : 3.8), 0.4, puddle);
    const jitter = interleavedGradientNoise(screenCoordinate).mul(2).sub(1);
    const sum = vec3(0).toVar();
    let total = 0;
    for (let i = 0; i < taps; i++) {
      const k = ((i + 0.5) / taps) * 2 - 1;
      const w = 1 - Math.abs(k) * 0.75;
      total += w;
      const tap = mirror.sample(uv.add(vec2(0, spread.mul(jitter.mul(0.7).div(taps).add(k))))).level(lod) as unknown as ReturnType<typeof vec3>;
      sum.addAssign(tap.rgb.min(16).mul(w));
    }
    return sum.div(total);
  })();
  const shine = fresnel(normalize(mix(vec3(0, 1, 0), normal, 0.5)), 0.03).mul(mix(0.95, 1, puddle)).mul(mix(0.6, 1, road));

  material.colorNode = albedo.mul(shade);
  material.roughnessNode = mix(0.78, 0.42, puddle);
  material.metalnessNode = float(0);
  material.normalNode = transformNormalToView(normal);
  material.envMapIntensity = 0;
  material.emissiveNode = albedo.mul(streetLight(p, normal)).mul(shade).add(mirrored.mul(shine));
  material.outputNode = Fn(() => {
    return vec4(haze(output.rgb, p), 1);
  })();

  const mesh = new Mesh(section(), material);
  mesh.position.z = 100;
  mesh.name = 'ground';
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.add(mirror.target);
  mirror.target.position.z = -100;
  return { mesh, mirror };
}
