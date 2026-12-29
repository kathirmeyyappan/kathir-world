// The guide's floor plans, of the places with rooms enough to get lost in, in its diagram style
// (diagram.ts): each floor from above, its front at the bottom, and the whole of it cut open, seen
// from the front. The YAML Mines' are drawn from the plan the mines are built on
// (content/yamlMines.ts), and SpongeBob's house's from its profile, with its rooms' walls measured
// off the model's boxes (content/pineappleInterior.ts).
import {
  ARCHES,
  HILL_FOOT,
  MINES_CARPET,
  MINES_CELL,
  MINES_FURNITURE,
  MINES_GRID,
  MINES_ROCK,
  MINES_ROOMS,
  MINES_WALK,
  PINEAPPLE_PROFILE,
  type MinesRoom,
} from '@world/shared';
import { Diagram, fmt, type Floor, type Pt } from './diagram';

// A line through some points, closed into a shape or not.
const through = (points: readonly Pt[], closed = false): string =>
  points.map(([x, y], k) => `${k === 0 ? 'M' : 'L'} ${fmt(x)} ${fmt(y)}`).join(' ') + (closed ? ' Z' : '');
const box = ([x0, y0]: Pt, [x1, y1]: Pt): string =>
  through([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], true); // prettier-ignore

// --- The YAML Mines --------------------------------------------------------------------------

type Spot = readonly [u: number, v: number, ...unknown[]];

// A spot of the mines' plan from above, the mouth at the bottom.
const ABOVE = 5.1;
const above = ([u, v]: Spot): Pt => [320 + (u - 51.2) * ABOVE, 314 - v * ABOVE];
const across = ({ line, half }: Pick<MinesRoom, 'line' | 'half'>): Floor => ({
  d: through(line.map(above)),
  wide: 2 * half * ABOVE,
});
const { hall, deep, mouth, throat, west, east, down } = MINES_ROOMS;
const upper = [
  ...[mouth, throat, hall, west, east].map(across),
  ...ARCHES.map(({ from, to }): Floor => ({ d: box(above([from, 6]), above([to, -0.4])) })),
];
const lower = [deep, down].map(across);
const minesHill = through(HILL_FOOT.map(above), true);

function minesUpper(d: Diagram): void {
  d.solid(minesHill);
  d.floors(lower, { lower: true });
  d.floors(upper);
  d.stairs(through(MINES_WALK.line.map(above)), 2 * MINES_WALK.half * ABOVE);
  const { u, v } = MINES_CARPET;
  d.thing(box(above([u[0], v[0]]), above([u[1], v[1]])), { soft: true });
  for (const { what, u, v, faces, size } of MINES_FURNITURE) {
    const [wide, thick] = what === 'couch' || what === 'television' ? [2, 0.4] : [0.6, 0.4];
    const [du, dv] = faces[0] ? [thick * size, wide * size] : [wide * size, thick * size];
    d.thing(box(above([u - du, v - dv]), above([u + du, v + dv])));
  }
  d.path(through(throat.line.slice(2, -4).map(above)), 'move', { arrow: true });
  d.path(through(down.line.slice(4, -9).map(above)), 'look', { arrow: true });
  d.line(above([55, -7.5]), above([55, 1]), 'move', { arrow: true });
  d.label(above([52.5, -7]), ['in from the roads'], { note: true, anchor: 'end' });
  d.label(above([57, 7]), ['MOUTH'], { anchor: 'middle' });
  d.label(above([48.4, 28.6]), ['MAIN', 'HALL'], { anchor: 'middle' });
  d.label(above([63.4, 29.4]), ['lounge'], { anchor: 'middle' });
  d.label([628, 350], ['down to the Deep'], { note: true, anchor: 'end' });
  d.pointer([566, 332], above([97, 8]));
  d.label(above([-9.5, 41]), ['left tunnel'], { note: true });
  d.label(above([95.6, 52.5]), ['right tunnel'], { note: true, anchor: 'end' });
}

function minesDeep(d: Diagram): void {
  d.solid(minesHill);
  d.floors(upper, { faint: true });
  d.floors(lower, { lower: true });
  d.path(through(down.line.slice(2, -3).map(above)), 'look', { arrow: true });
  d.label(above([56, 7.4]), ['THE DEEP'], { anchor: 'middle' });
  d.label(above([66, 29]), ['main hall'], { anchor: 'middle', note: true });
  d.label(above([57, -7]), ['right under the mouth'], { anchor: 'middle', note: true });
}

