import {
  BoxGeometry,
  BufferGeometry,
  Color,
  DirectionalLight,
  Fog,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Points,
  Scene,
  Vector3,
  WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { CUT, samplePose } from './camera';
import { buildCar, WHEEL_R, type Car } from './car';
import { buildCity, glowHeight, glowMaterial, glowTexture, random } from './city';
import { buildCoins } from './coins';
import { FIRST_GRAPH, parse, type Graph } from './expression';
import { buildGraph } from './graph';
import { buildLetters } from './letters';
import { blendLook, makeLook } from './looks';
import { buildSky } from './sky';
import { buildWeek } from './week';

const ROAD_HALF = 5;
const LETTERS_Z = -52;
const CITY_FROM = -95;
const CITY_LENGTH = 300;
/** Metres per second the city streams past while the chase is on screen. */
const CRUISE = 34;
/** Most pixels drawn per frame. Past this, large sharp screens drop below 60 frames a second. */
const PIXELS = 2.6e6;

/** Between these two the ground is gone and the road bridges the calculator's graph. */
const GAP_FROM = -400;
const GAP_TO = -720;
const WEEK_AT = -884;
const COINS_AT = -1100;

/** Where the car is along the road at each moment of the film. */
const DRIVE: [t: number, z: number][] = [
  [0, 0], [0.12, -6], [0.45, -56], [1, -185], [1.2, -230], [1.75, -470], [2, -520], [2.25, -570], [2.75, -835], [3, -880],
  [3.25, -920], [3.75, -1050], [4, -1085], [5, -1300],
];
/** Middle of the area with sharp shadows, in metres right of and behind the car. */
const SHADOWS: [t: number, x: number, z: number][] = [[0, 0, -10], [1, 0, 0], [2, 0, -8], [2.5, -6, -4], [3, -10, -4], [3.5, 4, -10], [4, 8, -24], [5, 0, 0]];

const { clamp, damp, lerp, smoothstep, degToRad } = MathUtils;

function along(t: number) {
  let i = 0;
  while (i < DRIVE.length - 2 && t > DRIVE[i + 1][0]) i++;
  const [t0, z0] = DRIVE[i];
  const [t1, z1] = DRIVE[i + 1];
  return lerp(z0, z1, clamp((t - t0) / (t1 - t0), 0, 1));
}

/** 0 outside a stretch of the film, 1 inside it, with a soft start and end. */
const during = (t: number, a: number, b: number, c: number, d: number) => smoothstep(t, a, b) * (1 - smoothstep(t, c, d));

export type FilmOptions = {
  /** Cut between stops instead of moving, for visitors who ask for less motion. */
  still?: boolean;
  /** Called with the film position after every drawn frame. */
  onFrame?: (t: number) => void;
};
export type Film = {
  /** Film position: opening, chase, graph, week, coins and the last sunset are 0 to 5. */
  seek(t: number, now?: boolean): void;
  /** Pointer position from -1 to 1 on both axes. */
  point(x: number, y: number): void;
  /** Steering from the keyboard, -1 to 1. */
  steer(x: number): void;
  /** Turns the ground at the calculator into a function. False when it has no value there. */
  plot(graph: Graph): boolean;
  play(on: boolean): void;
  /** Stops everything that moves by itself; scrolling and steering still work. */
  hush(on: boolean): void;
  draw(): void;
  readonly t: number;
  /** Prepares the scenes at these positions so that none of them stutters the first time it appears. */
  warm(positions: number[]): Promise<void>;
  dispose(): void;
};

export function createFilm(canvas: HTMLCanvasElement, { still = false, onFrame }: FilmOptions = {}): Film {
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  /** Lowered step by step on graphics chips that can't keep up. */
  let detail = 1;

  const scene = new Scene();
  const camera = new PerspectiveCamera(50, 1, 0.1, 1500);
  const fog = new Fog('#fff', 50, 500);
  scene.fog = fog;
  const look = makeLook();

  // Sky, and a copy that only the reflections in paint and glass see.
  const sky = buildSky(1000);
  scene.add(sky.mesh);
  const studio = new Scene();
  const studioSky = new Mesh(sky.mesh.geometry, sky.mesh.material);
  studioSky.scale.setScalar(0.05);
  const studioFloor = new Mesh(new PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new MeshBasicMaterial());
  studioFloor.position.y = -2;
  studio.add(studioSky, studioFloor);
  const pmrem = new PMREMGenerator(renderer);
  let reflections: WebGLRenderTarget | null = null;
  let reflectedAt = -1;

  const key = new DirectionalLight('#fff', 1);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(small ? 1024 : 2048);
  key.shadow.camera.left = key.shadow.camera.bottom = -34;
  key.shadow.camera.right = key.shadow.camera.top = 34;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 220;
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.03;
  scene.add(key, key.target);

  // Ground and road are partly see-through; what shows below them is the mirrored world.
  const groundMaterial = new MeshStandardMaterial({ transparent: true, roughness: 0.95, depthWrite: false });
  const run = { value: 0 };
  const wet = { value: 0 };
  const salt = { value: 0 };
  groundMaterial.onBeforeCompile = (s) => {
    s.uniforms.uRun = run;
    s.uniforms.uWet = wet;
    s.uniforms.uSalt = salt;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWorld;
        uniform float uRun, uWet, uSalt;
        float gh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        // Distance to the nearest cell edge, for the plates that salt dries into.
        float plates(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          float a = 8.0, b = 8.0;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 g = vec2(x, y);
            vec2 o = vec2(gh(i + g), gh(i + g + 57.0));
            float d = length(g + o - f);
            if (d < a) { b = a; a = d; } else if (d < b) b = d;
          }
          return b - a;
        }
        float gn(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 gp = vec2(vWorld.x, vWorld.z + uRun);
        float patches = gn(gp * 0.16) * 0.65 + gn(gp * 0.6) * 0.35;
        float bridge = step(vWorld.z, ${GAP_FROM.toFixed(1)}) * step(${GAP_TO.toFixed(1)}, vWorld.z);
        if (bridge > 0.5) discard;
        if (uSalt > 0.0) {
          float reach = 1.0 - smoothstep(14.0, 60.0, distance(cameraPosition, vWorld));
          float ridge = reach > 0.0 ? 1.0 - smoothstep(0.02, 0.09, plates(gp * 0.55 + gn(gp * 0.9) * 0.35)) : 0.0;
          ridge *= reach * uSalt;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.86, 0.66), ridge * 0.55);
          diffuseColor.a = mix(diffuseColor.a, 1.0, ridge * 0.55);
        }
        // Glancing views reflect more, like real water and salt.
        vec3 toEye = normalize(cameraPosition - vWorld);
        float graze = pow(1.0 - clamp(toEye.y, 0.0, 1.0), 5.0);
        diffuseColor.a = mix(diffuseColor.a, diffuseColor.a * 0.62, graze);
        diffuseColor.a = mix(diffuseColor.a, 1.0, smoothstep(0.42, 0.75, patches) * mix(0.25, 0.6, uWet));
        // Wet asphalt breaks reflections up along the direction of travel.
        diffuseColor.a += uWet * (gn(gp * vec2(5.0, 0.7)) - 0.5) * 0.3;
        // No reflections on the bridge or close to the cut edges, where they would show the drop.
        float drop = max(${GAP_TO.toFixed(1)} - vWorld.z, vWorld.z - ${GAP_FROM.toFixed(1)});
        diffuseColor.a = mix(1.0, diffuseColor.a, smoothstep(20.0, 110.0, drop));`,
      );
  };
  const ground = new Mesh(new PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), groundMaterial);
  ground.receiveShadow = true;
  ground.renderOrder = 1;

  const roadMaterial = groundMaterial.clone();
  const mark = { value: new Color() };
  roadMaterial.onBeforeCompile = (s, r) => {
    groundMaterial.onBeforeCompile(s, r);
    s.uniforms.uMark = mark;
    s.fragmentShader = s.fragmentShader
      .replace('uniform float uRun, uWet, uSalt;', 'uniform float uRun, uWet, uSalt;\nuniform vec3 uMark;')
      .replace('if (bridge > 0.5) discard;', '')
      .replace('if (uSalt > 0.0)', 'if (false)')
      .replace(
        'vec3 toEye =',
        `float dash = step(abs(vWorld.x), 0.09) * step(fract(gp.y / 9.0), 0.42);
        float side = step(abs(abs(vWorld.x) - ${(ROAD_HALF - 0.45).toFixed(2)}), 0.07);
        float paint = max(dash, side);
        diffuseColor.rgb = mix(diffuseColor.rgb, uMark, paint);
        vec3 toEye =`,
      );
  };
  roadMaterial.customProgramCacheKey = () => 'road';
  const road = new Mesh(new PlaneGeometry(ROAD_HALF * 2, 1400).rotateX(-Math.PI / 2), roadMaterial);
  road.position.y = 0.004;
  road.receiveShadow = true;
  road.renderOrder = 2;
  scene.add(ground, road);

  // Everything in `world` is drawn a second time upside down as its own reflection.
  const world = new Group();
  scene.add(world);

  const glow = glowTexture();
  const portrait = () => canvas.clientWidth < canvas.clientHeight * 0.9;
  let tall = portrait();
  const red = new MeshStandardMaterial({ color: '#8f1038', roughness: 0.42, metalness: 0.05 });
  const buildName = () => {
    const l = tall ? buildLetters(['MAN', 'AR'], 1, 12, 5, red) : buildLetters(['ARMAN'], 3, 12.5, 5, red);
    l.group.position.z = LETTERS_Z;
    return l;
  };
  let letters = buildName();
  world.add(letters.group);

  const city = buildCity(CITY_LENGTH, small ? 1.35 : 1, glow);
  world.add(city.group);

  const graph = buildGraph(GAP_FROM, GAP_TO, small);
  graph.plot(parse(FIRST_GRAPH), 0, true);
  scene.add(graph.group);
  const week = buildWeek();
  week.group.position.set(-17, 0, WEEK_AT);
  week.group.rotation.y = Math.PI / 2;
  const coins = buildCoins(small);
  coins.group.position.set(14.5, 0, COINS_AT);
  world.add(week.group, coins.group);
  let weekSorted = -1;
  let coinsSorted = -1;

  const hero = buildCar({ paint: '#eef0f3' }, { wing: true });
  world.add(hero.group);

  // Police
  type Cop = { car: Car; x: number; gap: number; lane: number; red: { value: number }; blue: { value: number }; beams: { value: number } };
  const cops: Cop[] = [[8.6, -2.5], [12.4, 2.7], [19, -0.4]].slice(0, small ? 2 : 3).map(([gap, lane]) => {
    const car = buildCar({ paint: '#0b0d14', panel: '#eef1f6' }, { lightbar: true });
    const red = { value: 1 };
    const blue = { value: 1 };
    const beams = { value: 1 };
    const spot = (x: number, y: number, z: number, color: string, size: number, strength: { value: number }) => {
      const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([x, y, z], 3));
      const p = new Points(g, glowMaterial(glow, color, size, strength));
      p.frustumCulled = false;
      car.group.add(p);
    };
    spot(-0.3, 1.36, 0.42, '#ff1133', 5, red);
    spot(0.3, 1.36, 0.42, '#1f4dff', 6.5, blue);
    spot(-0.71, 0.66, -2.15, '#dfe8ff', 2.2, beams);
    spot(0.71, 0.66, -2.15, '#dfe8ff', 2.6, beams);
    const lens = new BoxGeometry(0.42, 0.1, 0.17);
    const lr = new Mesh(lens, new MeshBasicMaterial({ color: '#ff2440' }));
    const lb = new Mesh(lens, new MeshBasicMaterial({ color: '#2f62ff' }));
    lr.position.set(-0.27, 1.34, 0.42);
    lb.position.set(0.27, 1.34, 0.42);
    car.group.add(lr, lb);
    world.add(car.group);
    return { car, x: lane, gap, lane, red, blue, beams };
  });
  const tailGlow = { value: 0 };
  for (const x of [-0.6, 0.6]) {
    const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([x, 0.69, 2.34], 3));
    const p = new Points(g, glowMaterial(glow, '#ff1a2a', 1.5, tailGlow));
    p.frustumCulled = false;
    hero.group.add(p);
  }
  const sirenRed = new PointLight('#ff1030', 0, 26, 1.6);
  const sirenBlue = new PointLight('#2050ff', 0, 26, 1.6);
  scene.add(sirenRed, sirenBlue);

  // Rain, only in the city.
  const drops = small ? 260 : 620;
  const rnd = random(5);
  const rainAt = new Float32Array(drops * 6);
  for (let i = 0; i < drops; i++) {
    const x = (rnd() - 0.5) * 30;
    const y = rnd() * 16;
    const z = (rnd() - 0.5) * 36;
    rainAt.set([x, y, z, x + 0.02, y + 0.5, z - 0.22], i * 6);
  }
  const rainMaterial = new LineBasicMaterial({ color: '#b9c8ff', transparent: true, opacity: 0, fog: false, depthWrite: false });
  const rain = new LineSegments(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(rainAt, 3)), rainMaterial);
  const rain2 = rain.clone();
  rain.frustumCulled = rain2.frustumCulled = false;
  scene.add(rain, rain2);

  // Reflections: a second copy of the world that shares its geometry and follows it.
  const mirror = new Group();
  mirror.scale.y = -1;
  scene.add(mirror);
  let pairs: [Object3D, Object3D][] = [];
  const reflect = () => {
    mirror.clear();
    const copy = world.clone(true);
    pairs = [];
    const from: Object3D[] = [];
    const to: Object3D[] = [];
    world.traverse((o) => {
      from.push(o);
      if (o instanceof Points) o.renderOrder = 5;
    });
    copy.traverse((o) => {
      // Mirrored lights go under the ground, real ones over it.
      if (o instanceof Points) o.renderOrder = -1;
      o.castShadow = false;
      o.receiveShadow = false;
      to.push(o);
    });
    from.forEach((o, i) => {
      // Instanced cities move by rewriting their matrices, so share that buffer.
      const a = o as unknown as { instanceMatrix?: unknown };
      const b = to[i] as unknown as { instanceMatrix?: unknown };
      if (a.instanceMatrix) b.instanceMatrix = a.instanceMatrix;
      pairs.push([o, to[i]]);
    });
    mirror.add(copy);
  };
  reflect();

  let t = 0;
  let goal = 0;
  let time = 0;
  let cruise = 0;
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  let keys = 0;
  let laneX = 0;
  let yaw = 0;
  let lastZ = 0;
  const eye = new Vector3();
  const aim = new Vector3();
  const sunDir = new Vector3();

  const place = (dt: number) => {
    blendLook(look, t);
    const z = along(t);
    const chase = during(t, 0.72, 0.96, 1.05, 1.4);

    // Light and air
    const u = sky.uniforms;
    u.uTop.value.copy(look.top);
    u.uMid.value.copy(look.mid);
    u.uHorizon.value.copy(look.horizon);
    u.uSun.value.copy(look.sun);
    const turn = degToRad(look.sunTurn);
    const lift = degToRad(look.sunLift);
    sunDir.set(Math.sin(turn) * Math.cos(lift), Math.sin(lift), -Math.cos(turn) * Math.cos(lift));
    u.uSunDir.value.copy(sunDir);
    u.uSunSize.value = degToRad(look.sunSize);
    u.uGlow.value = look.glow;
    u.uStars.value = look.stars;
    fog.color.copy(look.horizon);
    fog.near = look.fogNear;
    fog.far = look.fogFar;
    groundMaterial.color.copy(look.ground);
    groundMaterial.opacity = look.solid;
    roadMaterial.color.copy(look.road);
    roadMaterial.opacity = lerp(0.86, 0.6, look.night);
    mark.value.copy(look.mark);
    wet.value = look.night;
    salt.value = look.salt;
    graph.cliff.copy(look.ground).multiplyScalar(0.8);
    key.color.copy(look.key);
    key.intensity = look.keyPower;
    scene.environmentIntensity = look.fill;

    // Car
    // Ahead of the car the camera looks back at it, which swaps left and right on screen.
    const pose = samplePose(tall, t, eye, aim);
    const facing = clamp((eye.z - aim.z) / 4, -1, 1);
    const steerTo = clamp(keys || pointer.sx, -1, 1) * 3.1 * chase * facing;
    const before = laneX;
    laneX = dt ? damp(laneX, steerTo, 3.2, dt) : steerTo;
    const side = dt ? (laneX - before) / dt : 0;
    yaw = dt ? damp(yaw, clamp(-side * 0.045, -0.3, 0.3), 8, dt) : 0;
    const rolled = -(z - lastZ) + cruise * dt;
    lastZ = z;
    run.value -= cruise * dt;
    hero.group.position.set(laneX, 0, z);
    // At the last stop the car stands at an angle, parked.
    hero.group.rotation.set(0, yaw + (t > CUT ? 0.62 : 0), clamp(side * 0.008, -0.05, 0.05));
    for (const w of hero.wheels) w.rotation.x -= rolled / WHEEL_R;
    for (const w of hero.steer) w.rotation.y = clamp(yaw * 1.6, -0.5, 0.5);
    hero.lamps.value = look.night;
    hero.brake.value = 0.25 + look.night * 0.5;
    tailGlow.value = 0.12 + look.night * 0.75;

    letters.group.visible = t < 0.72;
    city.group.visible = t > 0.2 && t < 1.9;
    city.night.value = during(t, 0.3, 0.75, 1.3, 1.7);
    if (city.group.visible) city.place(CITY_FROM, -run.value, smoothstep(t, 0.2, 0.62));

    graph.group.visible = t > 1.15 && t < 2.85;
    if (graph.group.visible) graph.move(dt, time, z);
    week.group.visible = t > 2.3 && t < 3.85;
    if (week.group.visible) {
      const sorted = clamp((t - 2.42) / 0.54, 0, 1);
      if (sorted !== weekSorted || sorted < 1) week.place((weekSorted = sorted), time);
    }
    coins.group.visible = t > 3.08 && t <= CUT;
    if (coins.group.visible) {
      const sorted = clamp((t - 3.4) / 0.56, 0, 1);
      if (sorted !== coinsSorted) coins.place((coinsSorted = sorted));
    }

    cops.forEach((c, i) => {
      c.car.group.visible = t > 0.4 && t < 1.6;
      const swing = Math.sin(time * (0.7 + i * 0.23) + i * 2) * 0.5;
      const want = clamp(laneX * 0.75 + c.lane + swing, -3.6, 3.6);
      const old = c.x;
      c.x = dt ? damp(c.x, want, 1.5 - i * 0.25, dt) : want;
      const drift = dt ? (c.x - old) / dt : 0;
      const surge = Math.sin(time * 0.9 + i * 1.7) * 0.8;
      // They come out of the dark as the chase begins and give up when it ends.
      const back = c.gap + surge + (1 - during(t, 0.55, 0.95, 1.08, 1.5)) * 60;
      c.car.group.position.set(c.x, 0, z + back);
      c.car.group.rotation.y = clamp(-drift * 0.05, -0.25, 0.25);
      for (const w of c.car.wheels) w.rotation.x -= rolled / WHEEL_R;
      c.car.lamps.value = 1;
      const beat = (time * 2.6 + i * 0.37) % 1;
      const on = during(t, 0.5, 0.8, 1.2, 1.5);
      c.red.value = on * (beat < 0.5 ? (beat % 0.17 < 0.1 ? 1.25 : 0.35) : 0.12);
      c.blue.value = on * (beat >= 0.5 ? ((beat - 0.5) % 0.17 < 0.1 ? 1.35 : 0.4) : 0.12);
      c.beams.value = on * 0.8;
    });
    const lead = cops[0];
    sirenRed.position.set(lead.x - 0.4, 1.9, lead.car.group.position.z - 1.4);
    sirenBlue.position.set(cops[1].x + 0.4, 1.9, cops[1].car.group.position.z - 2);
    sirenRed.intensity = lead.red.value * 46;
    sirenBlue.intensity = cops[1].blue.value * 70;

    // Camera
    const calm = still ? 0 : 1;
    eye.x += pointer.sx * 0.5 * (1 - chase * 0.6) * calm * facing + laneX * 0.35 * chase;
    eye.y = Math.max(0.45, eye.y - pointer.sy * 0.28 * calm);
    aim.x += pointer.sx * 0.5 * calm * facing + laneX * 0.55 * chase;
    // Away from the chase the camera floats a little, so a resting scene still feels filmed.
    const drift = (1 - chase) * smoothstep(t, 1.2, 1.9) * calm;
    eye.x += Math.sin(time * 0.23) * 0.35 * drift;
    eye.y += Math.sin(time * 0.31) * 0.14 * drift;
    const shake = chase * calm * 0.012;
    camera.position.set(eye.x + Math.sin(time * 31) * shake, eye.y + Math.sin(time * 37) * shake, eye.z + z);
    camera.lookAt(aim.x, aim.y, aim.z + z);
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    // The shots are framed for 16:10 and 1:2. Narrower screens see more above and below, not less at the sides.
    const narrower = Math.max(1, ((tall ? 0.5 : 1.58) * h) / w);
    camera.fov = 2 * MathUtils.radToDeg(Math.atan(Math.tan(degToRad(pose.fov / 2)) * narrower));
    camera.setViewOffset(w, h, -pose.shiftX * w, pose.shiftY * h, w, h);
    camera.updateProjectionMatrix();

    sky.mesh.position.copy(camera.position).setY(0);
    ground.position.set(0, 0, camera.position.z);
    road.position.z = camera.position.z;
    rainMaterial.opacity = chase * 0.34;
    rain.visible = rain2.visible = chase > 0.01;
    const fall = (time * 15) % 16;
    rain.position.set(camera.position.x, -fall, camera.position.z);
    rain2.position.set(camera.position.x, 16 - fall, camera.position.z);

    const kt = degToRad(look.keyTurn);
    const kl = degToRad(look.keyLift);
    let s = 0;
    while (s < SHADOWS.length - 2 && t > SHADOWS[s + 1][0]) s++;
    const [sa, xa, za] = SHADOWS[s];
    const [sb, xb, zb] = SHADOWS[s + 1];
    const sf = clamp((t - sa) / (sb - sa), 0, 1);
    key.target.position.set(lerp(xa, xb, sf), 0, z + lerp(za, zb, sf));
    key.position
      .set(Math.sin(kt) * Math.cos(kl), Math.sin(kl), -Math.cos(kt) * Math.cos(kl))
      .multiplyScalar(110)
      .add(key.target.position);

    // Refresh what the paint reflects when the sky has changed enough to notice.
    if (Math.abs(t - reflectedAt) > 0.035 || reflectedAt < 0) {
      reflectedAt = t;
      (studioFloor.material as MeshBasicMaterial).color.copy(look.ground).multiplyScalar(0.8);
      const next = pmrem.fromScene(studio, 0.01, 0.1, 100);
      scene.environment = next.texture;
      reflections?.dispose();
      reflections = next;
    }

    // Over the bridge there is nothing for a reflection to show in.
    mirror.visible = camera.position.z > GAP_FROM || camera.position.z < GAP_TO;
    for (const [a, b] of pairs) {
      b.position.copy(a.position);
      b.quaternion.copy(a.quaternion);
      b.visible = a.visible;
    }
  };

  // Drawing before the shaders are ready would freeze the page while they compile.
  let compiled = false;
  const draw = () => {
    if (compiled) renderer.render(scene, camera);
  };

  const resize = () => {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    const sharp = Math.min(window.devicePixelRatio, small ? 1.6 : 2, Math.sqrt(PIXELS / (w * h)));
    const ratio = sharp * detail;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    glowHeight.value = h * ratio;
    camera.aspect = w / h;
    if (portrait() !== tall) {
      tall = !tall;
      world.remove(letters.group);
      letters.group.traverse((o) => o instanceof Mesh && o.geometry.dispose());
      letters = buildName();
      world.add(letters.group);
      reflect();
    }
    place(0);
    draw();
  };
  const watch = new ResizeObserver(resize);
  watch.observe(canvas);

  let closed = false;
  let hushed = false;
  let raf = 0;
  let last = 0;
  let slow = 0;
  let frames = 0;
  let before = 0;
  let tuning = true;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const raw = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    const dt = Math.min(raw, 0.05);
    if (!hushed) time += dt;
    t = damp(t, goal, 5.5, dt);
    if (Math.abs(t - goal) < 0.0002) t = goal;
    pointer.sx = damp(pointer.sx, pointer.x, 4, dt);
    pointer.sy = damp(pointer.sy, pointer.y, 4, dt);
    cruise = hushed ? 0 : CRUISE * during(t, 0.6, 0.95, 1.03, 1.35);
    place(dt);
    draw();
    onFrame?.(t);
    // Trade sharpness for smoothness, but only where that turns out to help: some browsers
    // simply run animation at half speed, and a blurrier picture wouldn't change that.
    if (raw > 0.25 || !tuning) return;
    frames++;
    if (frames > 15) slow = slow ? lerp(slow, raw, 0.06) : raw;
    if (frames < 75) return;
    const helped = !before || slow < before * 0.88;
    if (!helped) {
      detail = Math.min(1, detail / 0.8);
      tuning = false;
      resize();
    } else if (slow > 1 / 45 && detail > 0.5) {
      before = slow;
      detail *= 0.8;
      resize();
    } else before = 0;
    frames = slow = 0;
  };

  resize();

  return {
    get t() {
      return t;
    },
    async warm(positions) {
      if (!compiled) await renderer.compileAsync(scene, camera);
      compiled = true;
      const gl = renderer.getContext();
      const pixel = new Uint8Array(4);
      for (const stop of positions) {
        if (closed) return;
        // Redrawn at the real position before the browser shows anything.
        const at = t;
        t = stop;
        place(0);
        draw();
        // Reading a pixel back makes the graphics chip finish its preparation now, not mid-scroll.
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        t = at;
        place(0);
        draw();
        await new Promise((r) => setTimeout(r, 30));
      }
    },
    seek(to, now = false) {
      goal = to;
      // Between the last two scenes there is no road, only a cut behind the about page.
      if (now || still || to > CUT !== t > CUT) {
        t = to;
        place(0);
        if (!raf) {
          draw();
          onFrame?.(t);
        }
      }
    },
    point(x, y) {
      pointer.x = x;
      pointer.y = y;
    },
    steer(x) {
      keys = x;
    },
    plot(next) {
      const some = graph.plot(next, time, still || !raf);
      if (!raf) {
        place(0);
        draw();
      }
      return some;
    },
    hush(on) {
      hushed = on;
    },
    play(on) {
      if (on && !raf && !still) {
        last = 0;
        raf = requestAnimationFrame(frame);
      } else if (!on && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    },
    draw() {
      place(0);
      draw();
    },
    dispose() {
      closed = true;
      cancelAnimationFrame(raf);
      raf = 0;
      watch.disconnect();
      scene.traverse((o) => {
        if (o instanceof Mesh || o instanceof Points || o instanceof LineSegments) {
          o.geometry.dispose();
          for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
        }
      });
      glow.dispose();
      graph.dispose();
      reflections?.dispose();
      pmrem.dispose();
      key.shadow.map?.dispose();
      renderer.dispose();
    },
  };
}
