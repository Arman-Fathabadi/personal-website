import {
  BufferAttribute, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, MeshBasicNodeMaterial, MeshPhysicalNodeMaterial,
  MeshStandardMaterial, MeshStandardNodeMaterial, type Node, type Texture, type UniformNode, Vector3,
} from 'three/webgpu';
import {
  Fn, abs, attribute, clamp, float, fwidth, length, max, mix, modelWorldMatrix, normalLocal, normalize, output, positionLocal, positionWorld, smoothstep, step, texture,
  transformNormalToView, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { Air } from './day';
import type { Drive } from './shot';
import { beamLight, fresnel, gleam, haze, streetLight } from './light';

type Num = UniformNode<'float', number>;

/** Which parts of a model share a look. Everything not named here is a plain solid part. */
const LOOKS: Record<string, string> = {
  paint: 'paint', panel: 'paint', glass: 'glass', lens: 'lens', taillens: 'taillens', headlamp: 'headlamp', taillamp: 'taillamp',
  sirenred: 'sirenred', sirenblue: 'sirenblue',
};
/** Colour, roughness and metalness of the solid parts. */
const FINISH: Record<string, [color: string, rough: number, metal: number]> = {
  under: ['#08080a', 0.8, 0], housing: ['#0b0b0d', 0.5, 0], disc: ['#77777c', 0.35, 1], caliper: ['#d8330c', 0.35, 0], chrome: ['#c9c9ce', 0.12, 1],
  carbon: ['#0c0c0e', 0.3, 0], plate: ['#cfd3da', 0.4, 0], platetext: ['#11172e', 0.5, 0], mirrorglass: ['#8f97a3', 0.05, 1], trim: ['#0a0a0c', 0.4, 0],
  cabin: ['#141416', 0.8, 0], gloss: ['#08090b', 0.12, 0], leather: ['#4a0b07', 0.55, 0], amber: ['#5a2600', 0.3, 0], rubber: ['#0d0d0e', 0.85, 0], rim: ['#1d1e21', 0.3, 1],
};

export type Model = { looks: Map<string, BufferGeometry>; wheel: BufferGeometry; spokes: BufferGeometry };

/** Radius up to which a wheel is made of spokes; the lip and the tyre lie further out. */
const SPOKES = 0.236;
function split(g: BufferGeometry, r: number) {
  const at = g.attributes.position;
  const index = g.index!;
  const out: number[] = [];
  const inside: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const corners = [0, 1, 2].map((k) => index.getX(i + k));
    const far = Math.max(...corners.map((k) => Math.hypot(at.getY(k), at.getZ(k))));
    (far < r ? inside : out).push(...corners);
  }
  return [out, inside].map((list) => g.clone().setIndex(list));
}

/** Loads a car and sorts its triangles by look, so that a whole car takes only a few draws. */
export async function loadModel(url: string): Promise<Model> {
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  scene.updateMatrixWorld(true);
  const sorted = new Map<string, BufferGeometry[]>();
  const wheel: BufferGeometry[] = [];
  const spokes: BufferGeometry[] = [];
  scene.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const name = (o.material as MeshStandardMaterial).name;
    const from = o.geometry as BufferGeometry;
    const count = from.attributes.position.count;
    const g = new BufferGeometry();
    // The file packs numbers tightly; unpack them into plain metres.
    for (const key of ['position', 'normal']) {
      const a = from.attributes[key];
      const out = new Float32Array(count * 3);
      const v = new Vector3();
      for (let i = 0; i < count; i++) v.fromBufferAttribute(a, i).toArray(out, i * 3);
      g.setAttribute(key, new BufferAttribute(out, 3));
    }
    g.setIndex(from.index);
    g.applyMatrix4(o.matrixWorld);
    const [hex, rough, metal] = FINISH[name] ?? ['#ffffff', name === 'panel' ? 1 : 0, 0];
    const c = new Color(hex);
    const finish = new Float32Array(count * 3);
    const surface = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      finish.set([c.r, c.g, c.b], i * 3);
      surface.set([rough, metal], i * 2);
    }
    // Open air around each point, from the model where it has it.
    const air = from.attributes.color;
    const open = new Float32Array(count).fill(1);
    if (air) for (let i = 0; i < count; i++) open[i] = air.getX(i);
    g.setAttribute('aOpen', new BufferAttribute(open, 1));
    g.setAttribute('aFinish', new BufferAttribute(finish, 3));
    g.setAttribute('aSurface', new BufferAttribute(surface, 2));
    let part: string | undefined;
    for (let up: typeof o.parent = o; up; up = up.parent) if (/^(wheel|brake)/.test(up.name)) part = up.name.slice(0, 5);
    if (part === 'wheel') {
      // What isn't round is kept apart, because it turns into a blur at speed.
      const [round, rest] = split(g, SPOKES);
      wheel.push(round);
      return void spokes.push(rest);
    }
    const look = LOOKS[name] ?? 'solid';
    // Brakes stay with the body and are repeated at each wheel later.
    const key = part === 'brake' ? 'brake' : look;
    sorted.set(key, [...(sorted.get(key) ?? []), g]);
  });
  const looks = new Map([...sorted].map(([k, list]) => [k, mergeGeometries(list)!]));
  return { looks, wheel: mergeGeometries(wheel)!, spokes: mergeGeometries(spokes)! };
}

