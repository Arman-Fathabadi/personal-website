import { Group, InstancedMesh, MathUtils, Matrix4, Mesh, PlaneGeometry, Quaternion, Scene, Euler, Vector3, Vector4, type Node } from 'three/webgpu';
import {
  Fn, abs, attribute, clamp, float, fract, interleavedGradientNoise, length, max, mix, normalLocal, normalize, positionWorld, reflector, screenCoordinate, screenUV,
  int, smoothstep, step, texture, uniform, uniformArray, vec2, vec3,
} from 'three/tsl';
import { buildLetter } from '../../letters';
import { random } from '../../random';
import { buildCrates, DEEP, HIGH, LONG, type Crate } from '../boxes';
import { buildCar, HERO, poseCar } from '../cars';
import { buildDay, outdoors } from '../day';
import { live } from '../light';
import type { MakeShot, Shot } from '../shot';
import { Solid } from '../solid';
import { grain, ROAD, tarmac } from '../tarmac';

/** Place of the week along the road, and across it. */
const WEEK_AT = -884;
const WEEK_X = -17;
/** Edge of the quay, and the water's level below it. */
const QUAY = -31;
const SEA = -3.4;
const COLUMN = 5.68;
const PLINTH = 2;
/** What each day holds, from the ground up: how many hours, and which subject. One container is one hour. */
const DAYS: [hours: number, subject: number][][] = [
  [[2, 0], [1, 4], [2, 1], [1, 2]],
  [[1, 1], [3, 2], [1, 4], [2, 3], [1, 0]],
  [[2, 3], [2, 0], [1, 4], [1, 1]],
  [[1, 4], [2, 2], [2, 1], [1, 0], [2, 3]],
  [[3, 0], [1, 3], [1, 4]],
  [[1, 2], [2, 1]],
  [[2, 4]],
];
/** Paint of the five subjects: math, physics, english, history, code. */
const SUBJECTS = ['#a92a1a', '#cf7a17', '#143a5c', '#1b6f63', '#c9c3b3'];
const OTHERS = ['#5a1f1a', '#1d3348', '#3b4a3c', '#6b6f70', '#7c3a1c', '#24565c', '#8a7f6a', '#2b2f36'];
const { clamp: limit, lerp, smoothstep: ease } = MathUtils;

/** A ship-to-shore crane, about 60 m tall, with its arm over the water (towards -x). */
function crane() {
  const s = new Solid();
  for (const z of [-9, 9]) {
    s.bar([0, 0, z], [0, 36, z], 1.5).bar([-18, 0, z], [-18, 36, z], 1.5);
    s.bar([0, 11, z], [-18, 11, z], 1.3).bar([0, 36, z], [-18, 36, z], 1.4);
    s.bar([0, 36, z], [-18, 11, z], 0.8);
    s.bar([-18, 36, z * 0.4], [-14, 58, 0], 0.9).bar([0, 36, z * 0.4], [-14, 58, 0], 0.7);
  }
  for (const x of [0, -18]) s.bar([x, 2, -11], [x, 2, 11], 1.6).bar([x, 11, -9], [x, 11, 9], 1.1).bar([x, 36, -9], [x, 36, 9], 1.2);
  for (const z of [-2.4, 2.4]) s.box([82, 1.9, 0.8], [-26, 38, z], 0);
  for (let x = -66; x < 14; x += 5) s.box([0.5, 0.6, 5.4], [x, 38, 0], 0);
  s.bar([-14, 58, 0], [-62, 39, 0], 0.35).bar([-14, 58, 0], [-40, 39, 0], 0.35).bar([-14, 58, 0], [13, 39, 0], 0.35);
  s.box([9, 4.5, 6], [6, 41.5, 0], 1).box([3, 2.8, 2.6], [-30, 34.6, 3.4], 1);
  s.box([0.5, 0.5, 6.4], [-32, 20, 0], 1);
  for (const [a, c] of [[-0.8, -2], [-0.8, 2], [0.8, -2], [0.8, 2]]) s.bar([-32 + a, 20, c], [-32 + a, 37, c], 0.09);
  return s.build();
}

