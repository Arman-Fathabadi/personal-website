import { Color, MathUtils, SRGBColorSpace, Vector3 } from 'three/webgpu';
import { vec3 } from 'three/tsl';
import { flow } from '../camera';
import { poseCar } from '../cars';
import type { Hour } from '../day';
import { buildFigure } from '../figure';
import { COMPOSED } from '../fit';
import { soft, type MakeShot, type Shot } from '../shot';
import { ROAD } from '../tarmac';
import { buildFlat } from './salt';

const { degToRad, lerp } = MathUtils;
/** Radius of the sun, in degrees. */
const DISC = 8.5;

/** Where the sun sets: far left of the road. It rises again right at its end. */
const WEST = -34;
/** Film position; turn and lift of the sun; its colour; power, disc, glow and cap; tint of the sky at the horizon and high above. */
const HOURS: [t: number, ...hour: number[]][] = [
  [4.5, WEST, 13.5, 1, 0.38, 0.05, 5, 1.2, 0.1, 0.9, 1.5, 1.6, 0.5, 1.2, 1.4, 0.5],
  [5, WEST, 10, 1, 0.42, 0.06, 5, 1.75, 0.3, 0.9, 1.9, 2.05, 0.75, 1.5, 1.7, 0.75],
  [5.3, WEST, 3.5, 1, 0.33, 0.06, 4.5, 1.9, 0.3, 0.9, 1.4, 1.2, 0.72, 0.95, 0.9, 0.7],
  [5.62, WEST, -9.5, 1, 0.2, 0.06, 4, 2, 0.26, 0.5, 0.88, 0.52, 0.62, 0.5, 0.33, 0.6],
  [5.95, WEST, -13, 1, 0.2, 0.08, 4, 2, 0.16, 0.36, 0.7, 0.42, 0.7, 0.36, 0.22, 0.56],
  [6.35, 0, -13, 1, 0.2, 0.08, 4, 2, 0.16, 0.36, 0.66, 0.4, 0.66, 0.34, 0.21, 0.54],
  [6.62, 0, -7.5, 1, 0.24, 0.07, 5, 2.4, 0.16, 0.6, 0.66, 0.42, 0.48, 0.42, 0.3, 0.42],
  [7, 0, 6.2, 1, 0.323, 0.084, 6, 2.4, 0.12, 0.9, 1, 1, 1, 1, 1, 1],
];
/** Film position; place of the camera in metres from where the car will stand; where it looks, in degrees right of the road and above the horizon; lens and shift as in camera.ts. */
type Path = [t: number, ...pose: number[]][];
const REST = [-30, 1.55, 24];
/** So many metres ahead and to the left of the place where the camera rests. */
const from = (ahead: number, left: number) => {
  const [x, z] = [Math.sin(degToRad(WEST)), -Math.cos(degToRad(WEST))];
  return [REST[0] + x * ahead + z * left, REST[2] + z * ahead - x * left];
};
const put = (ahead: number, left: number, y: number) => {
  const [x, z] = from(ahead, left);
  return [x, y, z];
};
const WIDE: Path = [
  [4.5, ...put(3.4, 1.5, 1.55), WEST, 13.5, 8, 0, 0],
  [4.7, ...put(2.1, 1.3, 1.55), WEST, 12, 20, 0.12, 0],
  [5, ...REST, WEST, 9, 30, 0.21, 0],
  [5.3, ...put(2.3, 1.5, 1.7), WEST + 1, 5.5, 36, 0.12, 0],
  [5.62, ...put(7, 1.6, 2.3), WEST + 8, 5, 42, 0, 0],
  [6, -27, 2.3, 16, -15, 6, 46, 0, 0],
  [6.35, -15, 1.9, 13.5, -6, 5.5, 48, 0, 0],
  [6.65, -5.6, 1.4, 11, 0.5, 4, 47, 0.06, 0],
  [7, -1.6, 1.15, 8.2, 3.09, 2.45, 44, 0.13, 0],
];
const TALL: Path = [
  [4.5, ...put(3.4, 1.5, 1.55), WEST, 13.5, 8, 0, 0],
  [4.7, ...put(2.1, 1.1, 1.55), WEST, 12, 26, 0, 0.1],
  [5, ...REST, WEST, 9, 40, 0, 0.2],
  [5.3, ...put(2.3, 1.3, 1.7), WEST + 1, 6, 46, 0, 0.14],
  [5.62, ...put(7, 1.6, 2.3), WEST + 8, 5, 52, 0, 0.05],
  [6, -27, 2.3, 18, -15, 6, 56, 0, 0],
  [6.35, -15, 2, 16, -6, 5.5, 58, 0, 0],
  [6.65, -4, 1.7, 14, 0.5, 4, 57, 0, 0.1],
  [7, -0.8, 1.5, 12, 1.76, 2.42, 56, 0, 0.2],
];
const at = (path: Path, t: number) => flow(path.map((k) => k[0]), path.map((k) => k.slice(1)), t);

