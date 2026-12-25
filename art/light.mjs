/**
 * Shrinks the silver car for phones. The panels and windows mirror the sky, and a small change in
 * their curve shows as a dent, so they only lose triangles where the curve stays the same.
 *
 *     npx -p @gltf-transform/cli node light.mjs ../public/film/coupe.glb ../public/film/coupe-small.glb
 */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const [from, to] = process.argv.slice(2);
// The packages come with the command line tool that npx puts on the path.
const tool = createRequire(process.env.PATH.split(':')[0] + '/x.js');
const load = (name) => import(pathToFileURL(tool.resolve('../' + name)).href);
const { NodeIO } = await load('@gltf-transform/core');
const { ALL_EXTENSIONS } = await load('@gltf-transform/extensions');
const { compactPrimitive, dequantize, meshopt, prune, simplifyPrimitive, weldPrimitive } = await load('@gltf-transform/functions');
const { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } = await load('meshoptimizer');
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);

const SHINY = /^Body(Hood|Roof|RearPanels|Panels|Pillars|Doors?|Rearwindow|Windshield|WindowsRearSides).*(\.001)$/;
const PLAIN = /Interior|Handle|Gasket|Wipers|Under|Topgrill/;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const car = await io.read(from);
await car.transform(dequantize());
for (const mesh of car.getRoot().listMeshes()) {
  const shiny = SHINY.test(mesh.getName()) && !PLAIN.test(mesh.getName());
  for (const part of mesh.listPrimitives()) {
    if (shiny) {
      const corners = new Uint32Array(part.getIndices().getArray());
      const places = new Float32Array(part.getAttribute('POSITION').getArray());
      const normals = new Float32Array(part.getAttribute('NORMAL').getArray());
      const count = Math.floor((corners.length * 0.3) / 3) * 3;
      const [kept] = MeshoptSimplifier.simplifyWithAttributes(corners, places, 3, normals, 3, [1, 1, 1], null, count, 0.01, ['LockBorder']);
      part.getIndices().setArray(kept);
      compactPrimitive(part);
    } else {
      weldPrimitive(part);
      simplifyPrimitive(part, { simplifier: MeshoptSimplifier, ratio: 0.2, error: 0.003 });
    }
  }
}
await car.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
await io.write(to, car);
