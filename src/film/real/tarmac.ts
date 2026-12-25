import type { Node, Texture } from 'three/webgpu';
import { abs, float, fract, fwidth, length, max, mix, positionWorld, smoothstep, step, texture, vec2, vec3 } from 'three/tsl';
import { bump } from './light';

type F = Node<'float'>;
export type RoadMaps = { street: Texture; asphalt: Texture; tone: Texture };

/** Half the width of the country road, metres. */
export const ROAD = 5;

/** Fine grain without the slow waves in the scan, which would show as stripes in low light. */
export const grain = (map: Texture, uv: Node<'vec2'>) => bump(map, uv).sub(texture(map, uv).level(float(6)).rg.mul(2).sub(1));

/** A dry two-lane road: `x` across, `s` along, both in metres. */
export function tarmac(maps: RoadMaps, x: F, s: F) {
  const at = vec2(x, s);
  const turned = vec2(x.mul(0.8).add(s.mul(0.6)), s.mul(0.8).sub(x.mul(0.6)));
  const broad = texture(maps.street, at.div(67)).toVar();
  const near = texture(maps.street, turned.div(19)).toVar();
  const side = abs(x);
  const track = smoothstep(0.55, 0.1, abs(abs(side.sub(2.5)).sub(0.85)));
  const stones = texture(maps.tone, at.div(2.2)).r;
  const crack = near.b.mul(broad.g.mul(0.6).add(0.4));
  const bare = vec3(0.072, 0.07, 0.07).mul(stones.mul(1.4).add(0.35)).mul(broad.g.mul(0.6).add(0.7)).mul(track.mul(-0.2).add(1)).mul(crack.mul(0.6).oneMinus());
  const worn = smoothstep(0.2, 0.5, texture(maps.asphalt, at.div(4.8)).b.mul(0.5).add(near.g.mul(0.75)));
  // Lines get soft edges as wide as a pixel, or they would crawl in the distance.
  const pixel = fwidth(side).max(0.002);
  const line = (off: F, half: number) => smoothstep(float(half).add(pixel), float(half).sub(pixel).max(0), off).mul(float(half * 2).div(pixel).min(1));
  const dash = line(side, 0.075).mul(step(fract(s.div(9)), 0.4));
  const edge = line(abs(side.sub(ROAD - 0.5)), 0.065);
  const color = mix(bare, vec3(0.6, 0.58, 0.54), max(dash, edge).mul(worn).mul(0.75));
  const tilt = grain(maps.asphalt, at.div(0.9)).mul(smoothstep(22, 6, length(positionWorld))).add(grain(maps.asphalt, turned.div(3.7)).mul(0.5));
  return { color, tilt, broad, near, side };
}
