import { Mesh, PlaneGeometry, Scene, Vector4, type UniformNode } from 'three/webgpu';
import {
  Fn, abs, clamp, float, int, interleavedGradientNoise, length, max, mix, normalLocal, normalize, positionWorld, reflector, screenCoordinate, screenUV,
  smoothstep, texture, uniform, vec2, vec3,
} from 'three/tsl';
import { CUT } from '../../camera';
import { buildLetters } from '../../letters';
import { buildDust } from '../air';
import { buildCar, HERO, poseCar } from '../cars';
import { buildDay, outdoors, type DaySpec } from '../day';
import type { Kit, MakeShot, Shot } from '../shot';
import { ROAD, tarmac } from '../tarmac';

/** The name stands this far down the road. */
const LETTERS_Z = -52;

type Place = UniformNode<'vec4', Vector4>;

/** A dried salt lake with a road across it. `drive` is how far along the car is. */
async function buildFlat(kit: Kit, spec: DaySpec, wet: number) {
  const [map, salt, street, asphalt, tone, puff] = await Promise.all([
    kit.sky(spec.sky), kit.picture('salt'), kit.picture('street'), kit.picture('asphalt'), kit.picture('asphalt-tone'), kit.picture('puff'),
  ]);
  const day = buildDay(map, spec);
  const drive = uniform(0);
  /** Things that stand on the ground and keep the sky's light off it: x, z along the road, half width, half depth. */
  const blocks: Place[] = Array.from({ length: 7 }, () => uniform(new Vector4(0, 1e5, 1, 1)));

  const p = positionWorld;
  const s = p.z.add(drive).toVar();
  const at = vec2(p.x, s).toVar();
  const turned = vec2(at.x.mul(0.8).add(at.y.mul(0.6)), at.y.mul(0.8).sub(at.x.mul(0.6)));
  const { color: tar, tilt: grain, broad, near, side } = tarmac({ street, asphalt, tone }, p.x, s);
  const wide = texture(street, turned.div(191).add(0.4)).toVar();

  // Salt plates at two sizes, mixed in patches, so that the picture never visibly repeats.
  const plates = texture(salt, at.div(9)).toVar();
  const others = texture(salt, turned.div(13.7).add(0.31)).toVar();
  const which = smoothstep(0.42, 0.58, broad.g).toVar();
  const slope = mix(plates.rg, others.rg, which).mul(2).sub(1).toVar();
  const high = mix(plates.b, others.b, which).toVar();

  // Road, with salt creeping in from both sides.
  const ragged = near.r.sub(0.5).mul(1.1).add(high.sub(0.3).mul(0.5));
  const road = smoothstep(0.16, -0.16, side.sub(ROAD).add(ragged.mul(0.5))).toVar();
  const dust = smoothstep(2.4, 0, float(ROAD).sub(side)).mul(0.5).add(smoothstep(0.52, 0.8, near.g.mul(0.6).add(broad.r.mul(0.5))).mul(0.35))
    .mul(smoothstep(0.2, 0.7, texture(asphalt, at.div(2)).b.oneMinus().add(near.b.mul(0.3)))).toVar();
  const tarred = mix(tar, vec3(0.6, 0.56, 0.52), dust);

  // Water lies in the low parts of some patches.
  const level = broad.r.mul(0.5).add(wide.r.mul(0.5)).add(wet).sub(high.mul(0.24)).toVar();
  const pool = smoothstep(0.535, 0.56, level).mul(road.oneMinus()).toVar();
  const damp = smoothstep(0.4, 0.55, level).mul(road.oneMinus()).toVar();
  const white = mix(vec3(0.6, 0.555, 0.51), vec3(0.8, 0.77, 0.73), smoothstep(0.15, 0.6, high)).mul(near.g.mul(0.25).add(0.82));
  const crust = mix(white, white.mul(vec3(0.5, 0.47, 0.45)), damp);
  const color = mix(crust, tarred, road).toVar();

  const rippled = slope.mul(1.15).add(grain.mul(0.2));
  const paved = grain.mul(0.4).mul(dust.mul(0.6).oneMinus());
  const tilt = mix(mix(rippled, paved, road), slope.mul(0.012), pool).toVar();
  const normal = normalize(vec3(tilt.x, 1, tilt.y)).toVar();
  const rough = mix(mix(float(0.82), 0.5, damp), 0.08, pool).toVar();

  const shade = Fn(() => {
    const open = float(1).toVar();
    for (const [i, b] of blocks.entries()) {
      const soft = i ? 3.2 : 0.75;
      const z = i ? b.y.sub(drive) : b.y;
      const q = abs(p.xz.sub(vec2(b.x, z))).sub(b.zw).add(i ? 0 : 0.25);
      const d = length(max(q, 0)).add(max(q.x, q.y).min(0));
      open.mulAssign(smoothstep(-0.25, soft, d).mul(i ? 0.6 : 0.9).add(i ? 0.4 : 0.1));
    }
    return open;
  })().toVar();

  // What stands on the lake shows upside down in the water, and faintly in damp salt.
  const mirror = reflector({ resolutionScale: kit.level.mirror, generateMipmaps: true, bounces: false });
  mirror.target.rotateX(-Math.PI / 2);
  const mirrored = Fn(() => {
    const far = clamp(length(p).div(90), 0, 1);
    const uv = screenUV.flipX().add(tilt.mul(vec2(0.03, 0.06)).mul(mix(1, 0.25, far)));
    const jitter = interleavedGradientNoise(screenCoordinate).sub(0.5);
    const spread = mix(0.05, 0.002, pool);
    const lod = mix(float(3.2), 0.2, pool);
    const tap = (k: number) => mirror.sample(uv.add(vec2(0, spread.mul(jitter.mul(0.5).add(k))))).level(lod).rgb.min(12);
    return tap(-0.5).add(tap(0)).add(tap(0.5)).div(3);
  })();
  const wetness = max(pool, damp.mul(0.5)).toVar();

  const material = outdoors(
    { ...day.air, gleam: (q, n, r) => mix(day.air.gleam(q, n, r), mirrored, wetness) },
    { color: color.mul(pool.mul(0.55).oneMinus()), rough, normal, open: shade, base: 0.022 },
  );
  const ground = new Mesh(new PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), material);
  ground.name = 'ground';
  ground.receiveShadow = true;
  ground.frustumCulled = false;
  ground.add(mirror.target);

  const scene = new Scene();
  const hero = buildCar(await kit.model('coupe'), HERO, day.air);
  day.lamp.shadow.mapSize.setScalar(kit.level.shadow);
  day.lamp.shadow.radius = 2.5;
  const trail = buildDust(puff, kit.level.spray, day, '#cdbfb2');
  trail.mesh.layers.set(1);
  scene.add(day.sky, day.lamp, day.lamp.target, ground, hero.group, trail.mesh);
  return { scene, day, drive, blocks, ground, hero, mirror, trail };
}

