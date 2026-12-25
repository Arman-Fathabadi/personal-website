import {
  BufferGeometry, CanvasTexture, CylinderGeometry, Float32BufferAttribute, Group,
  Matrix4, Mesh, MeshBasicNodeMaterial, SRGBColorSpace, Vector3, type Node, type Texture,
} from 'three/webgpu';
import {
  Fn, abs, attribute, cross, dot, float, floor, fract, fwidth, max, min, mix, normalWorld, normalize,
  positionWorld, sign, sin, smoothstep, step, texture, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { random } from '../random';
import { SKINS, skinColor, skinNormal, type Skins } from './skins';
import { beamLight, eyeRay, fresnel, FRONT, gleam, hash2, haze, LAMP_GAP, LAMP_X, LAMP_Y, live, LOOP, ROAD_HALF, street, streetLight } from './light';

const CHUNK = 48;
/** Height of the shops at street level. */
const SHOP = 4.4;

type V3 = [number, number, number];

/** Collects simple shapes and turns them into one geometry. */
class Pile {
  private at: number[] = [];
  private normals: number[] = [];
  private index: number[] = [];
  private extra: Record<string, { size: number; data: number[] }> = {};

  quad(corners: [V3, V3, V3, V3], extra: Record<string, number[][]>) {
    const [a, b, , d] = corners.map((c) => new Vector3(...c));
    const n = b.clone().sub(a).cross(d.sub(a)).normalize();
    const i = this.at.length / 3;
    corners.forEach((c, k) => {
      this.at.push(...c);
      this.normals.push(n.x, n.y, n.z);
      for (const [name, rows] of Object.entries(extra)) {
        const row = rows[rows.length === 1 ? 0 : k];
        (this.extra[name] ??= { size: row.length, data: [] }).data.push(...row);
      }
    });
    this.index.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  /** A box between two corners. `skip` leaves out faces nobody sees. */
  box(lo: V3, hi: V3, extra: Record<string, number[][]>, skip = '') {
    const [x0, y0, z0] = lo;
    const [x1, y1, z1] = hi;
    if (!skip.includes('r')) this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], extra);
    if (!skip.includes('l')) this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], extra);
    if (!skip.includes('t')) this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], extra);
    if (!skip.includes('b')) this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], extra);
    if (!skip.includes('f')) this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], extra);
    if (!skip.includes('k')) this.quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], extra);
  }

  add(shape: BufferGeometry, place: Matrix4, extra: Record<string, number[]>) {
    const g = shape.clone().applyMatrix4(place);
    const i = this.at.length / 3;
    const count = g.attributes.position.count;
    this.at.push(...g.attributes.position.array);
    this.normals.push(...g.attributes.normal.array);
    for (const [name, row] of Object.entries(extra)) {
      const to = (this.extra[name] ??= { size: row.length, data: [] }).data;
      for (let k = 0; k < count; k++) to.push(...row);
    }
    for (const k of g.index!.array) this.index.push(i + k);
  }

  build() {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.at, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.normals, 3));
    for (const [name, { size, data }] of Object.entries(this.extra)) g.setAttribute(name, new Float32BufferAttribute(data, size));
    g.setIndex(this.index);
    return g;
  }
}

const SIGNS: [text: string, color: string, ground: string, upright?: boolean][] = [
  ['NOODLES', '#ffe2b0', '#a5180f'], ['PHARMACY', '#eafff2', '#0b6b45'], ['LAUNDRY', '#dff3ff', '#0f4f8f'], ['CAFE', '#fff0d8', '#2b1a10'],
  ['BOOKS', '#ffdca0', '#123b30'], ['PIZZA', '#fff3c9', '#8d1d12'], ['MARKET', '#fffbe8', '#a86308'], ['RECORDS', '#ffd9ea', '#4a0f38'],
  ['HOTEL', '#ff5a3c', '#14090a', true], ['PARKING', '#6fb4ff', '#070d1c', true], ['CINEMA', '#ffd27a', '#1a0708', true], ['BAR', '#ff4f86', '#12060d', true],
];
const COLS = 4;
const ROWS = 3;

