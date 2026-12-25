import {
  AgXToneMapping, Matrix4, RenderPipeline, RenderTarget, Scene, SRGBColorSpace, Vector2, Vector3, Vector4, type Node, type PerspectiveCamera,
  type WebGPURenderer,
} from 'three/webgpu';
import {
  Fn, If, abs, clamp, cos, dot, exp, float, getViewPosition, hash, interleavedGradientNoise, length, max, mix, normalize, pass, pow, renderOutput, rtt, screenCoordinate, screenSize, sin, smoothstep,
  step, texture, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { live, mist } from './light';

export type LensOptions = { samples: number; blurSteps: number; depth: boolean; mist: number; shafts: number };

/** How a scene is filmed and developed. */
export type Film = {
  exposure: number;
  /** White balance, as the camera would choose it. */
  balance: [number, number, number];
  color: number;
  /** Strength of the S-curve. */
  contrast: number;
  /** Tint of the dark and of the bright parts. */
  shadows: [number, number, number];
  lights: [number, number, number];
  bloom: number;
  corners: number;
  /** Metres in front of and behind the car that stay sharp, and the size of the blur beyond. */
  sharp: number;
  bokeh: number;
  /** Brightness of the light shafts round the sun. */
  shafts: number;
  night?: boolean;
};

/** Everything between the 3D scene and the screen: motion blur, focus, glow, film colour and grain. One for all scenes. */
export function buildLens(renderer: WebGPURenderer, camera: PerspectiveCamera, options: LensOptions) {
  const unproject = uniform(new Matrix4());
  const toWorld = uniform(new Matrix4());
  const toScreen = uniform(new Matrix4());
  /** Metres the ground moves while the shutter is open. */
  const smear = uniform(0);
  const focus = uniform(9);
  /** The cars travel with the camera, so they stay sharp. Same footprints as their shadows. */
  const still = [0, 1, 2, 3].map(() => uniform(new Vector4(0, 1e4, 0, 0)));
  const night = uniform(0);
  const balance = uniform(new Vector3(1, 1, 1));
  const colorful = uniform(1);
  const contrast = uniform(0);
  const shadows = uniform(new Vector3(1, 1, 1));
  const lights = uniform(new Vector3(1, 1, 1));
  const corners = uniform(0.5);
  const sharp = uniform(22);
  const bokeh = uniform(0.9);
  /** Position of the sun in the picture, and how strongly light streams from there. */
  const sunAt = uniform(new Vector3(0.5, 0.5, 0));
  /** Fog that closes in while one scene takes over from another. */
  const veil = uniform(0);
  const veilColor = uniform(new Vector3());

  const view = pass(new Scene(), camera, { samples: options.samples });
  const picture = view.getTextureNode();
  let color: ReturnType<typeof vec4> = picture as unknown as ReturnType<typeof vec4>;

  const depth = view.getTextureNode('depth');
  const eye = uniform(new Vector3());
  // Glowing air changes slowly across the picture, so a small copy is enough.
  const air = rtt(
    Fn(() => {
      const at = uv();
      const out = vec3(0).toVar();
      If(night.greaterThan(0.5), () => {
        const p = toWorld.mul(vec4(getViewPosition(at, depth.sample(at).r, unproject), 1)).xyz.toVar();
        const away = p.sub(eye).toVar();
        out.assign(mist(eye, normalize(away), length(away), interleavedGradientNoise(screenCoordinate), options.mist));
      }).ElseIf(sunAt.z.greaterThan(0.001), () => {
        // Walk towards the sun and count how much open sky lies on the way.
        const step_ = sunAt.xy.sub(at).div(options.shafts).mul(0.92).toVar();
        const start = interleavedGradientNoise(screenCoordinate);
        for (let i = 0; i < options.shafts; i++) {
          const q = at.add(step_.mul(float(i).add(start))).toVar();
          const inside = step(0, q.x).mul(step(q.x, 1)).mul(step(0, q.y)).mul(step(q.y, 1));
          const open = step(0.99999, depth.sample(q).r);
          out.addAssign(picture.sample(q).rgb.min(7).mul(open).mul(inside).mul(Math.pow(0.965, i * (24 / options.shafts))));
        }
        const far = length(sunAt.xy.sub(at).mul(vec2(screenSize.x.div(screenSize.y), 1)));
        out.mulAssign(sunAt.z.div(options.shafts).mul(exp(far.mul(-1.6))));
      });
      return vec4(out, 1);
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
  if (options.depth) color = dof(color, view.getViewZNode(), focus, sharp, bokeh) as unknown as typeof color;

  // Four taps in a small turning square hide the grain of the few steps.
  const mistAt = Fn(() => {
    const turn = interleavedGradientNoise(screenCoordinate).mul(6.283);
    const a = vec2(cos(turn), sin(turn)).mul(3.2).div(screenSize).toVar();
    const b = vec2(a.y.negate(), a.x);
    const tap = (o: Node<'vec2'>) => air.sample(uv().add(o)).rgb;
    return tap(a).add(tap(a.negate())).add(tap(b)).add(tap(b.negate())).mul(0.25);
  })();
  // Kept under its own name: the function runs after `color` has moved on.
  const filmed = color;
  const veiled = Fn(() => {
    const at = uv();
    const far = length(getViewPosition(at, depth.sample(at).r, unproject));
    const thick = far.mul(veil).mul(0.11);
    return mix(filmed.rgb.add(mistAt), veilColor, exp(thick.mul(thick).negate()).oneMinus());
  })();
  color = vec4(veiled, 1);
  const glow = bloom(color, 0.34, 0.7, 1.3);
  const balanced = vec4(color.rgb.add(glow.rgb).mul(balance), 1);
  const shown = renderOutput(balanced, AgXToneMapping, SRGBColorSpace);
  // Bright edges stay jagged when they are smoothed before the film curve, so smooth them once more after it.
  const smooth = options.blurSteps > 0 ? (fxaa(shown) as unknown as typeof shown) : shown;
  const developed = Fn(() => {
    const c = smooth.rgb.toVar();
    const l = dot(c, vec3(0.2126, 0.7152, 0.0722)).toVar();
    c.assign(clamp(mix(vec3(l), c, colorful), 0, 1));
    c.assign(mix(c, c.mul(c).mul(c.mul(-2).add(3)), contrast));
    c.mulAssign(mix(shadows, lights, smoothstep(0.05, 0.6, l)));
    const at = uv().sub(0.5);
    c.mulAssign(smoothstep(0.32, 0.98, length(at.mul(vec2(1, 0.92)))).mul(corners).oneMinus());
    const grain = hash(screenCoordinate.x.add(screenCoordinate.y.mul(1973)).add(live.time.mul(24).floor().mul(7919)).toUint()).sub(0.5);
    c.addAssign(grain.mul(0.035).mul(pow(l.oneMinus(), 2).add(0.12)));
    return vec4(c, 1);
  })();

  // Pictures are developed into a target of their own and then shown, so that the last picture of one scene can melt into
  // the first ones of the next. It also keeps every shader the same for good: a second way to the screen would prepare
  // all of them again, right when a new scene starts.
  const pipeline = new RenderPipeline(renderer);
  pipeline.outputColorTransform = false;
  pipeline.outputNode = developed;
  const target = () => new RenderTarget(1, 1, { depthBuffer: false });
  let fresh = target();
  let held = target();
  const hold = uniform(0);
  const freshly = texture(fresh.texture, uv());
  const heldly = texture(held.texture, uv());
  const screen = new RenderPipeline(renderer);
  screen.outputColorTransform = false;
  screen.outputNode = vec4(mix(freshly.rgb, heldly.rgb, hold), 1);

  const size = new Vector2();
  const at = new Vector3();
  let exposure = 1;
  let shafts = 0;
  const prepare = () => {
    renderer.toneMappingExposure = exposure;
    eye.value.copy(camera.position);
    unproject.value.copy(camera.projectionMatrixInverse);
    toWorld.value.copy(camera.matrixWorld);
    toScreen.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  };
  return {
    smear,
    focus,
    sharp,
    still,
    veil,
    veilColor,
    /** Share of the previous scene still showing. */
    hold,
    view,
    /** Points the lens at a scene and sets it up the way that scene is filmed. */
    show(scene: Scene, film: Film) {
      view.scene = scene;
      exposure = film.exposure;
      shafts = film.shafts;
      night.value = film.night ? 1 : 0;
      balance.value.set(...film.balance);
      colorful.value = film.color;
      contrast.value = film.contrast;
      shadows.value.set(...film.shadows);
      lights.value.set(...film.lights);
      corners.value = film.corners;
      sharp.value = film.sharp;
      bokeh.value = film.bokeh;
      glow.strength.value = film.bloom;
    },
    /** Says where the sun is, as a direction, so that light can stream from it; `share` of what the scene asks for. */
    sun(direction?: Vector3, share = 1) {
      if (!direction || !shafts) return void (sunAt.value.z = 0);
      at.copy(camera.position).addScaledVector(direction, 500).project(camera);
      const seen = at.z < 1 ? Math.max(0, 1 - Math.max(0, Math.max(Math.abs(at.x), Math.abs(at.y)) - 1) / 0.6) : 0;
      sunAt.value.set(at.x * 0.5 + 0.5, 0.5 - at.y * 0.5, shafts * share * seen);
    },
    /** Keeps the last picture, to melt it into the next scene. */
    keep() {
      [fresh, held] = [held, fresh];
      freshly.value = fresh.texture;
      heldly.value = held.texture;
      hold.value = 1;
    },
    /** Takes a picture; `secretly` leaves the old one on the screen. */
    draw(secretly = false) {
      prepare();
      renderer.getDrawingBufferSize(size);
      const canvas = renderer.getRenderTarget();
      if (fresh.width !== size.x || fresh.height !== size.y) fresh.setSize(size.x, size.y);
      renderer.setRenderTarget(fresh);
      pipeline.render();
      renderer.setRenderTarget(canvas);
      if (!secretly) screen.render();
    },
    dispose() {
      view.dispose();
      glow.dispose();
      air.dispose();
      fresh.dispose();
      held.dispose();
      pipeline.dispose();
      screen.dispose();
    },
  };
}
export type Lens = ReturnType<typeof buildLens>;
