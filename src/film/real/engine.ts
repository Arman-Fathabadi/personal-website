import {
  AgXToneMapping, LinearFilter, LinearMipmapLinearFilter, MathUtils, Mesh, NoColorSpace, PCFShadowMap, PerspectiveCamera, RepeatWrapping, Scene, SpotLight, SRGBColorSpace, TextureLoader, Vector3, Vector4, WebGPURenderer,
} from 'three/webgpu';
import { uniform } from 'three/tsl';
import { samplePose } from '../camera';
import { random } from '../city';
import { buildNightSky, buildRain, buildSpray } from './air';
import { buildCar, buildParked, loadModel, type CarParts } from './cars';
import { buildStreet } from './city';
import { buildLens } from './lens';
import { photographFronts } from './fronts';
import { live, LOOP, ROAD_HALF } from './light';
import { buildRoad } from './road';
import { loadSkins } from './skins';

const FILES = '/film/real/';
/** Browsers keep these files for a while: count up whenever one of them changes. */
const EDITION = '?v=2';
/** Metres per second. */
const CRUISE = 34;
const { clamp, damp, degToRad, lerp, smoothstep } = MathUtils;

export type Quality = 'high' | 'middle' | 'low';
const LEVELS = {
  high: { pixels: 2.2e6, mirror: 0.5, taps: 7, samples: 4, blurSteps: 12, depth: true, rain: 2600, spray: 46, cops: 3, shadow: 1024, mist: 10, fronts: 4096, relief: true },
  middle: { pixels: 1.4e6, mirror: 0.4, taps: 5, samples: 4, blurSteps: 9, depth: false, rain: 1500, spray: 30, cops: 3, shadow: 1024, mist: 7, fronts: 4096, relief: true },
  low: { pixels: 0.95e6, mirror: 0.3, taps: 3, samples: 4, blurSteps: 0, depth: false, rain: 700, spray: 16, cops: 2, shadow: 512, mist: 4, fronts: 2048, relief: false },
};

export type Chase = {
  /** Film position: 1 is the resting shot, either side of it the camera travels past the car. */
  seek(t: number, now?: boolean): void;
  point(x: number, y: number): void;
  steer(x: number): void;
  play(on: boolean): void;
  hush(on: boolean): void;
  /** Moves the clock on by hand and draws once; for still pictures and tests. */
  step(seconds: number): void;
  readonly quality: Quality;
  readonly backend: string;
  /** Frames a second lately, or 0 before anything has moved. */
  readonly fps: number;
  dispose(): void;
};
export type ChaseOptions = { still?: boolean; quality?: Quality; webgl?: boolean };

/** Picks a level from what the device says about itself. The engine still steps down if frames come late. */
function guess(): Quality {
  const phone = Math.min(window.innerWidth, window.innerHeight) < 700;
  if (phone) return 'low';
  return 'gpu' in navigator && navigator.hardwareConcurrency >= 8 ? 'high' : 'middle';
}

