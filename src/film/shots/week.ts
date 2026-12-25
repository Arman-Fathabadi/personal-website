import {
  BoxGeometry, Color, Group, InstancedMesh, MathUtils, Matrix4, Mesh, PlaneGeometry, Quaternion, Scene, SphereGeometry, Vector3, type Node,
} from 'three/webgpu';
import {
  abs, clamp, cos, float, fract, fwidth, max, min, mix, modelWorldMatrix, normalLocal, normalize, positionWorld, sin, smoothstep, step, texture, uniform, varying,
  vec2, vec3, vec4,
} from 'three/tsl';
import { buildBlocks, buildContact, type Block } from '../blocks';
import { samplePath, type Pose } from '../camera';
import { buildCoin, COIN_AWAY, COIN_SIZE, faceTowards } from '../coin';
import { outdoors } from '../day';
import { filledAt } from '../landing';
import { random } from '../random';
import { buildRoom } from '../room';
import { soft, type MakeShot, type Shot } from '../shot';
import { FIRST_HOUR, HUES, LAST_HOUR, TODAY, WEEK } from '../tasks';

type F = Node<'float'>;
type V2 = Node<'vec2'>;
const { lerp } = MathUtils;

/* The first week lies in the middle. Days run to the right, hours towards the camera, and the weeks to come lie behind it. */
/** Width of a day, depth of an hour, height of the board and of the blocks. */
const COLUMN = 6;
const HOUR = 2.2;
const BOARD = 0.5;
const HIGH = 1.25;
const HALF = (COLUMN * 7) / 2;
const LONG = (LAST_HOUR - FIRST_HOUR) * HOUR;
/** Space for the dates above the hours, for the hours on the left, and from one week to the next. */
const HEAD = 3.6;
const SIDE = 5.6;
const NEXT = LONG + HEAD + 5.4;
const WEEKS = 4;
const at = (hour: number) => (hour - FIRST_HOUR) * HOUR - LONG / 2;
/** Pixels of the lettering per day and per hour. Same numbers as in art/apps.cjs. */
const [DAY_PX, HOUR_PX] = [250, 91];
/** Where the date of today stands on the board. */
const DATE = new Vector3(-HALF + COLUMN * (TODAY + 0.75), BOARD, -LONG / 2 - HEAD / 2 + 0.05);

/** Time of day at each moment of the film. The first one is where the red line of the calculator comes to rest. */
const hourAt = (t: number) => 8 + 12 * soft(t, 2.4, 3.32);

const [X0, Z0] = [HALF - COLUMN * 3, at(8)];
const WIDE: Pose[] = [
  { t: 2.47, at: [X0, 15, Z0 + 8], look: [X0, 0, Z0 - 0.6], fov: 45, shift: [0, 0] },
  { t: 2.62, at: [1, 36, 22], look: [-0.5, 0, 0], fov: 46, shift: [0, 0] },
  { t: 2.8, at: [8, 37, 42], look: [-0.8, 0, -1], fov: 47, shift: [0.09, -0.01] },
  { t: 3, at: [17, 41, 53], look: [-2.4, 0, -4], fov: 46, shift: [0.2, -0.03] },
  { t: 3.2, at: [4, 15, 28], look: [4.5, 0, -24], fov: 50, shift: [0.03, 0] },
  { t: 3.33, at: [7.4, 5.4, -10.5], look: [7.4, 1.5, -23], fov: 56, shift: [0, 0] },
  { t: 3.42, at: [7.4, 5.6, -14], look: [6.4, 7.4, -32], fov: 58, shift: [0, 0] },
];
const TALL: Pose[] = [
  { t: 2.47, at: [X0, 18, Z0 + 10], look: [X0, 0, Z0 - 0.6], fov: 56, shift: [0, 0] },
  { t: 2.62, at: [1, 58, 34], look: [-1.4, 0, 0], fov: 60, shift: [0, 0.04] },
  { t: 2.8, at: [3, 58, 58], look: [-1.8, 0, 0], fov: 60, shift: [0, 0.1] },
  { t: 3, at: [8, 68, 85], look: [-2.5, 0, -7], fov: 59, shift: [0, 0.215] },
  { t: 3.2, at: [4, 20, 36], look: [4, 0, -24], fov: 60, shift: [0, 0.04] },
  { t: 3.33, at: [7.4, 5.8, -9], look: [7.4, 1.5, -23], fov: 64, shift: [0, 0] },
  { t: 3.42, at: [7.4, 5.6, -14], look: [6.4, 7.4, -32], fov: 58, shift: [0, 0] },
];

