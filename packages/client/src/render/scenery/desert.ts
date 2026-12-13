// Desert: sand blown into low dunes, rippled across the wind, with pans of pale dry ground cracked
// into plates where it lies thin, asphalt roads the sand drifts onto from their sides, dark
// cracked ground past the edge, and banded sandstone down the drop, under a hard blue sky. The
// dunes have height, which is only drawn (Cover.ts): the floor under them is flat to the sim.
import { latticeNoise } from '@world/shared';
import { ROAD } from './asphalt';
import { SUNWARD } from './banks';
import { TEXEL, css, glsl, glslOf } from './colours';
import type { Day } from './days';

const f = (v: number): string => v.toFixed(3);

const C = {
  sand: [0.87, 0.73, 0.5],
  sandLight: [0.95, 0.84, 0.62],
  sandShade: [0.79, 0.64, 0.43],
  sandDeep: [0.69, 0.54, 0.36],
  grit: [0.6, 0.47, 0.32],
  pan: [0.77, 0.66, 0.51],
  panLight: [0.83, 0.73, 0.58],
  panDark: [0.7, 0.59, 0.45],
  crack: [0.47, 0.36, 0.26],
  scorch: [0.33, 0.25, 0.19],
  scorchLight: [0.39, 0.3, 0.23],
  scorchDark: [0.27, 0.2, 0.15],
  fissure: [0.12, 0.09, 0.07],
  stone: [0.5, 0.42, 0.35],
  stoneDark: [0.36, 0.3, 0.25],
  kerb: [0.78, 0.64, 0.46],
  kerbDark: [0.58, 0.45, 0.32],
  rust: [0.62, 0.34, 0.21],
  ochre: [0.74, 0.5, 0.28],
  cream: [0.84, 0.7, 0.5],
  seam: [0.36, 0.2, 0.14],
  concrete: [0.63, 0.58, 0.5],
  concreteDark: [0.52, 0.47, 0.4],
  joint: [0.36, 0.31, 0.26],
} as const;
const c = { ...glslOf(C), line: glsl(ROAD.line) };

const WIND = [1.6, 0.7] as const; // m/s the air is carried across the world
const BLOWN = WIND.map((v) => v / Math.hypot(...WIND)); // the way it blows

// The dunes the sand is heaped in on the grounds, long across the wind: metres at their deepest,
// where in the lattice's noise they lie, metres to a cell of it along a dune and across one, and
// the noise a dune's foot and its flat top are at.
const DUNES = { height: 0.12, shift: [41, 83], along: 15, across: 6, foot: 0.55, top: 0.86 } as const;

// How high the sand is heaped at a spot, from 0 on the flat to 1 on a dune's top: `desertHeaped`
// below is the same in GLSL.
function heaped(x: number, z: number): number {
  const { along, across, foot, top, shift } = DUNES;
  const n = latticeNoise((z * BLOWN[0] - x * BLOWN[1]) / along, (x * BLOWN[0] + z * BLOWN[1]) / across, shift);
  const t = Math.min(1, Math.max(0, (n - foot) / (top - foot)));
  return t * t * (3 - 2 * t);
}

// The pans the sand leaves bare on the flat, dry ground cracked into plates: metres to a cell of
// the lattice's noise, where in it they lie, the noise a pan begins at, how far either side of
// that its ragged edge wanders, and metres to a plate.
const PANS = { apart: 19, shift: [23, 67], bare: 0.45, ragged: 0.07, plate: 1.6 } as const;

// Whether sand lies at a spot, heaped or flat, clear of a pan's edge.
function sandy(x: number, z: number): boolean {
  const { apart, shift, bare, ragged } = PANS;
  return heaped(x, z) > 0 || latticeNoise(x / apart, z / apart, shift) < bare - ragged;
}

