import {
  AgXToneMapping, Matrix4, RenderPipeline, SRGBColorSpace, Vector3, Vector4, type Node, type PerspectiveCamera, type Scene, type WebGPURenderer,
} from 'three/webgpu';
import {
  Fn, abs, clamp, cos, dot, float, getViewPosition, hash, interleavedGradientNoise, length, max, mix, normalize, pass, pow, renderOutput, rtt, screenCoordinate, screenSize, sin, smoothstep,
  step, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { live, mist } from './light';

export type LensOptions = { samples: number; blurSteps: number; depth: boolean; mist: number };

/** Everything between the 3D scene and the screen: motion blur, focus, glow, film colour and grain. */
export function buildLens(renderer: WebGPURenderer, scene: Scene, camera: PerspectiveCamera, options: LensOptions) {
  const unproject = uniform(new Matrix4());
  const toWorld = uniform(new Matrix4());
  const toScreen = uniform(new Matrix4());
  /** Metres the street moves while the shutter is open. */
  const smear = uniform(0);
  const focus = uniform(9);
  /** The cars travel with the camera, so they stay sharp. Same footprints as their shadows. */
  const still = [0, 1, 2, 3].map(() => uniform(new Vector4(0, 1e4, 0, 0)));

  const view = pass(scene, camera, { samples: options.samples });
  const picture = view.getTextureNode();
  let color: ReturnType<typeof vec4> = picture as unknown as ReturnType<typeof vec4>;

  const depth = view.getTextureNode('depth');
  const eye = uniform(new Vector3());
  // Glowing air changes slowly across the picture, so a small copy is enough.
  const air = rtt(
    Fn(() => {
      const at = uv();
      const p = toWorld.mul(vec4(getViewPosition(at, depth.sample(at).r, unproject), 1)).xyz.toVar();
      const away = p.sub(eye).toVar();
      return vec4(mist(eye, normalize(away), length(away), interleavedGradientNoise(screenCoordinate), options.mist), 1);
    })(),
    null,
    null,
    { resolutionScale: 0.4 },
  );
  if (options.blurSteps > 0) {
    color = Fn(() => {
      const at = uv();
      const p = toWorld.mul(vec4(getViewPosition(at, depth.sample(at).r, unproject), 1)).xyz.toVar();
      const before = toScreen.mul(vec4(p, 1)).toVar();
      const after = toScreen.mul(vec4(p.add(vec3(0, 0, smear)), 1)).toVar();
      const move = after.xy.div(after.w).sub(before.xy.div(before.w)).mul(vec2(0.5, -0.5)).toVar();
      const long = length(move);
      move.mulAssign(clamp(float(0.035).div(max(long, 0.0001)), 0, 1).mul(step(0.05, after.w)));
      for (const c of still) {
        const q = abs(p.xz.sub(c.xy)).sub(c.zw);
        move.mulAssign(max(step(0.12, max(q.x, q.y)), step(1.9, p.y)));
      }
      const shift = interleavedGradientNoise(screenCoordinate).sub(0.5);
      const sum = vec3(0).toVar();
      for (let i = 0; i < options.blurSteps; i++) {
        const k = float(i).add(shift).add(0.5).div(options.blurSteps).sub(0.5);
        sum.addAssign(picture.sample(at.add(move.mul(k))).rgb.min(24));
      }
      return vec4(sum.div(options.blurSteps), 1);
    })();
  }
  if (options.depth) color = dof(color, view.getViewZNode(), focus, 22, 0.9) as unknown as typeof color;

  // Four taps in a small turning square hide the grain of the few steps.
  const mistAt = Fn(() => {
    const turn = interleavedGradientNoise(screenCoordinate).mul(6.283);
    const a = vec2(cos(turn), sin(turn)).mul(3.2).div(screenSize).toVar();
    const b = vec2(a.y.negate(), a.x);
    const tap = (o: Node<'vec2'>) => air.sample(uv().add(o)).rgb;
    return tap(a).add(tap(a.negate())).add(tap(b)).add(tap(b.negate())).mul(0.25);
  })();
  color = vec4(color.rgb.add(mistAt), 1);
  const glow = bloom(color, 0.34, 0.7, 1.3);
  // White balance between the warm lamps and the blue night, as a camera would choose it.
  const balanced = vec4(color.rgb.add(glow.rgb).mul(vec3(0.93, 0.985, 1.1)), 1);
  const shown = renderOutput(balanced, AgXToneMapping, SRGBColorSpace);
  // Bright edges stay jagged when they are smoothed before the film curve, so smooth them once more after it.
  const developed = options.blurSteps > 0 ? (fxaa(shown) as unknown as typeof shown) : shown;
  const pipeline = new RenderPipeline(renderer);
  pipeline.outputColorTransform = false;
  pipeline.outputNode = Fn(() => {
    const c = developed.rgb.toVar();
    const l = dot(c, vec3(0.2126, 0.7152, 0.0722)).toVar();
    // Film look: a firm S-curve, cool shadows and warm lights.
    c.assign(mix(vec3(l), c, 1.28));
    c.assign(clamp(c, 0, 1));
    c.assign(mix(c, c.mul(c).mul(c.mul(-2).add(3)), 0.7));
    c.mulAssign(mix(vec3(0.92, 0.985, 1.1), vec3(1.035, 1, 0.955), smoothstep(0.05, 0.6, l)));
    const at = uv().sub(0.5);
    c.mulAssign(smoothstep(0.32, 0.98, length(at.mul(vec2(1, 0.92)))).mul(0.5).oneMinus());
    const grain = hash(screenCoordinate.x.add(screenCoordinate.y.mul(1973)).add(live.time.mul(24).floor().mul(7919)).toUint()).sub(0.5);
    c.addAssign(grain.mul(0.035).mul(pow(l.oneMinus(), 2)));
    return vec4(c, 1);
  })();

  return {
    smear,
    focus,
    still,
    draw() {
      eye.value.copy(camera.position);
      unproject.value.copy(camera.projectionMatrixInverse);
      toWorld.value.copy(camera.matrixWorld);
      toScreen.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      pipeline.render();
    },
    dispose() {
      view.dispose();
      glow.dispose();
      air.dispose();
      pipeline.dispose();
    },
  };
}
