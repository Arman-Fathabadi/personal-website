import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Group, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, MathUtils, Matrix4, Mesh, PlaneGeometry, Scene,
  SRGBColorSpace, Vector2, Vector3, type Node,
} from 'three/webgpu';
import {
  Fn, abs, attribute, clamp, cos, cross, dot, exp, float, fract, fwidth, length, max, mix, normalize, positionGeometry, positionWorld, sin, smoothstep, step,
  texture, uniform, varying, vec2, vec3, } from 'three/tsl';
import { buildBlocks, buildContact, type Block } from '../blocks';
import { samplePath, type Pose } from '../camera';
import { outdoors } from '../day';
import { FIRST_GRAPH, parse, type Graph } from '../expression';
import { buildHeights } from '../heights';
import { DISPLAY, FACE, KEYS, TYPED } from '../keys';
import { live } from '../light';
import { buildRoom } from '../room';
import { during, soft, type MakeShot, type Shot } from '../shot';
import { graded, ground as sheet } from '../solid';

type F = Node<'float'>;
type V2 = Node<'vec2'>;

/* One unit is a centimetre. The paper lies in the middle, the calculator between it and the camera. */
/** Half the width of the paper, its height above the table, and how many centimetres stand for 1. */
const PAPER = 15;
const PAD = 0.5;
const UNIT = 2;
/** Height of the hills from bottom to middle. */
const HIGH = 2;
/** Radius of the curve. */
const WIRE = 0.13;
const SPOT = new Vector3(2.6, 0, PAPER + 1.5 + FACE.d / 2);
const TURN = -0.09;
/** Pixels of the lettering per centimetre. Same numbers as in art/apps.cjs. */
const CM = 2048 / FACE.d;

const COLORS = { body: '#f1f2f5', number: '#fafafa', operator: '#ffa532', function: '#b4dcff', more: '#b4dcff', menu: '#dcdde2' };

const WIDE: Pose[] = [
  { t: 1.56, at: [0, 4, 11.8], look: [0, 0.63, 0], fov: 52, shift: [0, 0] },
  { t: 1.62, at: [0.3, 11, 23], look: [0.6, 0, 3], fov: 50, shift: [0, 0] },
  { t: 1.7, at: [-0.6, 27, 43], look: [2, 0, 18.5], fov: 46, shift: [0.06, 0] },
  { t: 1.8, at: [-2.4, 28, 45], look: [1.6, 0, 16.5], fov: 46, shift: [0.1, 0] },
  { t: 2, at: [-11, 31, 44], look: [1.2, 0.6, 9], fov: 47, shift: [0.235, -0.02] },
  { t: 2.18, at: [2, 25, 40], look: [1, 0.6, 6], fov: 45, shift: [0.08, 0] },
  { t: 2.36, at: [1, 24, 22], look: [0, 0, 1], fov: 45, shift: [0, 0] },
  { t: 2.47, at: [0, 15, 8], look: [0, 0, -0.6], fov: 45, shift: [0, 0] },
];
const TALL: Pose[] = [
  { t: 1.56, at: [0, 4, 11.8], look: [0, 0.63, 0], fov: 64, shift: [0, 0] },
  { t: 1.62, at: [0.3, 12, 25], look: [0.6, 0, 3], fov: 62, shift: [0, 0] },
  { t: 1.7, at: [1, 36, 50], look: [2.2, 0, 18.5], fov: 56, shift: [0, 0.05] },
  { t: 1.8, at: [0, 38, 52], look: [1.8, 0, 16], fov: 56, shift: [0, 0.09] },
  { t: 2, at: [-7, 46, 58], look: [0.6, 0.6, 9], fov: 60, shift: [0, 0.24] },
  { t: 2.18, at: [2, 38, 48], look: [1, 0.6, 7], fov: 56, shift: [0, 0.08] },
  { t: 2.36, at: [1, 30, 28], look: [0, 0, 1], fov: 56, shift: [0, 0] },
  { t: 2.47, at: [0, 18, 10], look: [0, 0, -0.6], fov: 56, shift: [0, 0] },
];