/** The photo on the screen while the camera rests: height as a share of the screen, middle from -1 to 1, and its lower edge. */
const PLACE_WIDE = { high: 0.9, x: 0.43, low: -1.01 };

/** About, experience and contact in one take: the sun goes down behind Arman, night falls, and it comes up again for the car. */
export const makeLake: MakeShot = async (kit) => {
  const [flat, photo, form] = await Promise.all([
    buildFlat(kit, {
      sky: 'last', tint: [0.98, 0.4, 0.33], color: 1.45, cap: 0.9, hills: { high: 2.6, color: '#4a3036', seed: 9, clear: 0.8 }, sunTurn: 0, sunLift: 6.2, sun: '#ff9a52', power: 6, disc: DISC, body: 2.4, glow: 0.12,
      ground: '#b9aa9c', road: { color: '#2a2625', half: ROAD }, thick: 0.0011, layer: 60, moves: true,
    }, 0.03),
    kit.picture('arman', SRGBColorSpace),
    kit.picture('arman-form'),
  ]);
  const { scene, day, drive, blocks, hero, trail } = flat;
  const figure = buildFigure(photo, form, vec3(1, 0.5, 0.14));
  scene.add(figure.mesh);
  drive.value = -1300;

  const hour: Hour = { turn: 0, lift: 0, sun: new Color(), power: 0, body: 0, glow: 0, cap: 0, low: new Vector3(), high: new Vector3() };
  const ahead = new Vector3();
  const right = new Vector3();
  const up = new Vector3(0, 1, 0);
  const spot = new Vector3();
  const v = new Vector3();
  /** Width of the screen by its height, and how much more than planned a narrow one sees above and below. */
  const screen = (tall: boolean) => {
    const wide = kit.camera.aspect;
    return { wide, narrower: Math.max(1, (tall ? COMPOSED.tall : COMPOSED.wide) / wide) };
  };
  const point = (heading: number, lift: number, out: Vector3) => {
    const [a, b] = [degToRad(heading), degToRad(lift)];
    return out.set(Math.sin(a) * Math.cos(b), Math.sin(b), -Math.cos(a) * Math.cos(b));
  };
  /** On wide screens the photo keeps to the right edge, with the sun behind it. */
  const edge = (wide: number) => Math.max(PLACE_WIDE.x, 1 - PLACE_WIDE.high / wide);
  /** Puts the photo where it fills its share of the screen while the camera rests at About. */
  const stand = (tall: boolean) => {
    const [x, y, z, heading, lift, fov, shiftX, shiftY] = at(tall ? TALL : WIDE, 5);
    const { wide, narrower } = screen(tall);
    const half = Math.tan(degToRad(fov / 2)) * narrower;
    const place = tall
      ? { high: 0.46 / narrower, x: 0, low: -0.016 / narrower }
      : { high: Math.min(PLACE_WIDE.high, wide * 0.62), x: edge(wide), low: PLACE_WIDE.low };
    // One metre tall, as in life; so it stands this far away.
    const away = 1 / (place.high * 2 * half);
    point(heading, lift, ahead);
    right.crossVectors(ahead, up).normalize();
    v.crossVectors(right, ahead);
    spot.set(x, y, z).addScaledVector(ahead, away)
      .addScaledVector(right, (place.x - 2 * shiftX - (tall ? 0 : edge(wide) - PLACE_WIDE.x)) * half * wide * away)
      .addScaledVector(v, (place.low + place.high - 2 * shiftY) * half * away);
    figure.mesh.position.copy(spot);
    return away;
  };

  let gone = 0;
  let pace = 0;
  const car = { speed: 0, slip: 0 };
  const shot: Shot = {
    scene,
    car,
    sun: day.toSun,
    film: {
      exposure: 0.72, balance: [1, 1, 1], color: 1.15, contrast: 0.6, shadows: [0.98, 0.94, 1.05], lights: [1.03, 1, 0.96],
      bloom: 0.25, corners: 0.4, sharp: 90, bokeh: 0.35, shafts: 0.04,
    },
    view(t, tall, eye, aim) {
      const [x, y, z, heading, lift, fov, shiftX, shiftY] = at(tall ? TALL : WIDE, t);
      eye.set(x, y, z);
      aim.copy(point(heading, lift, ahead)).multiplyScalar(30).add(eye);
      // The coin has just turned into the sun, so at first nothing but its disc is in the picture.
      const { wide, narrower } = screen(tall);
      const filled = 2 * MathUtils.radToDeg(Math.atan(Math.tan(degToRad(DISC * 0.9)) / Math.hypot(1, wide) / narrower));
      const near = 1 - soft(t, 5.05, 5.4);
      const aside = tall ? 0 : ((edge(wide) - PLACE_WIDE.x) / 2) * soft(t, 4.6, 4.92) * near;
      return {
        fov: lerp(filled, fov, soft(t, 4.5, 4.72)), shiftX: shiftX + aside, shiftY,
        focus: lerp(8.6, Math.max(0.6, eye.distanceTo(spot)), near), sharp: lerp(90, 14, near), shafts: lerp(1, 0.05, near),
        sway: lerp(lerp(0.07, 0.5, soft(t, 5.4, 6)), 0, 1 - soft(t, 4.6, 4.9)),
      };
    },
    place({ t, dt, tall, camera }) {
      const h = at(HOURS, t);
      [hour.turn, hour.lift] = h;
      hour.sun.setRGB(h[2], h[3], h[4]);
      [hour.power, hour.body, hour.glow, hour.cap] = h.slice(5);
      hour.low.fromArray(h, 9);
      hour.high.fromArray(h, 12);
      day.pass(hour);
      day.aimSun(0, -4, 16);

      figure.mesh.visible = t < 5.7;
      if (figure.mesh.visible) {
        const away = stand(tall);
        figure.mesh.lookAt(v.set(camera.position.x, spot.y, camera.position.z));
        const now = spot.distanceTo(camera.position);
        figure.blur.value = Math.min(6, Math.max(0, Math.log2(away / now)) * (kit.level.depth ? 1.2 : 2.6));
        // Where the sun is behind the photo, seen from here.
        const k = now / Math.max(0.2, day.toSun.dot(v.copy(spot).sub(camera.position).normalize()));
        v.copy(day.toSun).multiplyScalar(k).add(camera.position).sub(spot);
        right.set(1, 0, 0).applyQuaternion(figure.mesh.quaternion);
        figure.sunAt.value.set(v.dot(right) + 0.5, v.y + 0.5);
        figure.sunSize.value = Math.tan(degToRad(DISC)) * now;
        const light = MathUtils.smoothstep(hour.lift, -DISC, 8);
        figure.behind.value = 5 * light;
        // Upright screens show its lower edge, so there it comes out of the glare and goes back into it.
        figure.fade.value = tall ? 0.24 : 0;
        figure.seen.value = tall ? soft(t, 4.7, 4.9) * (1 - soft(t, 5.09, 5.24)) : 1;
        figure.front.value.set(1.26, 1.08, 0.92).multiplyScalar(lerp(0.3, 1, light));
      }

      // The car comes from behind the camera, brakes and swings to a stop.
      const left = 1 - MathUtils.clamp((t - 6.4) / 0.52, 0, 1);
      const way = 62 * left * left;
      if (dt) pace += (MathUtils.clamp((gone - way) / dt, -40, 40) - pace) * Math.min(1, dt * 12);
      gone = way;
      car.speed = Math.abs(pace);
      const swing = 1 - MathUtils.smoothstep(way, 0, 9);
      const x = 3.3 * MathUtils.smoothstep(way, 0, 24);
      car.slip = Math.sin(Math.PI * swing) * Math.min(1, car.speed / 6);
      hero.group.visible = left < 1;
      poseCar(hero, { x, yaw: 0, steer: -0.5 * Math.sin(Math.PI * swing), roll: 0.035 * Math.sin(Math.PI * swing), pitch: 0, heave: 0, slip: 0 }, x, way, -way, car.speed, 0.62 * swing);
      blocks[0].value.set(x, way, 1.3, 1.9);
      hero.lamps.value = 0.5;
      hero.brake.value = lerp(0.35, 1, MathUtils.smoothstep(way, 0.2, 4));
      trail.follow(x, car.speed, dt, way);
    },
    dispose() {
      flat.mirror.dispose();
    },
  };
  return shot;
};
