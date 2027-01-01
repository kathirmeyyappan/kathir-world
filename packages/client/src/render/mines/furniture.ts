// What stands on the floor of the YAML Mines' main hall as it's drawn (the shared package's
// content/yamlMinesFurniture.ts says where each is), and the crystals grown in it: boxes and prisms
// in the rock's own mesh and shader (look.ts), lit as the rock is.
import type { VertexData } from '@babylonjs/core';
import {
  COUCH,
  CUSHIONS,
  HALL,
  LAMP,
  MINES_CARPET,
  MINES_CRYSTALS,
  MINES_FURNITURE,
  TELEVISION,
  crystalsOf,
  type Crystal,
  type FrameBox,
  type Furnishing,
  type Furniture,
} from '@world/shared';
import { TELEVISED, onAtlas } from './art';
import { Facets, OF, type Spot, type Triple } from './facets';

// A box of a piece, in its frame, which may be turned: `tilt` radians back over its back bottom edge,
// or `lean` to its right over the middle of its foot. One that's `stuffed` has its edges rounded by that
// many metres and its faces bulging, all but its `flat` ones, which are against something and not drawn.
interface Part extends FrameBox {
  of: number;
  tilt?: number;
  lean?: number;
  stuffed?: number;
  flat?: readonly Face[];
  screen?: Screen;
}
type Face = 'back' | 'front' | 'left' | 'right' | 'bottom' | 'top';
const FACES: readonly (readonly [Face, Face])[] = [
  ['back', 'front'],
  ['left', 'right'],
  ['bottom', 'top'],
];
// What a part shows, let into its front: what each pixel of it goes by, at shares of the way across it
// and down it as it's looked at, `seed` telling one of its kind of piece from another.
interface Screen {
  of: number;
  right: FrameBox['right'];
  up: FrameBox['up'];
  shows: (across: number, down: number, seed: number) => Triple;
}

// The same to the right and the left.
const pair = (part: Part): Part[] => [part, { ...part, right: [-part.right[1], -part.right[0]] }];
const row = (many: number, at: (k: number) => Part): Part[] => Array.from({ length: many }, (_, k) => at(k));

