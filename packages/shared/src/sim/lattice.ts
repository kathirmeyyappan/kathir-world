// Smooth noise over a lattice of cells whose hash is whole numbers small enough to be exact in a
// shader's floats, so the sim, the client and the client's shaders (render/scenery/lattice.ts, the
// same in GLSL) agree on it to the last place: what a rule both the sim and a shader keep is worked
// out from (sim/ice.ts), and what a shader paints over a mesh shaped by it.
export const LATTICE = {
  // The noise repeats every this many cells each way, a prime with 3 no factor of one less than
  // it, so cubing shuffles its remainders; small enough that a shader's floats cube one exactly.
  cells: 101,
  apart: 37, // what a cell's number has added to it before it's shuffled again, for its second number
} as const;

// Where in the noise something lies, in cells each way.
export type Shift = readonly [number, number];

const cube = (v: number): number => (v * v * v) % LATTICE.cells;
const wrap = (v: number): number => ((v % LATTICE.cells) + LATTICE.cells) % LATTICE.cells;
const smooth = (t: number): number => t * t * (3 - 2 * t);

// A number from 0 to 1 for a cell, or with `second` another as unlike it as any: the noise's own at
// the cell's corner.
export function latticeCell(i: number, j: number, shift: Shift, second: boolean): number {
  const n = cube((cube(wrap(i + shift[0])) + wrap(j + shift[1])) % LATTICE.cells);
  return (second ? cube((n + LATTICE.apart) % LATTICE.cells) : n) / LATTICE.cells;
}

// The cells' numbers blended smoothly between the cells round (x, z), from 0 to 1.
export function latticeNoise(x: number, z: number, shift: Shift, second = false): number {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const fx = smooth(x - i);
  const fz = smooth(z - j);
  const near = latticeCell(i, j, shift, second) * (1 - fx) + latticeCell(i + 1, j, shift, second) * fx;
  const far = latticeCell(i, j + 1, shift, second) * (1 - fx) + latticeCell(i + 1, j + 1, shift, second) * fx;
  return near * (1 - fz) + far * fz;
}