/** PrepTime: its week view as a board. The tasks of the week land in their hours while the day goes by. */
export const makeWeek: MakeShot = async (kit) => {
  const { small } = kit.level;
  const [letters, face, asphalt] = await Promise.all([kit.picture('week'), kit.picture('coin'), kit.picture('asphalt')]);
  const room = buildRoom({ ceiling: '#fff8f1', wall: '#ffd9bd', table: '#f3b48c', fade: [110, 420], window: { turn: -36, lift: 38, bright: 2.6 }, glow: 0.28 });
  const { air } = room;
  const p = positionWorld;

  /** How far the first week has filled up, and the three after it. */
  const filled = uniform(0);
  const planned = uniform(0);

  const print = (px: V2) => smoothstep(0.1, 0.72, texture(letters, vec2(px.x, float(2048).sub(px.y)).div(2048)).bias(float(-0.7)).r);
  const week = (z: F) => z.negate().div(NEXT).add(0.5).floor().clamp(0, WEEKS - 1);
  /** Share of its fall that a block has behind it. `order` runs from 0 to 1 through a week. */
  const landing = (order: F, which: F) => {
    const later = clamp(planned.mul(1.9).sub(which.sub(1).mul(0.3)).sub(order.mul(0.3)), 0, 1);
    return mix(clamp(filled.mul(1.3).sub(order).div(0.3), 0, 1), later, step(0.5, which));
  };
  const orderOf = (day: F, hour: F) => day.add(hour.mul(0.85)).div(7);

  /* Table */
  const up = vec3(0, 1, 0);
  const table = new Mesh(
    new PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2),
    outdoors(air, { color: vec3(0.93, 0.6, 0.42), rough: float(0.7), normal: up, base: 0.03 }),
  );
  table.name = 'ground';
  table.receiveShadow = true;

  /* Boards */
  const boards: Block[] = Array.from({ length: WEEKS }, (_, i) => ({
    at: [-SIDE / 2 + 0.3, 0, -NEXT * i - HEAD / 2 + 0.3], size: [HALF + SIDE / 2 + 0.3, (LONG + HEAD) / 2 + 0.7, BOARD, 1], color: '#ffffff',
  }));
  const slots = WEEK.flatMap((tasks, d) => tasks.map(([, from, to]) => ({ x: -HALF + COLUMN * (d + 0.5), z: (at(from) + at(to)) / 2, w: COLUMN - 0.34, d: (to - from) * HOUR - 0.3 })));
  const contact = buildContact(slots, { w: HALF * 2, d: LONG }, 0.42, small ? 0.2 : 0.12);
  const add = (blocks: Block[], rim: number, fine: number, look: (b: ReturnType<typeof buildBlocks>) => { surface: Parameters<typeof outdoors>[1]; place: Node<'vec3'> }) => {
    const b = buildBlocks(blocks, rim, fine);
    const { surface, place } = look(b);
    const material = outdoors(air, surface);
    material.positionNode = place;
    const mesh = new InstancedMesh(b.shape, material, b.count);
    for (let i = 0; i < b.count; i++) mesh.setMatrixAt(i, new Matrix4());
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  };
  const board = add(boards, 0.12, small ? 2 : 4, (b) => {
    const which = week(p.z).toVar();
    const q = vec2(p.x, p.z.add(which.mul(NEXT))).toVar();
    const day = q.x.add(HALF).div(COLUMN).toVar();
    const hour = q.y.add(LONG / 2).div(HOUR).toVar();
    const inDays = step(0, day).mul(step(day, 7)).toVar();
    const inHours = step(0, hour).toVar();
    const thin = (v: F, wide: number) => {
      const px = fwidth(v).max(0.0001);
      const half = float(wide);
      return smoothstep(half.add(px), half, abs(fract(v.add(0.5)).sub(0.5))).mul(clamp(half.mul(2).div(px), 0, 1).mul(0.75).add(0.25));
    };
    const rows = thin(hour, 0.0136).mul(inHours).mul(step(-0.02, day)).mul(step(day, 7.02));
    const columns = thin(day, 0.005).mul(step(-HEAD / HOUR, hour)).mul(step(-0.02, day)).mul(step(day, 7.02));
    const lines = max(rows, columns);
    // Dates above, hours at the left.
    const dates = print(vec2(day.mul(DAY_PX), hour.mul(HOUR).add(HEAD).div(HEAD).mul(120).add(which.mul(120)).add(1560))).mul(inDays).mul(inHours.oneMinus()).mul(step(-HEAD / HOUR, hour));
    const row = hour.add(0.5).floor();
    const label = vec2(q.x.add(HALF + 0.1).div(6.2).mul(280).add(2040), row.add(0.5).add(hour.sub(row).mul(HOUR).div(1.72)).mul(80));
    const hours = print(label).mul(step(label.x, 2036)).mul(step(1764, label.x)).mul(step(-0.5, row)).mul(0.62);
    const upper = smoothstep(0.9, 1, b.normal.y);
    const ink = max(dates, hours).mul(upper);
    // Weekends and the hours before seven are a little darker, as in the app.
    const quiet = max(step(5, day).mul(inDays), step(hour, 1).mul(inHours).mul(inDays)).mul(0.035);
    const paper = mix(vec3(0.95, 0.952, 0.96).mul(quiet.oneMinus()), vec3(0.62, 0.69, 0.83), lines.mul(0.75).mul(upper));
    const landed = smoothstep(0.75, 1, landing(orderOf(day.floor(), hour.div(LAST_HOUR - FIRST_HOUR)), which));
    const shade = texture(contact, vec2(day.div(7), hour.div(LAST_HOUR - FIRST_HOUR))).r;
    const dark = mix(float(1), shade.mul(0.6).add(0.4), landed.mul(inDays).mul(inHours).mul(step(hour, LAST_HOUR - FIRST_HOUR)).mul(upper));
    return { surface: { color: mix(paper, vec3(0.02, 0.022, 0.03), ink), rough: float(0.75), normal: b.normal, open: dark, base: 0.02 }, place: b.spot.xyz.add(b.local) };
  });

  /* Tasks */
  const rnd = random(12);
  const tasks: Block[] = Array.from({ length: WEEKS }, (_, w) =>
    WEEK.flatMap((list, d) =>
      list.map(([, from, to, hue]): Block => ({
        at: [-HALF + COLUMN * (d + 0.5), BOARD, (at(from) + at(to)) / 2 - NEXT * w], size: [COLUMN / 2 - 0.17, ((to - from) * HOUR) / 2 - 0.13, HIGH, 0.36], color: HUES[hue],
        mark: rnd(),
      })),
    ),
  ).flat();
  const blocks = add(tasks, 0.16, small ? 2 : 4, (b) => {
    const which = week(b.spot.z);
    const day = b.spot.x.add(HALF).div(COLUMN).floor();
    const hour = b.spot.z.add(which.mul(NEXT)).add(LONG / 2).div(LONG);
    const u = landing(orderOf(day, hour), which).toVar();
    // It falls faster and faster, touches down and hops once.
    const fall = min(u.div(0.8), 1).toVar();
    const hop = clamp(u.sub(0.8).div(0.2), 0, 1).toVar();
    const lift = fall.mul(fall).oneMinus().mul(b.tint.w.mul(16).add(26)).add(hop.mul(hop.oneMinus()).mul(1.6));
    const tilt = fall.oneMinus().mul(b.tint.w.sub(0.5).mul(3));
    const size = smoothstep(0, 0.14, u);
    const turned = (v: Node<'vec3'>) => vec3(v.x, v.y.mul(cos(tilt)).sub(v.z.mul(sin(tilt))), v.y.mul(sin(tilt)).add(v.z.mul(cos(tilt))));
    const normal = normalize(varying(turned(b.facing)));
    const slot = varying(b.local.xz.add(b.spot.xz).add(vec2(0, which.mul(NEXT))));
    const local = varying(b.local);
    const upper = smoothstep(0.86, 0.98, varying(b.facing.y)).toVar();
    const ink = print(vec2(slot.x.add(HALF).div(COLUMN).mul(DAY_PX), slot.y.add(LONG / 2).div(HOUR).mul(HOUR_PX))).mul(upper);
    const hue = varying(b.tint.xyz);
    // Like the cards of the app: a light top with a strip of the full colour at the left.
    const edge = varying(b.size.x).add(local.x);
    const strip = smoothstep(0.44, 0.4, edge);
    const card = mix(hue, vec3(1), 0.42).mul(vec3(1, 1, 1));
    const color = mix(hue, mix(card, hue, strip), upper);
    return {
      surface: {
        color: mix(color, hue.mul(hue).mul(0.07).add(vec3(0.004, 0.005, 0.008)), ink), rough: mix(float(0.34), 0.95, upper), normal,
        open: smoothstep(-0.3, HIGH, local.y).mul(0.5).add(0.5), base: 0.035,
      },
      place: turned(b.local.mul(size)).add(b.spot.xyz).add(vec3(0, lift, 0)),
    };
  });

  /* The red line that shows what time it is */
  const red = outdoors(air, { color: vec3(0.82, 0.02, 0.045), rough: float(0.24), normal: normalize(modelWorldMatrix.mul(vec4(normalLocal, 0)).xyz), base: 0.05 });
  const now = new Mesh(new BoxGeometry(1, 1, 1), red);
  const knob = new Mesh(new SphereGeometry(0.42, 24, 16), red);
  now.castShadow = knob.castShadow = true;
  now.frustumCulled = knob.frustumCulled = false;

  /* The circle on today, which leaves as a gold coin */
  const gold = uniform(0);
  const sized = 1.32;
  const today = buildCoin(air, { face, asphalt }, {
    radius: sized, thick: 0.24, sides: small ? 48 : 96, smudge: float(0.2), open: float(1),
    before: {
      gold, edge: vec3(0.02, 0.09, 0.8),
      face: (uv_) => mix(vec3(0.028, 0.11, 1), vec3(1), print(uv_.sub(0.5).mul(sized * 2).mul(DAY_PX / COLUMN).add(vec2(DAY_PX * (TODAY + 0.75), 1620)))),
    },
  });
  const coin = new Mesh(today.shape, today.material);
  coin.castShadow = coin.receiveShadow = true;
  coin.frustumCulled = false;

  const scene = new Scene();
  const things = new Group();
  things.add(board, blocks, now, knob, coin);
  room.lamp.shadow.mapSize.setScalar(kit.level.shadow);
  room.lamp.shadow.radius = 2.4;
  scene.add(room.shell, room.lamp, room.lamp.target, table, things);

  const morning = new Color(1, 0.86, 0.68);
  const noon = new Color(1, 0.97, 0.92);
  const evening = new Color(1, 0.62, 0.34);
  const c = new Color();
  const v = new Vector3();
  const q = new Quaternion();
  const spin = new Quaternion();
  const axis = new Vector3(0, 1, 0);
  const middle = new Vector3(0, 0, small ? -14 : -40);
  /** Whether a visitor has asked for the next weeks, and how far they have come since. */
  let asked = false;
  let since = 0;

  const shot: Shot = {
    scene,
    film: {
      exposure: 1.04, balance: [1, 1, 1], color: 1.28, contrast: 0.8, shadows: [0.97, 0.99, 1.04], lights: [1.01, 1, 0.99],
      bloom: 0.08, corners: 0.2, sharp: 70, bokeh: 0.6, shafts: 0,
    },
    view(t, tall, eye, aim) {
      const pose = samplePath(tall ? TALL : WIDE, t, eye, aim);
      const close = soft(t, 3.3, 3.4);
      return { ...pose, focus: lerp(eye.distanceTo(aim), COIN_AWAY, close), sway: 2 * soft(t, 2.48, 2.66) * (1 - soft(t, 3.12, 3.32)) };
    },
    plan(on, instantly) {
      asked = on;
      if (instantly) since = on ? 1 : 0;
    },
    place({ t, dt, camera }) {
      filled.value = filledAt(t);
      since = MathUtils.clamp(since + ((asked ? 1 : -2) * dt) / 2.6, 0, 1);
      planned.value = Math.max(since, MathUtils.clamp((t - 3.05) / 0.2, 0, 1));

      const hour = hourAt(t);
      const day = (hour - 8) / 12;
      const high = Math.sin(day * Math.PI) ** 2;
      room.aimSun(lerp(-70, 58, day), 13 + 42 * high, middle, small ? 46 : 74);
      c.copy(morning).lerp(noon, soft(day, 0, 0.32)).lerp(evening, soft(day, 0.5, 0.92)).multiplyScalar(lerp(6.2, 3.7, high));
      room.sun.value.set(c.r, c.g, c.b);
      const dusk = soft(day, 0.45, 0.95);
      room.tint.value.set(lerp(1, 0.86, dusk), lerp(1, 0.93, dusk), lerp(1, 1.2, dusk));
      room.level.value = lerp(0.62, 0.5, dusk);

      room.backdrop.value.set(lerp(0.7, 0.98, dusk), lerp(0.7, 0.6, dusk), lerp(0.7, 0.5, dusk));

      // At first the line crosses the whole picture; then it draws back to the column of today and rises above the blocks.
      const own = soft(t, 2.5, 2.62);
      const left = lerp(-90, -HALF + COLUMN * TODAY, own);
      const right = lerp(96, -HALF + COLUMN * (TODAY + 1), own);
      const y = BOARD + lerp(0.1, HIGH + 0.24, soft(t, 2.52, 2.6));
      now.scale.set(right - left, lerp(0.24, 0.13, own), lerp(0.24, 0.13, own));
      now.position.set((left + right) / 2, y, at(hour));
      knob.position.set(left, y, at(hour));

      // The coin leaves the board, turns over and stops right in front of the camera.
      const k = soft(t, 3.24, 3.415);
      camera.getWorldDirection(v);
      q.copy(faceTowards(v.clone().negate(), 0));
      coin.position.copy(DATE).lerp(v.multiplyScalar(COIN_AWAY).add(camera.position), soft(t, 3.29, 3.415));
      coin.position.y += 0.13 + Math.sin(k * Math.PI) * 1.6;
      coin.quaternion.identity().slerp(q, soft(k, 0, 0.7)).premultiply(spin.setFromAxisAngle(axis, k * Math.PI * 4));
      coin.scale.setScalar(lerp(1, COIN_SIZE / sized, k));
      gold.value = soft(k, 0.3, 0.8);
    },
    dispose() {
      contact.dispose();
    },
  };
  return shot;
};