/** Every shop sign, drawn once into one picture. */
function signSheet() {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 1152;
  const g = c.getContext('2d')!;
  const w = c.width / COLS;
  const h = c.height / ROWS;
  const face = getComputedStyle(document.documentElement).getPropertyValue('--font-anybody') || 'sans-serif';
  SIGNS.forEach(([text, color, ground, upright], i) => {
    g.save();
    g.translate((i % COLS) * w, Math.floor(i / COLS) * h);
    g.beginPath();
    g.rect(0, 0, w, h);
    g.clip();
    g.fillStyle = ground;
    g.fillRect(0, 0, w, h);
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    // Upright signs are drawn lying down and turned by their texture coordinates.
    // Boards are far wider than their cell in the sheet, so squeeze the drawing to match.
    const wide = h * (upright ? 4.2 : 8.2);
    g.scale(w / wide, 1);
    let size = h * (upright ? 0.66 : 0.74);
    do g.font = `800 ${size}px ${face}`;
    while (g.measureText(text).width > wide * 0.84 && (size -= 4) > 20);
    g.fillText(text, wide / 2, h / 2 + size * 0.04);
    if (upright) {
      g.strokeStyle = color;
      g.lineWidth = 12;
      g.strokeRect(18, 18, wide - 36, h - 36);
    }
    g.restore();
  });
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  return t;
}

/** Walls: which scan they use and how it is tinted. */
const STONE: [skin: number, tint: V3][] = [
  [0, [0.5, 0.58, 0.68]], [1, [0.95, 0.9, 0.85]], [2, [1.7, 1.75, 1.8]], [3, [0.85, 0.85, 0.9]], [4, [0.75, 0.76, 0.86]], [5, [0.9, 0.95, 1.1]],
  [0, [0.36, 0.42, 0.46]], [1, [0.6, 0.62, 0.66]],
];
const CONCRETE = 4;
const PLAIN = [[-1, 1]];
const scanOf = (skin?: number) => (skin === undefined ? PLAIN[0] : [skin, SKINS[skin][1]]);

/** Share of the sheet of rooms that shows flats; the rest shows shops. */
const FLATS = 384 / (384 + 4 * 520);

