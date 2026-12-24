import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  DirectionalLight,
  DynamicDrawUsage,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  OrthographicCamera,
  PCFShadowMap,
  PlaneGeometry,
  Quaternion,
  Scene,
  ShadowMaterial,
  Shape,
  Vector3,
  WebGLRenderer,
} from 'three';
import { Drive, type DriveEvent } from './drive';
import {
  ROAD_HALF,
  ROAD_THICK,
  SAMPLE_COUNT,
  START,
  SUN,
  VIEWS,
  type Sample,
  type Vec,
  axes,
  edge,
  exitLine,
  frame,
  project,
  sampleAt,
  track,
} from './track';

const SKIDS = 900;

export interface TrackScene {
  setThrottle(on: boolean): void;
  dispose(): void;
}

export function createTrackScene(
  canvas: HTMLCanvasElement,
  onSpeed: (ratio: number) => void,
  onEvent: (e: DriveEvent) => void,
  /** Reports how far the exit line is from the right edge, in pixels. */
  onLayout: (exitFromRight: number) => void,
): TrackScene {
  const css = getComputedStyle(document.documentElement);
  const token = (name: string) => css.getPropertyValue(name).trim();
  const color = {
    headlight: token('--headlight'),
    ink: token('--ink'),
    cobalt: token('--cobalt'),
    brake: token('--brake'),
  };

  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  scene.add(new HemisphereLight('#e3edfa', '#8fa3ba', 2.25));
  const sun = new DirectionalLight('#fff4e6', 1.4);
  sun.position.set(-SUN[0] * 22, -SUN[1] * 22, -SUN[2] * 22);
  sun.castShadow = true;
  const size = window.innerWidth < 768 ? 1024 : 2048;
  sun.shadow.mapSize.set(size, size);
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 13, bottom: -13, near: 1, far: 60 });
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 3;
  scene.add(sun);

  const ground = new Mesh(new PlaneGeometry(160, 160), new ShadowMaterial({ color: color.ink, opacity: 0.17 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const road = new Mesh(roadGeometry(), new MeshLambertMaterial({ color: color.headlight }));
  road.castShadow = road.receiveShadow = true;
  scene.add(road);
  scene.add(pillars(color.headlight));

  const paint = new MeshBasicMaterial({ color: color.cobalt });
  scene.add(new Mesh(stripGeometry(track, 0.065, ROAD_THICK + 0.012, true), paint));
  scene.add(startLine(color.ink));

  const car = buildCar(color);
  scene.add(car.group);

  const skids = new InstancedMesh(
    new PlaneGeometry(0.13, 0.3).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: color.ink, transparent: true, opacity: 0.2, depthWrite: false }),
    SKIDS,
  );
  skids.instanceMatrix.setUsage(DynamicDrawUsage);
  skids.count = 0;
  skids.frustumCulled = false;
  scene.add(skids);
  let skidNext = 0;
  const skidAt = new Matrix4();
  const wheel = new Vector3();
  const turn = new Quaternion();
  const one = new Vector3(1, 1, 1);

  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  let exit: Mesh | null = null;

  const layout = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    const view = VIEWS[window.matchMedia('(min-width: 768px)').matches ? 'wide' : 'tall'];
    const box = frame(view);
    const scale = Math.min(w / box.w, h / box.h);
    const { right, away, up } = axes(view);
    const cx = box.x + box.w / 2;
    const cy = -(box.y + box.h / 2) / Math.sin(view.elevation);
    const target = new Vector3(...right).multiplyScalar(cx).add(new Vector3(...away).multiplyScalar(cy));
    const back = new Vector3(...right).cross(new Vector3(...up));
    camera.position.copy(target).addScaledVector(back, 70);
    camera.lookAt(target);
    camera.left = -w / 2 / scale;
    camera.right = w / 2 / scale;
    // Held to the top edge, so any spare height is open ground below the track.
    camera.top = box.h / 2;
    camera.bottom = box.h / 2 - h / scale;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    exit?.geometry.dispose();
    exit?.removeFromParent();
    const line = exitLine(view);
    exit = new Mesh(stripGeometry(withNormals(line), 0.065, 0, false), paint);
    scene.add(exit);
    onLayout(w / 2 - (project(line[0], view)[0] - cx) * scale);
  };

  const drive = new Drive(onEvent);

  const place = () => {
    const { x, y, z, yaw, pitch, roll } = drive.pose;
    car.group.position.set(x, y + ROAD_THICK, z);
    car.group.rotation.set(pitch, yaw, roll, 'YXZ');
  };

  const mark = () => {
    if (drive.slide < 0.25) return;
    turn.setFromAxisAngle(new Vector3(0, 1, 0), car.group.rotation.y);
    for (const side of [-0.38, 0.38]) {
      wheel.set(side, 0.018, -0.62).applyEuler(car.group.rotation).add(car.group.position);
      skids.setMatrixAt(skidNext, skidAt.compose(wheel, turn, one));
      skidNext = (skidNext + 1) % SKIDS;
      skids.count = Math.max(skids.count, skidNext || SKIDS);
    }
    skids.instanceMatrix.needsUpdate = true;
  };

  let raf = 0;
  let last = 0;
  const tick = (now: number) => {
    const elapsed = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    // Small fixed-size steps keep fast corners the same on slow and fast screens.
    const steps = Math.max(1, Math.ceil(elapsed / 0.009));
    for (let i = 0; i < steps; i++) {
      drive.step(elapsed / steps);
      place();
      if (!drive.isOff) mark();
    }
    for (const w of car.wheels) w.rotation.x += (drive.speed * elapsed) / 0.2;
    onSpeed(drive.speedRatio);
    renderer.render(scene, camera);
    if (drive.active) raf = requestAnimationFrame(tick);
    else {
      raf = 0;
      last = 0;
      onSpeed(0);
    }
  };
  const wake = () => {
    if (!raf) raf = requestAnimationFrame(tick);
  };

  const resize = new ResizeObserver(() => {
    layout();
    renderer.render(scene, camera);
  });
  resize.observe(canvas);
  layout();
  place();
  renderer.render(scene, camera);
  wake();

  return {
    setThrottle(on) {
      drive.throttle = on;
      if (on) wake();
    },
    dispose() {
      cancelAnimationFrame(raf);
      resize.disconnect();
      scene.traverse((o) => {
        if (o instanceof Mesh) {
          o.geometry.dispose();
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
        }
      });
      renderer.dispose();
    },
  };
}