/** Beads of rain standing on paint and glass, projected from above and from the sides. */
const beaded = (beads: Texture, strength: number) =>
  Fn(() => {
    const n = normalLocal.toVar();
    const w = abs(n).toVar();
    const top = texture(beads, positionLocal.xz.div(0.42)).toVar();
    const side = texture(beads, positionLocal.zy.div(vec2(0.42, 0.55))).toVar();
    const end = texture(beads, positionLocal.xy.div(vec2(0.42, 0.55)).add(0.4)).toVar();
    const a = (t: typeof top) => t.rg.mul(2).sub(1);
    const push = vec3(a(top).x, 0, a(top).y).mul(w.y.mul(w.y))
      .add(vec3(0, a(side).y, a(side).x).mul(w.x.mul(w.x)).mul(0.7))
      .add(vec3(a(end).x, a(end).y, 0).mul(w.z.mul(w.z)).mul(0.7));
    return normalize(n.add(push.mul(strength)));
  })();
const toWorld = (n: Node<'vec3'>) => normalize(modelWorldMatrix.mul(vec4(n, 0)).xyz);

export type CarParts = {
  /** Stands on the road; `body` rocks on its springs inside it while the wheels stay down. */
  group: Group; body: Group; radius: number; wheels: Group[]; spokes: Mesh[]; blurs: Mesh[]; steer: Group[]; lamps: Num; brake: Num; red: Num; blue: Num;
};

export type CarSpec = { paint: string; panel?: string; metal: number; base: number; track: [number, number]; wheel: number };
/** The silver car every scene shares. */
export const HERO: CarSpec = { paint: '#c3cbd8', metal: 0.94, base: 1.33, track: [0.928, 0.933], wheel: 0.363 };

