import { LatheGeometry, Matrix4, Quaternion, Vector2, Vector3, type Node, type Texture } from 'three/webgpu';
import {
  abs, atan, clamp, cross, dFdx, dFdy, dot, float, fract, fwidth, length, max, mix, modelWorldMatrix, normalLocal, normalize, positionGeometry, positionWorld, sign, smoothstep, step, texture, varying,
  vec2, vec3, vec4,
} from 'three/tsl';
import { outdoors, type Air } from './day';

type F = Node<'float'>;
type V3 = Node<'vec3'>;

/** Where the coin floats in front of the camera while the calendar hands over to the desert, and its radius then. */
export const COIN_AWAY = 4.5;
export const COIN_SIZE = 1;

/** Turns a coin so that its face looks in this direction, with the top of the design up, or `turn` radians off. */
export function faceTowards(direction: Vector3, turn: number) {
  const face = direction.clone().normalize();
  const down = new Vector3().addScaledVector(face, face.y).sub(new Vector3(0, 1, 0)).normalize().applyAxisAngle(face, turn);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3().crossVectors(face, down), face, down));
}

export type CoinSpec = {
  radius: number;
  thick: number;
  sides: number;
  /** Stains on the metal, 0 to 1. */
  smudge: F;
  open: F;
  /** What the coin is before it turns to gold: colour of its face and of its edge, and how much of the gold has come through. */
  before?: { face: (at: Node<'vec2'>) => V3; edge: V3; gold: F };
  /** What the coin turns into when it leaves: the light of the sun, and how much of it already shines. */
  after?: { light: V3; shines: F };
};

/** A gold coin of Budget Wizer. It lies flat; its axis is y. */
export function buildCoin(air: Air, maps: { face: Texture; asphalt: Texture }, { radius: r, thick, sides, smudge, open, before, after }: CoinSpec) {
  const h = thick / 2;
  // Everything about the edge is measured for a coin of radius 3.7.
  const s = r / 3.7;
  const profile = [
    [0, -h + 0.06 * s], [r * 0.9, -h + 0.06 * s], [r * 0.925, -h], [r * 0.975, -h], [r, -h + 0.07 * s], [r, h - 0.07 * s], [r * 0.975, h], [r * 0.925, h], [r * 0.9, h - 0.06 * s], [0, h - 0.06 * s],
  ];
  const shape = new LatheGeometry(profile.map(([x, y]) => new Vector2(x, y)), sides).toNonIndexed();
  shape.computeVertexNormals();
  const local = varying(positionGeometry, 'vCoin');
  const p = positionWorld;
  const round = normalize(modelWorldMatrix.mul(vec4(normalLocal, 0)).xyz).toVar();
  // Which way the coin's own axes point, worked out from how its picture lies on the screen.
  const uv = vec2(local.x, local.z).div(r * 2).add(0.5);
  const dp1 = dFdx(p);
  const dp2 = dFdy(p);
  const d1 = dFdx(uv);
  const d2 = dFdy(uv);
  const a = cross(dp2, round);
  const b = cross(round, dp1);
  const tx = a.mul(d1.x).add(b.mul(d2.x));
  const ty = a.mul(d1.y).add(b.mul(d2.y));
  const scale = max(dot(tx, tx), dot(ty, ty)).max(1e-12).inverseSqrt();
  const lying = step(h - 0.075 * s, abs(local.y)).mul(smoothstep(r * 0.985, r * 0.97, length(local.xz))).toVar();
  // The relief ends where the rim of the model begins.
  const print = texture(maps.face, vec2(local.x, local.z.mul(sign(local.y).negate())).div(r * 2.0).add(0.5)).toVar();
  const slope = print.rg.mul(2).sub(1).mul(vec2(1, sign(local.y).negate())).mul(1.7).mul(lying);
  const turn = atan(local.z, local.x).mul(150 / Math.PI / 2);
  const fine = smoothstep(0.7, 0.25, fwidth(turn));
  const reed = fract(turn).sub(0.5);
  const edge = lying.oneMinus().mul(step(abs(local.y), h - 0.1 * s)).toVar();
  const around = normalize(cross(vec3(0, 1, 0), round).add(1e-5));
  const scratch = texture(maps.asphalt, vec2(local.x.add(local.y.mul(3)), local.z).div(1.7 * s)).rgb;
  const through = before?.gold ?? float(1);
  const metal = after ? after.shines.oneMinus() : float(1);
  const bent = normalize(
    round.add(
      tx.mul(scale).mul(slope.x.add(scratch.r.sub(0.5).mul(0.05))).add(ty.mul(scale).mul(slope.y.add(scratch.g.sub(0.5).mul(0.05))))
        .add(around.mul(reed.mul(2.2).mul(edge).mul(fine))).mul(through).mul(metal),
    ),
  );
  const groove = edge.mul(mix(0.6, smoothstep(0.05, 0.4, abs(reed)).oneMinus().mul(0.75), fine));
  const recess = lying.mul(smoothstep(0.75, 0.25, print.b)).mul(0.28);
  // Where two coins touch it is dark.
  const gap = smoothstep(h - 0.09 * s, h + 0.02 * s, abs(local.y)).mul(lying.oneMinus()).mul(0.55);
  // Gold keeps its own colour even under a deep blue sky.
  const warm: Air = {
    ...air,
    gleam: (q, n, rough) => {
      const c = air.gleam(q, n, rough);
      return mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))), 0.62);
    },
  };
  const gold = mix(vec3(1, 0.66, 0.22), vec3(0.72, 0.39, 0.1), clamp(recess.add(smudge.mul(0.35)), 0, 1));
  const goldRough = clamp(float(0.24).add(scratch.b.mul(0.14)).add(smudge.mul(0.16)), 0.1, 0.8);
  const seen = groove.oneMinus().mul(gap.oneMinus()).mul(recess.oneMinus()).mul(open);
  const material = outdoors(warm, {
    color: before ? mix(mix(before.edge, before.face(uv), lying), gold, through) : gold,
    rough: before ? mix(float(0.3), goldRough, through) : goldRough,
    metal: through,
    normal: bent,
    open: (before ? mix(open, seen, through) : seen).mul(metal),
    extra: after?.light.mul(after.shines),
  });
  return { shape, material };
}