const half = COUCH.long / 2;
const [BACK, FRONT] = COUCH.out;
const [CHAISE] = CUSHIONS;
const inside = ([from, to]: FrameBox['right'], by: number) => [from + by, to - by] as const;
const SLATS = 5;
const TV_RIM = 0.13;
const televised: Screen = {
  of: OF.picture,
  right: [-TELEVISION.across / 2 + TV_RIM, TELEVISION.across / 2 - TV_RIM],
  up: [TELEVISION.from + TV_RIM, TELEVISION.to - TV_RIM],
  shows: (across, down) => [...onAtlas(TELEVISED, across, down), 0],
};
const PARTS: Record<Furnishing, Part[]> = {
  couch: [
    { of: OF.cloth, out: [BACK + 0.06, FRONT - 0.08], right: [-half + 0.05, half - 0.05], up: [0.1, 0.3] },
    { of: OF.cloth, out: [FRONT - 0.08, CHAISE.front - 0.08], right: inside(CHAISE.right, 0.05), up: [0.1, 0.3] },
    ...pair({ of: OF.wood, out: [FRONT - 0.24, FRONT - 0.12], right: [half - 0.24, half - 0.12], up: [0, 0.1] }),
    ...inside(CHAISE.right, 0.18).map((at): Part => {
      const out = [CHAISE.front - 0.24, CHAISE.front - 0.12] as const;
      return { of: OF.wood, out, right: [at - 0.06, at + 0.06], up: [0, 0.1] };
    }),
    { of: OF.cloth, out: [BACK, BACK + 0.26], right: [-half + 0.05, half - 0.05], up: [0.1, 0.96] },
    ...pair({
      ...{ of: OF.cloth, out: [BACK, FRONT - 0.03], right: [half - COUCH.arm + 0.02, half], up: [0.1, 0.74] },
      ...{ stuffed: 0.1, flat: ['bottom'] },
    }),
    ...CUSHIONS.flatMap((cushion): Part[] => {
      const right = inside(cushion.right, 0.005);
      return [
        {
          ...{ of: OF.cloth, out: [BACK + 0.26, cushion.front], right, up: [0.3, COUCH.seat - 0.04] },
          ...{ stuffed: 0.08, flat: ['bottom', 'back'] },
        },
        {
          ...{ of: OF.cloth, out: [BACK + 0.3, COUCH.back + 0.22], right, up: [0.52, 1.1], tilt: 0.16 },
          ...{ stuffed: 0.1, flat: ['bottom'] },
        },
      ];
    }),
  ],
  'lawn-chair': [
    // Its back a fan of slats, the middle one tallest.
    ...row(SLATS, (k) => {
      const at = (k - (SLATS - 1) / 2) * 0.155;
      const top = 1.18 - 1.4 * at * at;
      return { of: OF.slats, out: [-0.3, -0.265], right: [at - 0.066, at + 0.066], up: [0.24, top], tilt: 0.36 };
    }),
    ...row(5, (k) => {
      const at = -0.24 + 0.135 * k;
      return { of: OF.slats, out: [at, at + 0.115], right: [-0.36, 0.36], up: [0.25 + 0.03 * k, 0.28 + 0.03 * k] };
    }),
    ...pair({ of: OF.slats, out: [-0.52, 0.46], right: [0.35, 0.49], up: [0.58, 0.615] }),
    ...pair({ of: OF.slats, out: [0.3, 0.4], right: [0.37, 0.42], up: [0, 0.58] }),
    ...pair({ of: OF.slats, out: [-0.46, -0.37], right: [0.37, 0.42], up: [0, 0.58] }),
    ...pair({ of: OF.slats, out: [-0.44, 0.36], right: [0.32, 0.36], up: [0.14, 0.25] }),
  ],
  television: [
    { of: OF.wood, out: [-0.35, 0.35], right: [-2.3, 2.3], up: [0.08, 0.6] },
    ...pair({ of: OF.metal, out: [-0.25, 0.25], right: [1.9, 2.05], up: [0, 0.08] }),
    { of: OF.metal, out: [-0.1, 0.1], right: [-0.5, 0.5], up: [0.6, TELEVISION.from] },
    {
      ...{ of: OF.wood, out: [-0.22, 0.12], up: [TELEVISION.from, TELEVISION.to], screen: televised },
      right: [-TELEVISION.across / 2, TELEVISION.across / 2],
    },
    { of: OF.metal, out: [-0.35, -0.22], right: [-1.7, 1.7], up: [1.5, 3.6] },
    ...[-0.5, 0.5].map((lean): Part => {
      const right = [0.12 * Math.sign(lean) - 0.015, 0.12 * Math.sign(lean) + 0.015] as const;
      return { of: OF.metal, out: [-0.07, -0.04], right, up: [TELEVISION.to, TELEVISION.to + 1.3], lean };
    }),
    { of: OF.shell, out: [-0.15, 0.04], right: [-0.24, 0.24], up: [TELEVISION.to, TELEVISION.to + 0.1] },
  ],
  table: [
    { of: OF.wood, out: [-0.45, 0.45], right: [-0.8, 0.8], up: [0.36, 0.42] },
    ...pair({ of: OF.wood, out: [-0.4, -0.32], right: [0.67, 0.75], up: [0, 0.36] }),
    ...pair({ of: OF.wood, out: [0.32, 0.4], right: [0.67, 0.75], up: [0, 0.36] }),
    // A laptop, its screen to the couch, and a mug.
    { of: OF.grey, out: [-0.14, 0.2], right: [-0.24, 0.24], up: [0.42, 0.44] },
    { of: OF.metal, out: [-0.1, 0.06], right: [-0.21, 0.21], up: [0.44, 0.444] },
    {
      ...{ of: OF.grey, out: [-0.15, -0.135], right: [-0.24, 0.24], up: [0.435, 0.76], tilt: 0.22 },
      screen: { of: OF.code, right: [-0.22, 0.22], up: [0.46, 0.74], shows: (across, down) => [across, down, 0.5] },
    },
    { of: OF.shell, out: [-0.05, 0.03], right: [0.46, 0.54], up: [0.42, 0.52] },
  ],
  lamp: [
    { of: OF.metal, out: [-0.16, 0.16], right: [-0.16, 0.16], up: [0, 0.04] },
    { of: OF.metal, out: [-0.02, 0.02], right: [-0.02, 0.02], up: [0.04, LAMP.from] },
    { of: OF.lantern, out: [-0.18, 0.18], right: [-0.18, 0.18], up: [LAMP.from, LAMP.to] },
  ],
  desk: [
    { of: OF.wood, out: [-0.45, 0.4], right: [-1.1, 1.1], up: [0.72, 0.78] },
    ...pair({ of: OF.metal, out: [-0.4, 0.34], right: [1, 1.06], up: [0, 0.72] }),
    // A wide screen on its stand, an old deep one beside it, and what they're of.
    {
      ...{ of: OF.metal, out: [-0.2, -0.14], right: [-0.32, 0.74], up: [0.94, 1.54] },
      screen: { of: OF.code, right: [-0.29, 0.71], up: [0.97, 1.51], shows: (...at) => at },
    },
    { of: OF.metal, out: [-0.26, -0.02], right: [0.09, 0.33], up: [0.78, 0.8] },
    { of: OF.metal, out: [-0.24, -0.2], right: [0.17, 0.25], up: [0.8, 1.2] },
    {
      ...{ of: OF.shell, out: [-0.36, 0.02], right: [-0.96, -0.46], up: [0.84, 1.28] },
      screen: {
        ...{ of: OF.code, right: [-0.91, -0.51], up: [0.91, 1.23] },
        shows: (across, down, seed) => [across, down, seed + 40],
      },
    },
    { of: OF.shell, out: [-0.28, -0.04], right: [-0.86, -0.56], up: [0.78, 0.84] },
    { of: OF.keys, out: [0.1, 0.28], right: [-0.02, 0.5], up: [0.78, 0.805] },
    { of: OF.shell, out: [-0.3, 0.2], right: [0.68, 0.92], up: [0, 0.55] },
  ],
  rack: [
    {
      ...{ of: OF.metal, out: [-0.45, 0.45], right: [-0.4, 0.4], up: [0, 2.2] },
      screen: { of: OF.leds, right: [-0.35, 0.35], up: [0.12, 2.08], shows: (...at) => at },
    },
  ],
};

