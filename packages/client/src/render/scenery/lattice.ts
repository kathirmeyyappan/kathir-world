// The shared package's lattice noise (sim/lattice.ts) as GLSL, exact to the cell: `latticeNoise`,
// a spot's two numbers, the noise's own and its second.
import { LATTICE } from '@world/shared';

const CELLS = LATTICE.cells.toFixed(1);

export const LATTICE_NOISE = `
float latticeCube(float v) {
  return mod(v * v * v, ${CELLS});
}

vec2 latticeCell(vec2 i, vec2 shift) {
  i = mod(i + shift, ${CELLS});
  float n = latticeCube(mod(latticeCube(i.x) + i.y, ${CELLS}));
  return vec2(n, latticeCube(mod(n + ${LATTICE.apart.toFixed(1)}, ${CELLS}))) / ${CELLS};
}

vec2 latticeNoise(vec2 p, vec2 shift) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(latticeCell(i, shift), latticeCell(i + vec2(1.0, 0.0), shift), f.x),
    mix(latticeCell(i + vec2(0.0, 1.0), shift), latticeCell(i + vec2(1.0, 1.0), shift), f.x),
    f.y);
}
`;