// The mines cut open, seen from the front: a spot along the front and its height.
const FRONT = 5.1;
const front = (u: number, y: number): Pt => [320 + (u - 51.2) * FRONT, 166 - y * FRONT];
// An arch standing on a floor, `half` metres either side of its middle.
const arched = (u: number, half: number, floor: number, high: number): string => {
  const [[x0, y0], [x1, top]] = [front(u - half, floor), front(u + half, floor + high * 1.3)];
  return `M ${fmt(x0)} ${fmt(y0)} C ${fmt(x0)} ${fmt(top)} ${fmt(x1)} ${fmt(top)} ${fmt(x1)} ${fmt(y0)} Z`;
};
// A room as it's seen from the front: an arch across it, or for a way one every bit of it, from
// `from` to `to` of its line.
function seen({ line, half, high }: MinesRoom, from = 0, to = 1): Floor {
  if (line.length === 2) {
    const [[u0, , floor], [u1]] = line;
    return { d: arched((u0 + u1) / 2, (u1 - u0) / 2 + half, floor, high) };
  }
  const arches = line.slice(1).flatMap((b, k) => {
    const a = line[k];
    const share = (k + 1) / (line.length - 1);
    if (share < from || share > to) return [];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const wide = Math.max(1.2, (half * Math.abs(b[1] - a[1])) / long);
    const pieces = Math.ceil(long / 0.3);
    return Array.from({ length: pieces + 1 }, (_, n) => {
      const at = (i: 0 | 2): number => a[i] + ((b[i] - a[i]) * n) / pieces;
      return arched(at(0), wide, at(2), high);
    });
  });
  return { d: arches.join(' ') };
}

function minesFront(d: Diagram): void {
  const skyline = MINES_ROCK[0].map((_, i): Pt => {
    const hill = Math.max(...MINES_ROCK.map((row) => row[i].hill));
    return front(MINES_GRID.u + i * MINES_CELL, Math.max(0, hill));
  });
  const [, ground] = front(0, 0);
  d.solid(through([[-4, ground], ...skyline, [644, ground], [644, 364], [-4, 364]], true)); // prettier-ignore
  d.floors([hall, east].map((room) => seen(room)).concat(seen(throat, 0.5)));
  d.stairs(through(MINES_WALK.line.map(([u, , floor]) => front(u, floor))), 6);
  d.floors([seen(west)]);
  d.floors([seen(throat, 0, 0.5)]);
  d.floors([seen(down), seen(deep)], { lower: true });
  d.floors([seen(mouth)]);
  for (const { from, to, high } of ARCHES) d.thing(arched((from + to) / 2, (to - from) / 2, 0, high), { soft: true });
  d.label(front(55, 2.4), ['MOUTH'], { anchor: 'middle' });
  d.label(front(56, -7), ['MAIN HALL'], { anchor: 'middle' });
  d.label(front(58, -20), ['THE DEEP'], { anchor: 'middle' });
  d.label([12, ground - 58], ['left', 'tunnel'], { note: true });
  d.label([628, ground - 116], ['right', 'tunnel'], { note: true, anchor: 'end' });
  d.pointer([604, ground - 88], front(103, 4));
}

// --- SpongeBob's house -----------------------------------------------------------------------

const HOUSE = PINEAPPLE_PROFILE;
type Place = readonly [x: number, z: number, ...unknown[]];

// A spot of the house from above in its own frame, its front door at the bottom.
const PLAN = 8.7;
const placed = ([x, z]: Place): Pt => [320 - x * PLAN, 187 + z * PLAN];
// Round a middle, `r` metres off it, between two bearings (radians from +x toward +z).
const round = ([x, z]: Place, r: number, from: number, to: number): Pt[] => {
  const pieces = Math.ceil(Math.abs(to - from) / 0.05);
  return Array.from({ length: pieces + 1 }, (_, k) => {
    const angle = from + ((to - from) * k) / pieces;
    return placed([x + r * Math.cos(angle), z + r * Math.sin(angle)]);
  });
};
const disc = (r: number): string => through(round([0, 0], r, 0, 2 * Math.PI), true);
// A room a quarter of a disc, from its square corner out toward +x or -x and +z or -z.
const quarter = (corner: Place, r: number, toX: 1 | -1, toZ: 1 | -1): Floor => {
  const from = toX > 0 ? 0 : Math.PI;
  return { d: through([placed(corner), ...round(corner, r, from, from + (toX * toZ * Math.PI) / 2)], true) };
};
const between = (a: Place, b: Place): Floor => ({ d: box(placed(a), placed(b)) });