// A pillow leant on the couch's back: how far along it, and the radians it's turned, leant back and
// tipped to a side.
interface Pillow {
  right: number;
  turn: number;
  tilt: number;
  roll: number;
}
// Metres from its middle to its sides and to its front, and the share of the first its sides draw in
// by between its corners.
const PILLOW = { half: 0.34, plump: 0.25, pinch: 0.13 } as const;
const PILLOWS: Pillow[] = [
  { right: half - 0.8, turn: 0.32, tilt: 0.3, roll: 0.05 },
  { right: -half + 0.79, turn: -0.26, tilt: 0.36, roll: -0.09 },
];

type Local = readonly [out: number, right: number, up: number];
const turned = ({ out, right, up, tilt = 0, lean = 0 }: Part, [o, r, y]: Local): Local => {
  const [po, py] = [o - out[0], y - up[0]];
  const pr = r - (right[0] + right[1]) / 2;
  if (lean !== 0)
    return [o, r - pr + pr * Math.cos(lean) + py * Math.sin(lean), up[0] + py * Math.cos(lean) - pr * Math.sin(lean)];
  return [out[0] + po * Math.cos(tilt) - py * Math.sin(tilt), r, up[0] + py * Math.cos(tilt) + po * Math.sin(tilt)];
};
// A spot of a piece's frame, and a way in it, on the plan.
const spotOf =
  ({ u, v, faces: [du, dv], size }: Furniture) =>
  ([o, r, y]: Local): Spot => [u + size * (du * o + dv * r), HALL.floor + size * y, v + size * (dv * o - du * r)];
const wayOf =
  ({ faces: [du, dv] }: Furniture) =>
  ([o, r, y]: Local): Spot => [du * o + dv * r, y, dv * o - du * r];

