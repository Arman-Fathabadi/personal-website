import {
  BoxGeometry, type BufferGeometry, DataTexture, DataUtils, Group, HalfFloatType, InstancedBufferAttribute, InstancedMesh, LinearFilter, Matrix4,
  Mesh, MeshBasicNodeMaterial, MirroredRepeatWrapping, PlaneGeometry, RGFormat, Scene, SRGBColorSpace, type Node, type Texture, type TextureNode,
} from 'three/webgpu';
import {
  Fn, abs, attribute, cameraPosition, clamp, dot, exp, float, floor, fract, fwidth, int, length, max, min, mix, normalLocal, normalize, positionGeometry, positionWorld, reflect,
  smoothstep, step, texture, uniform, uv, varyingProperty, vec2, vec3,
} from 'three/tsl';
import { FIRST_GRAPH, parse, type Graph } from '../../expression';
import { random } from '../../random';
import { buildCar, HERO, poseCar } from '../cars';
import { buildDay, eyeLine, outdoors, type Air } from '../day';
import { hash2, live } from '../light';
import type { MakeShot, Shot } from '../shot';
import { graded, ground as sheet } from '../solid';
import { tarmac } from '../tarmac';

type F = Node<'float'>;
type V2 = Node<'vec2'>;
type V3 = Node<'vec3'>;

/** Metres of ground for one unit of x or y. */
const UNIT = 16;
/** The function is worked out for this much ground on both sides of the bridge, between these places along the road. */
const HALF_WIDTH = 210;
const FROM = -400;
const TO = -720;
const LENGTH = FROM - TO;
/** Height of the middle of the function below the road, and how far it goes up and down from there. */
const MIDDLE = -21;
const HEIGHT = 14;
/** Height of one terrace. */
const STEP = 1.7;
/** Below this there is a lake. Places where a function has no value are under water, too. */
const LAKE = MIDDLE - HEIGHT * 0.86;

/** Fits any function into the same height: 1 is the top, -1 the bottom. */
function sample(graph: Graph, cols: number, rows: number, time: number, out: Uint16Array) {
  const n = cols * rows;
  const halfX = HALF_WIDTH / UNIT;
  const halfY = LENGTH / 2 / UNIT;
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
  const one = DataUtils.toHalfFloat(1);
  for (let k = 0; k < n; k++) {
    const h = (values[k] - middle) / half;
    const real = Math.abs(h) <= 1.15;
    out[k * 2] = real ? DataUtils.toHalfFloat(h) : 0;
    out[k * 2 + 1] = real ? one : 0;
  }
}

/** Cubic filtering with four samples, so that slopes and height lines come out round. */
const smoothSample = (map: TextureNode<'vec4'>, at: V2, cols: number, rows: number) => {
  const size = vec2(cols, rows);
  const q = at.mul(size).sub(0.5).toVar();
  const f = fract(q).toVar();
  const i = floor(q).toVar();
  const g = f.oneMinus();
  const w0 = g.mul(g).mul(g).div(6);
  const w1 = f.mul(f).mul(f.mul(3).sub(6)).add(4).div(6);
  const w3 = f.mul(f).mul(f).div(6);
  const left = w0.add(w1).toVar();
  const right = left.oneMinus().toVar();
  const a = i.add(w1.div(left)).sub(0.5).div(size).toVar();
  const b = i.add(w3.div(right)).add(1.5).div(size).toVar();
  const tap = (x: F, y: F) => map.sample(vec2(x, y)).level(int(0)).rg;
  return tap(a.x, a.y).mul(left.x).add(tap(b.x, a.y).mul(right.x)).mul(left.y).add(tap(a.x, b.y).mul(left.x).add(tap(b.x, b.y).mul(right.x)).mul(right.y));
};

