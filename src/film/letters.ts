import { ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, Path, Shape, ShapeUtils, Vector2 } from 'three';
import { CAP_HEIGHT, glyphs } from './glyphs';

/** Reads the M, L, H, V, Q and Z commands that the glyph outlines use. */
function contours(d: string) {
  const paths: Path[] = [];
  let path = new Path();
  let x = 0;
  let y = 0;
  for (const [, cmd, rest] of d.matchAll(/([MLHVQZ])([^MLHVQZ]*)/g)) {
    const n = (rest.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (cmd === 'M') {
      path = new Path();
      paths.push(path);
      [x, y] = n;
      path.moveTo(x, y);
    } else if (cmd === 'H') path.lineTo((x = n[0]), y);
    else if (cmd === 'V') path.lineTo(x, (y = n[0]));
    else if (cmd === 'L') for (let i = 0; i < n.length; i += 2) path.lineTo((x = n[i]), (y = n[i + 1]));
    else if (cmd === 'Q') for (let i = 0; i < n.length; i += 4) path.quadraticCurveTo(n[i], n[i + 1], (x = n[i + 2]), (y = n[i + 3]));
  }
  return paths;
}

function glyphShapes(d: string) {
  const all = contours(d).map((p) => ({ p, pts: p.getPoints(10) }));
  const outer = ShapeUtils.isClockWise(all[0].pts);
  const solids = all.filter((c) => ShapeUtils.isClockWise(c.pts) === outer);
  const shapes = solids.map((c) => new Shape(c.pts));
  for (const hole of all.filter((c) => !solids.includes(c))) {
    const at = hole.pts[0];
    const owner = solids.findIndex((c) => contains(c.pts, at));
    shapes[Math.max(0, owner)].holes.push(new Path(hole.pts));
  }
  return shapes;
}

function contains(poly: Vector2[], p: Vector2) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/**
 * The name as standing letters. `rows` stacks from the ground up, each row scaled to the
 * same width. The gate letter of the first row is centred on x = 0 so the road runs through it.
 */
export function buildLetters(rows: string[], gate: number, height: number, depth: number, color: string) {
  const group = new Group();
  const face = new MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.05 });
  const base = [...rows[0]];
  const s0 = height / CAP_HEIGHT;
  const width = base.reduce((w, ch) => w + glyphs[ch].w, 0) * s0;
  const gateCentre = (base.slice(0, gate).reduce((w, ch) => w + glyphs[ch].w, 0) + glyphs[base[gate]].w / 2) * s0;
  const left = -gateCentre;
  let y = 0;
  rows.forEach((row) => {
    const units = [...row].reduce((w, ch) => w + glyphs[ch].w, 0);
    const s = width / units;
    let x = left;
    for (const ch of row) {
      const geometry = new ExtrudeGeometry(glyphShapes(glyphs[ch].d), {
        depth: depth / s,
        bevelEnabled: true,
        bevelSize: 7,
        bevelThickness: 7,
        bevelSegments: 2,
        curveSegments: 10,
      });
      geometry.translate(0, 0, -depth / s / 2);
      geometry.scale(s, s, s);
      const mesh = new Mesh(geometry, face);
      mesh.position.set(x, y, 0);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      x += glyphs[ch].w * s;
    }
    y += (CAP_HEIGHT + 70) * s;
  });
  return { group, material: face, left, width, height: y };
}

/** One standing letter for signs, centred on x = 0 with its foot at y = 0. */
export function buildLetter(letter: string, height: number, depth: number, material: MeshStandardMaterial) {
  const s = height / CAP_HEIGHT;
  const geometry = new ExtrudeGeometry(glyphShapes(glyphs[letter].d), { depth: depth / s, bevelEnabled: false, curveSegments: 8 });
  geometry.translate(-glyphs[letter].w / 2, 0, -depth / s / 2);
  geometry.scale(s, s, s);
  return new Mesh(geometry, material);
}
