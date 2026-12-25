import { Euler, Group, InstancedMesh, LatheGeometry, MathUtils, Matrix4, Mesh, Quaternion, Scene, Vector2, Vector3, Vector4 } from 'three/webgpu';
import {
  Fn, abs, atan, clamp, cross, dFdx, dFdy, dot, float, fract, fwidth, length, max, mix, normalLocal, normalize, positionGeometry, positionWorld, sign, smoothstep, step, texture,
  uniform, varying, vec2, vec3,
} from 'three/tsl';
import { random } from '../../random';
import { buildDust } from '../air';
import { buildCar, HERO, poseCar } from '../cars';
import { buildDay, outdoors, type Air } from '../day';
import { live } from '../light';
import type { MakeShot, Shot } from '../shot';
import { graded, ground as sheet } from '../solid';
import { ROAD, tarmac } from '../tarmac';

const COINS_AT = -1100;
const COINS_X = 14.5;
/** Coins per stack, nearest first, so the chart climbs from left to right on screen. */
const STACKS = [31, 22, 17, 9, 12, 7];
const RADIUS = 3.7;
const THICK = 0.82;
const APART = 9.6;
const { clamp: limit, lerp, smoothstep: ease } = MathUtils;

/** Smooth random heights from -1 to 1. */
function noise(seed: number) {
  const rand = random(seed);
  const size = 64;
  const grid = Float32Array.from({ length: size * size }, () => rand() * 2 - 1);
  const at = (i: number, j: number) => grid[(((j % size) + size) % size) * size + (((i % size) + size) % size)];
  return (x: number, y: number) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const u = x - i;
    const v = y - j;
    const a = u * u * (3 - 2 * u);
    const b = v * v * (3 - 2 * v);
    return lerp(lerp(at(i, j), at(i + 1, j), a), lerp(at(i, j + 1), at(i + 1, j + 1), a), b);
  };
}

/** Height of the desert at a place along the road: flat by the road and around the coins, dunes with sharp crests further out. */
function desert() {
  const a = noise(5);
  const b = noise(8);
  /** Wind side rises gently, the other side falls as steep as sand can lie. */
  const dune = (k: number) => {
    const f = k - Math.floor(k);
    return f < 0.7 ? (f / 0.7) ** 1.35 : (1 - (f - 0.7) / 0.3) ** 1.15;
  };
  return (x: number, z: number) => {
    const side = Math.abs(x);
    const clear = Math.min(ease(z, -1185, -1240) + ease(z, -1080, -1030), 1);
    const left = ease(side, x < 0 ? 12 : lerp(34, 12, clear), x < 0 ? 95 : lerp(115, 90, clear));
    const low = ease(side, ROAD + 0.5, ROAD + 9) * (0.28 + 0.4 * a(x / 9, z / 9) + 0.1);
    if (left <= 0) return low;
    const warp = a(x / 95, z / 95) * 0.85 + b(x / 34, z / 34) * 0.16;
    const big = dune((x * 0.42 * Math.sign(x || 1) - z) / 104 + warp) * (17 + 9 * b(x / 150 + 7, z / 150));
    const small = dune((x * -0.35 - z) / 37 + b(x / 48, z / 48) * 0.7) * (3.2 + 2.2 * a(x / 60, z / 60 + 9));
    return low + left * (big + small * 0.75);
  };
}