const SQUARE = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
] as const;
// Metres over the floor by which all the light there is gets to something stood on it.
const SHADED = 0.6;
const openAt = ([, y]: Spot): number => 0.55 + 0.45 * Math.min(1, (y - HALL.floor) / SHADED);

// A corner of a piece of something round: the way it faces there, how much of all light gets to it
// and where it is on what's drawn on it.
interface Corner {
  at: Spot;
  faces: Spot;
  open: number;
  drawn?: readonly [number, number];
}
function addRound(facets: Facets, of: number, corners: readonly Corner[]): void {
  const cornerOf = (at: Spot) => corners.find((corner) => corner.at === at) ?? corners[0];
  facets.add({
    ...{ corners: corners.map(({ at }) => at), out: corners[0].faces, of },
    facing: (at) => cornerOf(at).faces,
    open: (at) => cornerOf(at).open,
    drawn: (at) => cornerOf(at).drawn ?? [0, 0],
  });
}

const BULGE = 0.07; // of the shorter way across a stuffed face, how far its middle stands out
const SPREAD = 0.45; // how far the way it faces at its corners leans out from the way it does there

function drawStuffed(facets: Facets, piece: Furniture, part: Part, round: number): void {
  const [spot, way] = [spotOf(piece), wayOf(piece)];
  const spans = [part.out, part.right, part.up];
  const still = { ...part, out: [0, 0], right: [0, 0], up: [0, 0] } as const;
  const drawn = (axis: number, side: number) => !part.flat?.includes(FACES[axis][side]);
  // The corner of its face on `axis` that's toward these sides, in from each edge that's rounded.
  const cornerOf = (axis: number, sides: readonly number[]): Corner => {
    const along = (k: number) =>
      spans[k][sides[k]] - (k !== axis && drawn(k, sides[k]) ? round * (2 * sides[k] - 1) : 0);
    const toward = (k: number) => ((2 * sides[k] - 1) * (k === axis ? 1 : SPREAD)) / Math.hypot(1, SPREAD, SPREAD);
    const at = spot(turned(part, [along(0), along(1), along(2)]));
    return { at, faces: way(turned(still, [toward(0), toward(1), toward(2)])), open: 0.72 * openAt(at) };
  };
  const toSides = (sides: Record<number, number>) => [sides[0], sides[1], sides[2]];
  for (const axis of [0, 1, 2]) {
    const [b, c] = [(axis + 1) % 3, (axis + 2) % 3];
    for (const side of [0, 1]) {
      if (!drawn(axis, side)) continue;
      const rim = SQUARE.map(([p, q]) => cornerOf(axis, toSides({ [axis]: side, [b]: p, [c]: q })));
      const middle = spans.map(([from, to]) => (from + to) / 2);
      const across = Math.min(spans[b][1] - spans[b][0], spans[c][1] - spans[c][0]);
      middle[axis] = spans[axis][side] + (2 * side - 1) * BULGE * across;
      const out = [0, 1, 2].map((k) => (k === axis ? 2 * side - 1 : 0));
      const at = spot(turned(part, [middle[0], middle[1], middle[2]]));
      const top = { at, faces: way(turned(still, [out[0], out[1], out[2]])), open: openAt(at) };
      rim.forEach((corner, k) => addRound(facets, part.of, [corner, rim[(k + 1) % 4], top]));
    }
    // The edges along this axis, each between the two faces that meet there.
    for (const [p, q] of SQUARE) {
      if (!drawn(b, p) || !drawn(c, q)) continue;
      const [from, to] = [0, 1].map((end) => toSides({ [axis]: end, [b]: p, [c]: q }));
      addRound(facets, part.of, [cornerOf(b, from), cornerOf(b, to), cornerOf(c, to), cornerOf(c, from)]);
    }
  }
  for (const end of [0, 1])
    for (const [p, q] of SQUARE)
      if (drawn(0, end) && drawn(1, p) && drawn(2, q))
        addRound(
          ...([facets, part.of] as const),
          [0, 1, 2].map((axis) => cornerOf(axis, [end, p, q])),
        );
}

