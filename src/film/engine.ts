import {
  AgXToneMapping, Color, LinearFilter, LinearMipmapLinearFilter, MathUtils, Mesh, NoColorSpace, PCFShadowMap, PerspectiveCamera, RepeatWrapping,
  Texture, TextureLoader, Vector3, WebGPURenderer, type Object3D,
} from 'three/webgpu';
import { along, samplePose } from './camera';
import type { Graph } from './expression';
import { loadModel, type Model } from './cars';
import { loadSky } from './day';
import { buildDrive } from './drive';
import { buildFit, COMPOSED, type Room } from './fit';
import { buildLens } from './lens';
import { live } from './light';
import { during, LEVELS, soft, type Kit, type MakeShot, type Moment, type Quality, type Shot } from './shot';
import { loadSkins, type Skins } from './skins';

export type { Room } from './fit';
export type { Quality } from './shot';

const FILES = '/film/';
/** Browsers keep these files for a while: count up whenever one of them changes. */
const EDITION = `?v=${process.env.FILM_EDITION}`;
/** Files with a lighter twin for phones, called the same with `-small` behind it. */
const TWINS = new Set(['asphalt', 'asphalt-tone', 'beads', 'coin', 'paint', 'rooms', 'salt', 'sand', 'street', 'week', 'coupe', 'police', 'sedan']);
/** Metres per second the street streams past while the chase is on screen. */
const CRUISE = 34;
const { clamp, damp, degToRad, lerp } = MathUtils;

/**
 * The scenes in order: where each one ends, and colour and brightness of the haze that hides the change to the next. Without a haze,
 * the last picture of one scene and the first of the next show the same thing in the same place.
 */
const SHOTS: { to: number; haze?: [color: string, bright: number]; make: () => Promise<MakeShot> }[] = [
  { to: 0.53, haze: ['#3a2430', 1], make: () => import('./shots/salt').then((m) => m.makeOpening) },
  { to: 1.56, make: () => import('./shots/street').then((m) => m.makeStreet) },
  { to: 2.47, make: () => import('./shots/calculator').then((m) => m.makeCalculator) },
  { to: 3.42, haze: ['#ffe2bd', 1.7], make: () => import('./shots/week').then((m) => m.makeWeek) },
  { to: 4.5, make: () => import('./shots/dunes').then((m) => m.makeDunes) },
  { to: 7, make: () => import('./shots/lake').then((m) => m.makeLake) },
];
/** Film distance over which the haze closes before a change, and opens after it. */
const VEIL = 0.1;

export type Film = {
  /** Film position: opening, chase, calculator, week, dunes, about, experience and contact are 0 to 7. */
  seek(t: number, now?: boolean): void;
  /** The room that the words leave free at each stop, on phones. */
  frame(rooms: (Room | undefined)[]): void;
  /** Pointer position from -1 to 1 on both axes. */
  point(x: number, y: number): void;
  /** Steering from the keyboard, -1 to 1. */
  steer(x: number): void;
  /** Draws a function next to the calculator. False when it has no value on that paper. */
  plot(graph: Graph): boolean;
  /** Fills the three weeks after this one, or empties them again. */
  plan(on: boolean): void;
  play(on: boolean): void;
  /** Stops everything that moves by itself; scrolling and steering still work. */
  hush(on: boolean): void;
  /** Draws half as often, to save power while nobody is doing anything. */
  calm(on: boolean): void;
  draw(): void;
  /** Moves the clock on by hand and draws once; for still pictures and tests. */
  step(seconds: number): void;
  /** Resolves once the scene at this position can be shown. */
  load(t: number): Promise<void>;
  dispose(): void;
  readonly t: number;
  /** Metres per second, and how much the tyres slide from 0 to 1. */
  readonly speed: number;
  readonly slip: number;
};
export type FilmOptions = {
  /** Cut between stops instead of moving, for visitors who ask for less motion. */
  still?: boolean;
  quality?: Quality;
  webgl?: boolean;
  /** Film position to start at. */
  at?: number;
  /** First and last film position the page can reach. Scenes outside are never loaded. */
  reach?: [first: number, last: number];
  /** The room that the words leave free at each stop, on phones. */
  rooms?: (Room | undefined)[];
  /** Called after every drawn frame with the film position, and with the one on screen, which waits while a scene is loading. */
  onFrame?: (t: number, seen: number) => void;
  /** Called when the browser takes the graphics chip away, as phones do when memory runs short. Nothing can be drawn after that. */
  onLost?: () => void;
};