/** Opening: the name in weathered steel on a salt lake, with the sun going down behind it. */
export const makeOpening: MakeShot = async (kit) => {
  const flat = await buildFlat(kit, {
    sky: 'sunset', tint: [1.05, 0.82, 0.8], color: 1.5, cap: 2.4, hills: { high: 3.4, color: '#5a4a52', seed: 5, clear: 0.9 }, sunTurn: -10, sunLift: 4.5, sun: '#ffa24f', power: 7, disc: 0.45, body: 35, glow: 0.3,
    ground: '#b9aa9c', road: { color: '#2a2625', half: ROAD }, thick: 0.0011, layer: 60,
  }, 0);
  const { scene, day, drive, blocks, hero, trail } = flat;
  const steel = await kit.skins('paint', 1);

  const p = positionWorld;
  const s = p.z.add(drive);
  const n = normalize(normalLocal);
  // Plates are wrapped round each letter: the front by width, the sides by depth.
  const flank = smoothstep(0.45, 0.75, abs(n.x)).toVar();
  const uv = vec2(mix(p.x, s, flank), p.y.negate()).div(6.4).toVar();
  const layer = (t: NonNullable<typeof steel.colors>) => texture(t, uv).depth(int(0)).rgb;
  const paint = layer(steel.colors).toVar();
  const relief = steel.normals ? layer(steel.normals).toVar() : vec3(0.5, 0.5, 0.45);
  const across = mix(vec3(1, 0, 0), vec3(0, 0, 1), flank);
  const lean = relief.rg.mul(2).sub(1);
  const normal = normalize(n.add(across.mul(lean.x)).add(vec3(0, lean.y, 0)));
  // Salt blown against the foot, and deeper red than the scan's faded paint.
  const drift = smoothstep(0.9, 0.05, p.y.add(paint.r.mul(0.8)));
  const red = mix(paint.mul(vec3(1.05, 0.5, 0.55)), vec3(0.62, 0.57, 0.52), drift);
  const open = smoothstep(-1, 7, p.y).mul(0.45).add(0.55).mul(mix(1, 0.62, flank)).mul(smoothstep(-0.2, -0.9, n.y).mul(0.6).oneMinus());
  const sheet = outdoors(day.air, { color: red, rough: relief.b.mul(0.75).add(0.1), normal, open });

  let tall = kit.portrait();
  let name = build();
  function build() {
    const l = tall ? buildLetters(['MAN', 'AR'], 1, 12, 5, sheet) : buildLetters(['ARMAN'], 3, 12.5, 5, sheet);
    scene.add(l.group);
    // Footprint of each letter on the ground.
    const feet = l.group.children.filter((m) => m.position.y === 0) as Mesh[];
    blocks.slice(1).forEach((b, i) => {
      const m = feet[i];
      if (!m) return void b.value.set(0, 1e5, 1, 1);
      m.geometry.computeBoundingBox();
      const box = m.geometry.boundingBox!;
      b.value.set(m.position.x + (box.min.x + box.max.x) / 2, LETTERS_Z, (box.max.x - box.min.x) / 2, 2.5);
    });
    return l;
  }

  const shot: Shot = {
    scene,
    sun: day.toSun,
    film: {
      exposure: 0.62, balance: [1, 1, 1], color: 1.2, contrast: 0.7, shadows: [0.97, 0.96, 1.06], lights: [1.02, 1, 0.97],
      bloom: 0.22, corners: 0.35, sharp: 90, bokeh: 0.5, shafts: 0.05,
    },
    place({ z, dt, drive: d, travelled, speed, tall: now }) {
      if (now !== tall) {
        tall = now;
        scene.remove(name.group);
        for (const m of name.group.children) (m as Mesh).geometry.dispose();
        name = build();
      }
      drive.value = z;
      name.group.position.z = LETTERS_Z - z;
      poseCar(hero, d, d.x, 0, travelled, speed);
      trail.follow(d.x, speed, dt);
      blocks[0].value.set(d.x, 0, 0.93, 2.12);
      hero.lamps.value = 0.4;
      hero.brake.value = 0.35;
      day.aimSun(0, -26, 62);
    },
    dispose() {
      flat.mirror.dispose();
    },
  };
  return shot;
};

