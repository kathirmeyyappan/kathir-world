// What's lit up at the YAML Mines' mouth: their name over the middle arch, in letters stood out of its
// board, and a line of light along the stone of each arch.
import { Color3, MeshBuilder, StandardMaterial, type VertexData } from '@babylonjs/core';
import { ARCHES, MINES_BOARD, MINES_STONE, MINES_YAW, atMines } from '@world/shared';
import type { Engine } from '../Engine';
import { softDisc } from '../Poof';
import { Facets, OF } from './facets';
import { lettered } from './letters';

const PIXEL = 0.3; // metres
const PROUD = 0.18; // metres the letters stand out of the board
const [TUBE, IN] = [0.16, 0.42]; // metres through a line of light, and from the arch's edge to its middle

// The name's light in the fog: metres it spreads past the board and stands before it, how many times
// further off than anything else it's seen, and how much of what's behind it it covers at most.
const HAZE = { spread: 11, before: 2, carries: 3.5, most: 0.36 };
const HAZE_COLOUR = new Color3(0.3, 0.95, 0.26);

export function lights(): VertexData {
  const facets = new Facets();
  const back = (axis: number, way: number) => axis === 2 && way > 0;
  const { u, y, v } = MINES_BOARD;
  for (const { right, up } of lettered('YAML MINES')) {
    const across = [u + right[0] * PIXEL, u + right[1] * PIXEL] as const;
    facets.box({ u: across, y: [y + up[0] * PIXEL, y + up[1] * PIXEL], v: [v - PROUD, v] }, OF.light, 1, back);
  }
  const [jamb, , lintel] = MINES_STONE;
  for (const { from, to, high } of ARCHES) {
    const [low, over] = [IN - TUBE / 2, IN + TUBE / 2];
    for (const at of [
      [from - over, from - low],
      [to + low, to + over],
    ] as const)
      facets.box({ u: at, y: [0, high], v: [jamb.v[0] - 0.1, jamb.v[0]] }, OF.light, 1, back);
    facets.box(
      { u: [from - over, to + over], y: [high + low, high + over], v: [lintel.v[0] - 0.1, lintel.v[0]] },
      OF.light,
      1,
      back,
    );
  }
  return facets.data();
}

// Hangs what's seen of the name from too far off to read it: a dim haze where it is, coming up as the
// fog takes the letters.
export function hangHaze(engine: Engine): void {
  const { scene } = engine;
  const { u, y, v, w, h } = MINES_BOARD;
  const size = { width: w + 2 * HAZE.spread, height: h + 2 * HAZE.spread };
  const mesh = MeshBuilder.CreatePlane('mines-haze', size, scene);
  const { x, z } = atMines(u, v - HAZE.before);
  mesh.position.set(x, y, z);
  mesh.rotation.y = MINES_YAW;
  mesh.isPickable = false;
  mesh.applyFog = false;
  mesh.freezeWorldMatrix();
  engine.keepFromGlow(mesh);
  const material = new StandardMaterial('mines-haze', scene);
  material.disableLighting = true;
  material.disableDepthWrite = true;
  material.diffuseColor = material.specularColor = Color3.Black();
  material.emissiveColor = HAZE_COLOUR;
  material.opacityTexture = softDisc(engine);
  mesh.material = material;
  scene.onBeforeRenderObservable.add(() => {
    const clear = engine.clearTo(mesh);
    mesh.visibility = HAZE.most * (1 - clear) ** 2 * clear ** (1 / HAZE.carries ** 2);
  });
}