/** Hull and deckhouse of a container ship, `long` metres, along z. */
function ship(long: number) {
  const s = new Solid();
  const h = long / 2;
  const w = 15;
  const rows: [z: number, half: number][] = [[-h, 0.5], [-h * 0.94, w * 0.45], [-h * 0.84, w * 0.85], [-h * 0.7, w], [h * 0.9, w], [h, w * 0.85]];
  for (let i = 0; i + 1 < rows.length; i++) {
    const [[z0, a], [z1, b]] = [rows[i], rows[i + 1]];
    const top = 13;
    for (const [y0, y1, part, inset] of [[-2, 2.2, 1, 0.94], [2.2, top, 0, 1]] as const) {
      s.face([b * inset, y0, z1], [a * inset, y0, z0], [a, y1, z0], [b, y1, z1], part);
      s.face([-a * inset, y0, z0], [-b * inset, y0, z1], [-b, y1, z1], [-a, y1, z0], part);
    }
    s.face([-a, top, z0], [-b, top, z1], [b, top, z1], [a, top, z0], 0);
  }
  s.face([-w * 0.85, -2, h], [w * 0.85, -2, h], [w * 0.85, 13, h], [-w * 0.85, 13, h], 0);
  s.box([w * 1.9, 22, 9], [0, 24, h * 0.62], 2).box([w * 2.1, 3, 7], [0, 36, h * 0.62], 2).box([5, 9, 6], [0, 30, h * 0.82], 0);
  return s.build();
}

