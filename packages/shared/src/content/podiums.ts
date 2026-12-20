// The podiums a game's winners are shown off on once it's over (modes/game.ts, a game's ceremony):
// each a hexagon of floor on a site of its own (sim/outline.ts), with blocks at its front for the
// winners, room before them for everyone else, and a camera behind that crowd looking over it at
// the winners and whatever of the world stands behind them. A podium is laid out in its own frame:
// `across` metres to the right of its middle as it's faced, `along` metres toward its front.
// Everything here is pure, so the Room stands people where every client's camera expects them.
import { PODIUM, PODIUM_SITES, type PodiumSite } from '../sim/outline';
import type { Box } from '../sim/structures';
import type { Vec3 } from '../sim/types';

// `steps` has a block each for first, second and third; a `platform` one wide block for first
// alone, which a whole team stands on.
export type PodiumKind = 'steps' | 'platform';

// A block the winners stand on, for whoever took `place` (1 the best), with the mark on its face.
export interface Block {
  place: number;
  mark: PodiumMark;
  across: number;
  along: number;
  w: number;
  d: number;
  h: number;
}
export type PodiumMark = '1' | '2' | '3' | 'crown';

const FRONT = 7; // metres from a podium's middle to the middle of its blocks
const STEP = { w: 4.4, d: 3.4 }; // one of the three
const BLOCKS: Record<PodiumKind, Block[]> = {
  // Second on the left of first as they're looked at, third on the right.
  steps: [
    { place: 1, mark: '1', across: 0, along: FRONT, ...STEP, h: 3.2 },
    { place: 2, mark: '2', across: -STEP.w, along: FRONT, ...STEP, h: 2.6 },
    { place: 3, mark: '3', across: STEP.w, along: FRONT, ...STEP, h: 2 },
  ],
  platform: [{ place: 1, mark: 'crown', across: 0, along: FRONT, w: 15, d: 4, h: 2.6 }],
};

export interface Podium extends PodiumSite {
  kind: PodiumKind;
  y: number; // its floor's height
  blocks: Block[];
}

// Which kind each of the outline's sites is, in their order.
const KINDS: PodiumKind[] = ['platform', 'steps', 'platform', 'steps'];
export const PODIUMS: Podium[] = PODIUM_SITES.map((site, i) => ({
  ...site,
  kind: KINDS[i],
  y: -PODIUM.drop,
  blocks: BLOCKS[KINDS[i]],
}));

// A spot of a podium's frame in the world, `up` metres over its floor.
export function onPodium(podium: Podium, across: number, along: number, up = 0): Vec3 {
  const [sin, cos] = [Math.sin(podium.faces), Math.cos(podium.faces)];
  return { x: podium.x + across * cos + along * sin, y: podium.y + up, z: podium.z - across * sin + along * cos };
}

// The blocks as the sim meets them. The client draws them its own way (render/Podiums.ts), in a
// look that follows the scenery.
export const PODIUM_BLOCKS: Box[] = PODIUMS.flatMap((podium) =>
  podium.blocks.map((block) => {
    const { x, z } = onPodium(podium, block.across, block.along);
    return { kind: 'box', x, z, y: podium.y, w: block.w, d: block.d, h: block.h, yaw: podium.faces, hidden: true };
  }),
);

// Metres between two stood side by side on a block: `apart` with room to spare, down to `shoulder`
// as it fills.
const BESIDE = { apart: 3, shoulder: 1.1 };
// The crowd's ground, in a podium's frame: from `back` to `front` along it, and across it as wide
// as the floor is there less a `margin`.
const CROWD = { back: -8, front: 0.5, margin: 1.5 };

// Where the `n`th of the `of` stood on a block stands on it, in the podium's frame: spread across
// it about its middle, in one row along its front while they fit shoulder to shoulder, and in as
// few rows behind that as take them all.
function onBlock(block: Block, n: number, of: number): { across: number; along: number } {
  const { apart, shoulder } = BESIDE;
  const fits = (span: number) => Math.max(1, Math.floor(span / shoulder));
  const rows = Math.min(fits(block.d), Math.ceil(of / fits(block.w)));
  const columns = Math.ceil(of / rows);
  const row = Math.floor(n / columns);
  const inRow = Math.min(columns, of - row * columns);
  const gap = Math.min(apart, block.w / inRow);
  return {
    across: block.across + ((n % columns) - (inRow - 1) / 2) * gap,
    along: block.along - block.d / 2 + shoulder / 2 + row * shoulder,
  };
}

// Where the `n`th of the crowd stands: scattered over the crowd's ground, well back from the
// blocks, each spot as far from the ones before it as a spread of points gets (the plastic
// sequence), so a crowd of any size is spread over all of it.
const PLASTIC = 1.324717957244746;
function inCrowd(n: number): { across: number; along: number } {
  const share = (step: number) => (0.5 + (n + 1) * step) % 1;
  const along = CROWD.back + share(1 / PLASTIC ** 2) * (CROWD.front - CROWD.back);
  // Half the floor's width there: a hexagon's, a side square across its front and its back.
  const half = PODIUM.r / 2 + (PODIUM.r * Math.cos(Math.PI / 6) - Math.abs(along)) / Math.sqrt(3);
  return { across: (2 * share(1 / PLASTIC) - 1) * (half - CROWD.margin), along };
}

// Where the `n`th of the `of` who took `place` on `podium` stands, their feet and the way they
// face: on its block for that place, looking back at the crowd; or, with no block for it (null: no
// place taken), the `n`th of the crowd, looking at the blocks' middle.
export function podiumSpot(podium: Podium, place: number | null, n: number, of: number): Vec3 & { yaw: number } {
  const block = podium.blocks.find((b) => b.place === place);
  if (block) {
    const { across, along } = onBlock(block, n, of);
    return { ...onPodium(podium, across, along, block.h), yaw: podium.faces + Math.PI };
  }
  const { across, along } = inCrowd(n);
  return { ...onPodium(podium, across, along), yaw: podium.faces + Math.atan2(-across, FRONT - along) };
}

// The place of the block someone who placed `place` (none: unplaced) stands on, or null: the crowd's.
export function blockOf(podium: Podium, place: number | undefined): number | null {
  return podium.blocks.find((block) => block.place === place)?.place ?? null;
}

// Where a podium is watched from, and what's looked at: from behind the crowd and well over its
// heads, down at the winners with the world behind them. `fov` is the view's height, in degrees.
const CAMERA = { back: 23, up: 11, at: 5, fov: 54 };
export function podiumCamera(podium: Podium): { from: Vec3; at: Vec3; fov: number } {
  return {
    from: onPodium(podium, 0, -CAMERA.back, CAMERA.up),
    at: onPodium(podium, 0, FRONT, CAMERA.at),
    fov: CAMERA.fov,
  };
}