/** Budget Wizer: huge gold coins sort themselves into a bar chart between desert dunes. */
export const makeDunes: MakeShot = async (kit) => {
  const { small } = kit.level;
  const [map, street, asphalt, tone, sand, face, puff] = await Promise.all([
    kit.sky('noon'), kit.picture('street'), kit.picture('asphalt'), kit.picture('asphalt-tone'), kit.picture('sand'), kit.picture('coin'), kit.picture('puff'),
  ]);
  const SAND = '#cfa97c';
  const day = buildDay(map, {
    sky: 'noon', tint: [0.98, 0.98, 1], color: 1.05, cap: 5, hills: { high: 3.4, color: '#a88a68', seed: 47, clear: 0.5 },
    sunTurn: -138, sunLift: 33, sun: '#fff0d8', power: 5, disc: 0.3, body: 0, glow: 0,
    ground: SAND, road: { color: '#4a433b', half: ROAD - 0.4 }, thick: 0.0009, layer: 50,
  });
  const drive = uniform(0);
  const p = positionWorld;
  const s = p.z.add(drive).toVar();
  const at = vec2(p.x, s).toVar();
  const turned = vec2(at.x.mul(0.8).add(at.y.mul(0.6)), at.y.mul(0.8).sub(at.x.mul(0.6))).toVar();
  const stacks = STACKS.map((_, i) => uniform(new Vector4(COINS_X, COINS_AT - i * APART, RADIUS, 0)));
  const foot = uniform(new Vector2());

  /* Sand and road */
  const roadway = tarmac({ street, asphalt, tone }, p.x, s);
  const { near, broad, side } = roadway;
  const n = normalize(normalLocal).toVar();
  const away = length(p).toVar();
  const ripples = texture(sand, at.div(4)).toVar();
  const others = texture(sand, turned.div(5.3).add(0.3)).toVar();
  const bigger = texture(sand, turned.div(27)).toVar();
  const which = smoothstep(0.4, 0.6, broad.g).toVar();
  const ripple = mix(ripples.rg, others.rg, which).mul(2).sub(1).mul(smoothstep(120, 25, away)).add(bigger.rg.mul(2).sub(1).mul(0.55)).toVar();
  const crest = mix(ripples.b, others.b, which);
  // Steep sides have just slid down, so they are smooth.
  const steep = smoothstep(0.93, 0.8, n.y);
  const base = mix(vec3(0.6, 0.405, 0.215), vec3(0.74, 0.54, 0.32), near.g.mul(0.5).add(broad.g.mul(0.5))).mul(crest.mul(0.16).add(0.92));
  const ragged = near.r.sub(0.5).mul(3.2).add(texture(street, turned.div(6)).r.sub(0.5).mul(0.9));
  const covered = smoothstep(-0.35, 0.3, side.sub(ROAD - 0.9).add(ragged)).toVar();
  // Thin sand blows across the road.
  const t = live.time;
  const gust = texture(street, vec2(p.x.div(9).sub(t.mul(0.21)), s.div(34).add(t.mul(0.05)))).r.mul(texture(street, vec2(p.x.div(23).sub(t.mul(0.13)), s.div(80))).g);
  const film = max(smoothstep(0.24, 0.5, gust).mul(0.4), smoothstep(0.55, 0.85, near.b.mul(0.5).add(broad.r.mul(0.6))).mul(0.55)).toVar();
  const dusty = mix(roadway.color.mul(1.25), base, clamp(film.add(smoothstep(3, 0.4, float(ROAD).sub(side)).mul(0.3)), 0, 0.9));
  const color = mix(dusty, base, covered);
  const tilt = mix(roadway.tilt.mul(0.4), ripple.mul(mix(1.05, 0.25, steep)), covered).toVar();
  const normal = normalize(n.add(vec3(tilt.x, 0, tilt.y))).toVar();
  const open = Fn(() => {
    const q = abs(p.xz.sub(foot)).sub(vec2(0.93, 2.12)).add(0.25);
    const out = smoothstep(-0.25, 0.75, length(max(q, 0)).add(max(q.x, q.y).min(0))).mul(0.9).add(0.1).toVar();
    for (const c of stacks) out.mulAssign(smoothstep(-0.3, 4.2, length(at.sub(c.xy)).sub(c.z)).mul(0.6).add(0.4));
    return out;
  })();
  const material = outdoors(day.air, { color, rough: float(0.92), normal, open, base: 0.02 });
  const height = desert();
  const cell = small ? 2.6 : 1.5;
  const land = new Mesh(
    await sheet(graded(cell, small ? 60 : 110, 700), graded(cell, small ? 90 : 130, 760).map((z) => z - 1130), kit.rest, height),
    material,
  );
  land.frustumCulled = false;
  land.name = 'ground';
  land.castShadow = land.receiveShadow = true;

  /* Coins */
  const h = THICK / 2;
  const r = RADIUS;
  const profile = [[0, -h + 0.06], [r * 0.9, -h + 0.06], [r * 0.925, -h], [r * 0.975, -h], [r, -h + 0.07], [r, h - 0.07], [r * 0.975, h], [r * 0.925, h], [r * 0.9, h - 0.06], [0, h - 0.06]];
  const disc = new LatheGeometry(profile.map(([x, y]) => new Vector2(x, y)), small ? 48 : 96).toNonIndexed();
  disc.computeVertexNormals();
  const local = varying(positionGeometry, 'vCoin');
  const gold = (() => {
    const round = normalize(normalLocal);
    // Which way the coin's own axes point, worked out from how its picture lies on the screen.
    const uv = vec2(local.x, local.z).div(r * 2).add(0.5);
    const dp1 = dFdx(p);
    const dp2 = dFdy(p);
    const d1 = dFdx(uv);
    const d2 = dFdy(uv);
    const a = cross(dp2, round);
    const b = cross(round, dp1);
    const tx = a.mul(d1.x).add(b.mul(d2.x));
    const ty = a.mul(d1.y).add(b.mul(d2.y));
    const scale = max(dot(tx, tx), dot(ty, ty)).max(1e-12).inverseSqrt();
    const lying = step(h - 0.075, abs(local.y)).mul(smoothstep(r * 0.985, r * 0.97, length(local.xz))).toVar();
    // The relief ends where the rim of the model begins.
    const print = texture(face, vec2(local.x, local.z.mul(sign(local.y).negate())).div(r * 2.0).add(0.5)).toVar();
    const slope = print.rg.mul(2).sub(1).mul(vec2(1, sign(local.y).negate())).mul(1.7).mul(lying);
    const turn = atan(local.z, local.x).mul(150 / Math.PI / 2);
    const fine = smoothstep(0.7, 0.25, fwidth(turn));
    const reed = fract(turn).sub(0.5);
    const edge = lying.oneMinus().mul(step(abs(local.y), h - 0.1)).toVar();
    const around = normalize(cross(vec3(0, 1, 0), round).add(1e-5));
    const scratch = texture(asphalt, vec2(local.x.add(local.y.mul(3)), local.z).div(1.7)).rgb;
    const bent = normalize(
      round.add(tx.mul(scale).mul(slope.x.add(scratch.r.sub(0.5).mul(0.05)))).add(ty.mul(scale).mul(slope.y.add(scratch.g.sub(0.5).mul(0.05))))
        .add(around.mul(reed.mul(2.2).mul(edge).mul(fine))),
    );
    const groove = edge.mul(mix(0.6, smoothstep(0.05, 0.4, abs(reed)).oneMinus().mul(0.75), fine));
    const recess = lying.mul(smoothstep(0.75, 0.25, print.b)).mul(0.28);
    const smudge = texture(street, vec2(p.x.add(s), p.y).div(5)).r;
    // Where two coins touch it is dark.
    const gap = smoothstep(h - 0.09, h + 0.02, abs(local.y)).mul(lying.oneMinus()).mul(0.55);
    // Gold keeps its own colour even under a deep blue sky.
    const warm: Air = { ...day.air, gleam: (q_, n_, r_) => { const c = day.air.gleam(q_, n_, r_); return mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))), 0.62); } };
    const m = outdoors(warm, {
      color: mix(vec3(1, 0.66, 0.22), vec3(0.72, 0.39, 0.1), clamp(recess.add(smudge.mul(0.35)), 0, 1)),
      rough: clamp(float(0.24).add(scratch.b.mul(0.14)).add(smudge.mul(0.16)), 0.1, 0.8), metal: float(1), normal: bent,
      open: groove.oneMinus().mul(gap.oneMinus()).mul(recess.oneMinus()).mul(smoothstep(-0.5, 3, p.y).mul(0.3).add(0.7)),
    });

    return m;
  })();

  type Coin = { home: Vector3; start: Vector3; spin: Euler; turn: number; wait: number };
  const rnd = random(41);
  const coins: Coin[] = [];
  STACKS.forEach((count, k) => {
    for (let i = 0; i < count; i++) {
      coins.push({
        home: new Vector3(COINS_X + (rnd() - 0.5) * 0.3, h - 0.12 + i * THICK, COINS_AT - k * APART + (rnd() - 0.5) * 0.3),
        start: new Vector3(COINS_X + (rnd() - 0.5) * 34, 30 + rnd() * 48, COINS_AT - STACKS.length * APART * 0.45 + (rnd() - 0.5) * 74),
        spin: new Euler((rnd() - 0.5) * 9, 0, (rnd() - 0.5) * 9),
        turn: rnd() * Math.PI * 2,
        wait: (i / 31) * 0.55 + rnd() * 0.05,
      });
    }
  });
  const mesh = new InstancedMesh(disc, gold, coins.length + 2);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const m = new Matrix4();
  const q = new Quaternion();
  const flat = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const v = new Vector3();
  const one = new Vector3(1, 1, 1);
  // One coin leans against the tallest stack and shows its face, another lies half buried.
  const lean = (index: number, spot: Vector3, towards: Vector3, turn: number) => {
    // The top of the design points up the slope, turned a little as if it had rolled there.
    const face_ = towards.normalize();
    const down = new Vector3().addScaledVector(face_, face_.y).sub(up).normalize().applyAxisAngle(face_, turn);
    m.makeBasis(v.crossVectors(face_, down), face_, down).setPosition(spot);
    mesh.setMatrixAt(index, m);
  };
  lean(coins.length, new Vector3(COINS_X + 5.1, 2.9, COINS_AT + 4.3), new Vector3(-0.4, 0.42, 0.9), -0.22);
  lean(coins.length + 1, new Vector3(COINS_X - 7.6, 0.05, COINS_AT - 17), new Vector3(-0.1, 0.96, 0.2), 1.1);
  /** `sorted` runs from 0, all coins in the air, to 1, the finished chart. */
  const settle = (sorted: number) => {
    coins.forEach((c, i) => {
      const f = limit((sorted - c.wait) / 0.38, 0, 1);
      const aside = ease(f, 0, 0.75);
      v.set(lerp(c.start.x, c.home.x, aside), lerp(c.start.y, c.home.y, f * f), lerp(c.start.z, c.home.z, aside));
      flat.setFromAxisAngle(up, c.turn);
      q.setFromEuler(c.spin).slerp(flat, ease(f, 0.1, 0.9));
      mesh.setMatrixAt(i, m.compose(v, q, one));
    });
    mesh.instanceMatrix.needsUpdate = true;
  };

  const scene = new Scene();
  const hero = buildCar(await kit.model('coupe'), HERO, day.air);
  day.lamp.shadow.mapSize.setScalar(kit.level.shadow);
  day.lamp.shadow.radius = 2;
  const far = new Group();
  far.add(land, mesh);
  const dust = buildDust(puff, kit.level.spray, day, '#d3ae84');
  dust.mesh.layers.set(1);
  scene.add(day.sky, day.lamp, day.lamp.target, far, hero.group, dust.mesh);

  let sorted = -1;
  const shot: Shot = {
    scene,
    film: {
      exposure: 0.74, balance: [1, 1, 1], color: 1.12, contrast: 0.7, shadows: [0.97, 0.98, 1.05], lights: [1.02, 1, 0.97],
      bloom: 0.14, corners: 0.35, sharp: 140, bokeh: 0.4, shafts: 0,
    },
    place({ t: film_, z, dt, drive: d, travelled, speed }) {
      drive.value = z;
      far.position.z = -z;
      foot.value.set(d.x, 0);
      poseCar(hero, d, d.x, 0, travelled, speed);
      dust.follow(d.x, speed, dt);
      hero.lamps.value = 0.25;
      hero.brake.value = 0.2;
      const next = ease(film_, 3.38, 3.94);
      if (next !== sorted) settle((sorted = next));
      day.aimSun(8, lerp(-16, COINS_AT - z - 14, ease(film_, 3.5, 3.75)), 44);
    },
    dispose() {},
  };
  return shot;
};