/** Front of a building: real recesses, frames and rooms behind the glass, all worked out per pixel. */
function wallMaterial(grime: Texture, rooms: Texture, skins: Skins) {
  const m = new MeshBasicNodeMaterial();
  const at = varying(attribute<'vec2'>('aAt', 'vec2'));
  // Seed, window width, floor height, kind (-1 blank wall, 0 flats, 1 to 8 the kinds of shop)
  const info = varying(attribute<'vec4'>('aInfo', 'vec4'));
  // Tint and scan; a negative number means plain paint.
  const stone = varying(attribute<'vec4'>('aStone', 'vec4'));
  const sizes = SKINS.map(([, metres]) => metres);
  m.colorNode = Fn(() => {
    const p = positionWorld;
    const n = normalWorld;
    const scanned = step(-0.5, stone.w);
    const layer = stone.w.max(0);
    const metres = sizes.reduce<Node<'float'>>((sum, m, i) => sum.add(step(abs(layer.sub(i)), 0.5).mul(m)), float(0));
    const seed = info.x;
    const size = info.yz;
    const shop = step(0.5, info.w);
    const t = cross(vec3(0, 1, 0), n);
    const v = eyeRay().toVar();
    const ray = vec3(dot(v, t), v.y, max(dot(v, n).negate(), 0.02)).toVar();

    const cell = floor(at.div(size)).toVar();
    const f = fract(at.div(size)).mul(size).toVar();
    const far = smoothstep(0.12, 0.5, max(fwidth(at.x).div(size.x), fwidth(at.y).div(size.y))).toVar();
    const margin = mix(size.x.mul(fract(seed.mul(7.3)).mul(0.1).add(0.16)), float(0.16), shop);
    const lo = vec2(margin, mix(0.85, 0.42, shop));
    const hi = vec2(size.x.sub(margin), size.y.sub(mix(0.5, 0.75, shop)));
    const within = (q: Node<'vec2'>, grow: number) =>
      step(lo.x.sub(grow), q.x).mul(step(q.x, hi.x.add(grow))).mul(step(lo.y.sub(grow), q.y)).mul(step(q.y, hi.y.add(grow)));

    // Wall
    const skin = vec2(layer, metres);
    const spot = at.add(vec2(seed.mul(37), seed.mul(11))).toVar();
    const face = skinNormal(skins, spot, skin, n, t, scanned).toVar();
    const dirt = texture(grime, vec2(at.x.add(seed.mul(31)), at.y).div(17)).toVar();
    const streaks = texture(grime, vec2(at.x.div(5), at.y.div(48).add(seed))).g;
    const wall = stone.rgb.mul(mix(vec3(1), skinColor(skins, spot, skin), scanned))
      .mul(dirt.g.mul(0.7).add(0.5)).mul(streaks.mul(0.5).add(0.65))
      .mul(smoothstep(0, 1.4, at.y).mul(0.4).add(0.6)).toVar();
    const light = streetLight(p, face).add(beamLight(p, face)).toVar();
    const ledge = within(f, 0.09).sub(within(f, 0));
    const lit = wall.mul(ledge.mul(0.8).add(1)).mul(light).toVar();

    // Glass sits a hand's width back in the wall.
    const q = f.add(ray.xy.div(ray.z).mul(mix(0.24, 0.35, shop))).toVar();
    const reveal = wall.mul(light).mul(0.4);
    const third = size.x.sub(margin.mul(2)).div(mix(2, 3, shop));
    const barX = smoothstep(0.045, 0.03, abs(fract(q.x.sub(margin).div(third).add(0.5)).sub(0.5)).mul(third));
    const barY = smoothstep(0.045, 0.03, abs(q.y.sub(mix(size.y.mul(0.55), size.y.sub(1.35), shop))));
    const bars = max(barX, barY);

    // Room: follow the ray to whichever inner wall it meets first, and look that spot up in a picture of a real room.
    // A shop runs behind two bays, a flat behind one window.
    const bays = mix(float(1), float(2), shop);
    const wide = size.x.mul(bays);
    const inRoom = vec2(q.x.add(size.x.mul(cell.x.mod(bays))), q.y).toVar();
    const deep = mix(float(2.4), float(3.4), shop);
    const toX = mix(inRoom.x.negate(), wide.sub(inRoom.x), step(0, ray.x)).div(ray.x.add(sign(ray.x).mul(0.0001)));
    const toY = mix(inRoom.y.negate(), size.y.sub(inRoom.y), step(0, ray.y)).div(ray.y.add(sign(ray.y).mul(0.0001)));
    const hit = vec3(inRoom, 0).add(ray.mul(min(min(toX, toY), deep.div(ray.z)))).toVar();
    const id = vec2(floor(cell.x.div(bays)), cell.y).add(vec2(floor(seed.mul(411)), floor(seed.mul(97)))).toVar();
    const r1 = hash2(id).toVar();
    const r2 = hash2(id.add(51.7)).toVar();
    const floorOn = hash2(vec2(id.y, floor(seed.mul(733))));
    const on = max(step(0.66, r1.mul(0.75).add(floorOn.mul(0.25))), shop).toVar();
    // The pictures were taken from as far in front of the window as the room is deep.
    const shot = vec2(hit.x.div(wide), hit.y.div(size.y)).sub(0.5).div(hit.z.div(deep).add(1)).add(0.5).clamp(0.004, 0.996).toVar();
    shot.x.assign(mix(shot.x, shot.x.oneMinus(), step(0.5, fract(r2.mul(17)))));
    const shopNo = info.w.sub(1);
    const flatNo = floor(fract(r2.mul(7.7)).mul(8));
    const pick = mix(
      vec2(flatNo.add(shot.x).div(8), shot.y.mul(FLATS)),
      vec2(shopNo.mod(2).add(shot.x).div(2), shot.y.sub(1).sub(floor(shopNo.div(2))).mul((1 - FLATS) / 4).add(1)),
      shop,
    );
    const sharp = fwidth(at.x).div(size.x).mul(mix(float(256), float(512), shop)).max(1).log2();
    const photo = texture(rooms, pick).level(sharp).rgb.toVar();
    const tint = mix(mix(vec3(1, 0.62, 0.32), vec3(1, 0.8, 0.56), r1), vec3(0.62, 0.8, 1), step(0.86, r2));
    const power = mix(r2.mul(0.9).add(0.5), float(1.25), shop);
    // Lamps and tubes were too bright for the picture; give them their glare back.
    const room = photo.mul(dot(photo, vec3(0.3, 0.6, 0.1)).pow(4).mul(2.5).add(1)).mul(power).mul(on).toVar();
    // Curtains and blinds
    const drop = mix(lo.y, hi.y, fract(r2.mul(5.3)));
    const blind = step(drop, q.y).mul(step(0.45, fract(r1.mul(9.1)))).mul(shop.oneMinus());
    const cloth = tint.mul(0.2).mul(power).mul(on).add(0.004).mul(sin(q.x.mul(42)).mul(0.12).add(0.88));
    const glassColor = mix(room, cloth, blind).toVar();
    const shine = fresnel(n, 0.05).mul(mix(0.8, 0.45, far)).toVar();
    const mirrored = gleam(p, n, float(0.05)).toVar();
    const glass = mix(mix(glassColor, mirrored, shine), light.mul(0.06), bars);

    const near = mix(lit, mix(reveal, glass, within(q, 0)), within(f, 0));
    // Far away one pixel covers whole windows, so settle on their average.
    const blur = mix(lit.mul(0.62), mix(tint.mul(power).mul(on).mul(0.3).add(0.006), mirrored, shine), mix(0.42, 0.75, shop));
    const front = mix(near, blur, far);
    // Roofs and party walls have no windows.
    const flat = step(info.w, -0.5);
    return vec4(haze(mix(front, wall.mul(light), flat), p), 1);
  })();
  return m;
}