/** The FatalChase shot: a police chase down a wet city street at night. */
export async function createChase(canvas: HTMLCanvasElement, options: ChaseOptions = {}): Promise<Chase> {
  const quality = options.quality ?? guess();
  const level = LEVELS[quality];
  const renderer = new WebGPURenderer({ canvas, antialias: false, forceWebGL: options.webgl, powerPreference: 'high-performance' });
  const textures = new TextureLoader();
  const load = async (name: string, colors = NoColorSpace as string) => {
    const t = await textures.loadAsync(`${FILES}${name}.webp${EDITION}`);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.colorSpace = colors;
    t.anisotropy = 8;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    return t;
  };
  const [, skins, asphalt, tone, street, rooms, beads, puff, coupe, police, sedan] = await Promise.all([
    renderer.init(), loadSkins(`${FILES}${level.relief ? 'walls' : 'walls-small'}.webp${EDITION}`, level.relief), load('asphalt'), load('asphalt-tone'), load('street'), load('rooms', SRGBColorSpace), load('beads'), load('puff'),
    loadModel(`${FILES}coupe.glb${EDITION}`), loadModel(`${FILES}police.glb${EDITION}`), loadModel(`${FILES}sedan.glb${EDITION}`),
    document.fonts.ready,
  ]);
  renderer.toneMapping = AgXToneMapping;
  renderer.toneMappingExposure = 1.3;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const camera = new PerspectiveCamera(46, 1, 0.15, 900);
  camera.layers.enable(1);

  scene.add(buildNightSky(street));
  const city = buildStreet({ street, rooms, skins });
  scene.add(city.group);
  const feet = Array.from({ length: 1 + level.cops }, () => uniform(new Vector4(0, 1e4, 0.93, 2.15)));
  const road = buildRoad({ asphalt, tone, street, skins }, feet, level.mirror, level.taps);
  scene.add(road.mesh);

  // Parked cars stand on the street and move with it.
  const rnd = random(23);
  const parked = buildParked(sedan, 1.42, [0.81, 0.81], 0.345);
  const coats = ['#0c0d10', '#6d7278', '#16233c', '#45110f', '#b9babb'].map(parked.make);
  city.group.children.forEach((piece) => {
    // Only on the far kerb: on the near one they would keep passing between the camera and the words.
    for (let z = 3 + rnd() * 4; z < 46; z += 5.6 + rnd() * (rnd() < 0.3 ? 9 : 1.6)) {
      // Nobody parks on the crossing or under the traffic lights.
      const car = new Mesh(parked.shape, coats[Math.floor(rnd() * coats.length)]);
      car.position.set(-(ROAD_HALF - 1.12 + rnd() * 0.12), 0, z);
      car.rotation.y = Math.PI + (rnd() - 0.5) * 0.04;
      piece.add(car);
    }
  });

  const hero = buildCar(coupe, beads, { paint: '#c3cbd8', metal: 0.94, base: 1.33, track: [0.928, 0.933], wheel: 0.363 });
  scene.add(hero.group);

  type Cop = { car: CarParts; x: number; gap: number; lane: number };
  const cops: Cop[] = [[8.8, -2.6], [13, 2.5], [20.5, -0.3]].slice(0, level.cops).map(([gap, lane]) => {
    const car = buildCar(police, beads, { paint: '#0a0b0e', panel: '#c9ccd2', metal: 0, base: 1.42, track: [0.81, 0.81], wheel: 0.345 });
    scene.add(car.group);
    return { car, x: lane, gap, lane };
  });

  // The lead police car lights up the hero from behind and throws its shadow down the road.
  const chaseLight = new SpotLight('#dbe6ff', 210, 60, 0.42, 0.65, 1.7);
  chaseLight.castShadow = true;
  chaseLight.shadow.mapSize.setScalar(level.shadow);
  chaseLight.shadow.camera.near = 1.5;
  chaseLight.shadow.camera.far = 45;
  chaseLight.shadow.bias = -0.0008;
  chaseLight.shadow.normalBias = 0.02;
  chaseLight.shadow.radius = 3;
  const ownLight = new SpotLight('#fff1dc', 170, 40, 0.5, 0.8, 1.8);
  scene.add(chaseLight, chaseLight.target, ownLight, ownLight.target);

  const rain = buildRain(level.rain);
  rain.mesh.layers.set(1);
  const sprays = [hero, ...cops.map((c) => c.car)].map((_, i) => {
    const mesh = buildSpray(puff, level.spray, feet[i], live.spray, 40 + i);
    mesh.layers.set(1);
    return mesh;
  });
  scene.add(rain.mesh, ...sprays);

  const lens = buildLens(renderer, scene, camera, level);

  const tall = () => canvas.clientWidth < canvas.clientHeight * 0.9;
  let detail = 1;
  let t = 1;
  let goal = 1;
  let time = 0;
  let speed = CRUISE;
  let travelled = 0;
  let laneX = 0;
  let yaw = 0;
  let roll = 0;
  let pitch = 0;
  let keys = 0;
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  const eye = new Vector3();
  const aim = new Vector3();
  const at = new Vector3();

  const place = (dt: number) => {
    const chase = smoothstep(t, 0.72, 0.96) * (1 - smoothstep(t, 1.05, 1.4));
    travelled += speed * dt;
    const shift = travelled % LOOP;
    live.shift.value = shift;
    live.time.value = time;

    const pose = samplePose(tall(), t, eye, aim);
    const facing = clamp((eye.z - aim.z) / 4, -1, 1);
    // Keep most of the street on the side the camera looks at.
    city.place(shift, lerp(-72, -236, (facing + 1) / 2));
    const steerTo = clamp(keys || pointer.sx, -1, 1) * 2.7 * facing;
    const before = laneX;
    laneX = dt ? damp(laneX, steerTo, 2.6, dt) : laneX;
    const side = dt ? (laneX - before) / dt : 0;
    if (dt) {
      yaw = damp(yaw, clamp(-side * 0.04, -0.22, 0.22), 7, dt);
      roll = damp(roll, clamp(side * 0.0075, -0.045, 0.045), 5, dt);
      pitch = Math.sin(time * 5.3) * 0.0016 + Math.sin(time * 8.9) * 0.0011;
    }
    const pose_ = (car: CarParts, x: number, z: number, turn: number, lean: number, bob: number) => {
      car.group.position.set(x, Math.sin(time * 7.7 + z) * 0.004, z);
      car.group.rotation.set(bob, turn, lean);
      const fast = speed > 9;
      for (const m of car.spokes) m.visible = !fast;
      for (const m of car.blurs) m.visible = fast;
      for (const w of car.wheels) w.rotation.x = (-travelled / car.radius) * w.userData.side;
      car.steer.forEach((w, i) => (w.rotation.y = (i === 0 ? Math.PI : 0) + clamp(turn * 1.5, -0.4, 0.4)));
    };
    pose_(hero, laneX, 0, yaw, roll, pitch);
    feet[0].value.set(laneX, 0, 0.93, 2.12);

    cops.forEach((c, i) => {
      const swing = Math.sin(time * (0.7 + i * 0.23) + i * 2) * 0.45;
      const want = clamp(laneX * 0.7 + c.lane + swing, -3.6, 3.6);
      const old = c.x;
      c.x = dt ? damp(c.x, want, 1.5 - i * 0.25, dt) : c.x;
      const drift = dt ? (c.x - old) / dt : 0;
      const z = c.gap + Math.sin(time * 0.9 + i * 1.7) * 0.7;
      pose_(c.car, c.x, z, clamp(-drift * 0.05, -0.2, 0.2), clamp(drift * 0.008, -0.04, 0.04), 0);
      feet[i + 1].value.set(c.x, z, 0.95, 2.3);
      const beat = (time * 2.4 + i * 0.37) % 1;
      const flash = (b: number) => (b >= 0 && b < 0.5 ? (b % 0.17 < 0.11 ? 1 : 0.12) : 0.03);
      c.car.red.value = flash(beat);
      c.car.blue.value = flash(beat - 0.5);
      live.beams[i].value.set(c.x, 0.67, z - 2.2, 70);
      if (i === 0) {
        live.red.value.set(c.x - 0.31, 1.6, z + 0.06);
        live.redPower.value = c.car.red.value * 34;
        chaseLight.position.set(c.x, 0.72, z - 2.4);
        chaseLight.target.position.set(c.x * 0.6 + laneX * 0.4, 0.1, z - 22);
      }
      if (i === 1) {
        live.blue.value.set(c.x + 0.31, 1.6, z + 0.06);
        live.bluePower.value = c.car.blue.value * 46;
      }
    });
    live.beams[3].value.set(laneX, 0.62, -2.1, 40);
    hero.brake.value = 0.5;
    ownLight.position.set(laneX, 0.66, -2.75);
    ownLight.target.position.set(laneX - Math.sin(yaw) * 14, 0, -16);
    live.spray.value = speed / CRUISE;
    rain.speed.value = speed / CRUISE;

    // Camera, with a little weight and vibration
    const calm = options.still ? 0 : 1;
    eye.x += pointer.sx * 0.3 * calm * facing + laneX * 0.35;
    eye.y = Math.max(0.42, eye.y - pointer.sy * 0.28 * calm);
    aim.x += pointer.sx * 0.4 * calm * facing + laneX * 0.55;
    const shake = calm * (0.004 + chase * 0.007) * (speed / CRUISE);
    camera.position.set(
      eye.x + (Math.sin(time * 21) + Math.sin(time * 33.7)) * shake,
      eye.y + (Math.sin(time * 26.3) + Math.sin(time * 41)) * shake,
      eye.z,
    );
    camera.lookAt(aim);
    camera.rotateZ(roll * 0.35);
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    const narrower = Math.max(1, ((tall() ? 0.5 : 1.58) * h) / w);
    camera.fov = 2 * MathUtils.radToDeg(Math.atan(Math.tan(degToRad(pose.fov / 2)) * narrower));
    camera.setViewOffset(w, h, -pose.shiftX * w, pose.shiftY * h, w, h);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    scene.children[0].position.copy(camera.position);
    lens.smear.value = speed / 150;
    lens.focus.value = lerp(lens.focus.value, at.set(laneX, 0.7, 0).distanceTo(camera.position), dt ? 0.2 : 1);
    feet.forEach((f, i) => lens.still[i].value.copy(f.value));
  };

  const resize = () => {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    camera.aspect = w / h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2, Math.sqrt(level.pixels / (w * h))) * detail);
    renderer.setSize(w, h, false);
    place(0);
  };
  resize();

  // Pictures of the house fronts, for everything that reflects them.
  {
    const shown = scene.children.filter((o) => o !== city.group);
    for (const o of shown) o.visible = false;
    for (const b of live.beams) b.value.w = 0;
    city.place(0, 0);
    photographFronts(renderer, scene, level.fronts);
    for (const o of shown) o.visible = true;
    place(0);
  }

  let raf = 0;
  let last = 0;
  let hushed = false;
  let pace = 0;
  let before = 0;
  let warm = false;
  let tuning = true;
  const recent: number[] = [];
  let closed = false;
  const watch = new ResizeObserver(() => {
    resize();
    if (!raf) lens.draw();
  });

  const advance = (dt: number) => {
    if (!hushed) time += dt;
    t = damp(t, goal, 5.5, dt);
    if (Math.abs(t - goal) < 0.0002) t = goal;
    pointer.sx = damp(pointer.sx, pointer.x, 4, dt);
    pointer.sy = damp(pointer.sy, pointer.y, 4, dt);
    speed = damp(speed, hushed || options.still ? 0 : CRUISE, 3, dt);
    place(dt);
    lens.draw();
  };
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const raw = last ? (now - last) / 1000 : 0;
    last = now;
    advance(Math.min(raw || 1 / 60, 0.05));
    // Long gaps are the page loading or a hidden tab, not a slow picture.
    if (!raw || raw > 0.25) return;
    recent.push(raw);
    if (recent.length < 90) return;
    pace = recent.sort((x, y) => x - y)[45];
    recent.length = 0;
    // The first stretch includes the browser preparing shaders.
    if (!warm) {
      warm = true;
      return;
    }
    // Trade sharpness for smoothness, but only where that turns out to help: some browsers
    // simply run animation at half speed, and a blurrier picture wouldn't change that.
    if (!tuning) return;
    if (before && pace > before * 0.88) {
      detail /= 0.85;
      tuning = false;
      resize();
    } else if (pace > 1 / 46 && detail > 0.75) {
      before = pace;
      detail *= 0.85;
      resize();
    } else before = 0;
  };

  if (options.still) speed = 0;
  place(0);
  lens.draw();
  watch.observe(canvas);

  return {
    quality,
    get backend() {
      return 'isWebGPUBackend' in renderer.backend ? 'WebGPU' : 'WebGL 2';
    },
    get fps() {
      return pace ? 1 / pace : 0;
    },
    seek(to, now = false) {
      goal = to;
      if (now || options.still) t = to;
      if (!raf && !closed) {
        place(0);
        lens.draw();
      }
    },
    point(x, y) {
      pointer.x = x;
      pointer.y = y;
    },
    steer(x) {
      keys = x;
    },
    hush(on) {
      hushed = on;
    },
    step: advance,
    play(on) {
      if (on && !raf && !options.still && !closed) {
        last = 0;
        raf = requestAnimationFrame(frame);
      } else if (!on && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    },
    dispose() {
      closed = true;
      cancelAnimationFrame(raf);
      raf = 0;
      watch.disconnect();
      lens.dispose();
      city.dispose();
      road.mirror.dispose();
      scene.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        o.geometry.dispose();
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
      });
      skins.dispose();
      for (const map of [asphalt, tone, street, rooms, beads, puff]) map.dispose();
      renderer.dispose();
    },
  };
}