const GROUND = `
// Dry ground cracked into plates, a plate to a unit of p: how near a crack p is (0 on one), and
// the plate's own number.
vec2 desertPlates(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  float near = 8.0;
  float next = 8.0;
  float own = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      float h = hash21(i + g + 3.0);
      vec2 r = g + vec2(h, fract(h * 57.31)) - f;
      float d = dot(r, r);
      if (d < near) {
        next = near;
        near = d;
        own = fract(h * 113.7);
      } else if (d < next) {
        next = d;
      }
    }
  }
  return vec2(sqrt(next) - sqrt(near), own);
}

float desertHeaped(vec2 q) {
  vec2 blown = vec2(${f(BLOWN[0])}, ${f(BLOWN[1])});
  vec2 cell = vec2(dot(q, vec2(-blown.y, blown.x)) / ${f(DUNES.along)}, dot(q, blown) / ${f(DUNES.across)});
  return smoothstep(${f(DUNES.foot)}, ${f(DUNES.top)}, latticeNoise(cell, vec2(${f(DUNES.shift[0])}, ${f(DUNES.shift[1])})).x);
}

// How bare the wind leaves the flat at q: a pan begins at ${f(PANS.bare)}.
float desertBare(vec2 q) {
  return latticeNoise(q / ${f(PANS.apart)}, vec2(${f(PANS.shift[0])}, ${f(PANS.shift[1])})).x;
}

// How deep the sand lies on grounds that bare, heaped as it is there: 0 on the pans.
float desertLying(float bare, float ragged, float heaped) {
  bare += (ragged - 0.5) * ${f(PANS.ragged * 2)};
  return heaped > 0.0 ? 1.0 : clamp((${f(PANS.bare)} - bare) / 0.03, 0.0, 1.0);
}

// Sand as it lies at q, on a slope that rises by slope a step toward the light: lit or in shade
// by which way it faces, rippled across the wind on the flat, with a grain here and there.
vec3 desertSand(vec2 q, float slope, float speck) {
  vec3 sand = slope < -0.04 ? ${c.sandLight} : slope > 0.1 ? ${c.sandDeep} : slope > 0.03 ? ${c.sandShade} : ${c.sand};
  float ripple = fract(dot(q, vec2(${f(BLOWN[0])}, ${f(BLOWN[1])})) / 0.8 + 1.7 * vnoise(q / 4.0 + 9.0));
  if (ripple < 0.26 && abs(slope) < 0.03 && vnoise(q / 8.0 + 51.0) > 0.42) sand = ${c.sandShade};
  if (speck > 0.985) return ${c.sandLight};
  return speck < 0.012 ? ${c.grit} : sand;
}

// The grounds: sand in dunes and lying flat between them, and pale cracked pans where it's blown
// thin, each plate a tone of its own.
vec3 desertGrounds(vec2 p, float detail) {
  vec2 t = floor(p / ${TEXEL});
  vec2 q = (t + 0.5) * ${TEXEL};
  float height = desertHeaped(q);
  float mottle = vnoise(q / 5.0 + 17.0);
  float bare = desertBare(q);
  float depth = desertLying(bare, mottle, height);
  vec3 far = mix(mix(${c.panDark}, ${c.pan}, smoothstep(0.35, 0.65, mottle)), ${c.sand}, depth);
  if (detail <= 0.0) return far;
  float speck = hash21(t);
  // A grain's own share of the edge, so the sand thins out over a pan in a scatter of texels.
  float ragged = mottle + (speck - 0.5) * 0.3;
  depth = desertLying(bare, ragged, height);
  float sunward = desertHeaped(q + ${SUNWARD});
  vec3 sand = desertSand(q, sunward - height, speck);
  vec2 plate = desertPlates(q / ${f(PANS.plate)});
  vec3 pan = plate.y > 0.62 ? ${c.panLight} : plate.y < 0.25 ? ${c.panDark} : ${c.pan};
  if (plate.x < 0.09) pan = ${c.crack};
  else if (speck > 0.95) pan = ${c.panDark};
  float rise = desertLying(desertBare(q + ${SUNWARD}), ragged, sunward) - depth;
  return mix(far, banked(pan, sand, ${c.sandLight}, ${c.sandDeep}, depth, rise), detail);
}

// The ground nothing is kept on: dark, dry and cracked into wide plates, with stones lying about.
vec3 desertWild(vec2 p, float detail) {
  vec2 t = floor(p / ${TEXEL});
  vec2 q = (t + 0.5) * ${TEXEL};
  float mottle = vnoise(q / 7.0 + 3.0);
  vec3 far = mix(${c.scorchDark}, ${c.scorch}, smoothstep(0.35, 0.65, mottle));
  if (detail <= 0.0) return far;
  float speck = hash21(t + 91.0);
  vec2 plate = desertPlates(q / 2.4 + 40.0);
  vec3 col = plate.y > 0.7 ? ${c.scorchLight} : mottle > 0.5 ? ${c.scorch} : ${c.scorchDark};
  float stones = vnoise(q / 1.7 + 60.0) * (0.6 + 0.4 * vnoise(q / 13.0));
  if (plate.x < 0.07) col = ${c.fissure};
  else if (stones > 0.66) col = speck > 0.6 ? ${c.stone} : ${c.stoneDark};
  return mix(far, col, detail);
}

// How deep the sand lies on a road at q, from 0 where there's none to 1 on a drift's flat top:
// blown in from its sides in drifts, with a few out in its middle.
float desertDrift(vec2 q, float across) {
  float side = clamp(across / 10.0, 0.0, 1.0);
  float lying = vnoise(q / 8.0 + 71.0) + 0.3 * side * side - 0.8;
  return clamp(lying / 0.03, 0.0, 1.0);
}

// A road: asphalt dusted with sand toward its sides, with drifts of it banked on top.
vec3 desertRoad(Surface s) {
  vec3 col = asphalt(s);
  vec2 t = floor(s.at.xz / ${TEXEL});
  vec2 q = (t + 0.5) * ${TEXEL};
  float side = clamp(s.across / 10.0, 0.0, 1.0);
  if (hash21(t + 13.0) < 0.3 * side * side) col = mix(col, ${c.sandShade}, 0.55 * s.detail);
  float depth = desertDrift(q, s.across);
  float rise = desertDrift(q + ${SUNWARD}, s.across) - depth;
  col = mix(depth > 0.0 ? ${c.sand} : col, banked(col, ${c.sand}, ${c.sandLight}, ${c.sandDeep}, depth, rise), s.detail);
  return roadSides(col, s, ${c.line});
}

// The drop's face: sandstone in beds of rust, ochre and cream, wavering along it, under a lip of
// sand.
vec3 desertFace(Surface s) {
  float along = abs(s.normal.x) >= abs(s.normal.z) ? s.at.z : s.at.x;
  vec2 t = floor(vec2(along, s.at.y) / ${TEXEL});
  vec2 f = (t + 0.5) * ${TEXEL};
  float bed = (f.y + 1.2 * vnoise(vec2(f.x / 14.0, 3.0))) / 0.9;
  float tone = hash21(vec2(floor(bed), 7.0));
  vec3 col = tone > 0.66 ? ${c.cream} : tone > 0.33 ? ${c.ochre} : ${c.rust};
  if (fract(bed) < 0.14) col = mix(col, ${c.seam}, s.detail);
  if (hash21(t) > 0.9) col = mix(col, col * 0.8, s.detail);
  return s.at.y < 0.0 && s.at.y > -0.4 ? ${c.sand} : col;
}

// What a road stands on: concrete the colour of the dust on it, poured in panels, in shade under
// a deck.
vec3 desertWall(Surface s) {
  if (s.normal.y < -0.5) return ${c.concreteDark} * 0.8;
  float along = abs(s.normal.x) >= abs(s.normal.z) ? s.at.z : s.at.x;
  vec2 f = floor(vec2(along, s.at.y) / ${TEXEL});
  vec3 col = hash21(floor(vec2(along / 4.0, 3.0))) > 0.5 ? ${c.concrete} : mix(${c.concrete}, ${c.concreteDark}, 0.5);
  if (hash21(f) > 0.9) col = mix(col, ${c.concreteDark}, s.detail);
  return mix(col, ${c.joint}, gridLine1(along, 4.0, 0.05) * s.detail);
}

vec3 desertGround(Surface s) {
  if (s.part > 4.5) return desertWall(s);
  if (s.part > 3.5) return desertFace(s);
  if (s.part > 2.5) return mix(${c.kerb}, ${c.kerbDark}, gridLine(s.at.xz, 2.0, 0.04) * s.detail);
  if (s.part > 1.5) return desertWild(s.at.xz, s.detail);
  if (s.part > 0.5) return desertRoad(s);
  return desertGrounds(s.at.xz, s.detail);
}
`;