export type CityMaps = { street: Texture; rooms: Texture; skins: Skins };

/** Both sides of a night street in six pieces that take turns, so the drive never ends. */
export function buildStreet(maps: CityMaps) {
  const rnd = random(311);
  const pick = <T,>(list: T[]) => list[Math.floor(rnd() * list.length)];
  const wall = wallMaterial(maps.street, maps.rooms, maps.skins);

  const trim = new MeshBasicNodeMaterial();
  const paint = varying(attribute<'vec4'>('aPaint', 'vec4'));
  const scan = varying(attribute<'vec2'>('aScan', 'vec2'));
  trim.colorNode = Fn(() => {
    const p = positionWorld;
    const flat = normalize(normalWorld).toVar();
    const spot = vec2(street(p).add(p.x), p.y).toVar();
    const dirt = texture(maps.street, spot.div(9)).g;
    const scanned = step(-0.5, scan.x);
    const skin = vec2(scan.x.max(0), scan.y);
    const n = skinNormal(maps.skins, spot, skin, flat, vec3(0, 0, 1), scanned).toVar();
    const base = paint.rgb.mul(mix(vec3(1), skinColor(maps.skins, spot, skin), scanned)).mul(dirt.mul(0.6).add(0.6)).mul(streetLight(p, n).add(beamLight(p, n)));
    return vec4(haze(base.add(gleam(p, n, float(0.45)).mul(fresnel(n, 0.04)).mul(paint.w)), p), 1);
  })();

  const bulb = new MeshBasicNodeMaterial();
  bulb.colorNode = vec4(haze(varying(attribute<'vec3'>('aGlow', 'vec3')), positionWorld), 1);

  const sheet = signSheet();
  const sign_ = new MeshBasicNodeMaterial();
  const sign2 = varying(attribute<'vec3'>('aSign', 'vec3'));
  sign_.colorNode = Fn(() => {
    const flicker = step(0.985, hash2(vec2(floor(live.time.mul(14)), floor(sign2.z.mul(91))))).mul(0.6).oneMinus();
    return vec4(haze(texture(sheet, sign2.xy).rgb.mul(sign2.z).mul(flicker), positionWorld), 1);
  })();

  const group = new Group();
  const pieces: Group[] = [];
  let next = 0;
  let nextShop = 0;
  const pole = new CylinderGeometry(0.06, 0.1, LAMP_Y, 8);
  const arm = new CylinderGeometry(0.045, 0.05, 2.1, 6);

  for (let c = 0; c < LOOP / CHUNK; c++) {
    const walls = new Pile();
    const trims = new Pile();
    const bulbs = new Pile();
    const signs = new Pile();

    const face = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, info: number[], stone: number[]) => {
      const w = Math.hypot(x1 - x0, z1 - z0);
      // Whole windows only
      const cells = info[3] < 0 ? 1 : info[3] > 0 ? 2 * Math.max(1, Math.round(w / 9)) : Math.max(1, Math.round(w / info[1]));
      const i = [info[0], w / cells, info[2], info[3]];
      walls.quad([[x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0]], {
        aAt: [[0, 0], [w, 0], [w, y1 - y0], [0, y1 - y0]],
        aInfo: [i],
        aStone: [stone],
      });
    };
    const board = (cell: number, power: number, corners: [V3, V3, V3, V3], upright: boolean) => {
      const u = (cell % COLS) / COLS;
      const v = 1 - Math.floor(cell / COLS) / ROWS;
      const [du, dv] = [1 / COLS, 1 / ROWS];
      const at = [[u, v - dv], [u + du, v - dv], [u + du, v], [u, v]];
      const turned = [at[1], at[2], at[3], at[0]];
      signs.quad(corners, { aSign: (upright ? turned : at).map((a) => [...a, power]) });
    };

    for (const side of [-1, 1]) {
      // Fronts face the street: walk along them so that the corners come out anticlockwise.
      const front = (x: number, z0: number, z1: number, y0: number, y1: number, info: number[], stone: number[]) =>
        side > 0 ? face(x, z0, x, z1, y0, y1, info, stone) : face(x, z1, x, z0, y0, y1, info, stone);
      const slab = (out: number, y0: number, y1: number, z0: number, z1: number, color: number[], gloss = 0.15, from = 0) => {
        const a = side * (FRONT - out);
        const b = side * (FRONT - from + 0.1);
        trims.box([Math.min(a, b), y0, z0], [Math.max(a, b), y1, z1], { aPaint: [[color[0], color[1], color[2], color[3] ?? gloss]], aScan: [scanOf(color[4])] }, side > 0 ? 'r' : 'l');
      };

      let z = 0;
      while (z < CHUNK - 0.5) {
        let w = 9 + rnd() * 9;
        if (CHUNK - z - w < 8) w = CHUNK - z;
        const seed = rnd();
        const [skin, tint] = pick(STONE);
        const stone = [...tint, skin];
        const cap = [0.8, 0.8, 0.84, 0.1, CONCRETE];
        const pier = [...tint, 0.1, skin];
        const storey = 3.1 + rnd() * 0.7;
        const floors = Math.floor(3 + rnd() ** 1.3 * 9);
        const top = SHOP + floors * storey;
        const x = side * FRONT;
        const z1 = z + w;
        const sign = (nextShop = (nextShop + 1 + Math.floor(rnd() * 3)) % 8);
        front(x, z, z1, 0.14, SHOP, [seed, 0, SHOP - 0.14, 1 + sign], [0.05 + rnd() * 0.07, 0.05 + rnd() * 0.04, 0.05 + rnd() * 0.05, -1]);
        front(x, z, z1, SHOP, top, [seed, 1.7 + rnd() * 1.1, storey, 0], stone);
        // Sides that show above lower neighbours
        const back = side * (FRONT + 15);
        const [a, b] = side > 0 ? [x, back] : [back, x];
        face(a, z1, b, z1, 0, top, [seed, 1, 1, -1], stone);
        face(b, z, a, z, 0, top, [seed, 1, 1, -1], stone);

        slab(0.22, SHOP - 0.12, SHOP + 0.22, z, z1, cap);
        slab(0.45, top - 0.5, top + 0.15, z, z1, cap);
        slab(0.28, top - 0.8, top - 0.5, z, z1, cap);
        if (rnd() < 0.6) for (let k = 2; k < floors; k += 2 + Math.floor(rnd() * 2)) slab(0.12, SHOP + k * storey - 0.08, SHOP + k * storey + 0.12, z, z1, cap);
        for (const e of [z, z1 - 0.45]) slab(0.16, 0.1, top, e, e + 0.45, pier);

        // Fire escapes, air conditioners, awnings
        if (rnd() < 0.45 && w > 10) {
          const e = z + w * (0.3 + rnd() * 0.2);
          const iron: V3 = [0.03, 0.03, 0.032];
          for (let k = 1; k < floors; k++) {
            const y = SHOP + k * storey + 0.35;
            slab(1.15, y - 0.06, y, e, e + 3.8, iron, 0.5);
            slab(1.15, y + 0.9, y + 0.94, e, e + 3.8, iron, 0.5, 1.11);
            for (let q = 0; q <= 8; q++) slab(1.14, y, y + 0.92, e + q * 0.47, e + q * 0.47 + 0.025, iron, 0.5, 1.115);
            // Ladder between two landings
            for (let q = 0; q < 9; q++) slab(0.95, y - storey + (q + 1) * (storey / 10), y - storey + (q + 1) * (storey / 10) + 0.04, e + 0.5 + q * 0.28, e + 0.75 + q * 0.28, iron, 0.5, 0.35);
          }
        } else {
          for (let k = 0; k < floors; k++) for (let q = 0; q < 3; q++) if (rnd() < 0.16) {
            const e = z + 1.4 + rnd() * (w - 3);
            const y = SHOP + k * storey + 0.55;
            slab(0.42, y, y + 0.42, e, e + 0.68, [0.3, 0.3, 0.29], 0.3);
          }
        }
        const sw = Math.min(w - 2.4, 5 + rnd() * 2);
        const s0 = z + (w - sw) / 2;
        const sx = side * (FRONT - 0.42);
        slab(0.4, SHOP - 0.95, SHOP - 0.14, s0 - 0.08, s0 + sw + 0.08, [0.03, 0.03, 0.03], 0.4);
        const [za, zb] = side > 0 ? [s0, s0 + sw] : [s0 + sw, s0];
        board(sign, 1.5 + rnd(), [[sx, SHOP - 0.9, za], [sx, SHOP - 0.9, zb], [sx, SHOP - 0.19, zb], [sx, SHOP - 0.19, za]], false);
        if (rnd() < 0.5) {
          const e = z + 0.8;
          const shade = pick<V3>([[0.25, 0.03, 0.03], [0.03, 0.12, 0.09], [0.04, 0.06, 0.16], [0.22, 0.2, 0.17]]);
          const [i0, i1] = [side * (FRONT - 0.1), side * (FRONT - 1.5)];
          const [zc, zd] = side > 0 ? [e, z1 - 0.8] : [z1 - 0.8, e];
          trims.quad([[i1, 2.75, zc], [i1, 2.75, zd], [i0, 3.4, zd], [i0, 3.4, zc]], { aPaint: [[...shade, 0.25]], aScan: PLAIN });
          trims.quad([[i1, 2.5, zc], [i1, 2.5, zd], [i1, 2.75, zd], [i1, 2.75, zc]], { aPaint: [[...shade, 0.25]], aScan: PLAIN });
          trims.quad([[i0, 3.38, zc], [i0, 3.38, zd], [i1, 2.73, zd], [i1, 2.73, zc]], { aPaint: [[...shade, 0]], aScan: PLAIN });
        }
        if (rnd() < 0.55) {
          const cell = 8 + (next++ % 4);
          const e = z + w * (0.15 + rnd() * 0.7);
          const y0 = SHOP + 1.2;
          const y1 = y0 + 5.2 + rnd() * 1.5;
          const [i0, i1] = [side * (FRONT - 0.5), side * (FRONT - 2)];
          const [l, r] = [Math.min(i0, i1), Math.max(i0, i1)];
          trims.box([l, y0, e - 0.14], [r, y1, e + 0.14], { aPaint: [[0.03, 0.03, 0.03, 0.4]], aScan: PLAIN });
          const power = 1.9 + rnd();
          board(cell, power, [[l + 0.05, y0 + 0.05, e + 0.15], [r - 0.05, y0 + 0.05, e + 0.15], [r - 0.05, y1 - 0.05, e + 0.15], [l + 0.05, y1 - 0.05, e + 0.15]], true);
          board(cell, power, [[r - 0.05, y0 + 0.05, e - 0.15], [l + 0.05, y0 + 0.05, e - 0.15], [l + 0.05, y1 - 0.05, e - 0.15], [r - 0.05, y1 - 0.05, e - 0.15]], true);
        }
        z = z1;
      }

      // Towers further back
      for (let q = 0; q < 3; q++) {
        const w = 13 + rnd() * 12;
        const tz = q * 16 + rnd() * 4;
        const x0 = FRONT + 17 + rnd() * 26;
        const h = 44 + rnd() ** 2 * 85;
        const [skin, tint] = pick(STONE);
        const stone = [...tint, skin];
        const info = [rnd(), 1.9 + rnd() * 1.2, 3.6, 0];
        front(side * x0, tz, tz + w, 0, h, info, stone);
        const [a, b] = side > 0 ? [side * x0, side * (x0 + w)] : [side * (x0 + w), side * x0];
        face(a, tz + w, b, tz + w, 0, h, info, stone);
        face(b, tz, a, tz, 0, h, info, stone);
        bulbs.box([side * (x0 + 4) - 0.2, h + 3, tz + 4], [side * (x0 + 4) + 0.2, h + 3.4, tz + 4.4], { aGlow: [[5, 0.25, 0.1]] });
      }

      // Street lamps, on the same grid as the light they cast
      for (let q = side > 0 ? LAMP_GAP / 2 : 0; q < CHUNK; q += LAMP_GAP) {
        const px = side * (ROAD_HALF + 0.45);
        const metal = { aPaint: [0.05, 0.055, 0.055, 0.8], aScan: PLAIN[0] };
        trims.add(pole, new Matrix4().makeTranslation(px, LAMP_Y / 2 + 0.14, q), metal);
        trims.add(arm, new Matrix4().makeRotationZ(Math.PI / 2).setPosition(side * (LAMP_X + 1.05), LAMP_Y + 0.12, q), metal);
        const hx = side * LAMP_X;
        trims.box([hx - 0.42, LAMP_Y + 0.05, q - 0.17], [hx + 0.42, LAMP_Y + 0.2, q + 0.17], { aPaint: [[0.05, 0.05, 0.05, 0.6]], aScan: PLAIN });
        bulbs.box([hx - 0.34, LAMP_Y, q - 0.12], [hx + 0.34, LAMP_Y + 0.05, q + 0.12], { aGlow: [[19, 11.5, 6]] }, 't');
        trims.box([px - 0.16, 0.1, q - 0.16], [px + 0.16, 0.85, q + 0.16], { aPaint: [[0.05, 0.055, 0.055, 0.5]], aScan: PLAIN });
      }
      // Bins, boxes and hydrants
      for (let q = 0; q < 3; q++) {
        const e = rnd() * CHUNK;
        const px = side * (ROAD_HALF + 0.7 + rnd() * 0.5);
        const s = 0.24 + rnd() * 0.12;
        trims.box([px - s, 0.12, e - s], [px + s, 0.8 + rnd() * 0.5, e + s], { aPaint: [[...pick<V3>([[0.03, 0.08, 0.05], [0.25, 0.03, 0.02], [0.05, 0.07, 0.14]]), 0.35]], aScan: PLAIN });
      }
    }

    // Traffic lights once per block pair
    if (c % 3 === 1) for (const side of [-1, 1]) {
      const px = side * (ROAD_HALF + 0.5);
      const metal = { aPaint: [0.06, 0.055, 0.03, 0.6], aScan: PLAIN[0] };
      const e = 25.5;
      trims.add(pole, new Matrix4().makeTranslation(px, 3.2, e), metal);
      trims.box([Math.min(px, side * 3), 6.3, e - 0.05], [Math.max(px, side * 3), 6.42, e + 0.05], { aPaint: [[0.06, 0.055, 0.03, 0.6]], aScan: PLAIN });
      const hx = side * 3.1;
      trims.box([hx - 0.19, 5.5, e - 0.14], [hx + 0.19, 6.6, e + 0.14], { aPaint: [[0.12, 0.09, 0.01, 0.4]], aScan: PLAIN });
      for (const z of [e + 0.145, e - 0.165]) bulbs.box([hx - 0.12, 5.6, z], [hx + 0.12, 5.84, z + 0.02], { aGlow: [[0.3, 9, 3.5]] });
    }

    const piece = new Group();
    for (const [pile, material] of [[walls, wall], [trims, trim], [bulbs, bulb], [signs, sign_]] as const) {
      const mesh = new Mesh(pile.build(), material);
      mesh.matrixAutoUpdate = false;
      piece.add(mesh);
    }
    group.add(piece);
    pieces.push(piece);
  }

  return {
    group,
    /** Puts every piece where the street has moved to. `ahead` is the furthest one in front. */
    place(shift: number, ahead: number) {
      pieces.forEach((piece, i) => {
        const z = i * CHUNK + shift - ahead;
        piece.position.z = ahead + (((z % LOOP) + LOOP) % LOOP);
      });
    },
    dispose() {
      sheet.dispose();
      for (const m of [wall, trim, bulb, sign_]) m.dispose();
    },
  };
}