/** Scientific Calculator: the Java app as a real one. It types a function, and the curve on the paper beside it becomes a landscape. */
export const makeCalculator: MakeShot = async (kit) => {
  const { small } = kit.level;
  const [letters, pattern] = await Promise.all([kit.picture('keys'), kit.picture('window'), document.fonts.ready]);
  const room = buildRoom({
    ceiling: '#eef6ff', wall: '#a9d3f5', table: '#7dbcee', fade: [60, 210], window: { turn: -52, lift: 34, bright: 5 }, pattern: { map: pattern, size: 78 },
  });
  const { air } = room;
  const heights = buildHeights(PAPER / UNIT, small ? 97 : 145);

  /* Everything that changes as the film goes by. */
  const bend = uniform(0);
  const stand = uniform(0);
  const swell = uniform(0);
  const hot = uniform(1);
  const reach = uniform(80);
  /** Distance between the lines of the paper, and how clearly the fine lines and the numbers show. */
  const cell = uniform(new Vector2(UNIT, UNIT));
  const fine = uniform(1);

  const border = (p: V2) => {
    const q = p.abs();
    return smoothstep(PAPER - 0.3, PAPER - 3.6, q.x).mul(smoothstep(PAPER - 0.3, PAPER - 3.6, q.y));
  };
  /** Height of the paper above the pad. */
  const hill = Fn(([p]: [V2]) => heights.at(p.div(UNIT)).add(1).mul(HIGH).mul(border(p)).mul(swell));

  /* Shade that the calculator throws around itself. */
  const lean = new Vector2(Math.cos(TURN), Math.sin(TURN));
  const aside = (p: V2) => {
    const q = p.sub(vec2(SPOT.x, SPOT.z));
    const turned = vec2(q.x.mul(lean.x).sub(q.y.mul(lean.y)), q.x.mul(lean.y).add(q.y.mul(lean.x)));
    const d = abs(turned).sub(vec2(FACE.w / 2 - 0.8, FACE.d / 2 - 0.8));
    return length(max(d, 0)).add(max(d.x, d.y).min(0)).sub(0.8);
  };
  const beside = (p: V2) => smoothstep(-0.4, 2.6, aside(p)).mul(0.55).add(0.45);

  /* Table */
  const p = positionWorld;
  const up = vec3(0, 1, 0);
  const pad = length(max(abs(p.xz).sub(PAPER), 0));
  const table = new Mesh(
    new PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2),
    outdoors(air, { color: vec3(0.2, 0.5, 0.86), rough: float(0.55), normal: up, open: beside(p.xz).mul(smoothstep(0, 1.6, pad).mul(0.4).add(0.6)), base: 0.03 }),
  );
  table.name = 'ground';
  table.receiveShadow = true;

  /* Paper: a pad, and a top sheet that can rise */
  const lines = (q: V2, apart: Node<'vec2'>, wide: number) => {
    const at = q.div(apart);
    const px = fwidth(at).max(0.0001);
    const d = abs(fract(at.add(0.5)).sub(0.5));
    const half = vec2(wide / 2).div(apart);
    // Lines thinner than a pixel get fainter instead of flickering.
    const line = smoothstep(half.add(px), half, d).mul(clamp(half.mul(2).div(px), 0, 1).mul(0.75).add(0.25));
    return max(line.x, line.y);
  };
  const printed = (q: V2) => {
    const thin = lines(q, vec2(0.5), 0.025).mul(fine).mul(0.4);
    const thick = lines(q, cell, 0.06).mul(0.85);
    const axis = max(smoothstep(0.075, 0.03, abs(q.x)), smoothstep(0.075, 0.03, abs(q.y))).mul(fine);
    // Numbers at every second line, right of and below the axes.
    const place = (along: F, off: F) => {
      const n = along.div(UNIT * 2).round().toVar();
      const at = vec2(along.sub(n.mul(UNIT * 2)).div(1.35), off.div(0.9)).toVar();
      const slot = n.add(step(0, n).mul(-1)).add(3);
      const inside = step(abs(at.x), 0.5).mul(step(abs(at.y), 0.5)).mul(step(0.5, abs(n))).mul(step(abs(n), 3.5));
      return texture(letters, vec2(at.x.mul(192).add(1496), slot.add(0.5).add(at.y).mul(128)).div(2048).mul(vec2(1, -1)).add(vec2(0, 1))).r.mul(inside);
    };
    const numbers = max(place(q.x, q.y.sub(0.62)), place(q.y.negate(), q.x.add(0.85)).mul(0));
    const ink = mix(vec3(1), vec3(0.3, 0.56, 0.86), max(thin, thick));
    return mix(ink, vec3(0.09, 0.15, 0.24), max(axis.mul(0.75), numbers.mul(fine).mul(0.8)));
  };
  const e = 0.18;
  const flat = positionGeometry.xz;
  const rise = varying(hill(flat));
  const slope = vec2(
    hill(flat.sub(vec2(e, 0))).sub(hill(flat.add(vec2(e, 0)))),
    hill(flat.sub(vec2(0, e))).sub(hill(flat.add(vec2(0, e)))),
  );
  const facing = normalize(varying(vec3(slope.x, 2 * e, slope.y))).toVar();
  const spread = varying(flat);
  // Light that comes through the paper from behind.
  const through = clamp(dot(facing, room.toSun).negate(), 0, 1).mul(0.16);
  const near = smoothstep(0, 1, rise.div(HIGH * 2));
  const glowing = exp(abs(p.z).mul(-0.55)).mul(hot).mul(0.35);
  const paperLook = {
    color: printed(spread).mul(vec3(0.93, 0.935, 0.94)), rough: float(0.8), normal: facing,
    open: beside(p.xz).mul(mix(float(1), near.mul(0.3).add(0.74), swell)),
    extra: vec3(1, 0.05, 0.02).mul(glowing).add(room.sun.mul(through).mul(vec3(1, 0.93, 0.85))), base: 0.03,
  };
  const paper = outdoors(air, paperLook);
  paper.positionNode = vec3(flat.x, hill(flat).add(PAD), flat.y);
  const steps = graded(small ? 0.36 : 0.22, PAPER, PAPER).filter((v) => Math.abs(v) < PAPER);
  const top = new Mesh(await sheet([-PAPER, ...steps, PAPER], [-PAPER, ...steps, PAPER], kit.rest), paper);
  top.castShadow = top.receiveShadow = true;
  top.frustumCulled = false;
  const sheets = new Mesh(
    new BoxGeometry(PAPER * 2, PAD - 0.02, PAPER * 2).translate(0, PAD / 2 - 0.01, 0),
    outdoors(air, { color: vec3(0.84, 0.86, 0.88).mul(fract(p.y.mul(22)).sub(0.5).abs().mul(0.3).add(0.8)), rough: float(0.9), normal: normalize(varying(attribute('normal', 'vec3') as unknown as Node<'vec3'>)), base: 0.02 }),
  );
  sheets.castShadow = sheets.receiveShadow = true;

  /* Curve: first a line across the picture, then a graph on the paper, then a ridge line of the landscape */
  const along = small ? 260 : 520;
  const around = small ? 6 : 10;
  const wireAt: number[] = [];
  const wireIndex: number[] = [];
  for (let i = 0; i <= along; i++) {
    for (let k = 0; k <= around; k++) {
      const a = (k / around) * Math.PI * 2;
      wireAt.push((i / along) * 2 - 1, Math.cos(a), Math.sin(a));
      if (i && k) {
        const d = i * (around + 1) + k;
        const c = d - around - 1;
        wireIndex.push(c - 1, d - 1, c, c, d - 1, d);
      }
    }
  }
  const wireShape = new BufferGeometry();
  wireShape.setAttribute('position', new BufferAttribute(new Float32Array(wireAt), 3));
  wireShape.setIndex(wireIndex);
  const pathAt = (x: F) => {
    const h = heights.at(vec2(x.div(UNIT), 0)).toVar();
    const edge = border(vec2(x, 0));
    const lift = stand.mul(Math.PI / 2);
    return vec3(
      x,
      h.add(1).mul(HIGH).mul(sin(lift)).mul(edge).mul(bend).add(PAD + WIRE * 0.8),
      h.mul(HIGH).mul(cos(lift)).mul(edge).mul(bend).negate(),
    );
  };
  const x0 = positionGeometry.x.mul(reach);
  const forward = normalize(pathAt(x0.add(0.05)).sub(pathAt(x0.sub(0.05))));
  const out1 = normalize(cross(forward, vec3(0, 0.6, 0.8)));
  const out2 = cross(out1, forward);
  const outwards = out1.mul(positionGeometry.y).add(out2.mul(positionGeometry.z));
  const wireNormal = normalize(varying(outwards));
  const red = outdoors(air, { color: vec3(0.78, 0.018, 0.012), rough: float(0.24), normal: wireNormal, extra: mix(vec3(0), vec3(5.2, 0.42, 0.2), hot), base: 0.05 });
  red.positionNode = pathAt(x0).add(outwards.mul(WIRE));
  const wire = new Mesh(wireShape, red);
  wire.castShadow = true;
  wire.frustumCulled = false;

  /* Calculator */
  const calculator = new Group();
  calculator.position.copy(SPOT);
  calculator.rotation.y = TURN;
  const solid = (blocks: Block[], rim: number, finely: number, look: (b: ReturnType<typeof buildBlocks>) => Parameters<typeof outdoors>[1]) => {
    const b = buildBlocks(blocks, rim, finely);
    const s = look(b);
    const material = outdoors(air, s);
    material.positionNode = b.spot.xyz.add(vec3(0, b.spot.w.negate(), 0)).add(b.local);
    const mesh = new InstancedMesh(b.shape, material, b.count);
    for (let i = 0; i < b.count; i++) mesh.setMatrixAt(i, new Matrix4());
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    calculator.add(mesh);
    return b;
  };
  const contact = buildContact(KEYS, FACE, 0.2, small ? 0.1 : 0.05);
  const lettering = (q: V2) => smoothstep(0.12, 0.7, texture(letters, vec2(q.x.add(FACE.w / 2).mul(CM), float(2048).sub(q.y.add(FACE.d / 2).mul(CM))).div(2048)).bias(float(-0.8)).r);
  solid(
    [
      { at: [0, 0.12, 0], size: [FACE.w / 2, FACE.d / 2, FACE.high - 0.12, 1.1], color: COLORS.body },
      { at: [0, 0, 0], size: [FACE.w / 2 - 0.18, FACE.d / 2 - 0.18, 0.3, 0.95], color: '#8f98a6' },
    ],
    0.32, small ? 3 : 6,
    (b) => {
      const at = varying(b.local.add(b.spot.xyz));
      const upper = smoothstep(0.9, 1, b.normal.y);
      return {
        color: varying(b.tint.xyz), rough: float(0.42), normal: b.normal,
        open: mix(smoothstep(-0.1, 1, at.y).mul(0.4).add(0.6), texture(contact, vec2(at.x.div(FACE.w), at.z.div(FACE.d)).add(0.5)).r.mul(0.62).add(0.38), upper),
      };
    },
  );
  const keys = solid(
    KEYS.map((k) => ({
      at: [k.x, FACE.high - 0.02, k.z], size: [k.w / 2, k.d / 2, k.kind === 'number' || k.kind === 'operator' ? 0.52 : 0.4, 0.26], color: COLORS[k.kind],
    })),
    0.13, small ? 2 : 4,
    (b) => {
      const at = varying(b.local);
      const place = varying(b.local.add(b.spot.xyz));
      const half = varying(b.size.xyz);
      const upper = smoothstep(0.9, 1, b.normal.y).toVar();
      const ink = lettering(place.xz).mul(upper);
      // The tops are a little hollow, so fingers find the middle.
      const dish = at.xz.div(half.xy).mul(-0.075).mul(upper);
      return {
        color: mix(varying(b.tint.xyz), vec3(0.012, 0.014, 0.02), ink), rough: mix(float(0.3), 0.9, ink), normal: normalize(b.normal.add(vec3(dish.x, 0, dish.y))),
        open: smoothstep(-0.05, half.z.mul(0.9), at.y).mul(0.55).add(0.45).mul(ink.mul(0.8).oneMinus()), base: 0.045,
      };
    },
  );

  // The display is a picture of its own, because it shows what visitors type.
  const glass = document.createElement('canvas');
  glass.width = small ? 512 : 1024;
  glass.height = Math.round((glass.width * (DISPLAY.d - 0.5)) / (DISPLAY.w - 0.5));
  const screen = new CanvasTexture(glass);
  screen.colorSpace = SRGBColorSpace;
  screen.minFilter = LinearMipmapLinearFilter;
  screen.magFilter = LinearFilter;
  screen.generateMipmaps = true;
  screen.anisotropy = 8;
  const family = getComputedStyle(document.body).fontFamily;
  let says = '';
  const write = (text: string, drawn: boolean) => {
    if (says === text + drawn) return;
    says = text + drawn;
    const g = glass.getContext('2d')!;
    const { width: w, height: h } = glass;
    g.fillStyle = '#fbfcfa';
    g.fillRect(0, 0, w, h);
    let size = h * 0.5;
    g.font = `600 ${size}px ${family}`;
    const long = g.measureText(text).width;
    if (long > w * 0.92) size *= (w * 0.92) / long;
    g.font = `600 ${size}px ${family}`;
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    // Green while it is being typed, as in the app, with the result below in orange.
    g.fillStyle = '#007f3b';
    g.fillText(text, w * 0.965, h * 0.36);
    if (drawn) {
      g.fillStyle = '#d85f00';
      g.font = `600 ${h * 0.23}px ${family}`;
      g.fillText('Graph', w * 0.965, h * 0.8);
    }
    screen.needsUpdate = true;
  };
  write('', false);
  solid([{ at: [0, FACE.high - 0.02, DISPLAY.z], size: [DISPLAY.w / 2 + 0.05, DISPLAY.d / 2 + 0.05, 0.1, 0.32], color: '#20242c' }], 0.06, 2, (b) => {
    const at = varying(b.local);
    const q = vec2(at.x.div(DISPLAY.w - 0.5), at.z.div(-(DISPLAY.d - 0.5))).add(0.5).toVar();
    const inside = step(0, q.x).mul(step(q.x, 1)).mul(step(0, q.y)).mul(step(q.y, 1)).mul(step(0.9, b.normal.y)).toVar();
    const picture = texture(screen, q).rgb;
    return { color: mix(varying(b.tint.xyz), picture.mul(picture).mul(0.9), inside), rough: float(0.3), normal: b.normal, extra: picture.mul(picture).mul(inside).mul(0.22).mul(room.level), base: 0.02 };
  });

  const scene = new Scene();
  room.lamp.shadow.mapSize.setScalar(kit.level.shadow);
  room.lamp.shadow.radius = 3;
  scene.add(room.shell, room.lamp, room.lamp.target, table, sheets, top, wire, calculator);

  heights.plot(parse(FIRST_GRAPH), true, 0);
  /** What a visitor typed, and how long ago in seconds. */
  let own = '';
  let since = 9;
  const centre = new Vector3(1, 0, 9);
  const strong = new Vector3(3.3, 3.16, 2.9);
  const shot: Shot = {
    scene,
    film: {
      exposure: 1.02, balance: [1, 1, 1], color: 1.3, contrast: 0.85, shadows: [0.97, 0.99, 1.03], lights: [1.01, 1, 0.99],
      bloom: 0.08, corners: 0.2, sharp: 44, bokeh: 0.7, shafts: 0,
    },
    view(t, tall, eye, aim) {
      const pose = samplePath(tall ? TALL : WIDE, t, eye, aim);
      return { ...pose, focus: eye.distanceTo(aim), sway: 1.6 * soft(t, 1.6, 1.75) * (1 - soft(t, 2.3, 2.46)) };
    },
    plot(graph: Graph, now: boolean) {
      heights.plot(graph, now, live.time.value);
      own = graph.text === FIRST_GRAPH ? '' : graph.text;
      since = now ? 9 : 0;
    },
    place({ t, dt, time }) {
      since += dt;
      heights.step(dt, time);
      const dawn = soft(t, 1.565, 1.66);
      room.level.value = MathUtils.lerp(0.012, 1, dawn);
      room.backdrop.value.setScalar(room.level.value);
      room.sun.value.copy(strong).multiplyScalar(soft(t, 1.59, 1.69));
      hot.value = 1 - soft(t, 1.6, 1.7);
      bend.value = during(t, 1.752, 1.81, 2.33, 2.41);
      stand.value = during(t, 1.83, 1.91, 2.25, 2.35);
      swell.value = during(t, 1.875, 1.985, 2.19, 2.32);
      reach.value = MathUtils.lerp(PAPER - 0.4, 80, 1 - during(t, 1.6, 1.69, 2.36, 2.42));
      const change = soft(t, 2.32, 2.44);
      cell.value.set(MathUtils.lerp(UNIT, 6, change), MathUtils.lerp(UNIT, 2.2, change));
      fine.value = 1 - soft(t, 2.3, 2.4);
      room.aimSun(-46, 40, centre, 34);

      let text = '';
      KEYS.forEach((k, i) => {
        let down = 0;
        for (const [at, key] of TYPED) if (key === k.label) down = Math.max(down, during(t, at - 0.016, at, at + 0.004, at + 0.018));
        if (k.label === 'Graph' && since < 0.4) down = Math.max(down, Math.sin((since / 0.4) * Math.PI));
        keys.move(i, down * 0.26);
      });
      for (const [at, , after] of TYPED) if (t >= at) text = after;
      const typed = own && t > 1.74;
      write(typed ? own.replace(/\s*\*\s*/g, ' × ') : text, t > 1.745);
    },
    dispose() {
      heights.dispose();
      contact.dispose();
      screen.dispose();
    },
  };
  return shot;
};