/** Joins cross-sections into a surface. Each side gets its own vertices so edges stay crisp. */
function loft(rows: Vec[][], closed: boolean) {
  const pos: number[] = [];
  const index: number[] = [];
  const across = rows[0].length / 2;
  rows.forEach((row) => row.forEach((p) => pos.push(...p)));
  const per = rows[0].length;
  const last = closed ? rows.length : rows.length - 1;
  for (let i = 0; i < last; i++) {
    const a = i * per;
    const b = ((i + 1) % rows.length) * per;
    for (let f = 0; f < across; f++) {
      const l = f * 2;
      index.push(a + l, a + l + 1, b + l, b + l, a + l + 1, b + l + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function roadGeometry() {
  return loft(
    track.map((s) => {
      const lt = edge(s, -ROAD_HALF, ROAD_THICK);
      const rt = edge(s, ROAD_HALF, ROAD_THICK);
      const lb = edge(s, -ROAD_HALF);
      const rb = edge(s, ROAD_HALF);
      return [lt, rt, rt, rb, rb, lb, lb, lt];
    }),
    true,
  );
}

function stripGeometry(run: Pick<Sample, 'p' | 'n'>[], half: number, lift: number, closed: boolean) {
  return loft(
    run.map((s) => [edge(s as Sample, -half, lift), edge(s as Sample, half, lift)]),
    closed,
  );
}

function withNormals(points: Vec[]) {
  return points.map((p, i) => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
    return { p, n: [-(b[2] - a[2]) / l, 0, (b[0] - a[0]) / l] as Vec };
  });
}

function startLine(ink: string) {
  const group = new Group();
  const cell = (ROAD_HALF * 2) / 8;
  const geometry = new PlaneGeometry(cell, cell).rotateX(-Math.PI / 2);
  const material = new MeshBasicMaterial({ color: ink });
  const s = sampleAt(START);
  const yaw = Math.atan2(s.t[0], s.t[2]);
  for (let row = 0; row < 2; row++) {
    for (let i = row; i < 8; i += 2) {
      const at = edge(sampleAt(START + row * cell), -ROAD_HALF + cell * (i + 0.5), ROAD_THICK + 0.016);
      const m = new Mesh(geometry, material);
      m.position.set(...at);
      m.rotation.y = yaw;
      group.add(m);
    }
  }
  return group;
}

function pillars(color: string) {
  const group = new Group();
  const material = new MeshLambertMaterial({ color });
  const every = 26;
  for (let i = 0; i < SAMPLE_COUNT; i += every) {
    const s = track[i];
    if (s.p[1] < 0.55) continue;
    const blocked = track.some(
      (o) => o.p[1] < s.p[1] - 0.5 && Math.hypot(o.p[0] - s.p[0], o.p[2] - s.p[2]) < ROAD_HALF + 0.75,
    );
    if (blocked) continue;
    const m = new Mesh(new BoxGeometry(1.1, s.p[1], 0.22), material);
    m.position.set(s.p[0], s.p[1] / 2, s.p[2]);
    m.rotation.y = Math.atan2(s.t[0], s.t[2]);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  return group;
}

/** An original low-poly coupe. Points along +z, one unit is about two metres. */
function buildCar(color: Record<'headlight' | 'ink' | 'brake', string>) {
  const group = new Group();
  const red = new MeshLambertMaterial({ color: color.brake });
  const dark = new MeshLambertMaterial({ color: color.ink });
  const light = new MeshBasicMaterial({ color: color.headlight });

  // Side profiles, nose to the right, pushed out sideways to give width.
  const panel = (points: [number, number][], width: number, bevel: number, material: MeshLambertMaterial) => {
    const shape = new Shape();
    points.forEach(([l, h], i) => (i ? shape.lineTo(l, h) : shape.moveTo(l, h)));
    const g = new ExtrudeGeometry(shape, {
      depth: width - bevel * 2,
      bevelEnabled: true,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 2,
    });
    g.translate(0, 0, -(width - bevel * 2) / 2);
    g.rotateY(-Math.PI / 2);
    const m = new Mesh(g, material);
    m.castShadow = true;
    group.add(m);
  };
  panel([[-1, 0.2], [-1.02, 0.46], [-0.86, 0.54], [-0.3, 0.52], [0.36, 0.48], [0.94, 0.36], [1.04, 0.24], [1, 0.16], [-0.9, 0.16]], 0.96, 0.05, red);
  panel([[-0.82, 0.52], [-0.4, 0.8], [0.02, 0.8], [0.5, 0.48]], 0.74, 0.06, dark);
  panel([[-0.42, 0.85], [-0.4, 0.88], [0, 0.88], [0.03, 0.85]], 0.66, 0.02, red);

  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: MeshLambertMaterial | MeshBasicMaterial) => {
    const b = new Mesh(new BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    b.castShadow = true;
    group.add(b);
  };
  box(0.98, 0.04, 0.2, 0, 0.72, -0.98, red);
  box(0.05, 0.16, 0.1, -0.34, 0.63, -0.96, dark);
  box(0.05, 0.16, 0.1, 0.34, 0.63, -0.96, dark);
  box(0.22, 0.06, 0.06, -0.32, 0.36, 1.05, light);
  box(0.22, 0.06, 0.06, 0.32, 0.36, 1.05, light);

  const wheels: Object3D[] = [];
  const tyre = new CylinderGeometry(0.21, 0.21, 0.16, 18).rotateZ(Math.PI / 2);
  const hub = new CylinderGeometry(0.1, 0.1, 0.17, 6).rotateZ(Math.PI / 2);
  for (const x of [-0.45, 0.45]) {
    for (const z of [-0.62, 0.62]) {
      const w = new Group();
      const t = new Mesh(tyre, dark);
      t.castShadow = true;
      w.add(t, new Mesh(hub, light));
      w.position.set(x, 0.21, z);
      wheels.push(w);
      group.add(w);
    }
  }
  group.scale.setScalar(1.12);
  return { group, wheels };
}