/** Contact: the car stands still and looks at a huge sun. */
export const makeLast: MakeShot = async (kit) => {
  const flat = await buildFlat(kit, {
    sky: 'last', tint: [0.98, 0.4, 0.33], color: 1.45, cap: 0.9, hills: { high: 2.6, color: '#4a3036', seed: 9, clear: 0.8 }, sunTurn: 0, sunLift: 6.2, sun: '#ff9a52', power: 6, disc: 8.5, body: 2.4, glow: 0.12,
    ground: '#b9aa9c', road: { color: '#2a2625', half: ROAD }, thick: 0.0011, layer: 60,
  }, 0.03);
  const { scene, day, drive, blocks, hero } = flat;
  return {
    scene,
    sun: day.toSun,
    film: {
      exposure: 0.72, balance: [1, 1, 1], color: 1.15, contrast: 0.6, shadows: [0.98, 0.94, 1.05], lights: [1.03, 1, 0.96],
      bloom: 0.25, corners: 0.4, sharp: 90, bokeh: 0.35, shafts: 0.04,
    },
    place({ t, z, drive: d, travelled, speed }) {
      drive.value = z;
      // Parked at an angle.
      poseCar(hero, d, d.x, 0, travelled, speed, t > CUT ? 0.62 : 0);
      blocks[0].value.set(d.x, 0, 1.3, 1.9);
      hero.lamps.value = 0.5;
      hero.brake.value = 0.35;
      day.aimSun(0, -4, 16);
    },
    dispose() {
      flat.mirror.dispose();
    },
  };
};
