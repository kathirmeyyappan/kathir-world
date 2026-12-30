// What's lit up at the YAML Mines' mouth: their name over the middle arch, in letters stood out of its
// board, and a line of light along the stone of each arch.
import type { VertexData } from '@babylonjs/core';
import { ARCHES, MINES_BOARD, MINES_STONE } from '@world/shared';
import { Facets, OF } from './facets';
import { lettered } from './letters';

const PIXEL = 0.3; // metres
const PROUD = 0.18; // metres the letters stand out of the board
const [TUBE, IN] = [0.16, 0.42]; // metres through a line of light, and from the arch's edge to its middle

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