function drawPart(facets: Facets, piece: Furniture, part: Part, seed: number): void {
  if (part.stuffed) return drawStuffed(facets, piece, part, part.stuffed);
  const [spot, way] = [spotOf(piece), wayOf(piece)];
  const spans = [part.out, part.right, part.up];
  const still = { ...part, out: [0, 0], right: [0, 0], up: [0, 0] } as const;
  for (const axis of [0, 1, 2] as const)
    for (const side of [0, 1] as const) {
      if (axis === 2 && side === 0 && part.up[0] === 0) continue;
      if (axis === 0 && side === 1 && part.screen) {
        drawFront(facets, piece, part, part.screen, seed);
        continue;
      }
      const [b, c] = [(axis + 1) % 3, (axis + 2) % 3];
      const corners = SQUARE.map(([p, q]) => {
        const at: [number, number, number] = [0, 0, 0];
        [at[axis], at[b], at[c]] = [spans[axis][side], spans[b][p], spans[c][q]];
        return spot(turned(part, at));
      });
      const out: [number, number, number] = [0, 0, 0];
      out[axis] = 2 * side - 1;
      facets.add({ corners, out: way(turned(still, out)), of: part.of, open: openAt });
    }
}

// The front of a part with a screen in it: the screen, and the part's own face round it alone, since
// one behind it, however little, would come through it from afar.
function drawFront(facets: Facets, piece: Furniture, part: Part, screen: Screen, seed: number): void {
  const spot = spotOf(piece);
  const cornersOf = ({ right, up }: Pick<FrameBox, 'right' | 'up'>) =>
    SQUARE.map(([p, q]) => spot(turned(part, [part.out[1], right[p], up[q]])));
  const out = wayOf(piece)(turned({ ...part, out: [0, 0], right: [0, 0], up: [0, 0] }, [1, 0, 0]));
  const [rim, inner] = [cornersOf(part), cornersOf(screen)];
  rim.forEach((corner, k) => {
    const next = (k + 1) % rim.length;
    facets.add({ corners: [corner, rim[next], inner[next], inner[k]], out, of: part.of, open: openAt });
  });
  const shown = new Map(SQUARE.map(([p, q], k) => [inner[k], screen.shows(1 - p, 1 - q, seed)] as const));
  facets.add({ corners: inner, out, of: screen.of, lamps: (at) => shown.get(at) ?? [0, 0, 0] });
}

const spun = (x: number, y: number, by: number): [number, number] => [
  x * Math.cos(by) - y * Math.sin(by),
  y * Math.cos(by) + x * Math.sin(by),
];
const ACROSS = 4; // cells across a pillow

// Two plump faces, the front with the logo on it, meeting in a seam round the edge.
function drawPillow(facets: Facets, piece: Furniture, { right, turn, tilt, roll }: Pillow): void {
  const [spot, way] = [spotOf(piece), wayOf(piece)];
  const leant = ([o, r, y]: Local): Local => {
    const [r1, y1] = spun(r, y, -roll);
    const [o2, y2] = spun(o, y1, tilt);
    const [o3, r3] = spun(o2, r1, -turn);
    return [o3, r3, y2];
  };
  const slope = PILLOW.plump / PILLOW.half;
  for (const side of [1, -1]) {
    // A corner of its cells, `a` and `b` a quarter turn either way from its middle to its seam.
    const cornerAt = (a: number, b: number): Corner => {
      const r = PILLOW.half * Math.sin(a) * (1 - PILLOW.pinch * Math.cos(b) ** 2);
      const y = PILLOW.half * Math.sin(b) * (1 - PILLOW.pinch * Math.cos(a) ** 2);
      const thick = Math.cos(a) * Math.cos(b);
      const [o1, r1, y1] = leant([side * PILLOW.plump * thick, r, y]);
      const at = spot([COUCH.back + 0.39 + o1, right + r1, COUCH.seat + 0.3 + y1]);
      // Never quite edge on, so the seam is a crease.
      const [p, q] = [0.85 * a, 0.85 * b];
      const [fo, fr, fy] = [
        side * Math.cos(p) * Math.cos(q),
        slope * Math.sin(p) * Math.cos(q) ** 2,
        slope * Math.sin(q) * Math.cos(p) ** 2,
      ];
      const long = Math.hypot(fo, fr, fy);
      const faces = way(leant([fo / long, fr / long, fy / long]));
      return { at, faces, open: openAt(at) * (0.45 + 0.55 * thick), drawn: [-r, -y] };
    };
    const turnAt = (n: number) => Math.PI * (n / ACROSS - 0.5);
    for (let i = 0; i < ACROSS; i++)
      for (let j = 0; j < ACROSS; j++) {
        const cell = SQUARE.map(([p, q]) => cornerAt(turnAt(i + p), turnAt(j + q)));
        addRound(facets, side > 0 ? OF.pillow : OF.shell, cell);
      }
  }
}