/** False for a function that has no value anywhere on the paper, checked without the scene being loaded. */
function hasValues(graph: Graph) {
  for (let y = -7; y <= 7; y += 0.41) for (let x = -7; x <= 7; x += 0.41) if (Number.isFinite(graph.value(x, y, 0))) return true;
  return false;
}

/** Picks a level from what the device says about itself. The engine still steps down if frames come late. */
function guess(): Quality {
  const phone = Math.min(window.innerWidth, window.innerHeight) < 700;
  if (phone) return 'low';
  return 'gpu' in navigator && navigator.hardwareConcurrency >= 8 ? 'high' : 'middle';
}

/** The whole film. Only the scene on screen is drawn; the next one loads ahead. */
export async function createFilm(canvas: HTMLCanvasElement, options: FilmOptions = {}): Promise<Film> {
  const quality = options.quality ?? guess();
  const level = LEVELS[quality];
  const still = options.still ?? false;
  const renderer = new WebGPURenderer({ canvas, antialias: false, forceWebGL: options.webgl, powerPreference: 'high-performance' });
  await renderer.init();
  const { onDeviceLost } = renderer;
  renderer.onDeviceLost = (info) => {
    onDeviceLost.call(renderer, info);
    options.onLost?.();
  };
  renderer.toneMapping = AgXToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const camera = new PerspectiveCamera(46, 1, 0.15, 2600);
  camera.layers.enable(1);
  const portrait = () => canvas.clientWidth < canvas.clientHeight * 0.9;

  // WebGPU takes pictures that are already unpacked, which happens in the background. WebGL can't turn those upside down.
  const unpacked = 'isWebGPUBackend' in renderer.backend;
  const file = async (name: string): Promise<Texture> => {
    const url = `${FILES}${name}.webp${EDITION}`;
    if (!unpacked) return new TextureLoader().loadAsync(url);
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
    const t = new Texture(await createImageBitmap(await answer.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
    t.needsUpdate = true;
    return t;
  };

  // Everything the scenes load, kept once for all of them.
  const shelf = new Map<string, Promise<unknown>>();
  const once = <T>(key: string, load: () => Promise<T>) => {
    if (!shelf.has(key)) shelf.set(key, load());
    return shelf.get(key) as Promise<T>;
  };
  const lean = (name: string) => (level.small && TWINS.has(name) ? `${name}-small` : name);
  const kit: Kit = {
    renderer,
    camera,
    level,
    portrait,
    picture: (name, colors = NoColorSpace) =>
      once(name, async () => {
        const t = await file(lean(name));
        t.wrapS = t.wrapT = RepeatWrapping;
        t.colorSpace = colors;
        t.anisotropy = 8;
        t.minFilter = LinearMipmapLinearFilter;
        t.magFilter = LinearFilter;
        return t;
      }),
    skins: (name, rows) => once(name, () => loadSkins(`${FILES}${lean(name)}.webp${EDITION}`, level.relief, rows)),
    sky: (name) => once(`sky-${name}`, () => loadSky(file, name, level.small)),
    model: (name) => once(name, () => loadModel(`${FILES}${lean(name)}.glb${EDITION}`)),
    rest: () => pause(),
  };

  const lens = buildLens(renderer, camera, level);
  const drive = buildDrive();
  const fit = buildFit();
  fit.set(options.rooms ?? [], true);
  const ready: (Shot | undefined)[] = [];
  const coming: (Promise<void> | undefined)[] = [];
  const indexAt = (t: number) => Math.max(0, SHOTS.findIndex((s) => t <= s.to));
  const [first, last] = (options.reach ?? [0, 7]).map(indexAt);

  let closed = false;
  let detail = 1;
  let t = options.at ?? 0;
  let goal = t;
  let shown = -1;
  let time = 0;
  let cruise = 0;
  let speed = 0;
  let travelled = 0;
  let lastZ = along(t);
  let keys = 0;
  let graph: Graph | undefined;
  let planned = false;
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  const eye = new Vector3();
  const aim = new Vector3();
  const at = new Vector3();
  const tint = new Color();

  /** Puts the car, the camera and one scene where they belong. */
  const place = (dt: number, index: number, at_: number) => {
    const shot = ready[index]!;
    if (shot.view) return placeAlone(shot, dt, index, at_);
    const chase = during(at_, 0.72, 0.96, 1.05, 1.4);
    const z = along(at_);
    const own = dt ? clamp((lastZ - z) / dt, -90, 90) : 0;
    lastZ = z;
    speed = Math.abs(cruise + own);
    travelled += (cruise + own) * dt;
    live.time.value = time;

    const tall = portrait();
    const pose = samplePose(tall, at_, eye, aim);
    const facing = clamp((eye.z - aim.z) / 4, -1, 1);
    drive.step(dt, clamp(keys || pointer.sx, -1, 1) * 2.7 * facing * during(at_, 0.7, 0.85, 1.35, 1.5), speed, time);
    const { x: behind, z: lag } = drive.trailing;

    // The camera hangs behind the car a little, and shakes with the road, until it lets go of the car.
    const calm = still ? 0 : 1;
    const tied = 1 - soft(at_, 4, 4.06);
    const d = drive.now;
    eye.x += pointer.sx * lerp(0.5, 0.3, chase) * calm * facing + behind * 0.4;
    eye.y = Math.max(0.42, eye.y - pointer.sy * 0.28 * calm);
    eye.z += clamp(lag, -0.5, 0.9) * calm * tied;
    aim.x += pointer.sx * 0.45 * calm * facing + lerp(behind, d.x, 0.5) * 0.58;
    // Away from the chase the camera floats a little, so a resting scene still feels filmed.
    const drift = (1 - chase) * soft(at_, 1.2, 1.9) * calm;
    eye.x += Math.sin(time * 0.23) * 0.3 * drift;
    eye.y += Math.sin(time * 0.31) * 0.12 * drift;
    const shake = calm * tied * Math.min(speed / CRUISE, 1.4) * (0.004 + chase * 0.007);
    camera.position.set(
      eye.x + (Math.sin(time * 21) + Math.sin(time * 33.7)) * shake,
      eye.y + (Math.sin(time * 26.3) + Math.sin(time * 41)) * shake,
      eye.z,
    );
    camera.lookAt(aim);
    camera.rotateZ(d.roll * 0.4);
    frameView(at_, tall, pose, 1 + clamp(lag, 0, 0.8) * 0.05 * calm * tied);

    const now: Moment = { t: at_, dt, time, z, speed, travelled, drive: d, camera, facing, tall };
    for (const f of lens.still) f.value.set(0, 1e4, 0, 0);
    lens.still[0].value.set(d.x, 0, 0.93, 2.12);
    shot.place(now);
    shot.still?.forEach((f, i) => lens.still[i].value.copy(f));
    lens.sun(shot.sun);
    lens.smear.value = still ? 0 : (Math.min(speed, 60) / 150) * tied;
    lens.focus.value = lerp(lens.focus.value, shot.focus?.(camera) ?? at.set(d.x, 0.7, 0).distanceTo(camera.position), dt ? 0.2 : 1);
    closeHaze(index, at_);
  };

  /** The same for a scene without the car: its own camera, no road and no motion blur. */
  const placeAlone = (shot: Shot, dt: number, index: number, at_: number) => {
    speed = 0;
    lastZ = along(at_);
    live.time.value = time;
    const tall = portrait();
    const view = shot.view!(at_, tall, eye, aim);
    const calm = still ? 0 : view.sway;
    // The camera floats a little, so a resting scene still feels filmed.
    camera.position.copy(eye);
    camera.lookAt(aim);
    camera.translateX((pointer.sx + Math.sin(time * 0.23) * 0.35) * calm);
    camera.translateY((pointer.sy * -0.6 + Math.sin(time * 0.31) * 0.15) * calm);
    camera.lookAt(aim);
    frameView(at_, tall, view, 1);
    shot.place({ t: at_, dt, time, z: lastZ, speed, travelled, drive: drive.now, camera, facing: 1, tall });
    speed = shot.car?.speed ?? 0;
    for (const f of lens.still) f.value.set(0, 1e4, 0, 0);
    lens.sun(shot.sun, view.shafts);
    lens.smear.value = 0;
    lens.focus.value = view.focus;
    lens.sharp.value = view.sharp ?? shot.film.sharp;
    closeHaze(index, at_);
  };

  /** The shots are framed for 16:10 and 1:2. Narrower screens see more above and below, not less at the sides. */
  const frameView = (at_: number, tall: boolean, pose: { fov: number; shiftX: number; shiftY: number }, wider: number) => {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    const narrower = Math.max(1, ((tall ? COMPOSED.tall : COMPOSED.wide) * h) / w);
    const { scale, x, y } = fit.at(at_, tall, w, h);
    camera.fov = 2 * MathUtils.radToDeg(Math.atan((Math.tan(degToRad(pose.fov / 2)) * narrower * wider) / scale));
    camera.setViewOffset(w, h, -(pose.shiftX * scale + x) * w, (pose.shiftY * scale - y) * h, w, h);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  };

  /** Haze closes in before one scene hands over to the next. */
  const closeHaze = (index: number, at_: number) => {
    let near = 0;
    SHOTS.forEach((s, i) => {
      if (!s.haze || (i !== index && i !== index - 1)) return;
      const k = 1 - Math.abs(at_ - s.to) / VEIL;
      if (k <= near) return;
      near = k;
      tint.set(s.haze[0]).multiplyScalar(s.haze[1]);
      lens.veilColor.value.set(tint.r, tint.g, tint.b);
    });
    lens.veil.value = still ? 0 : near * near * (3 - 2 * near);
  };

  const show = (index: number, melt: boolean) => {
    if (index === shown) return;
    if (melt && shown >= 0 && !still) lens.keep();
    shown = index;
    const shot = ready[index]!;
    lens.show(shot.scene, shot.film);
  };

  /** Waits for the next picture to be over. Shadows are drawn once per picture, so two steps within one would leave some unprepared. */
  const pause = () => new Promise<void>((r) => (shown < 0 ? r() : setTimeout(() => requestAnimationFrame(() => setTimeout(r)), 15)));

  /*
   * Mirrors and shadows ask for their pipelines in the middle of a picture and would hold it up until the graphics driver is
   * done, which takes long on a first visit. While the film runs, whatever still lacks its pipeline is left out of a picture
   * and joins as soon as it is ready.
   */
  const backend = renderer.backend as unknown as { createRenderPipeline(thing: unknown, waiting: Promise<void>[] | null): void };
  const createPipeline = backend.createRenderPipeline;
  const pipelines: Promise<void>[] = [];
  let working = 0;
  const inBackground = async (work: () => void | Promise<void>) => {
    if (!working++) backend.createRenderPipeline = (thing, waiting) => createPipeline.call(backend, thing, waiting ?? pipelines);
    try {
      const done = work();
      // Only what takes longer waits, so that nothing drawn right after this is left out as well.
      if (done) await done;
    } finally {
      if (!--working) backend.createRenderPipeline = createPipeline;
    }
  };
  let arrived: Promise<unknown> = Promise.resolve();
  /** Resolves once every pipeline asked for so far is ready. */
  const arrive = () => (arrived = Promise.all([arrived, ...pipelines.splice(0)]));
  /** Prepares the materials of a scene, and with them its mirrors and shadows. */
  const compile = async (shot: Shot) => {
    const scene = lens.view.scene;
    const work = () => {
      lens.view.scene = shot.scene;
      const compiled = lens.view.compileAsync(renderer);
      lens.view.scene = scene;
      return compiled;
    };
    // The first scene has nothing to hold up, and has to be complete when it appears.
    if (shown < 0) return work();
    await inBackground(work);
    await arrive();
  };
  /**
   * The same a few things at a time, for while another scene is on screen: mirrors and shadows are prepared in one go for
   * whatever is visible, and browsers slow a page down to one picture a second if a single one takes too long.
   */
  const compileInTurns = async (shot: Shot) => {
    const things: Object3D[] = [];
    const was: [Object3D, boolean, boolean][] = [];
    shot.scene.traverse((o) => {
      was.push([o, o.visible, o.frustumCulled]);
      const thing = 'material' in o;
      o.visible = !thing || o.name === 'ground';
      o.frustumCulled = false;
      if (thing && !o.visible) things.push(o);
    });
    await compile(shot);
    while (things.length && !closed) {
      await pause();
      const few = things.splice(0, 2);
      for (const o of few) o.visible = true;
      await compile(shot);
      for (const o of few) o.visible = false;
    }
    for (const [o, visible, culled] of was) [o.visible, o.frustumCulled] = [visible, culled];
  };
  /** Loads a scene and prepares it for the graphics chip, so that it doesn't stutter the first time it appears. */
  const load = (index: number): Promise<void> =>
    (coming[index] ??= (async () => {
      const make = await SHOTS[index].make();
      const shot = await make(kit);
      if (closed) return shot.dispose();
      await pause();
      if (graph) shot.plot?.(graph, true);
      if (planned) shot.plan?.(true, true);
      if (shown < 0) await compile(shot);
      else await compileInTurns(shot);
      if (closed) return shot.dispose();
      ready[index] = shot;
      if (shown < 0) return;
      // Two hidden pictures set up what is left: the first asks for it, the second has everything.
      for (let i = 0; i < 2 && !closed; i++) {
        await pause();
        await inBackground(() => {
          const before = shown;
          const keep = { t, lastZ, travelled, speed };
          const from = SHOTS[index - 1]?.to ?? 0;
          place(0, index, clamp(t, from + 0.02, SHOTS[index].to - 0.02));
          lens.show(shot.scene, shot.film);
          lens.draw(true);
          ({ lastZ, travelled, speed } = keep);
          place(0, before, clampTo(before));
          lens.show(ready[before]!.scene, ready[before]!.film);
        });
        await arrive();
      }
      await pause();
    })());
  /** The film waits at the edge of the current scene while the next one is still loading. */
  const clampTo = (index: number) => clamp(t, SHOTS[index - 1]?.to ?? 0, SHOTS[index].to);
  let ahead: Promise<void> | undefined;
  const loadAhead = () => {
    if (ahead || closed) return;
    const next = [indexAt(t), shown + 1, shown - 1].find((i) => i >= first && i <= last && !ready[i]);
    if (next === undefined) return;
    ahead = load(next).then(
      () => {
        ahead = undefined;
        if (raf) return;
        draw();
        options.onFrame?.(t, clampTo(shown));
      },
      (error) => {
        ahead = undefined;
        console.error(error);
      },
    );
  };

  const draw = (dt = 0) => {
    if (closed) return;
    const want = indexAt(t);
    const index = ready[want] ? want : shown;
    if (index < 0) return;
    if (index !== shown) show(index, Math.abs(index - shown) === 1);
    place(dt, index, clampTo(index));
    if (raf) {
      void inBackground(() => lens.draw());
      void arrive();
    } else lens.draw();
    loadAhead();
  };

  const resize = () => {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    camera.aspect = w / h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2, Math.sqrt(level.pixels / (w * h))) * detail);
    renderer.setSize(w, h, false);
  };

  let raf = 0;
  let latest = 0;
  let hushed = false;
  let calmed = false;
  let skipped = false;
  let before = 0;
  let warm = false;
  let tuning = true;
  const recent: number[] = [];

  const advance = (dt: number) => {
    if (!hushed) time += dt;
    t = damp(t, goal, 5.5, dt);
    if (Math.abs(t - goal) < 0.0002) t = goal;
    fit.step(dt);
    pointer.sx = damp(pointer.sx, pointer.x, 4, dt);
    pointer.sy = damp(pointer.sy, pointer.y, 4, dt);
    cruise = damp(cruise, hushed || still ? 0 : CRUISE * during(t, 0.5, 0.8, 1.2, 1.6), 5, dt);
    lens.hold.value = Math.max(0, lens.hold.value - dt / 0.45);
    draw(dt);
    options.onFrame?.(t, shown < 0 ? t : clampTo(shown));
  };
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    skipped = calmed && !skipped;
    if (skipped) return;
    const raw = latest ? (now - latest) / 1000 : 0;
    latest = now;
    advance(Math.min(raw || 1 / 60, 0.05));
    // Long gaps are the page loading or a hidden tab, not a slow picture.
    if (!raw || raw > 0.25 || calmed) return;
    recent.push(raw);
    if (recent.length < 90) return;
    const pace = recent.sort((x, y) => x - y)[45];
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

  resize();
  await load(indexAt(t));
  if (closed) throw new Error('closed');
  show(indexAt(t), false);
  const watch = new ResizeObserver(() => {
    resize();
    if (!raf) draw();
  });
  watch.observe(canvas);
  draw();

  return {
    get t() {
      return t;
    },
    get speed() {
      return speed;
    },
    get slip() {
      return ready[shown]?.car?.slip ?? drive.now.slip;
    },
    load: (to) => load(indexAt(to)),
    seek(to, now = false) {
      goal = to;
      // A link to a place far away is a cut, not a flight through everything in between.
      if (now || still || Math.abs(to - t) > 1.6) {
        t = to;
        lastZ = along(t);
        drive.rest();
        if (!raf) {
          draw();
          options.onFrame?.(t, shown < 0 ? t : clampTo(shown));
        }
      }
    },
    frame(rooms) {
      fit.set(rooms, still || !raf);
      if (!raf) draw();
    },
    point(x, y) {
      pointer.x = x;
      pointer.y = y;
    },
    steer(x) {
      keys = x;
    },
    plot(next) {
      if (!hasValues(next)) return false;
      graph = next;
      ready.find((s) => s?.plot)?.plot!(next, still || !raf);
      if (!raf) draw();
      return true;
    },
    plan(on) {
      planned = on;
      ready.find((s) => s?.plan)?.plan!(on, still || !raf);
      if (!raf) draw();
    },
    hush(on) {
      hushed = on;
    },
    calm(on) {
      calmed = on;
      recent.length = 0;
    },
    step: advance,
    draw: () => draw(),
    play(on) {
      if (on && !raf && !still && !closed) {
        latest = 0;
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
      for (const shot of ready) {
        shot?.scene.traverse((o) => {
          if (!(o instanceof Mesh)) return;
          o.geometry.dispose();
          for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
        });
        shot?.dispose();
      }
      for (const thing of shelf.values()) void thing.then((x) => (x as Texture | Skins | Model & { dispose?(): void }).dispose?.(), () => {});
      renderer.dispose();
    },
  };
}
