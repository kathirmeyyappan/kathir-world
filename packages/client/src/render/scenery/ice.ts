// The ice an icy day lays over the ground (the shared package's sim/ice.ts), as the ground's
// shader draws it: `icedOver`, the pixel's colour with any ice on it laid over. Whether there's
// ice at a spot is the sim's rule, worked out here texel by texel from the same numbers.
import { ICE, ROAD_WIDTH } from '@world/shared';
import { TEXEL, glslOf } from './colours';

const c = glslOf({
  ice: [0.66, 0.84, 0.95],
  iceDeep: [0.52, 0.73, 0.91],
  icePale: [0.84, 0.94, 0.99],
  rime: [0.95, 0.98, 1],
});
const f = (v: number): string => v.toFixed(3);
const CELLS = f(ICE.cells);
const HALF = f(ROAD_WIDTH / 2);

export const ICE_GROUND = `
// The day's ice: how much of a full day's there is (none at 0), how far through a breath its
// patches are, and where in the noise it lies.
uniform vec4 ice;

float iceCube(float v) {
  return mod(v * v * v, ${CELLS});
}

// A cell of the noise: where a patch lies, and where in its breath it is.
vec2 iceCell(vec2 i) {
  i = mod(i + ice.zw, ${CELLS});
  float n = iceCube(mod(iceCube(i.x) + i.y, ${CELLS}));
  return vec2(n, iceCube(mod(n + ${f(ICE.apart)}, ${CELLS}))) / ${CELLS};
}

vec2 iceNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(iceCell(i), iceCell(i + vec2(1.0, 0.0)), f.x),
    mix(iceCell(i + vec2(0.0, 1.0)), iceCell(i + vec2(1.0, 1.0)), f.x),
    f.y);
}

// How far past what ice needs the ground at p is, above 0 where it's iced: on a road, \`off\` its
// middle, or on the floor.
float iceOver(vec2 p, bool road, float off) {
  float scale = road ? ${f(ICE.road.scale)} : ${f(ICE.land.scale)};
  float sway = road ? ${f(ICE.road.sway)} : ${f(ICE.land.sway)};
  float side = min(off, ${HALF}) / ${HALF};
  float lift = road ? ${f(ICE.road.side)} * side * side : ${f(ICE.land.lift)};
  vec2 n = iceNoise(p / scale);
  float turn = ice.y + ${f(ICE.paces)} * n.y;
  return n.x + lift - ${f(ICE.need)} - (1.0 - ice.x) * ${f(ICE.melt)} - sway * (abs(fract(turn) * 2.0 - 1.0) * 2.0 - 1.0);
}

// A sheet of ice: streaked pale and deep along one way, rimed white at its edge, glinting, with
// what it lies on showing through, a road's lines most of all.
vec3 icedOver(vec3 col, Surface s, bool road) {
  vec2 t = floor(s.at.xz / ${TEXEL});
  vec2 q = (t + 0.5) * ${TEXEL};
  float over = iceOver(q, road, s.across);
  if (over <= 0.0) return col;
  vec3 sheet = ${c.ice};
  if (s.detail > 0.0) {
    float streak = vnoise(vec2(q.x + q.y, q.x - q.y) * vec2(0.11, 0.9) + 40.0);
    sheet = streak > 0.64 ? ${c.icePale} : streak > 0.36 ? ${c.ice} : ${c.iceDeep};
    if (over < 0.02 || hash21(t + 3.0) > 0.988) sheet = ${c.rime};
    sheet = mix(${c.ice}, sheet, s.detail);
  }
  return mix(col, sheet, 0.86 - 0.5 * max(s.edge, s.border));
}
`;
