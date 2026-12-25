import {
  DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, type Node,
} from 'three/webgpu';
import { float, normalize, texture, vec2, vec3 } from 'three/tsl';

/** Scanned surfaces in the order of the sheet, with the metres one picture covers. */
export const SKINS = [
  ['red brick', 3], ['brown brick', 1.5], ['dark brick', 1.9], ['grey brick', 2], ['concrete', 2.71], ['plaster', 2.4], ['paving', 1.8],
] as const;
export const PAVING = 6;

export type Skins = { colors: DataArrayTexture; normals?: DataArrayTexture; dispose(): void };

/** Loads a sheet with colours on the left and slopes on the right, and cuts it into layers, which repeat without seams. */
export async function loadSkins(url: string, withNormals: boolean, rows: number = SKINS.length): Promise<Skins> {
  const blob = await (await fetch(url)).blob();
  const picture = await createImageBitmap(blob);
  const size = picture.height / rows;
  const cut = (x: number, colors: string) => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = picture.height;
    const pen = canvas.getContext('2d', { willReadFrequently: true })!;
    pen.drawImage(picture, -x, 0);
    const t = new DataArrayTexture(new Uint8Array(pen.getImageData(0, 0, size, picture.height).data.buffer), size, size, rows);
    t.colorSpace = colors;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  };
  const colors = cut(0, SRGBColorSpace);
  const normals = withNormals ? cut(size, NoColorSpace) : undefined;
  picture.close();
  return {
    colors,
    normals,
    dispose() {
      colors.dispose();
      normals?.dispose();
    },
  };
}

/** Colour of a surface at a spot measured in metres. `skin` holds the layer and the metres one picture covers. */
export const skinColor = (skins: Skins, at: Node<'vec2'>, skin: Node<'vec2'>) =>
  texture(skins.colors, vec2(at.x, at.y.negate()).div(skin.y)).depth(skin.x.add(0.5).toInt()).rgb;

/** The normal `n` roughened by the surface; `t` points along the wall. */
export const skinNormal = (skins: Skins, at: Node<'vec2'>, skin: Node<'vec2'>, n: Node<'vec3'>, t: Node<'vec3'>, strength: Node<'float'> = float(1)) => {
  if (!skins.normals) return n;
  const tilt = texture(skins.normals, vec2(at.x, at.y.negate()).div(skin.y)).depth(skin.x.add(0.5).toInt()).rg.mul(2).sub(1).mul(strength);
  return normalize(n.add(t.mul(tilt.x)).add(vec3(0, tilt.y, 0)));
};
