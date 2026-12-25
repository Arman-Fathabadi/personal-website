import {
  HalfFloatType, LinearFilter, NodeMaterial, OrthographicCamera, QuadMesh, RenderTarget, type Scene, type WebGPURenderer,
} from 'three/webgpu';
import { texture, uv } from 'three/tsl';
import { fronts, live, LOOP, WALL_H } from './light';

/**
 * Photographs both sides of the street straight on, for the reflections. Expects the street laid out from 0 to LOOP.
 * Taking the pictures twice lets the first round light the second: windows mirror the other side, signs light walls.
 * Another scene may be on screen meanwhile, so it gets a turn after every picture.
 */
export async function photographFronts(renderer: WebGPURenderer, scene: Scene, width: number, rest: () => Promise<void>) {
  const height = width / 8;
  // The pictures light the scene they show, so they are taken on a spare sheet and copied over.
  const spare = new RenderTarget(width, height, { type: HalfFloatType, minFilter: LinearFilter, samples: 4 });
  const material = new NodeMaterial();
  material.fragmentNode = texture(spare.texture, uv());
  const copy = new QuadMesh(material);
  // From 8 m out, so that lamps and parked cars, which stand clear of the wall, stay out of the picture.
  const camera = new OrthographicCamera(-LOOP / 2, LOOP / 2, WALL_H, 0, 8, 60);
  camera.position.set(0, 0, LOOP / 2);
  const onSpare = <T>(work: () => T) => {
    const before = renderer.getRenderTarget();
    const mapping = renderer.toneMapping;
    renderer.toneMapping = 0;
    live.grain.value = width / LOOP;
    live.flat.value = 1;
    live.shift.value = 0;
    renderer.setRenderTarget(spare);
    const result = work();
    renderer.setRenderTarget(before);
    renderer.toneMapping = mapping;
    live.flat.value = 0;
    return result;
  };
  await onSpare(() => renderer.compileAsync(scene, camera));
  for (let round = 0; round < 2; round++) for (const [i, side] of [-1, 1].entries()) {
    await rest();
    camera.lookAt(side, 0, LOOP / 2);
    camera.updateMatrixWorld();
    onSpare(() => {
      renderer.render(scene, camera);
      if (fronts[i].width !== width) fronts[i].setSize(width, height);
      renderer.setRenderTarget(fronts[i]);
      copy.render(renderer);
    });
  }
  spare.dispose();
  material.dispose();
}
