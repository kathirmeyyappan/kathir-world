// What stands on the floor of the YAML Mines' main hall (content/yamlMines.ts): a lounge in the middle
// of a carpet, an L of a couch across from two lawn chairs with a television at the end between them,
// and computers along the walls. This is where each is and its bulk, which is all the sim knows of it;
// the client draws it (client render/mines/furniture.ts).
import { FROST_CELL } from '../sim/frost';
import type { Structure } from '../sim/structures';
import { HALL, MINES_GRID, MINES_INSIDE, planBlock, type PlanBox, type Span } from './yamlMines';

export type Furnishing = 'couch' | 'lawn-chair' | 'television' | 'table' | 'lamp' | 'desk' | 'rack';
export interface Furniture {
  what: Furnishing;
  u: number;
  v: number;
  faces: readonly [du: 0 | 1 | -1, dv: 0 | 1 | -1];
  size: number; // how many times its shape's
}

// A box in a piece's own frame: metres out the way it faces, to its right as it does, and up, at size 1.
export interface FrameBox {
  out: Span;
  right: Span;
  up: Span;
}
// Its back to its front, and where its back meets its seat.
export const COUCH = { long: 6.6, out: [-0.75, 0.75], back: -0.3, seat: 0.53, arm: 0.44 } as const;
// The cushions of its seat from its left: where along it each is, and how far out its front comes, the
// first its chaise.
export const CUSHIONS = [2.2, COUCH.out[1], COUCH.out[1], COUCH.out[1]].map((front, k, { length }) => {
  const wide = (COUCH.long - 2 * COUCH.arm) / length;
  const from = -COUCH.long / 2 + COUCH.arm + k * wide;
  return { front, right: [from, from + wide] as const };
});
const [CHAISE] = CUSHIONS;
export const TELEVISION = { across: 5.8, from: 0.95, to: 4.2 } as const;
export const LAMP = { from: 1.6, to: 2 } as const; // its shade
const BULK: Record<Furnishing, FrameBox[]> = {
  couch: [
    { out: [COUCH.back, COUCH.out[1]], right: [-COUCH.long / 2, COUCH.long / 2], up: [0, COUCH.seat] },
    { out: [COUCH.out[0], COUCH.back], right: [-COUCH.long / 2, COUCH.long / 2], up: [0, 1.08] },
    { out: [COUCH.out[1] - 0.02, CHAISE.front], right: CHAISE.right, up: [0, COUCH.seat] },
  ],
  'lawn-chair': [
    { out: [-0.3, 0.42], right: [-0.44, 0.44], up: [0, 0.38] },
    { out: [-0.62, -0.3], right: [-0.44, 0.44], up: [0, 1.1] },
  ],
  television: [{ out: [-0.35, 0.35], right: [-TELEVISION.across / 2, TELEVISION.across / 2], up: [0, TELEVISION.to] }],
  table: [{ out: [-0.45, 0.45], right: [-0.8, 0.8], up: [0, 0.42] }],
  lamp: [{ out: [-0.12, 0.12], right: [-0.12, 0.12], up: [0, LAMP.to] }],
  desk: [{ out: [-0.45, 0.4], right: [-1.1, 1.1], up: [0, 1.4] }],
  rack: [{ out: [-0.45, 0.45], right: [-0.4, 0.4], up: [0, 2.2] }],
};

// Its sides run between the rock's cells of ice (sim/frost.ts), so none on the rock beside it reaches under it.
const besideIce = (at: number, from: number): number => from + FROST_CELL * Math.round((at - from) / FROST_CELL);
export const MINES_CARPET: PlanBox = {
  u: [besideIce(56.5, MINES_GRID.u), besideIce(83, MINES_GRID.u)],
  v: [besideIce(22.6, MINES_GRID.v), besideIce(35.6, MINES_GRID.v)],
  y: [HALL.floor, HALL.floor + 0.05],
};
// The lounge, big for the hall it's in: where the middle of it is, and how many times life size.
const LOUNGE = { u: 69.75, v: 29.1, size: 1.5 } as const;
// A piece of it, so far from the middle toward the television and toward the lawn chairs, at size 1.
const lounge = (
  what: Furnishing,
  along: number,
  across: number,
  faces: Furniture['faces'],
  size: number = LOUNGE.size,
): Furniture => ({
  ...{ what, faces, size },
  u: LOUNGE.u + LOUNGE.size * along,
  v: LOUNGE.v + LOUNGE.size * across,
});
const TELEVISION_THERE = lounge('television', 5.4, 0, [-1, 0]);
export const MINES_FURNITURE: Furniture[] = [
  TELEVISION_THERE,
  lounge('couch', -1, -3, [0, 1]),
  lounge('table', -0.4, -0.7, [0, -1]),
  lounge('lawn-chair', -1.8, 3, [0, -1], 1.7),
  lounge('lawn-chair', 1, 3, [0, -1], 1.7),
  lounge('lamp', -4.8, -3.2, [1, 0]),
  lounge('lamp', 2, 3.4, [1, 0]),
  lounge('lamp', -7.8, 3.5, [1, 0]),
  ...[54.2, 57.6, 61, 64.4].map((u): Furniture => ({ what: 'desk', u, v: 20.4, faces: [0, 1], size: 1 })),
  ...Array.from({ length: 11 }, (_, k): Furniture => {
    return { what: 'rack', u: 71.2 + 0.82 * k, v: 41.6, faces: [0, -1], size: 1 };
  }),
];

// A box of a piece's as it stands on the plan.
export function standing({ u, v, faces: [du, dv], size }: Furniture, { out, right, up }: FrameBox): PlanBox {
  const span = (at: number, along: number, across: number): Span => {
    const ends = [0, 1].map((k) => {
      return at + size * (along * out[along < 0 ? 1 - k : k] + across * right[across < 0 ? 1 - k : k]);
    });
    return [ends[0], ends[1]];
  };
  return { u: span(u, du, dv), v: span(v, dv, -du), y: [HALL.floor + size * up[0], HALL.floor + size * up[1]] };
}

// All of a piece that there is to bump into.
export const bulkOf = (piece: Furniture): PlanBox[] => BULK[piece.what].map((box) => standing(piece, box));

// The television's front, a sliver ahead of its bulk for a look to land on, and the line typed out
// over it while one does.
const { across, from, to } = TELEVISION;
export const MINES_TELEVISION = {
  front: planBlock(standing(TELEVISION_THERE, { out: [0.35, 0.37], right: [-across / 2, across / 2], up: [from, to] })),
  line: "This is the high level diagram for Sticky Sessions. This is what Kathir World's infra runs on.",
} as const;

export const YAML_MINES_FURNITURE: Structure[] = [MINES_CARPET, ...MINES_FURNITURE.flatMap(bulkOf)].map((box) => {
  return { ...planBlock(box), hidden: true, interior: MINES_INSIDE };
});