/** `beads` puts rain on paint and glass; without them the car is dry. */
export function buildCar(model: Model, spec: CarSpec, air: Air, beads?: Texture): CarParts {
  const { gleam, fill } = air;
  const hazed = () => vec4(air.haze(output.rgb, positionWorld), output.a);
  const group = new Group();
  const body = new Group();
  group.add(body);
  const lamps = uniform(1);
  const brake = uniform(1);
  const red = uniform(1);
  const blue = uniform(1);
  const finish = attribute<'vec3'>('aFinish', 'vec3');
  const surface = attribute<'vec2'>('aSurface', 'vec2');
  const inside = varying(attribute<'float'>('aOpen', 'float'));
  const wetLocal = beads ? beaded(beads, 0.4) : normalLocal;
  const glassLocal = beads ? beaded(beads, 0.2) : normalLocal;
  // Where the surface turns sharply inside one pixel, blur what it reflects, or seams and edges glitter.
  const sharp = clamp(length(fwidth(normalLocal)).mul(0.45), 0, 0.5);

  const paint = new MeshPhysicalNodeMaterial({ clearcoat: 1, roughness: 0.34, metalness: spec.metal });
  {
    paint.clearcoatRoughnessNode = sharp.add(0.05);
    const c = new Color(spec.paint);
    const d = new Color(spec.panel ?? spec.paint);
    const base = mix(vec3(c.r, c.g, c.b), vec3(d.r, d.g, d.b), varying(surface).x);
    const n = toWorld(normalLocal);
    const wet = toWorld(wetLocal);
    paint.colorNode = base;
    paint.clearcoatNormalNode = transformNormalToView(wetLocal);
    // Little light gets in between the sills and the road.
    const open = smoothstep(0.12, 0.75, positionWorld.y).mul(0.6).add(0.4).mul(inside);
    // Two layers, like real paint: metal flakes that blur the street, under lacquer that mirrors it.
    const flakes = gleam(positionWorld, n, float(0.34).add(sharp.mul(0.4))).mul(spec.metal).add(fill(positionWorld, n).mul(1 - spec.metal));
    paint.emissiveNode = base.mul(flakes).mul(open).add(gleam(positionWorld, wet, sharp.add(0.045)).mul(fresnel(wet, 0.05)).mul(sharp.mul(-1.7).add(1)).mul(inside.mul(0.8).add(0.2)));
    paint.outputNode = hazed();
  }

  const solid = new MeshStandardNodeMaterial();
  {
    const n = toWorld(normalLocal);
    solid.colorNode = varying(finish);
    const rough = max(varying(surface).x, sharp).toVar();
    solid.roughnessNode = rough;
    solid.metalnessNode = varying(surface).y;
    const metal = varying(surface).y;
    const open = smoothstep(0.05, 0.6, positionWorld.y).mul(0.7).add(0.3).mul(inside);
    solid.emissiveNode = varying(finish).mul(fill(positionWorld, n)).mul(metal.oneMinus())
      .add(gleam(positionWorld, n, rough).mul(mix(vec3(fresnel(n, 0.04)), varying(finish), metal))).mul(open);
    solid.outputNode = hazed();
  }

  const clear = (color: string, opacity: number, wet: boolean) => {
    const m = new MeshPhysicalNodeMaterial({ color, roughness: 0.04, transparent: true, depthWrite: false });
    const n = wet ? toWorld(glassLocal) : toWorld(normalLocal);
    const f = fresnel(n, 0.05);
    m.opacityNode = max(float(opacity), f);
    m.emissiveNode = gleam(positionWorld, n, sharp.add(0.03)).mul(f).div(max(float(opacity), f));
    m.outputNode = hazed();
    return m;
  };
  const light = (color: Node<'vec3'>, power: Num) => {
    const m = new MeshBasicNodeMaterial();
    m.colorNode = vec4(air.haze(color.mul(power), positionWorld), 1);
    return m;
  };
  const materials: Record<string, Mesh['material']> = {
    paint, solid,
    glass: clear('#020303', 0.9, true), lens: clear('#c9d2e0', 0.12, false), taillens: clear('#3a0104', 0.6, false),
    headlamp: light(vec3(17, 16, 14.5), lamps), taillamp: light(vec3(11, 0.32, 0.2), brake),
    sirenred: light(vec3(20, 0.7, 1.4), red), sirenblue: light(vec3(1.2, 3.4, 22), blue),
  };
  for (const [look, shape] of model.looks) {
    if (look === 'brake') continue;
    const mesh = new Mesh(shape, materials[look]);
    mesh.castShadow = look === 'paint' || look === 'solid';
    mesh.receiveShadow = mesh.castShadow;
    mesh.renderOrder = look === 'glass' ? 2 : look.endsWith('lens') ? 1 : 0;
    body.add(mesh);
  }
  // At speed the spokes melt into a see-through disc: denser towards the hub, with the brake glowing through.
  const blurred = new MeshPhysicalNodeMaterial({ transparent: true, depthWrite: false });
  {
    const r = length(positionLocal.yz).div(SPOKES);
    const cover = mix(0.96, 0.5, smoothstep(0.2, 0.5, r)).add(smoothstep(0.8, 1, r).mul(0.3));
    const n = toWorld(normalize(vec3(1, positionLocal.yz.mul(-1.6))));
    blurred.colorNode = vec3(0.012);
    blurred.roughnessNode = float(0.4);
    blurred.opacityNode = cover;
    blurred.emissiveNode = gleam(positionWorld, n, float(0.42)).mul(0.07);
    blurred.outputNode = hazed();
  }
  const face = new CylinderGeometry(SPOKES + 0.012, 0.03, 0.03, 40, 1, true).rotateZ(-Math.PI / 2).translate(0.085, 0, 0);
  const wheels: Group[] = [];
  const steer: Group[] = [];
  const spokes: Mesh[] = [];
  const blurs: Mesh[] = [];
  for (const end of [-1, 1]) for (const side of [-1, 1]) {
    const hub = new Group();
    hub.position.set(side * spec.track[end < 0 ? 0 : 1], spec.wheel, end * spec.base);
    if (side < 0) hub.rotation.y = Math.PI;
    const turn = new Group();
    turn.add(hub);
    const spin = new Group();
    const tyre = new Mesh(model.wheel, solid);
    tyre.castShadow = true;
    spin.add(tyre);
    const star = new Mesh(model.spokes, solid);
    spin.add(star);
    star.castShadow = true;
    spokes.push(star);
    const blur = new Mesh(face, blurred);
    blur.renderOrder = 1;
    hub.add(blur);
    blurs.push(blur);
    hub.add(spin);
    const brakes = model.looks.get('brake');
    if (brakes) hub.add(new Mesh(brakes, solid));
    group.add(hub);
    wheels.push(spin);
    if (end < 0) steer.push(hub);
    spin.userData.side = side;
  }
  return { group, body, radius: spec.wheel, wheels, spokes, blurs, steer, lamps, brake, red, blue };
}