// All of it, as part of a loader's job (Loader.ts) that yields between pieces.
export function* furnish(facets: Facets): Generator<void, void> {
  facets.box(MINES_CARPET, OF.carpet, 0, (axis, way) => axis === 1 && way < 0);
  for (const [k, piece] of MINES_FURNITURE.entries()) {
    yield;
    for (const part of PARTS[piece.what]) drawPart(facets, piece, part, k);
    if (piece.what === 'couch') for (const pillow of PILLOWS) drawPillow(facets, piece, pillow);
  }
}

const SIDES = 6;
const SHOULDER = 0.76; // of the way along a crystal that it starts to its point

export function* crystals(): Generator<void, VertexData> {
  const facets = new Facets();
  for (const cluster of MINES_CRYSTALS) {
    yield;
    for (const [k, crystal] of crystalsOf(cluster).entries()) grow(facets, crystal, k);
  }
  return facets.data();
}

// A crystal: a prism, a little wider at the shoulder than at its foot, cut to a point.
function grow(facets: Facets, { u, v, y, long, radius, way }: Crystal, k: number): void {
  // Two ways square to it and to each other.
  const flat = Math.hypot(way[0], way[2]) || 1;
  const p: Spot = way[0] === 0 && way[2] === 0 ? [1, 0, 0] : [way[2] / flat, 0, -way[0] / flat];
  const q: Spot = [way[1] * p[2] - way[2] * p[1], way[2] * p[0] - way[0] * p[2], way[0] * p[1] - way[1] * p[0]];
  const at = (share: number, wide: number, turn: number): Spot => {
    const [a, b] = [radius * wide * Math.cos(turn), radius * wide * Math.sin(turn)];
    return [
      u + way[0] * share * long + a * p[0] + b * q[0],
      y + way[1] * share * long + a * p[1] + b * q[1],
      v + way[2] * share * long + a * p[2] + b * q[2],
    ];
  };
  const tip = at(1, 0, 0);
  for (let side = 0; side < SIDES; side++) {
    const [from, to] = [side, side + 1].map((n) => (2 * Math.PI * n) / SIDES + k);
    const middle = (from + to) / 2;
    const out = [0, 1, 2].map((n) => Math.cos(middle) * p[n] + Math.sin(middle) * q[n]);
    const point = [0, 1, 2].map((n) => 0.8 * out[n] + 0.6 * way[n]);
    const [low0, low1, high0, high1] = [at(0, 0.8, from), at(0, 0.8, to), at(SHOULDER, 1, from), at(SHOULDER, 1, to)];
    const glow = (share: number, edge: number): Triple => [share, edge, 0];
    const along = new Map<Spot, Triple>([
      [low0, glow(0, 0)],
      [low1, glow(0, 1)],
      [high1, glow(SHOULDER, 1)],
      [high0, glow(SHOULDER, 0)],
      [tip, glow(1, 0.5)],
    ]);
    const lamps = (spot: Spot): Triple => along.get(spot) ?? [0, 0, 0];
    for (const [corners, n] of [
      [[low0, low1, high1, high0], out],
      [[high0, high1, tip], point],
    ] as const)
      facets.add({ corners, out: [n[0], n[1], n[2]], of: OF.crystal, lamps });
  }
}