type DoorId = (typeof HOUSE.doors)[number]['id'];
function doors(d: Diagram, ...ids: DoorId[]): void {
  for (const { id, hinge, bearing, reach } of HOUSE.doors) {
    if (!ids.includes(id)) continue;
    const [x, z] = hinge;
    d.doorway(placed(hinge), placed([x + reach * Math.cos(bearing), z + reach * Math.sin(bearing)]));
  }
}

// The steps of the stair round the back, and of the one inside from the first floor to the library.
const BACK_STAIR = HOUSE.stair.filter(([, , , w, deep]) => deep === 4.5 && w > 0.5);
const backStair = BACK_STAIR.filter((_, k) => k % 4 === 0).map(placed);
const stairwell = HOUSE.stairwell.map(placed);

function houseGround(d: Diagram): void {
  d.solid(disc(HOUSE.rings[0][1]));
  d.stairs(through(backStair), 4.5 * PLAN);
  d.floors([
    quarter([-1.6, -0.55], 12.5, 1, -1), // the kitchen
    quarter([2.2, 0.55], 12.3, -1, 1), // the living room
    quarter([3, 0.6], 7.8, 1, 1), // the closet
    quarter([-2.7, -0.5], 7.8, -1, -1), // the bathroom
    between([-1.1, -1], [0.9, 1]),
    between([2, 1.6], [3.4, 3.6]),
    between([-3, -3.6], [-1.4, -1.6]),
    between([-2, 11], [2, 14.7]),
    between([-0.6, -12], [1.8, -14.8]),
    { d: through([placed([-9.6, 2.2]), placed([-13.8, 3.1])]), wide: 1.9 * PLAN },
  ]);
  doors(d, 'front', 'closet', 'bathroom', 'back', 'side');
  d.path(through(backStair.slice(1)), 'move', { arrow: true });
  d.label(placed([-3.6, 6]), ['LIVING', 'ROOM'], { anchor: 'middle' });
  d.label(placed([4, -5.5]), ['KITCHEN'], { anchor: 'middle' });
  d.label(placed([6.4, 4.4]), ['CLOSET'], { anchor: 'middle' });
  d.label(placed([-5.8, -3]), ['BATH'], { anchor: 'middle' });
  d.label(placed([-4, 18]), ['front door'], { note: true });
  d.label(placed([-17, 4.2]), ['side door'], { note: true });
  d.label(placed([-3.4, -15.6]), ['back door'], { note: true });
  d.label(placed([20.5, -17]), ['up to the', 'first floor'], { anchor: 'end' });
}

function houseUpstairs(d: Diagram): void {
  const { hall } = HOUSE.levels;
  const skin = HOUSE.rings.find(([y]) => y > hall)?.[1] ?? 0;
  d.solid(disc(skin));
  d.stairs(through(backStair.slice(-4)), 4.5 * PLAN);
  const [foot] = stairwell;
  // The corridor: from the bedroom's wall out to the shell, round inside that, and in to the stair.
  const corridor = [placed([4, -4]), placed([9, -9]), ...round([0, 0], skin - 0.6, -0.79, 1.1), foot, placed([3.2, 8])];
  d.floors([{ d: through(corridor, true) }, { d: through([foot, stairwell[stairwell.length - 1]]), wide: 2.4 * PLAN }]);
  d.stairs(through(stairwell), 2.4 * PLAN);
  const bedroom = round([-1.2, -0.9], 12.4, -0.478, -1.49);
  d.floors([
    { d: through([placed([-0.2, -0.7]), placed([10.4, -0.7]), placed([10.2, -4.6]), ...bedroom], true) },
    quarter([-1.2, -7.7], 8, -1, 1), // the closet
    quarter([3.1, 0], 8.2, 1, 1), // the bathroom
    between([-1.6, -6.5], [0.2, -4.6]),
    between([4.5, -1], [6.5, 0.4]),
  ]);
  doors(d, 'bedroom-east', 'bedroom-west', 'bathroom-up', 'hall');
  d.path(through(stairwell.slice(2)), 'move', { arrow: true });
  d.label(placed([4.6, -5.5]), ['BEDROOM'], { anchor: 'middle' });
  d.label(placed([-5.1, -5]), ['CLOSET'], { anchor: 'middle' });
  d.label(placed([6.3, 4]), ['BATH'], { anchor: 'middle' });
  d.label(placed([-6, 7.5]), ['up to the', 'library']);
  d.label(placed([21, -14.5]), ['from the', 'back door'], { anchor: 'end' });
  d.label(placed([21, 4]), ['corridor'], { anchor: 'end', note: true });
  d.pointer(placed([20.6, 3.5]), placed([15, 3]));
}