/** Puts a car on the road: the body on its springs, the wheels turning and steering below it. */
export function poseCar(car: CarParts, drive: Drive, x: number, z: number, travelled: number, speed: number, turn = 0) {
  car.group.position.set(x, 0, z);
  car.group.rotation.y = drive.yaw + turn;
  // Leans around a point near the road, as a car does, not around its middle.
  car.body.position.set(Math.sin(drive.roll) * -0.32, drive.heave, 0);
  car.body.rotation.set(drive.pitch, 0, drive.roll);
  const fast = speed > 9;
  for (const m of car.spokes) m.visible = !fast;
  for (const m of car.blurs) m.visible = fast;
  for (const w of car.wheels) w.rotation.x = (-travelled / car.radius) * w.userData.side;
  car.steer.forEach((w, i) => (w.rotation.y = (i === 0 ? Math.PI : 0) + drive.steer));
}

/** A parked car as one shape and one light material: there are many, and nobody gets close. */
export function buildParked(model: Model, base: number, track: [number, number], wheel: number) {
  const shapes: BufferGeometry[] = [];
  const tag = (g: BufferGeometry, kind: number) => {
    const count = g.attributes.position.count;
    g.setAttribute('aKind', new Float32BufferAttribute(new Float32Array(count).fill(kind), 1));
    return g;
  };
  for (const [look, shape] of model.looks) {
    if (look === 'brake' || look === 'lens') continue;
    shapes.push(tag(shape.clone(), { paint: 1, glass: 2, taillens: 3, taillamp: 3, headlamp: 4 }[look] ?? 0));
  }
  for (const end of [-1, 1]) for (const side of [-1, 1]) {
    const m = new Matrix4().makeRotationY(side < 0 ? Math.PI : 0).setPosition(side * track[end < 0 ? 0 : 1], wheel, end * base);
    for (const g of [model.wheel, model.spokes]) shapes.push(tag(g.clone().applyMatrix4(m), 0));
  }
  const shape = mergeGeometries(shapes)!;
  const make = (hex: string) => {
    const c = new Color(hex);
    const m = new MeshBasicNodeMaterial();
    const kind = varying(attribute<'float'>('aKind', 'float'));
    const finish = varying(attribute<'vec3'>('aFinish', 'vec3'));
    const is = (k: number) => step(abs(kind.sub(k)), 0.5);
    m.colorNode = Fn(() => {
      const n = toWorld(normalLocal).toVar();
      const base = mix(finish, vec3(c.r, c.g, c.b), is(1)).mul(mix(vec3(1), vec3(0.02, 0.022, 0.026), is(2)))
        .mul(mix(vec3(1), vec3(0.25, 0.01, 0.012), is(3))).mul(mix(vec3(1), vec3(0.4, 0.42, 0.45), is(4)));
      const gloss = max(max(is(1), is(2)), is(3)).mul(0.9).add(0.1);
      const flakes = gleam(positionWorld, n, float(0.36)).mul(0.8).add(streetLight(positionWorld, n).mul(0.2));
      const light = mix(streetLight(positionWorld, n), flakes, is(1)).add(beamLight(positionWorld, n).mul(0.5));
      const open = smoothstep(0.1, 0.7, positionWorld.y).mul(0.65).add(0.35);
      return vec4(haze(base.mul(light).mul(open).add(gleam(positionWorld, n, float(0.06)).mul(fresnel(n, 0.05)).mul(gloss)), positionWorld), 1);
    })();
    return m;
  };
  return { shape, make };
}
