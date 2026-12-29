// What a day heaps on the grounds with height of its own (days.ts, a Day's `cover`), as meshes, a
// CHUNK square at a time: the floor bulged up, drawn in the floor's own look, so what's painted on
// a slope is painted on a real one. It's only drawn. The sim's floor runs on under it and whoever
// stands there stands in it, and it writes no depth, so whatever is drawn on the floor after it
// (frost, a ring) shows through it as it would on the flat. It keeps off whatever isn't open
// floor: the edge, the roads, anything built and the plots buildings stand on.
import { Mesh, VertexData, type Material, type Scene } from '@babylonjs/core';
import {
  CHUNK,
  ICE,
  PLOTS,
  fromPlots,
  latticeNoise,
  offRoad,
  type Ground,
  type Slab,
  type Shift,
  type Structures,
} from '@world/shared';
import { groundSlope, riseAt } from '../Floor';
import type { Loader } from '../Loader';
import type { Cover } from './days';

export const COVER_CELL = 2; // metres between its vertices
// Metres under the floor its foot is drawn, so where it's no height at all the floor covers it.
export const COVER_SUNK = 0.02;
// Metres from the player it's built within (Loader.ts): past where the fog is whole unscoped, and
// through a scope the flat floor there is painted the same.
export const COVER_REACH = 220;
// Metres under the camera it's drawn no higher than, so a low eye (Plankton's) sees over it and a
// camera on the floor is never inside it.
export const COVER_UNDER_EYE = 0.08;
// Where an icy day's ice may come to lie it's flat, since ice is flat and has to show: `reach` is
// the land's ice noise a pond reaches out to at its widest, and `shore` how far short of that the
// cover begins to rise and is whole.
export const COVER_PONDS = { reach: ICE.need - ICE.land.sway - ICE.land.lift, shore: [0.02, 0.1] } as const;

const SAMPLES = CHUNK / COVER_CELL + 1;
const BORDER = 2; // samples past the chunk each way that say what's open round its own
const SPAN = SAMPLES + 2 * BORDER;
const EDGE = 1; // metres inside the floor's edge it keeps
const CLEAR = 1; // metres over the floor nothing may stand in where it lies

type Chunk = { mesh: Mesh; heights: Float32Array };

// A day's cover as it's drawn round the player, each chunk built as the loader gets to it.
export class CoverField {
  private readonly chunks = new Map<string, Chunk>(); // by its slab's height and its square
  private readonly tops: number[]; // the height of each slab's floor
  private shown = false;

  constructor(
    name: string,
    cover: Cover,
    material: Material,
    scene: Scene,
    loader: Loader,
    ground: Ground,
    structures: Structures,
  ) {
    this.tops = ground.slabs.map((slab) => slab.top);
    for (const slab of ground.slabs) {
      const b = slab.bounds;
      for (let cx = Math.floor(b.minX / CHUNK); cx <= Math.floor(b.maxX / CHUNK); cx++)
        for (let cz = Math.floor(b.minZ / CHUNK); cz <= Math.floor(b.maxZ / CHUNK); cz++) {
          const box = { minX: cx * CHUNK, maxX: (cx + 1) * CHUNK, minZ: cz * CHUNK, maxZ: (cz + 1) * CHUNK };
          if (slab.partsIn(box).length === 0) continue;
          const key = `${slab.top}:${cx},${cz}`;
          const chunks = this.chunks;
          const shown = () => this.shown;
          loader.add({
            x: (cx + 0.5) * CHUNK,
            z: (cz + 0.5) * CHUNK,
            r: (CHUNK * Math.SQRT2) / 2,
            reach: COVER_REACH,
            load: function* () {
              const built = yield* coverChunk(cover, slab, structures, cx, cz);
              if (!built) return;
              const mesh = new Mesh(`${name}-${key}`, scene);
              built.data.applyToMesh(mesh);
              mesh.position.y = slab.top;
              mesh.isPickable = false;
              mesh.material = material;
              mesh.freezeWorldMatrix();
              mesh.setEnabled(shown());
              chunks.set(key, { mesh, heights: built.heights });
            },
            unload: () => {
              chunks.get(key)?.mesh.dispose();
              chunks.delete(key);
            },
          });
        }
    }
  }

  show(shown: boolean): void {
    if (shown === this.shown) return;
    this.shown = shown;
    for (const { mesh } of this.chunks.values()) mesh.setEnabled(shown);
  }

  // Metres of it drawn over the floor at (x, z), none where it's hidden or not built: what stands
  // on it (a shadow, a footprint) is drawn that high. `ponds` is where the day's ice may lie.
  at(x: number, z: number, ponds: Shift | null): number {
    if (!this.shown) return 0;
    const [cx, cz] = [Math.floor(x / CHUNK), Math.floor(z / CHUNK)];
    // Floors at different heights lie clear of each other, so one slab's chunk at most has any here.
    let height = 0;
    for (const top of this.tops) height = Math.max(height, heightIn(this.chunks.get(`${top}:${cx},${cz}`), x, z));
    return height > 0 && ponds ? height * dry(x, z, ponds) : height;
  }
}