/** PrepTime: a container terminal on a clear morning. Every stack is a day, every container an hour of one subject. */
export const makeHarbour: MakeShot = async (kit) => {
  const { small } = kit.level;
  const [map, street, asphalt, tone, marks, land] = await Promise.all([
    kit.sky('morning'), kit.picture('street'), kit.picture('asphalt'), kit.picture('asphalt-tone'), kit.picture('marks'), kit.skins('land', 3),
  ]);
  const day = buildDay(map, {
    sky: 'morning', tint: [1.12, 1.06, 0.98], color: 0.86, cap: 4, hills: { high: 5, color: '#4b5a5c', seed: 33, clear: 0.42 },
    sunTurn: 121, sunLift: 34, sun: '#ffe6c4', power: 4.3, disc: 0.3, body: 0, glow: 0,
    ground: '#8f8a80', road: { color: '#302f2e', half: ROAD }, thick: 0.00125, layer: 60,
  });
  const drive = uniform(0);
  const p = positionWorld;
  const s = p.z.add(drive).toVar();
  const at = vec2(p.x, s).toVar();
  const turned = vec2(at.x.mul(0.8).add(at.y.mul(0.6)), at.y.mul(0.8).sub(at.x.mul(0.6))).toVar();

  /* Quay */
  const roadway = tarmac({ street, asphalt, tone }, p.x, s);
  const { near, broad, side } = roadway;
  const wide = texture(street, turned.div(43).add(0.3)).toVar();
  const road = smoothstep(0.03, -0.03, side.sub(ROAD)).toVar();
  const slabs = abs(fract(at.div(vec2(6.5, 7.5))).sub(0.5)).toVar();
  const joint = max(smoothstep(0.494, 0.4985, slabs.x), smoothstep(0.4945, 0.4985, slabs.y)).toVar();
  const cast = texture(land.colors, at.div(4.1)).depth(int(2)).rgb;
  const stone = mix(vec3(0.3, 0.29, 0.275), cast.mul(0.8), 0.35).mul(texture(tone, at.div(2.6)).r.mul(0.9).add(0.55));
  const stain = smoothstep(0.5, 0.85, near.r.mul(0.6).add(wide.b.mul(0.5)));
  const tyres = smoothstep(0.62, 0.35, abs(abs(p.x.add(QUAY * -0.36)).sub(1.1))).mul(near.g).mul(0.35);
  const slab = stone.mul(broad.g.mul(0.5).add(0.7)).mul(stain.mul(0.45).oneMinus()).mul(tyres.oneMinus()).mul(joint.mul(0.6).oneMinus());
  // Lines: a yellow border along the road, and the two crane rails by the water.
  const scuffed = smoothstep(0.25, 0.5, texture(asphalt, at.div(3.3)).b.mul(0.5).add(near.g.mul(0.7)));
  const yellow = step(abs(side.sub(ROAD + 0.75)), 0.09).add(step(abs(p.x.sub(QUAY + 1.6)), 0.12));
  const hatch = step(abs(p.x.add(12.4)), 0.9).mul(step(0.5, fract(p.x.add(s).div(1.7)))).mul(step(abs(s.sub(WEEK_AT)), 23)).mul(0.8);
  const rail = step(abs(p.x.sub(QUAY + 4)), 0.09).toVar();
  const painted = mix(slab, vec3(0.66, 0.4, 0.045), clamp(yellow.add(hatch), 0, 1).mul(scuffed).mul(0.85));
  const paved = mix(painted, roadway.color, road);
  // Last night's rain is still standing in the low places.
  const level = wide.r.mul(0.6).add(near.r.mul(0.25)).add(broad.b.mul(0.2)).sub(texture(asphalt, at.div(2)).b.mul(0.06)).sub(road.mul(0.1)).toVar();
  const pool = smoothstep(0.555, 0.585, level).toVar();
  const damp = smoothstep(0.42, 0.56, level).toVar();
  const tilt = mix(roadway.tilt.mul(0.4).add(grain(asphalt, turned.div(1.7)).mul(0.25)), vec2(0), pool).toVar();
  const normal = normalize(vec3(tilt.x, 1, tilt.y)).toVar();

  const mirror = reflector({ resolutionScale: kit.level.mirror, generateMipmaps: true, bounces: false });
  mirror.target.rotateX(-Math.PI / 2);
  const mirrored = Fn(() => {
    const uv = screenUV.flipX().add(tilt.mul(vec2(0.03, 0.06)));
    const jitter = interleavedGradientNoise(screenCoordinate).sub(0.5);
    const spread = mix(0.05, 0.0015, pool);
    const lod = mix(float(3.2), 0, pool);
    const tap = (k: number) => mirror.sample(uv.add(vec2(0, spread.mul(jitter.mul(0.5).add(k))))).level(lod).rgb.min(8);
    return tap(-0.5).add(tap(0)).add(tap(0.5)).div(3);
  })();
  const wetness = max(pool, damp.mul(0.35)).toVar();
  const foot = uniform(new Vector4(0, 0, 0.93, 2.12));
  const week = uniform(0);
  const shade = Fn(() => {
    const under = (x: Node<'float'>, z: Node<'float'>, w: number | Node<'float'>, d: number | Node<'float'>, soft: number, least: number) => {
      const q = abs(p.xz.sub(vec2(x, z))).sub(vec2(w, d));
      return smoothstep(-0.25, soft, length(max(q, 0)).add(max(q.x, q.y).min(0))).mul(1 - least).add(least);
    };
    return under(foot.x, foot.y, float(0.68), float(1.87), 0.75, 0.1).mul(under(float(WEEK_X), week, float(2), float(20.5), 4.5, 0.45));
  })().toVar();
  const ground = new Mesh(
    new PlaneGeometry(400, 1500).rotateX(-Math.PI / 2).translate(200 + QUAY, 0, 0),
    outdoors(
      { ...day.air, gleam: (q, n, r) => mix(day.air.gleam(q, n, r), mirrored, wetness) },
      {
        color: mix(paved.mul(damp.mul(0.45).oneMinus()).mul(pool.mul(0.35).oneMinus()), vec3(0.2), rail),
        rough: mix(mix(float(0.86), 0.5, damp), 0.06, pool), normal, open: shade, base: 0.022,
      },
    ),
  );
  ground.name = 'ground';
  ground.receiveShadow = true;
  ground.frustumCulled = false;
  ground.add(mirror.target);

  /* Water */
  const t = live.time;
  const chop = (d: number, vx: number, vy: number) => texture(asphalt, at.div(d).add(vec2(t.mul(vx), t.mul(vy)))).rg.sub(0.5);
  const swell = texture(street, at.div(90).add(t.mul(0.004))).r;
  const calm = smoothstep(500, 30, length(p));
  const waves = chop(19, 0.009, 0.004).mul(0.9).add(chop(7.3, -0.016, 0.02).mul(0.6)).add(texture(street, turned.div(31).add(t.mul(0.008))).rg.sub(0.45).mul(0.35)).mul(calm.mul(0.5).add(0.5)).mul(swell.add(0.5));
  const water = new Mesh(
    new PlaneGeometry(1400, 2400).rotateX(-Math.PI / 2).translate(-700 + QUAY, SEA, 0),
    outdoors(day.air, {
      color: mix(vec3(0.012, 0.05, 0.058), vec3(0.02, 0.075, 0.08), swell), rough: float(0.12),
      normal: normalize(vec3(waves.x.mul(0.35), 1, waves.y.mul(0.35))), base: 0.02,
    }),
  );
  water.frustumCulled = false;

  /* Things that stand along the road of the film */
  const terminal = new Group();
  const n = normalize(normalLocal);
  const part = attribute('part', 'float') as unknown as Node<'float'>;
  const paint = (colors: string[], rough = 0.5) => {
    const list = uniformArray(colors.map((c) => {
      const v = parseInt(c.slice(1), 16);
      const lin = (x: number) => ((x / 255 + 0.055) / 1.055) ** 2.4;
      return new Vector3(lin(v >> 16), lin((v >> 8) & 255), lin(v & 255));
    }));
    const own = list.element(int(part.add(0.5))) as unknown as Node<'vec3'>;
    const dirt = texture(street, vec2(p.x.add(s), p.y).div(11));
    return outdoors(day.air, { color: own.mul(dirt.g.mul(0.5).add(0.72)), rough: float(rough), normal: n });
  };
  const add = (mesh: Mesh, x: number, y: number, z: number) => {
    mesh.position.set(x, y, z);
    mesh.frustumCulled = false;
    terminal.add(mesh);
    return mesh;
  };
  // Quay wall with fenders
  const wall = new Solid();
  wall.face([0, -6, -750], [0, -6, 750], [0, 0, 750], [0, 0, -750]);
  for (let z = -700; z < 700; z += 14) wall.box([0.7, 2.4, 1.6], [-0.3, -1.5, z], 1);
  add(new Mesh(wall.build(), paint(['#8d887e', '#17181a'], 0.9)), QUAY, 0, WEEK_AT);
  const lift = crane();
  const blue = paint(['#2b5f86', '#c9ccca']);
  const red = paint(['#a8402c', '#d6d2c6']);
  for (const [i, z] of [-742, -1010, -1062, -1150, -1240].entries()) {
    const c = add(new Mesh(lift, i % 2 ? red : blue), QUAY + 22, 0, z);
    c.castShadow = true;
  }
  // Another terminal across the water
  for (const [i, z] of [-1150, -1075, -1010, -905, -835, -700, -640].entries()) {
    const c = add(new Mesh(lift, i % 3 ? blue : red), -520, 0, z);
    c.rotation.y = Math.PI;
  }
  const far = new Solid().box([160, 4, 1500], [-90, -1.4, 0]);
  for (let i = 0, r = random(3); i < 16; i++) far.box([40 + r() * 30, 9 + r() * 14, 40 + r() * 50], [-70 - r() * 60, 6, -700 + i * 92], 0);
  add(new Mesh(far.build(), paint(['#9a9a94'], 0.9)), -470, 0, WEEK_AT);
  add(new Mesh(ship(210), paint(['#1c3a52', '#7a2418', '#d8d6cd'])), -215, SEA, WEEK_AT - 52);

  /* Containers */
  const rand = random(19);
  const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)];
  const maps = { marks, street, asphalt };
  const yard: Crate[] = [];
  const stack = (x: number, z: number, high: number) => {
    for (let i = 0; i < high; i++) yard.push({ at: [x + (rand() - 0.5) * 0.08, HIGH / 2 + 0.02 + i * (HIGH + 0.02), z + (rand() - 0.5) * 0.12], color: rand() < 0.3 ? pick(SUBJECTS) : pick(OTHERS), mark: 5 + Math.floor(rand() * 3) });
  };
  const lanes = small ? 2 : 4;
  for (let z = -680; z > -1260; z -= LONG + 0.5) {
    // Gaps let vehicles through.
    if (Math.abs((z % 46) + 23) < 4) continue;
    if (z > -846 || z < -934) for (let k = 0; k < lanes; k++) stack(-12.6 - k * (DEEP + 0.35), z, 2 + Math.floor(rand() * 3.6));
    if (z > -795 || z < -985) for (let k = 0; k < lanes; k++) stack(12.6 + k * (DEEP + 0.35), z, 1 + Math.floor(rand() * 4.4));
  }
  terminal.add(buildCrates(yard, maps, day.air, !small));
  const cargo: Crate[] = [];
  for (let row = 0; row < 24; row++) {
    const high = 3 + Math.floor(rand() * 4);
    if (row === 19 || row === 20) continue;
    for (let k = 0; k < high; k++) cargo.push({ at: [-203, 13.4 + SEA + k * HIGH * 1.1, WEEK_AT - 52 - 76 + row * 7.4], color: pick([...OTHERS, ...SUBJECTS]), mark: -1 });
  }
  const freight = buildCrates(cargo, maps, day.air, false);
  freight.castShadow = false;
  terminal.add(freight);

  type Hour = { home: Vector3; wait: number; sway: number };
  const hours: Hour[] = [];
  const crates: Crate[] = [];
  DAYS.forEach((d, column) => {
    let row = 0;
    for (const [count, subject] of d)
      for (let i = 0; i < count; i++, row++) {
        const home = new Vector3(WEEK_X + (rand() - 0.5) * 0.05, PLINTH + HIGH / 2 + row * (HIGH + 0.02), WEEK_AT - (column - 3) * COLUMN + (rand() - 0.5) * 0.06);
        // Lower rows land first, and no two days finish together.
        hours.push({ home, wait: limit(row * 0.075 + rand() * 0.07, 0, 0.62), sway: rand() * 9 });
        crates.push({ at: home.toArray(), color: SUBJECTS[subject], mark: subject });
      }
  });
  const pile = buildCrates(crates, maps, day.air, true);
  terminal.add(pile);
  // Four ropes hold each container until it lands.
  const rope = new Solid();
  for (const a of [-0.9, 0.9]) for (const c of [-2.4, 2.4]) rope.bar([a, HIGH / 2 + 0.5, c], [a * 0.8, 74, c * 0.8], 0.035, 0);
  rope.box([1.9, 0.28, 5.1], [0, HIGH / 2 + 0.32, 0], 1).box([2.3, 0.2, 0.3], [0, HIGH / 2 + 0.16, 2.45], 1).box([2.3, 0.2, 0.3], [0, HIGH / 2 + 0.16, -2.45], 1);
  const ropes = new InstancedMesh(rope.build(), paint(['#1b1c1e', '#d29a12']), hours.length);
  ropes.frustumCulled = false;
  ropes.castShadow = true;
  terminal.add(ropes);
  const m = new Matrix4();
  const q = new Quaternion();
  const e = new Euler();
  const v = new Vector3();
  const one = new Vector3(1, 1, 1);
  const none = new Matrix4().makeScale(0, 0, 0);
  /** `sorted` runs from 0, everything in the air, to 1, the finished week. */
  const lower = (sorted: number, time: number) => {
    hours.forEach((h, i) => {
      const f = limit((sorted - h.wait) / 0.36, 0, 1);
      const left = (1 - f) ** 1.9;
      const swing = Math.min(1, left * 4);
      v.set(h.home.x + Math.sin(time * 0.7 + h.sway) * 0.25 * swing, h.home.y + left * 62, h.home.z + Math.sin(time * 0.53 + h.sway * 2) * 0.3 * swing);
      q.setFromEuler(e.set(0, Math.sin(time * 0.4 + h.sway) * 0.09 * swing, 0));
      pile.setMatrixAt(i, m.compose(v, q, one));
      ropes.setMatrixAt(i, f < 1 ? m : none);
    });
    pile.instanceMatrix.needsUpdate = ropes.instanceMatrix.needsUpdate = true;
  };

  // The days, painted on the low wall that the containers stand on.
  const block = new Solid();
  for (let c = 0; c < 7; c++) block.box([DEEP + 0.5, PLINTH, COLUMN - 0.05], [0, PLINTH / 2, (c - 3) * COLUMN]);
  const plinthAt = mix(mix(vec2(p.x, p.y), vec2(s, p.y), step(0.5, abs(n.x))), vec2(p.x, s), step(0.5, abs(n.y))).div(3.4);
  const concrete = outdoors(day.air, {
    color: mix(texture(land.colors, plinthAt).depth(int(2)).rgb, vec3(0.3), 0.4).mul(1.15).mul(texture(street, plinthAt.div(4)).r.mul(0.6).add(0.62)).mul(smoothstep(0, 0.7, p.y).mul(0.25).add(0.75)),
    rough: float(0.88), normal: n, open: smoothstep(-0.2, 1.4, p.y).mul(0.4).add(0.6),
  });
  const base = add(new Mesh(block.build(), concrete), WEEK_X, 0, WEEK_AT);
  base.castShadow = base.receiveShadow = true;
  const chalk = texture(asphalt, vec2(s, p.y).div(1.6)).b;
  const ink = outdoors(day.air, { color: vec3(0.74, 0.73, 0.69).mul(smoothstep(0.1, 0.5, chalk.add(texture(street, vec2(s, p.y).div(5)).g.mul(0.4))).mul(0.5).add(0.5)), rough: float(0.7), normal: vec3(1, 0, 0) });
  [...'MTWTFSS'].forEach((letter, d) => {
    const mesh = buildLetter(letter, 1.15, 0.03, ink);
    mesh.geometry.rotateY(Math.PI / 2);
    mesh.position.set(WEEK_X + (DEEP + 0.5) / 2 + 0.012, 0.42, WEEK_AT - (d - 3) * COLUMN);
    terminal.add(mesh);
  });
  // Tall lamps along the road
  const lamp = new Solid().bar([0, 0, 0], [0, 26, 0], 0.34).box([2.6, 0.35, 0.9], [0, 26, 0], 1).box([0.9, 0.9, 0.9], [0, 0.45, 0], 1);
  const poles = new InstancedMesh(lamp.build(), paint(['#8b9092', '#c9ccca']), 9);
  for (let i = 0; i < 9; i++) poles.setMatrixAt(i, m.makeTranslation(i % 2 ? -8.4 : 8.6, 0, [-716, -752, -790, -828, -948, -990, -1034, -1080, -1126][i]));
  poles.castShadow = true;
  poles.frustumCulled = false;
  terminal.add(poles);

  const scene = new Scene();
  const hero = buildCar(await kit.model('coupe'), HERO, day.air);
  day.lamp.shadow.mapSize.setScalar(kit.level.shadow);
  day.lamp.shadow.radius = 2;
  scene.add(day.sky, day.lamp, day.lamp.target, ground, water, terminal, hero.group);

  let sorted = -1;
  const shot: Shot = {
    scene,
    film: {
      exposure: 0.8, balance: [1, 1, 1], color: 1.12, contrast: 0.75, shadows: [0.96, 0.99, 1.04], lights: [1.02, 1, 0.98],
      bloom: 0.12, corners: 0.3, sharp: 160, bokeh: 0.4, shafts: 0,
    },
    place({ t: film, z, time, drive: d, travelled, speed }) {
      drive.value = z;
      terminal.position.z = -z;
      week.value = WEEK_AT - z;
      poseCar(hero, d, d.x, 0, travelled, speed);
      foot.value.set(d.x, 0, 0.93, 2.12);
      hero.lamps.value = 0.3;
      hero.brake.value = 0.2;
      const next = ease(film, 2.42, 2.92);
      if (next !== sorted || next < 1) lower((sorted = next), time);
      // Shadows follow the car, but keep the whole week in view once it is close.
      const focus = lerp(-24, WEEK_AT - z, ease(film, 2.55, 2.75) * (1 - ease(film, 3.2, 3.4)));
      day.aimSun(-6, focus, 46);
    },
    dispose() {
      mirror.dispose();
    },
  };
  return shot;
};