function houseLibrary(d: Diagram): void {
  const [[, inside, outside]] = HOUSE.library;
  d.solid(disc(outside));
  d.floors([{ d: disc(inside) }]);
  d.stairs(through(stairwell.slice(-10)), 2.4 * PLAN);
  d.path(through(HOUSE.slide.map(([, , x, z]) => placed([x, z]))), 'look', { arrow: true });
  doors(d, 'hatch');
  d.label(placed([-1, -3]), ['LIBRARY'], { anchor: 'middle' });
  d.label(placed([4.6, 1]), ['slide', 'down'], { anchor: 'middle' });
  d.label(placed([-16.5, 4]), ['stairs from the', 'first floor'], { note: true });
  d.pointer(placed([-16, 4.4]), placed([-4, 6]));
  d.label(placed([-16.5, 11.6]), ['hatch to the attic,', 'high up, with a', 'ladder to it'], { note: true });
  d.pointer(placed([-16, 11.2]), placed([-1.6, 10]));
}

// The house cut open, seen from the front: a spot across it and its height over its floor.
const TALL = 5.2;
const stood = (x: number, y: number): Pt => [320 - x * TALL, 338 - y * TALL];
type Ring = readonly [y: number, r: number, ...unknown[]];
const lathed = (...rings: readonly Ring[]): string =>
  through([...rings.map(([y, r]) => stood(-r, y)), ...[...rings].reverse().map(([y, r]) => stood(r, y))], true);
const LEAVES = [-13, -8, 0, 8, 13]; // how far out each leaf of the crown leans

function houseFront(d: Diagram): void {
  const { rings, dune, levels, library, attic, slide, hatch } = HOUSE;
  const { cylinder, deck } = attic;
  const steps = (pieces: readonly (readonly number[])[]) => through(pieces.map(([x, , y, , , h]) => stood(x, y + h)));
  for (const lean of LEAVES) {
    const [[x0, y0], [x1, y1], [x2]] = [stood(lean / 2 - 2.5, 49), stood(lean, 62), stood(lean / 2 + 2.5, 49)];
    d.solid(`M ${fmt(x0)} ${fmt(y0)} Q ${fmt(x0)} ${fmt((y0 + y1) / 2)} ${fmt(x1)} ${fmt(y1)} Q ${fmt(x2)} ${fmt((y0 + y1) / 2)} ${fmt(x2)} ${fmt(y0)} Z`); // prettier-ignore
  }
  d.stairs(steps(BACK_STAIR), 5);
  d.solid(lathed([-dune.height, dune.foot], [0, dune.top]));
  d.solid(lathed(...rings));
  d.floors([{ d: box(stood(11, 0), stood(-10.5, levels.ceiling)) }]);
  const storey = rings.filter(([y]) => y > levels.hall && y < levels.hallCeiling);
  d.floors([{ d: lathed(...storey.map(([y, r]): Ring => [y, r - 1])) }]);
  d.floors([{ d: lathed(...library) }]);
  d.floors([
    { d: lathed([cylinder.floor, 14], [cylinder.floor + 9, 14]) }, // the gallery
    { d: lathed([cylinder.floor, cylinder.r], [cylinder.top, cylinder.r]) },
  ]);
  d.stairs(steps(HOUSE.stairwell), 5);
  d.stairs(steps(attic.steps.filter(([, , , w]) => w > 1)), 5);
  d.path(through(slide.map(([, , x, , y]) => stood(x, y))), 'look', { arrow: true });
  d.doorway(stood(-hatch.across / 2, hatch.sill), stood(hatch.across / 2, hatch.sill));
  const name = (y: number, x: number, words: string, note = true): void => {
    const [, at] = stood(0, y);
    d.label([470, at + 6], [words], { note });
    d.pointer([464, at], stood(x, y));
  };
  name(deck.y, -deck.r, 'deck on the crown');
  name(46, -6, 'attic stairs');
  name(37, -13, 'gallery');
  name(29, -1.8, 'hatch and slide');
  name(21, -11, 'LIBRARY', false);
  name(11.5, -17, 'FIRST FLOOR', false);
  name(3, -10, 'GROUND FLOOR', false);
  d.label([176, stood(0, 6)[1]], ['stairs round', 'the back'], { anchor: 'end', note: true });
  d.pointer([182, stood(0, 5.4)[1]], stood(20, 6));
}

const DRAW = { minesFront, minesUpper, minesDeep, houseFront, houseGround, houseUpstairs, houseLibrary };
export type PlanId = keyof typeof DRAW;

export function plan(id: PlanId, alt: string): HTMLElement {
  const d = new Diagram(`dg-${id}`);
  DRAW[id](d);
  const box = d.element(alt);
  box.classList.add('plan');
  return box;
}