// Metres of a chunk's cover at (x, z), none with no chunk.
function heightIn(chunk: Chunk | undefined, x: number, z: number): number {
  if (!chunk) return 0;
  const { heights } = chunk;
  const [cx, cz] = [Math.floor(x / CHUNK), Math.floor(z / CHUNK)];
  const [u, v] = [(x - cx * CHUNK) / COVER_CELL, (z - cz * CHUNK) / COVER_CELL];
  const [i, j] = [Math.min(SAMPLES - 2, Math.floor(u)), Math.min(SAMPLES - 2, Math.floor(v))];
  const [fu, fv] = [u - i, v - j];
  const k = j * SAMPLES + i;
  const low = heights[k] + (heights[k + 1] - heights[k]) * fu;
  const high = heights[k + SAMPLES] + (heights[k + SAMPLES + 1] - heights[k + SAMPLES]) * fu;
  return low + (high - low) * fv;
}

// The share of its height the cover keeps at a spot on a day whose ice may lie at `ponds`: the
// cover's vertex shader (shaders.ts) is the same in GLSL.
function dry(x: number, z: number, ponds: Shift): number {
  const { reach, shore } = COVER_PONDS;
  const off = reach - latticeNoise(x / ICE.land.scale, z / ICE.land.scale, ponds);
  const t = Math.min(1, Math.max(0, (off - shore[0]) / (shore[1] - shore[0])));
  return t * t * (3 - 2 * t);
}

// Chunk (cx, cz)'s cover on `slab` as a mesh, each vertex as high over the slab's floor as the
// ground and the cover on it come to there, with how much of that is ground (uv.x) and which way
// the ground faces, and the cover's own heights row by row, or null where none lies: a loader's
// job, yielding after each row of samples.
function* coverChunk(
  cover: Cover,
  slab: Slab,
  structures: Structures,
  cx: number,
  cz: number,
): Generator<void, { data: VertexData; heights: Float32Array } | null> {
  const at = (k: number, origin: number) => origin * CHUNK + (k - BORDER) * COVER_CELL;
  const open = new Uint8Array(SPAN * SPAN);
  for (let j = 0; j < SPAN; j++) {
    for (let i = 0; i < SPAN; i++) open[j * SPAN + i] = isOpen(slab, structures, at(i, cx), at(j, cz)) ? 1 : 0;
    yield;
  }
  // How much of the cover a spot takes: none within a sample of anything that isn't open floor,
  // and all of it two samples clear.
  const least = (i: number, j: number): number => {
    let low = 1;
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) low = Math.min(low, open[(j + dj) * SPAN + i + di]);
    return low;
  };
  const share = (i: number, j: number): number => {
    let sum = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) sum += least(i + di, j + dj);
    return least(i, j) * (sum / 9);
  };
  const heights = new Float32Array(SAMPLES * SAMPLES);
  for (let j = 0; j < SAMPLES; j++) {
    for (let i = 0; i < SAMPLES; i++) {
      const taken = share(i + BORDER, j + BORDER);
      if (taken > 0)
        heights[j * SAMPLES + i] = cover.height * taken * cover.lies(at(i + BORDER, cx), at(j + BORDER, cz));
    }
    yield;
  }
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const vertex = new Int32Array(SAMPLES * SAMPLES).fill(-1);
  const corner = (i: number, j: number): number => {
    const k = j * SAMPLES + i;
    if (vertex[k] < 0) {
      vertex[k] = positions.length / 3;
      const [x, z] = [at(i + BORDER, cx), at(j + BORDER, cz)];
      const ground = riseAt(slab, structures, x, z);
      const slope = groundSlope(slab, structures, x, z);
      positions.push(x, ground + heights[k], z);
      normals.push(-slope.x, 1, -slope.z);
      uvs.push(ground, 0);
    }
    return vertex[k];
  };
  for (let j = 0; j < SAMPLES - 1; j++)
    for (let i = 0; i < SAMPLES - 1; i++) {
      const k = j * SAMPLES + i;
      if (heights[k] + heights[k + 1] + heights[k + SAMPLES] + heights[k + SAMPLES + 1] <= 0) continue;
      const [a, b, c, d] = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)];
      // Split as the ground under it is (sim/structures.ts), so it lies on it.
      indices.push(a, d, b, b, d, c);
    }
  if (indices.length === 0) return null;
  return { data: Object.assign(new VertexData(), { positions, normals, uvs, indices }), heights };
}

// Whether (x, z) is open floor of `slab`: inside its edge, off every road, with nothing built on
// it and off every building's plot.
function isOpen(slab: Slab, structures: Structures, x: number, z: number): boolean {
  if (slab.edge(x, z) > -EDGE) return false;
  if (offRoad(x, slab.top, z) < Infinity) return false;
  if (!structures.fits(x, z, structures.floor(x, z).y, CLEAR)) return false;
  return fromPlots(PLOTS, x, z) > 0;
}