export const DESERT: Day = {
  noon: {
    zenith: [0.15, 0.4, 0.82],
    horizon: [0.8, 0.82, 0.8],
    haze: [0.8, 0.72, 0.58],
    fog: [0.74, 0.66, 0.53],
    key: [1, 0.95, 0.82],
    fill: [0.72, 0.72, 0.8],
    bounce: [0.5, 0.4, 0.26],
    ground: [1, 0.98, 0.94],
    sun: [1, 0.97, 0.84],
    cloud: [1, 0.98, 0.94],
    cloudShade: [0.82, 0.78, 0.74],
  },
  twilight: {
    zenith: [0.14, 0.1, 0.3],
    horizon: [0.96, 0.46, 0.2],
    haze: [0.6, 0.38, 0.3],
    fog: [0.4, 0.27, 0.28],
    key: [1, 0.68, 0.46],
    fill: [0.5, 0.42, 0.62],
    bounce: [0.3, 0.2, 0.14],
    ground: [0.76, 0.54, 0.46],
    sun: [1, 0.5, 0.2],
    cloud: [1, 0.56, 0.36],
    cloudShade: [0.46, 0.28, 0.4],
  },
  ground: GROUND,
  cover: { height: DUNES.height, lies: heaped, covers: sandy, footfall: 'crunch', print: C.sandDeep },
  air: {
    colour: [0.84, 0.66, 0.4],
    wind: WIND,
    whisks: {
      count: 3,
      every: [2.5, 6],
      seconds: [2.5, 5],
      speed: 9,
      reach: 55,
      size: [0.14, 0.5],
      solid: 0.6,
      pale: C.sandLight,
    },
    tumblers: {
      count: 4,
      radius: [0.45, 0.85],
      speed: [3, 6.5],
      strands: [
        [0.94, 0.88, 0.75],
        [0.79, 0.69, 0.53],
        [0.57, 0.46, 0.33],
      ],
    },
  },
  map: {
    outside: css(C.scorch),
    floor: css(C.sand),
    road: css(ROAD.asphalt),
    roadSide: null,
    grid: null,
    edge: css(C.kerbDark),
    deck: css(ROAD.asphaltLight),
    climb: css(ROAD.line, 0.85),
    dull: css(C.scorchDark, 0.72),
    lit: css(ROAD.line, 0.2),
  },
};