/** Calculator: a viaduct over rice terraces that follow the height lines of the visitor's function. */
export const makeTerraces: MakeShot = async (kit) => {
  const { small, relief } = kit.level;
  const [map, land, street, asphalt, tone, trees] = await Promise.all([
    kit.sky('dawn'), kit.skins('land', 3), kit.picture('street'), kit.picture('asphalt'), kit.picture('asphalt-tone'), kit.picture('trees', SRGBColorSpace),
  ]);
  const day = buildDay(map, {
    sky: 'dawn', tint: [1.28, 1.04, 0.96], color: 1.35, cap: 3, hills: { high: 7, color: '#3c4a4c', seed: 21, clear: 0.75 },
    sunTurn: -38, sunLift: 13, sun: '#ffc38a', power: 4.2, disc: 0.4, body: 30, glow: 0.35,
    ground: '#4d5236', road: { color: '#2c2a29', half: 5 }, thick: 0.0021, layer: 45,
  });
  const drive = uniform(0);

  /* The function as heights: the old one, the new one, and how far the new one has spread. */
  const cell = small ? 3 : 2;
  const cols = Math.round((HALF_WIDTH * 2) / cell) + 1;
  const rows = Math.round(LENGTH / cell) + 1;
  const maps = [0, 1].map(() => {
    const t = new DataTexture(new Uint16Array(cols * rows * 2), cols, rows, RGFormat, HalfFloatType);
    t.wrapS = t.wrapT = MirroredRepeatWrapping;
    t.magFilter = t.minFilter = LinearFilter;
    return t;
  });
  const old = texture(maps[0]) as TextureNode<'vec4'>;
  const fresh = texture(maps[1]) as TextureNode<'vec4'>;
  const turn = uniform(1);
  const centre = uniform(0);
  /** Height of the smooth hill, in metres, at a place given as x and distance along the road. */
  const hill = Fn(([p]: [V2]) => {
    const at = vec2(p.x.div(2 * HALF_WIDTH).add(0.5), float(FROM).sub(p.y).div(LENGTH)).mul(vec2((cols - 1) / cols, (rows - 1) / rows)).add(vec2(0.5 / cols, 0.5 / rows)).toVar();
    // The new shape spreads outwards from under the car.
    const turned = smoothstep(0, 1, turn.mul(2.2).sub(length(p.sub(vec2(0, centre))).mul(0.0065)));
    const v = mix(smoothSample(old, at, cols, rows), smoothSample(fresh, at, cols, rows), turned).toVar() as V2;
    // Rough ground far outside what the function covers keeps the edge from looking like a cut.
    return mix(float(-1.5), v.x.div(v.y.max(0.001)), smoothstep(0.35, 0.9, v.y)).mul(HEIGHT).add(MIDDLE);
  });
  /** Share of a terrace's rise and tread taken up by the bank, for a slope of `g` metres per metre. */
  const bank = (g: F) => clamp(g.mul(0.42), 0.05, 0.62);
  /** The hill cut into steps. */
  const cut = (h: F, g: F) => {
    const l = h.sub(LAKE).div(STEP).toVar();
    return select_(l, floor(l).add(smoothstep(bank(g).oneMinus(), 1, fract(l)))).mul(STEP).add(LAKE);
  };
  const select_ = (l: F, stepped: F) => mix(l.max(-0.35), stepped, step(0, l));
  const slopeAt = (p: V2) => {
    const e = 1.6;
    return vec2(hill(p.add(vec2(e, 0))).sub(hill(p.sub(vec2(e, 0)))), hill(p.add(vec2(0, e))).sub(hill(p.sub(vec2(0, e))))).div(2 * e);
  };

  /* Ground */
  const vHeight = varyingProperty('float', 'vHeight');
  const vSlope = varyingProperty('vec2', 'vSlope');
  const p = positionWorld;
  const s = p.z.add(drive);
  const at = vec2(p.x, s).toVar();
  const tau = vec2(at.x.mul(0.8).add(at.y.mul(0.6)), at.y.mul(0.8).sub(at.x.mul(0.6))).toVar();
  const steep = length(vSlope).toVar();
  const uphill = vSlope.div(steep.max(0.02)).toVar();
  const l = vHeight.sub(LAKE).div(STEP).toVar();
  const f = fract(l).toVar();
  const px = clamp(fwidth(l), 0.001, 1).toVar();
  const share = bank(steep).toVar();
  const dry = smoothstep(-0.05, 0.05, l);
  // How far, in metres, a spot is from the outer edge of its field and from the bank behind it.
  const outer = f.mul(STEP).div(steep.max(0.03)).toVar();
  const inner = share.oneMinus().sub(f).mul(STEP).div(steep.max(0.03)).toVar();
  const wall = smoothstep(share.oneMinus().sub(px), share.oneMinus().add(px), f).mul(dry).toVar();
  // Small earth walls hold the water: along the edge, and across at every so many metres.
  const turnBy = floor(l).mul(1.9);
  const across = at.x.mul(turnBy.cos()).add(at.y.mul(turnBy.sin())).div(hash2(vec2(floor(l), 3)).mul(22).add(15)).toVar();
  const fieldPx = fwidth(across).max(0.0001);
  const seam = smoothstep(fieldPx.add(0.014), 0.008, min(fract(across), fract(across).oneMinus()));
  const grown = texture(street, tau.div(23)).toVar();
  const broad = texture(street, at.div(140)).toVar();
  const lip = max(smoothstep(0.62, 0.34, outer.add(grown.r.sub(0.5).mul(0.3))), seam).mul(wall.oneMinus()).mul(dry).toVar();
  const which = hash2(vec2(floor(l).mul(3.1), floor(across))).toVar();
  const rice = step(0.54, which).mul(step(which, 0.86)).mul(dry).toVar();
  const ploughed = step(0.86, which).mul(dry);

  const layer = (t: Texture | undefined, i: number, q: V2) => (t ? texture(t, q).depth(int(i)).rgb : vec3(0.5, 0.5, 0.8));
  const grass = layer(land.colors, 0, tau.div(2.6)).toVar();
  const mud = layer(land.colors, 1, at.div(3.1)).toVar();
  const fresh_ = grass.mul(vec3(0.42, 0.78, 0.2)).mul(grown.g.mul(0.9).add(0.55));
  const bankColor = mix(fresh_, mud.mul(0.55), smoothstep(0.5, 0.75, grown.r.mul(0.6).add(broad.g.mul(0.5)))).mul(mix(0.55, 1.1, smoothstep(share.oneMinus(), 1, f)));
  const lipColor = mix(mud.mul(0.5), fresh_.mul(1.15), smoothstep(0.35, 0.6, grown.g));
  // Young rice stands in rows that follow the edge of the field.
  const rowPx = fwidth(outer).div(0.42);
  const rows_ = mix(smoothstep(0.42, 0.08, abs(fract(outer.div(0.42)).sub(0.5))), 0.5, max(smoothstep(0.15, 0.5, rowPx), smoothstep(0.3, 0.1, steep)));
  const tuft = clamp(rows_.mul(grass.g.mul(3).add(0.35)).mul(grown.b.mul(0.4).add(0.8)), 0, 1).mul(rice).toVar();
  const water = wall.oneMinus().mul(lip.oneMinus()).mul(tuft.oneMinus()).mul(ploughed.mul(mix(0.35, 1, smoothstep(0.45, 0.6, grown.r))).oneMinus()).toVar();
  const bed = mix(vec3(0.03, 0.028, 0.022), mud.mul(0.35), ploughed.mul(0.8)).toVar();
  const green = vec3(0.13, 0.27, 0.045).mul(grass.g.mul(1.6).add(0.45));
  const field = mix(mix(bed, green, tuft), lipColor, lip);
  const color = mix(field, bankColor, wall).toVar();

  const lean = layer(relief ? land.normals : undefined, 0, tau.div(2.6)).rg.mul(2).sub(1);
  const up = vec3(0, 1, 0);
  const wave = texture(asphalt, at.div(7).add(live.time.mul(0.006))).rg.add(texture(asphalt, tau.div(11).sub(live.time.mul(0.005))).rg).sub(1);
  const flat = vec3(wave.x.mul(0.012), 1, wave.y.mul(0.012));
  const slanted = vec3(uphill.x.mul(-0.82), 0.55, uphill.y.mul(-0.82)).add(vec3(lean.x, 0, lean.y).mul(0.7));
  const earthy = up.add(vec3(lean.x, 0, lean.y).mul(0.8));
  // Too far away to see the steps, the hill has its own slope again.
  const far = smoothstep(0.3, 0.9, px).toVar();
  const near = mix(mix(earthy, flat, water), slanted, wall);
  const normal = normalize(mix(near, vec3(vSlope.x.negate().mul(0.5), 1, vSlope.y.negate().mul(0.5)), far.mul(water.mul(0.8).oneMinus()))).toVar();
  const rough = mix(float(0.88), 0.07, water).toVar();
  const open = mix(smoothstep(-0.1, 1.6, inner).mul(0.45).add(0.55), 1, wall.max(dry.oneMinus())).toVar();

  /** The water shows the bank behind it and the hill above it where they stand in the way of the sky. */
  const mist = (c: V3, q: V3) => {
    const away = q.sub(cameraPosition);
    const d = length(away);
    const drift = texture(street, q.xz.add(vec2(0, drive)).div(260).add(vec2(live.time.mul(0.0016), 0))).r;
    const low = smoothstep(MIDDLE + 5, LAKE - 1, q.y.add(drift.sub(0.5).mul(9)));
    const amount = low.mul(exp(d.div(-85)).oneMinus()).mul(0.62);
    return mix(c, day.veil(normalize(away)).mul(1.06), amount);
  };
  const air: Air = {
    ...day.air,
    gleam(q, n, r) {
      const ray = reflect(eyeLine(), n).toVar();
      const rise = dot(ray.xz, uphill).max(0.02);
      const climb = ray.y.div(rise);
      const hidden = smoothstep(1.15, 0.85, climb.div(max(steep.mul(0.85), float(STEP * 0.8).div(inner.max(0.05))))).mul(water);
      return mix(day.air.gleam(q, n, r), bankColor.mul(day.air.fill(q, vec3(0, 0.7, 0.7))), hidden);
    },
    haze: (c, q) => mist(day.air.haze(c, q), q),
  };
  const ground = outdoors(air, { color, rough, normal, open });
  ground.positionNode = Fn(() => {
    const q = positionGeometry.xz.toVar();
    const h = hill(q).toVar();
    const g = slopeAt(q).toVar();
    vHeight.assign(h);
    vSlope.assign(g);
    return vec3(q.x, cut(h, length(g)), q.y);
  })();
  // Fine around the bridge, coarser further out; places are along the road of the film.
  const grid = small ? 2 : 1.15;
  const terrain = new Mesh(await sheet(graded(grid, small ? 60 : 75, 2300), graded(grid, small ? 110 : 135, 2300).map((z) => z - 565), kit.rest), ground);
  terrain.frustumCulled = false;
  terrain.name = 'ground';
  terrain.castShadow = terrain.receiveShadow = true;

  /* Bridge. Its parts are placed along the road of the film. */
  const bridge = new Group();
  const n = normalize(normalLocal);
  const level = step(0.5, abs(n.y));
  const sideways = step(0.5, abs(n.x));
  const flatAt = mix(mix(vec2(p.x, p.y), vec2(s, p.y), sideways), vec2(p.x, s), level).toVar();
  const cast = layer(land.colors, 2, flatAt.div(3.4).mul(vec2(1, -1)));
  const castTilt = layer(relief ? land.normals : undefined, 2, flatAt.div(3.4).mul(vec2(1, -1))).rg.mul(2).sub(1);
  // Rain leaves faint streaks down the sides.
  const run = texture(street, vec2(flatAt.x.div(5.3), flatAt.y.div(47))).g.mul(0.6).add(texture(street, vec2(flatAt.x.div(1.7), flatAt.y.div(29))).r.mul(0.4));
  const grime = smoothstep(0.3, 0.85, run).mul(level.oneMinus()).mul(0.38);
  const concrete = outdoors(air, {
    color: mix(cast, vec3(dot(cast, vec3(0.33))), 0.6).mul(vec3(1.32, 1.28, 1.24)).mul(grime.oneMinus()).mul(texture(street, flatAt.div(17)).r.mul(0.5).add(0.72)),
    rough: float(0.86),
    normal: normalize(n.add(mix(mix(vec3(castTilt.x, castTilt.y, 0), vec3(0, castTilt.y, castTilt.x), sideways), vec3(castTilt.x, 0, castTilt.y), level).mul(0.6))),
    open: mix(float(1), 0.5, step(n.y, -0.5)).mul(mix(1, smoothstep(-9, -1.5, p.y).mul(-0.3).add(1), level.oneMinus())),
  });
  const roadway = tarmac({ street, asphalt, tone }, p.x, s);
  const joint = smoothstep(0.16, 0.12, abs(fract(s.div(32)).sub(0.5).mul(32)));
  const foot = uniform(vec2(0, 0));
  const q = abs(p.xz.sub(foot)).sub(vec2(0.93, 2.12)).add(0.25);
  const under = smoothstep(-0.25, 0.75, length(max(q, 0)).add(max(q.x, q.y).min(0))).mul(0.9).add(0.1);
  const deckTop = outdoors(air, {
    color: mix(roadway.color, vec3(0.025), joint),
    rough: float(0.84),
    normal: normalize(vec3(roadway.tilt.x.mul(0.4), 1, roadway.tilt.y.mul(0.4))),
    open: under.mul(smoothstep(0, 1.1, float(5.35).sub(abs(p.x))).mul(0.35).add(0.65)),
    base: 0.022,
  });
  const steel = outdoors(air, { color: vec3(0.5, 0.51, 0.52), rough: float(0.42), metal: float(0.85), normal: n });
  const LONG = 900;
  const MID = -560;
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m = concrete) => {
    const b = new Mesh(new BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    b.castShadow = b.receiveShadow = true;
    b.frustumCulled = false;
    bridge.add(b);
  };
  const top = new Mesh(new PlaneGeometry(10.8, LONG).rotateX(-Math.PI / 2), deckTop);
  top.position.set(0, 0, MID);
  top.receiveShadow = true;
  top.frustumCulled = false;
  bridge.add(top);
  // Well below the road surface: two long flat faces close together flicker.
  box(11.9, 0.5, LONG, 0, -0.37, MID);
  for (const x of [-3.1, 3.1]) box(1.3, 2.1, LONG, x, -1.55, MID);
  for (const x of [-5.6, 5.6]) {
    box(0.42, 0.75, LONG, x, 0.36, MID);
    box(0.1, 0.12, LONG, x, 1.08, MID, steel);
  }
  const m = new Matrix4();
  const many = (g: BufferGeometry, material: typeof concrete, places: [number, number, number][]) => {
    const mesh = new InstancedMesh(g, material, places.length);
    places.forEach((c, i) => mesh.setMatrixAt(i, m.makeTranslation(...c)));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    bridge.add(mesh);
  };
  const spans = Array.from({ length: Math.floor(LONG / 32) }, (_, i) => -128 - i * 32);
  many(new BoxGeometry(9.4, 1.5, 2.2), concrete, spans.map((z) => [0, -3.3, z]));
  many(new BoxGeometry(1.7, 46, 1.7), concrete, spans.flatMap((z) => [[-3, -27, z], [3, -27, z]] as [number, number, number][]));
  const posts = Array.from({ length: small ? 220 : 440 }, (_, i) => -120 - i * (small ? 4 : 2));
  many(new BoxGeometry(0.08, 0.36, 0.08), steel, posts.flatMap((z) => [[-5.6, 0.9, z], [5.6, 0.9, z]] as [number, number, number][]));

  /* Trees in loose groups; they stand on whatever ground is there. */
  const rand = random(12);
  const count = small ? 150 : 420;
  const spot = new Float32Array(count * 4);
  for (let i = 0, cx = 0, cz = 0; i < count; i++) {
    if (i % 5 === 0) {
      const wide = rand() ** 1.3 * 230 + 14;
      cx = rand() < 0.6 ? -wide : wide;
      cz = -330 - rand() * 480;
    }
    const x = cx + (rand() - 0.5) * 15;
    spot.set([Math.abs(x) < 11 ? Math.sign(x || 1) * 11 : x, cz + (rand() - 0.5) * 15, 4 + rand() * 5.5, Math.floor(rand() * 6)], i * 4);
  }
  const leaf = new MeshBasicNodeMaterial({ alphaTest: 0.45, side: 2 });
  leaf.alphaToCoverage = true;
  const place = attribute('spot', 'vec4') as unknown as Node<'vec4'>;
  const vFoot = varyingProperty('float', 'vFoot');
  leaf.positionNode = Fn(() => {
    const h = hill(place.xy).toVar();
    const g = length(slopeAt(place.xy));
    const y = cut(h, g).toVar();
    vFoot.assign(y);
    const base = vec3(place.x, y.sub(place.z.mul(0.04)), place.y.sub(drive)).toVar();
    const towards = cameraPosition.sub(base).toVar();
    const right = normalize(vec3(towards.z, 0, towards.x.negate()));
    const c = positionGeometry.xy.mul(place.z).mul(step(LAKE + 0.4, h));
    // The group is moved along the road, so undo that here.
    return base.add(right.mul(c.x)).add(vec3(0, c.y, 0)).add(vec3(0, 0, drive));
  })();
  const shot_ = texture(trees, vec2(uv().x.add(place.w).div(6), uv().y)).toVar();
  leaf.opacityNode = shot_.a;
  leaf.colorNode = Fn(() => {
    // The sun reaches the side that faces it, and comes through the thin edges.
    const right = normalize(vec3(cameraPosition.z.sub(p.z), 0, p.x.sub(cameraPosition.x)));
    const round = uv().x.sub(0.5).mul(2);
    const n_ = normalize(right.mul(round).add(vec3(0, uv().y.mul(1.4).sub(0.35), 0)).add(eyeLine().mul(-0.45)));
    const through = clamp(dot(eyeLine(), day.towards), 0, 1).pow(3).mul(0.6);
    const lit = clamp(dot(n_, day.towards).mul(0.7).add(0.3), 0, 1).add(through).mul(4.2 / Math.PI);
    const c = shot_.rgb.mul(vec3(0.72, 0.95, 0.5));
    return air.haze(c.mul(air.fill(p, n_).mul(uv().y.mul(0.5).add(0.6)).add(day.sun.mul(lit))), p);
  })();
  const card = new PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const wood = new InstancedMesh(card, leaf, count);
  for (let i = 0; i < count; i++) wood.setMatrixAt(i, m.identity());
  card.setAttribute('spot', new InstancedBufferAttribute(spot, 4));
  wood.castShadow = true;
  wood.frustumCulled = false;

  const scene = new Scene();
  const hero = buildCar(await kit.model('coupe'), HERO, air);
  day.lamp.shadow.mapSize.setScalar(kit.level.shadow);
  day.lamp.shadow.radius = 2;
  day.lamp.shadow.normalBias = 0.12;
  const land_ = new Group();
  land_.add(terrain, wood, bridge);
  scene.add(day.sky, day.lamp, day.lamp.target, land_, hero.group);

  let shown: Graph | null = null;
  let turning = 1;
  const fill = (graph: Graph, time: number) => {
    const target = fresh.value as DataTexture;
    sample(graph, cols, rows, time, target.image.data as Uint16Array);
    target.needsUpdate = true;
  };
  const swap = () => {
    const before = old.value;
    old.value = fresh.value;
    fresh.value = before;
  };
  const plot = (graph: Graph, now: boolean) => {
    // The current shape becomes the starting point.
    if (shown) swap();
    fill(graph, live.time.value);
    shown = graph;
    turning = turn.value = now ? 1 : 0;
  };
  plot(parse(FIRST_GRAPH), true);

  const shot: Shot = {
    scene,
    sun: day.toSun,
    film: {
      exposure: 0.95, balance: [1, 1, 1], color: 1.15, contrast: 0.6, shadows: [0.95, 0.99, 1.05], lights: [1.03, 1, 0.96],
      bloom: 0.2, corners: 0.35, sharp: 140, bokeh: 0.5, shafts: 0.03,
    },
    plot,
    place({ z, dt, time, drive: d, travelled, speed }) {
      drive.value = z;
      centre.value = z;
      land_.position.z = -z;
      poseCar(hero, d, d.x, 0, travelled, speed);
      foot.value.set(d.x, 0);
      hero.lamps.value = 0.5;
      hero.brake.value = 0.35;
      day.aimSun(-22, -38, 88);
      if (turning < 1) turning = turn.value = Math.min(1, turning + dt / 1.6);
      if (shown?.moves && dt) fill(shown, time);
    },
    dispose() {
      for (const t of maps) t.dispose();
    },
  };
  return shot;
};
