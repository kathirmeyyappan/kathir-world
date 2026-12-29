// What stands on the floor of the YAML Mines' main hall (content/yamlMines.ts): a lounge in one
// corner of a carpet, a couch across from two lawn chairs with a television at the end between them,
// and computers along the walls. This is where each is and its bulk, which is all the sim knows of it;
// the client draws it (client render/mines/furniture.ts).
import type { Structure } from '../sim/structures';
import { HALL, MINES_INSIDE, planBlock, type PlanBox, type Span } from './yamlMines';

export type Furnishing = 'couch' | 'lawn-chair' | 'television' | 'table' | 'lamp' | 'desk' | 'rack';
export interface Furniture {
  what: Furnishing;
  u: number;
  v: number;
  faces: readonly [du: 0 | 1 | -1, dv: 0 | 1 | -1];
}

// A box in a piece's own frame: metres out the way it faces, to its right as it does, and up.
export interface FrameBox {
  out: Span;
  right: Span;
  up: Span;
}
export const COUCH = { long: 6.4, seat: 0.48 } as const;
export const TELEVISION = { across: 5.8, from: 0.95, to: 4.2 } as const;
export const LAMP = { from: 1.6, to: 2 } as const; // its shade
const BULK: Record<Furnishing, FrameBox[]> = {
  couch: [
    { out: [-0.2, 0.56], right: [-COUCH.long / 2, COUCH.long / 2], up: [0, COUCH.seat] },
    { out: [-0.58, -0.2], right: [-COUCH.long / 2, COUCH.long / 2], up: [0, 1] },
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

export const MINES_CARPET = { u: [56.5, 83], v: [22.6, 35.6], y: [HALL.floor, HALL.floor + 0.05] } as const;
const LOUNGE = 75.2; // the line down the middle of it, from the television
export const MINES_FURNITURE: Furniture[] = [
  { what: 'television', u: LOUNGE, v: 21, faces: [0, 1] },
  { what: 'couch', u: LOUNGE - 3.7, v: 26.6, faces: [1, 0] },
  // One at the couch's end, one behind the chairs and one at the carpet's open corner.
  ...[
    [LOUNGE - 3.9, 30.4],
    [81.8, 23.8],
    [57.7, 34.4],
  ].map(([u, v]): Furniture => ({ what: 'lamp', u, v, faces: [1, 0] })),
  { what: 'table', u: LOUNGE - 1.4, v: 26.6, faces: [-1, 0] },
  ...[25.2, 28].map((v): Furniture => ({ what: 'lawn-chair', u: LOUNGE + 3.4, v, faces: [-1, 0] })),
  ...[54.2, 57.6, 61, 64.4].map((u): Furniture => ({ what: 'desk', u, v: 20.4, faces: [0, 1] })),
  ...Array.from({ length: 11 }, (_, k): Furniture => ({ what: 'rack', u: 71.2 + 0.82 * k, v: 41.6, faces: [0, -1] })),
];

// A box of a piece's as it stands on the plan.
export function standing({ u, v, faces: [du, dv] }: Furniture, { out, right, up }: FrameBox): PlanBox {
  const span = (at: number, along: number, across: number): Span => {
    const ends = [0, 1].map((k) => at + along * out[along < 0 ? 1 - k : k] + across * right[across < 0 ? 1 - k : k]);
    return [ends[0], ends[1]];
  };
  return { u: span(u, du, dv), v: span(v, dv, -du), y: [HALL.floor + up[0], HALL.floor + up[1]] };
}

export const YAML_MINES_FURNITURE: Structure[] = MINES_FURNITURE.flatMap((piece) =>
  BULK[piece.what].map((box) => ({ ...planBlock(standing(piece, box)), hidden: true, interior: MINES_INSIDE })),
);
