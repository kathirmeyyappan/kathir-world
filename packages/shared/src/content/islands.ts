// The islands' open ground: a little uneven, as ground is, and level wherever a kart is driven. It's
// the floor risen (`floor`), a hidden terrain to each CHUNK square with any of it, which the client
// draws as the floor's own mesh there (render/Floor.ts), in the same triangles the sim stands
// bodies on. It only ever rises, and comes down to the floor's own height short of the floor's
// edge, the hub an island's roads meet on, every road laid on the floor, and the YAML Mines' hill.
import { CHUNK, partDistance, type Disc, type WorldPart } from '../sim/ground';
import { latticeNoise, type Shift } from '../sim/lattice';
import { ISLANDS, NORTH_ISLAND, ROADS, ROAD_PLATEAU, WORLD_GROUND, hubOf, onMinesPlan } from '../sim/outline';
import { terrain, type Structure } from '../sim/structures';
import { insideHill } from './yamlMines';

// Metres between the heights the ground is given at, corner to corner of a CHUNK square.
export const UNEVEN_CELL = 6;

const RISE = 0.6; // metres, the most it rises
// Its rises and hollows: metres to a cell of the noise, and how much of the height each gives.
const WIDE = { cell: 28, share: 0.7 };
const SMALL = { cell: 17, share: 0.3 };
// The noise it starts to rise at, and is at its highest at.
const [HOLLOW, CROWN] = [0.25, 0.8];
const UNMOVED: Shift = [0, 0];
// Metres past anything level (the floor's edge, a hub, a road, the hill) that it starts to rise, which is as
// far as a cell reaches from a corner, so none that rises has any of that in it; and that it's as
// uneven as anywhere.
const LEVEL = UNEVEN_CELL * Math.SQRT2;
const UNEVEN = 18;

const smooth = (from: number, to: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

const ROAD_FLOORS = new Set<WorldPart>(ROADS.flatMap((road) => road.floor));

// Metres the ground of `island` stands over the floor at (x, z), whose parts within UNEVEN of there
// are among `near`.
function riseAt(island: Disc, near: readonly WorldPart[], x: number, z: number): number {
  const out = Math.hypot(x - island.x, z - island.z);
  if (out <= hubOf(island) + LEVEL || out >= island.r) return 0;
  const noise =
    WIDE.share * latticeNoise(x / WIDE.cell, z / WIDE.cell, UNMOVED) +
    SMALL.share * latticeNoise(x / SMALL.cell, z / SMALL.cell, UNMOVED);
  if (noise <= HOLLOW) return 0;
  let level = smooth(LEVEL, UNEVEN, out - hubOf(island));
  let inside = 0; // metres to the floor's edge
  for (const part of near) {
    const past = partDistance(x, z, part);
    inside = Math.max(inside, -past);
    if (ROAD_FLOORS.has(part)) level *= smooth(LEVEL, UNEVEN, past);
  }
  level *= smooth(LEVEL, UNEVEN, inside);
  if (island === NORTH_ISLAND) level *= smooth(LEVEL, UNEVEN, -insideHill(...onMinesPlan(x, z)));
  // To the millimetre, which is as much as the bots' map of it needs to carry.
  return Math.round(1000 * RISE * level * smooth(HOLLOW, CROWN, noise)) / 1000;
}

function groundOf(island: Disc): Structure[] {
  const pieces: Structure[] = [];
  const first = (v: number) => Math.floor((v - island.r) / CHUNK);
  const last = (v: number) => Math.floor((v + island.r) / CHUNK);
  for (let cx = first(island.x); cx <= last(island.x); cx++)
    for (let cz = first(island.z); cz <= last(island.z); cz++) {
      const [x, z] = [(cx + 0.5) * CHUNK, (cz + 0.5) * CHUNK];
      const near = WORLD_GROUND.near(x, z).filter((part) => partDistance(x, z, part) < CHUNK / Math.SQRT2 + UNEVEN);
      if (!near.includes(island)) continue;
      const height = (lx: number, lz: number) => riseAt(island, near, x + lx, z + lz);
      const piece = terrain({ x, z, w: CHUNK, d: CHUNK, cells: 1 / UNEVEN_CELL, height, hidden: true, floor: true });
      if (piece.heights.some((row) => row.some((h) => h > 0))) pieces.push(piece);
    }
  return pieces;
}

export const ISLAND_GROUND: Structure[] = [...ISLANDS, ROAD_PLATEAU].flatMap(groundOf);
