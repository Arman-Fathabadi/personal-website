import { DoubleSide, Mesh, MeshBasicNodeMaterial, PlaneGeometry, Vector2, Vector3, type Node, type Texture } from 'three/webgpu';
import { Fn, clamp, dot, float, length, mix, normalize, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';

/**
 * The cut-out photo as a figure that stands in the scene. The photo keeps its own light on the face; what the scene adds is
 * the light of a sun behind it, which creeps round the outline. `form` comes from art/portrait.py.
 */
export function buildFigure(photo: Texture, form: Texture, sun: Node<'vec3'>) {
  /** Colour and strength of the light on the front. */
  const front = uniform(new Vector3(1, 1, 1));
  /** Strength of the light from behind, and where on the photo the sun stands behind it, with its radius. */
  const behind = uniform(1);
  const sunAt = uniform(new Vector2(0.5, 0.6));
  const sunSize = uniform(0.3);
  /** Out of focus: which smaller copy of the photo is shown. */
  const blur = uniform(0);
  /** Share of the photo that fades out towards its lower edge, and how much there is to see of all of it. */
  const fade = uniform(0);
  const seen = uniform(1);

  const m = new MeshBasicNodeMaterial({ transparent: true, side: DoubleSide, alphaTest: 0.02 });
  m.colorNode = Fn(() => {
    // Pictures repeat in the film; without this the jacket would show again above the head.
    const at = clamp(uv(), 0.004, 0.996).toVar();
    const own = texture(photo, at).level(blur).toVar();
    const shape = texture(form, at).toVar();
    const way = sunAt.sub(at).toVar();
    const slope = shape.rg.mul(2).sub(1);
    // Edges that lean towards the sun catch it, and so does everything close to the disc.
    const leans = dot(normalize(slope.add(vec2(1e-4))), normalize(way.add(vec2(1e-4)))).mul(0.5).add(0.5);
    const close = smoothstep(sunSize.mul(2.1), sunSize.mul(0.5), length(way));
    const edge = shape.b.pow(3);
    const luma = dot(own.rgb, vec3(0.2126, 0.7152, 0.0722));
    const rim = edge.mul(mix(leans, float(1), 0.35)).mul(close.mul(0.85).add(0.15)).mul(behind);
    const lit = own.rgb.max(0.002).mul(front);
    return vec4(lit.add(sun.mul(rim).mul(clamp(luma.mul(1.6).add(0.1), 0, 1))), own.a.mul(smoothstep(float(-0.001), fade.add(0.001), uv().y)).mul(seen));
  })();
  const mesh = new Mesh(new PlaneGeometry(1, 1), m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  // Too close to the ground's mirrors to show up in them.
  mesh.layers.set(1);
  return { mesh, front, behind, sunAt, sunSize, blur, fade, seen };
}
