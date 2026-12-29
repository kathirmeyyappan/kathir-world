// What's lit up at the YAML Mines' mouth: their name over the middle arch, in letters stood out of its
// board a pixel at a time, and a line of light along the stone of each arch.
import type { VertexData } from '@babylonjs/core';
import { ARCHES, MINES_BOARD, MINES_STONE } from '@world/shared';
import { Facets, OF } from './facets';

const PIXEL = 0.3; // metres
const PROUD = 0.18; // metres the letters stand out of the board
// Each letter from its top row down.
const LETTERS: Record<string, string[]> = {
  Y: ['X...X', 'X...X', '.X.X.', '..X..', '..X..', '..X..', '..X..'],
  A: ['.XXX.', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'],
  M: ['X...X', 'XX.XX', 'X.X.X', 'X.X.X', 'X...X', 'X...X', 'X...X'],
  L: ['X....', 'X....', 'X....', 'X....', 'X....', 'X....', 'XXXXX'],
  I: ['XXX', '.X.', '.X.', '.X.', '.X.', '.X.', 'XXX'],
  N: ['X...X', 'XX..X', 'XX..X', 'X.X.X', 'X..XX', 'X..XX', 'X...X'],
  E: ['XXXXX', 'X....', 'X....', 'XXXX.', 'X....', 'X....', 'XXXXX'],
  S: ['.XXXX', 'X....', 'X....', '.XXX.', '....X', '....X', 'XXXX.'],
};
const SPACE = Array.from({ length: 7 }, () => '..');
const ROWS = Array.from({ length: 7 }, (_, row) =>
  [...'YAML MINES'].map((letter) => (LETTERS[letter] ?? SPACE)[row]).join('.'),
);
const [TUBE, IN] = [0.16, 0.42]; // metres through a line of light, and from the arch's edge to its middle

export function lights(): VertexData {
  const facets = new Facets();
  const back = (axis: number, way: number) => axis === 2 && way > 0;
  const { u, y, v } = MINES_BOARD;
  const left = u - (ROWS[0].length * PIXEL) / 2;
  const top = y + (ROWS.length * PIXEL) / 2;
  ROWS.forEach((row, k) => {
    for (const run of row.matchAll(/X+/g)) {
      const from = left + run.index * PIXEL;
      const across = [from, from + run[0].length * PIXEL] as const;
      facets.box({ u: across, y: [top - (k + 1) * PIXEL, top - k * PIXEL], v: [v - PROUD, v] }, OF.light, 1, back);
    }
  });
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
