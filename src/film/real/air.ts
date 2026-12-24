import {
  AdditiveBlending, BufferAttribute, BufferGeometry, ConeGeometry, BackSide, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh,
  MeshBasicNodeMaterial, SphereGeometry, type Texture, type UniformNode, type Vector4,
} from 'three/webgpu';
import {
  Fn, abs, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cos, cross, dot, exp, float, fract, mix, mod, normalWorld, normalize, positionLocal,
  positionWorld, pow, sin, smoothstep, texture, uniform, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { random } from '../city';
import { HAZE_HIGH, HAZE_LOW, lampLight, live, sirenLight } from './light';

function cards(count: number, seed: number) {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const rnd = random(seed);
  g.setAttribute('aSeed', new InstancedBufferAttribute(new Float32Array(count * 4).map(() => rnd()), 4));
  g.instanceCount = count;
  return g;
}
const seed = () => attribute<'vec4'>('aSeed', 'vec4');

/** Night cloud lit from below by the city. */
export function buildNightSky(clouds: Texture) {
  const m = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false });
  m.colorNode = Fn(() => {
    const d = normalize(positionWorld.sub(cameraPosition)).toVar();
    const at = d.xz.div(d.y.max(0.04).add(0.12)).mul(0.11).toVar();
    const drift = vec2(live.time.mul(0.0012), 0);
    const c = texture(clouds, at.add(drift)).r.mul(0.65).add(texture(clouds, at.mul(2.7).sub(drift)).r.mul(0.35)).toVar();
    const high = mix(vec3(0.012, 0.016, 0.03), vec3(0.075, 0.06, 0.066), smoothstep(0.35, 0.8, c));
    return vec4(mix(HAZE_LOW.mul(1.25), mix(HAZE_HIGH.mul(1.2), high, smoothstep(0.06, 0.4, d.y)), smoothstep(0, 0.22, d.y)), 1);
  })();
  const mesh = new Mesh(new SphereGeometry(700, 32, 16), m);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

/** Falling rain in a box that travels with the camera. Each drop is a streak lit by the lamps it passes. */
export function buildRain(count: number) {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
  const power = uniform(1);
  const speed = uniform(1);
  const box = vec3(26, 13, 34);
  const s = seed();
  const velocity = vec3(0.6, -9.5, speed.mul(9));
  const center = mod(s.xyz.mul(box).add(velocity.mul(live.time.mul(s.w.mul(0.25).add(0.85)))).sub(cameraPosition), box).sub(box.mul(0.5)).add(cameraPosition);
  const along = normalize(velocity);
  const across = normalize(cross(along, center.sub(cameraPosition)));
  m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix).mul(
    vec4(center.add(along.mul(positionLocal.y.mul(s.w.mul(0.22).add(0.2)))).add(across.mul(positionLocal.x.mul(0.007))), 1),
  );
  const bright = varying(lampLight(center, vec3(0, 1, 0)).add(sirenLight(center, vec3(0, 0, 1))).mul(0.045).add(vec3(0.01, 0.012, 0.018)));
  const far = center.sub(cameraPosition).length();
  const fade = varying(smoothstep(1.4, 4.5, far).mul(smoothstep(17, 8, far)));
  m.colorNode = vec4(bright.mul(fade).mul(power).mul(smoothstep(0, 0.5, uv().y).mul(smoothstep(1, 0.6, uv().y))), 1);
  const mesh = new Mesh(cards(count, 91) as BufferGeometry, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return { mesh, power, speed };
}

/** Water thrown up by the wheels, drifting back and catching whatever light is behind it. */
export function buildSpray(puff: Texture, count: number, at: UniformNode<'vec4', Vector4>, power: UniformNode<'float', number>, seedNumber: number) {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const s = seed();
  const life = fract(live.time.mul(s.w.mul(0.5).add(0.9)).add(s.x)).toVar('life');
  const side = s.y.sub(0.5).sign();
  const center = vec3(
    at.x.add(side.mul(0.82)).add(s.z.sub(0.5).mul(0.3)).add(side.mul(life).mul(s.z.mul(0.9))),
    life.mul(s.z.mul(0.7).add(0.55)).mul(life.mul(0.45).oneMinus()).add(0.12),
    at.y.add(1.5).add(life.mul(s.y.mul(3).add(4))),
  );
  const size = life.mul(1.5).add(0.3);
  const turn = s.z.mul(6.3).add(life);
  const corner = vec2(positionLocal.x.mul(cos(turn)).sub(positionLocal.y.mul(sin(turn))), positionLocal.x.mul(sin(turn)).add(positionLocal.y.mul(cos(turn))));
  m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(center, 1)).add(vec4(corner.mul(size), 0, 0)));
  const up = vec3(0, 1, 0);
  const lit = varying(lampLight(center, up).mul(0.2).add(sirenLight(center, vec3(0, 0, 1)).mul(0.22)).add(vec3(0.09, 0.095, 0.105)));
  const alpha = varying(smoothstep(0, 0.12, life).mul(pow(life.oneMinus(), 1.6)).mul(power).mul(0.34));
  m.colorNode = vec4(lit, texture(puff, uv()).r.mul(alpha));
  const mesh = new Mesh(cards(count, seedNumber) as BufferGeometry, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}

/** Headlight beam in wet air, pointing forwards from a police car. */
export function buildBeam(power: UniformNode<'float', number>) {
  const length = 13;
  const shape = new ConeGeometry(1.9, length, 28, 1, true).translate(0, -length / 2, 0).rotateX(Math.PI / 2 - 0.035);
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
  m.colorNode = Fn(() => {
    const toEye = normalize(cameraPosition.sub(positionWorld));
    const edge = pow(abs(dot(normalize(normalWorld), toEye)), 2.5);
    const near = pow(uv().y, 2.4);
    const drift = sin(positionWorld.z.mul(2.1).sub(live.shift.mul(1.2)).add(positionWorld.x.mul(3))).mul(0.12).add(0.88);
    const close = smoothstep(0.5, 5, positionWorld.sub(cameraPosition).length());
    return vec4(vec3(0.78, 0.88, 1).mul(edge.mul(near).mul(drift).mul(close).mul(power).mul(0.34)), 1);
  })();
  const mesh = new Mesh(shape, m);
  mesh.renderOrder = 4;
  return mesh;
}
void exp;
void float;
