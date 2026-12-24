import { Color, Group, InstancedMesh, MathUtils, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, Euler } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { random } from './city';
import { buildLetter } from './letters';

/** What each day holds, from the ground up: how many hours, and which subject. */
const DAYS: [hours: number, subject: number][][] = [
  [[2, 0], [1, 4], [2, 1], [1, 2]],
  [[1, 1], [3, 2], [1, 4], [2, 3], [1, 0]],
  [[2, 3], [2, 0], [1, 4], [1, 1]],
  [[1, 4], [2, 2], [2, 1], [1, 0], [2, 3]],
  [[3, 0], [1, 3], [1, 4]],
  [[1, 2], [2, 1]],
  [[2, 4]],
];
const SUBJECTS = ['#ff6243', '#ffb765', '#0e4a63', '#35b3a6', '#fff8ec'];
const COLUMN = 5.6;
const HOUR = 2.15;
const GAP = 0.16;
const PLINTH = 2.5;

const { clamp, lerp, smoothstep } = MathUtils;

/** A week of tasks as a wall of blocks facing the road. Monday is on the visitor's left. */
export function buildWeek() {
  const group = new Group();
  const rnd = random(19);
  const material = new MeshStandardMaterial({ roughness: 0.5 });

  type Block = { hours: number; slot: number; home: Vector3; start: Vector3; spin: Euler; wait: number };
  const blocks: Block[] = [];
  const colors: Record<number, Color[]> = { 1: [], 2: [], 3: [] };
  DAYS.forEach((day, d) => {
    let y = PLINTH + GAP;
    day.forEach(([hours, subject], row) => {
      const h = hours * HOUR;
      blocks.push({
        hours,
        slot: colors[hours].length,
        home: new Vector3((d - 3) * COLUMN, y + h / 2, 0),
        start: new Vector3((rnd() - 0.5) * 62, 12 + rnd() * 26, (rnd() - 0.62) * 26),
        spin: new Euler((rnd() - 0.5) * 5, (rnd() - 0.5) * 5, (rnd() - 0.5) * 5),
        // Lower rows land first, and no two days finish together.
        wait: clamp(row * 0.13 + rnd() * 0.12, 0, 0.6),
      });
      colors[hours].push(new Color(SUBJECTS[subject]));
      y += h + GAP;
    });
  });
  const meshes: Record<number, InstancedMesh> = {};
  for (const hours of [1, 2, 3]) {
    const mesh = new InstancedMesh(new RoundedBoxGeometry(COLUMN - 0.5, hours * HOUR, 3.4, 3, 0.28), material, colors[hours].length);
    colors[hours].forEach((c, i) => mesh.setColorAt(i, c));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    meshes[hours] = mesh;
    group.add(mesh);
  }

  // Initials of the days on a low wall that the blocks stand on.
  const wall = new Mesh(new RoundedBoxGeometry(COLUMN * 7 + 0.6, PLINTH, 4, 3, 0.2), new MeshStandardMaterial({ color: '#0b2f42', roughness: 0.6 }));
  wall.position.y = PLINTH / 2;
  wall.castShadow = wall.receiveShadow = true;
  group.add(wall);
  const ink = new MeshStandardMaterial({ color: '#fffaf0', roughness: 0.5 });
  [...'MTWTFSS'].forEach((letter, d) => {
    const mesh = buildLetter(letter, 1.35, 0.3, ink);
    mesh.position.x += (d - 3) * COLUMN;
    mesh.position.y = 0.58;
    mesh.position.z = 2.05;
    group.add(mesh);
  });

  const m = new Matrix4();
  const q = new Quaternion();
  const whole = new Quaternion();
  const p = new Vector3();
  const one = new Vector3(1, 1, 1);
  /** `sorted` runs from 0, everything in the air, to 1, the finished week. */
  const place = (sorted: number, time: number) => {
    for (const b of blocks) {
      const f = clamp((sorted - b.wait) / 0.4, 0, 1);
      const aside = smoothstep(f, 0, 0.8);
      const drift = (1 - aside) * Math.sin(time * 0.6 + b.wait * 40);
      p.set(
        lerp(b.start.x, b.home.x, aside),
        // Falls faster and faster, like anything that is dropped.
        lerp(b.start.y, b.home.y, f * f) + drift * 0.8,
        lerp(b.start.z, b.home.z, aside),
      );
      q.setFromEuler(b.spin).slerp(whole, smoothstep(f, 0, 0.85));
      meshes[b.hours].setMatrixAt(b.slot, m.compose(p, q, one));
    }
    for (const hours of [1, 2, 3]) meshes[hours].instanceMatrix.needsUpdate = true;
  };
  return { group, place };
}
