// Tundra: snow heaped in low mounds, dead grass and stones in the hollows between them, asphalt
// roads with drifts of snow blown in from their sides, deep blue drifts and dark rock on the
// ground past the edge, under a pale, cold sky. The mounds have height, which is only drawn
// (Cover.ts): the floor under them is flat to the sim. The ice that forms on it by day is the
// sim's (the shared package's sim/ice.ts), drawn over any icy day's ground by ice.ts.
import { latticeNoise } from '@world/shared';
import { ROAD } from './asphalt';
import { TEXEL, css, glsl, glslOf } from './colours';
import type { Day } from './days';

const f = (v: number): string => v.toFixed(3);

const C = {
  snow: [0.91, 0.94, 0.97],
  snowLight: [0.98, 0.99, 1],
  snowShade: [0.84, 0.88, 0.95],
  snowDeep: [0.76, 0.82, 0.92],
  moss: [0.58, 0.53, 0.37],
  mossDark: [0.46, 0.42, 0.3],
  stone: [0.5, 0.52, 0.56],
  stoneDark: [0.34, 0.36, 0.41],
  drift: [0.66, 0.74, 0.86],
  driftDark: [0.52, 0.61, 0.76],
  scree: [0.3, 0.32, 0.37],
  screeDark: [0.21, 0.23, 0.28],
  kerb: [0.62, 0.67, 0.74],
  kerbDark: [0.44, 0.49, 0.57],
  rock: [0.36, 0.39, 0.46],
  rockDark: [0.25, 0.27, 0.33],
  icicle: [0.72, 0.86, 0.96],
  concrete: [0.55, 0.57, 0.6],
  concreteDark: [0.44, 0.46, 0.5],
  joint: [0.31, 0.33, 0.37],
} as const;
const c = { ...glslOf(C), line: glsl(ROAD.dash) };

// The mounds the snow is heaped in on the grounds, long across the wind: metres at their deepest,
// where in the lattice's noise they lie, metres to a cell of it along a mound and across one (with
// how far each leans into the other), and the noise a mound's foot and its flat top are at.
const MOUNDS = { height: 0.1, shift: [13, 57], along: 9, across: 5, lean: [22, 28], foot: 0.42, top: 0.8 } as const;

// How high the snow is heaped at a spot, from 0 on the flat to 1 on a mound's top: `tundraHeaped`
// below is the same in GLSL.
function heaped(x: number, z: number): number {
  const { along, across, lean, foot, top, shift } = MOUNDS;
  const n = latticeNoise(x / along + z / lean[0], z / across - x / lean[1], shift);
  const t = Math.min(1, Math.max(0, (n - foot) / (top - foot)));
  return t * t * (3 - 2 * t);
}

// The hollows the snow leaves on the flat, where dead grass and stones show: metres to a cell of
// the lattice's noise, where in it they lie, the noise a hollow begins at, and how far either side
// of that its ragged edge wanders.
const HOLLOWS = { apart: 16, shift: [71, 29], bare: 0.92, ragged: 0.08 } as const;

// Whether snow lies at a spot, heaped or flat, clear of a hollow's edge.
function snowy(x: number, z: number): boolean {
  const { apart, shift, bare, ragged } = HOLLOWS;
  return heaped(x, z) > 0 || latticeNoise(x / apart, z / apart, shift) < bare - ragged;
}

const SUNWARD = 'vec2(0.24, -0.32)'; // a step toward the light the snow is shaded by, in metres

const GROUND = `
// Snow lying a depth (0 none, 1 a bank's flat top, which is drawn as top) on something, and by rise
// deeper a step toward the light: a low bank by its shading, lit up the slope that faces the
// light, blue down the one that doesn't, with a shadow on what's under it past its foot.
vec3 tundraBank(vec3 under, vec3 top, float depth, float rise) {
  if (depth > 0.0) return rise < -0.1 ? ${c.snowLight} : rise > 0.1 ? ${c.driftDark} : top;
  return rise > 0.0 ? under * 0.55 : under;
}

float tundraHeaped(vec2 q) {
  vec2 cell = vec2(q.x / ${f(MOUNDS.along)} + q.y / ${f(MOUNDS.lean[0])}, q.y / ${f(MOUNDS.across)} - q.x / ${f(MOUNDS.lean[1])});
  return smoothstep(${f(MOUNDS.foot)}, ${f(MOUNDS.top)}, latticeNoise(cell, vec2(${f(MOUNDS.shift[0])}, ${f(MOUNDS.shift[1])})).x);
}

// How deep the snow lies on the grounds at q, heaped as it is there: 0 in the hollows on the flat
// where dead grass and stones show.
float tundraCover(vec2 q, float mottle, float heaped) {
  float bare = latticeNoise(q / ${f(HOLLOWS.apart)}, vec2(${f(HOLLOWS.shift[0])}, ${f(HOLLOWS.shift[1])})).x;
  bare += (mottle - 0.5) * ${f(HOLLOWS.ragged * 2)};
  return heaped > 0.0 ? 1.0 : clamp((${f(HOLLOWS.bare)} - bare) / 0.03, 0.0, 1.0);
}

// The grounds: snow in mounds, each slope lit or blue by which way it faces, glinting here and
// there, with dead grass and stones in the hollows it leaves on the flat.
vec3 tundraSnow(vec2 p, float detail) {
  vec2 t = floor(p / ${TEXEL});
  vec2 q = (t + 0.5) * ${TEXEL};
  float height = tundraHeaped(q);
  float mottle = vnoise(q / 5.0 + 17.0);
  float depth = tundraCover(q, mottle, height);
  vec3 far = mix(mix(${c.mossDark}, ${c.moss}, smoothstep(0.35, 0.65, mottle)), ${c.snow}, depth);
  if (detail <= 0.0) return far;
  float speck = hash21(t);
  float sunward = tundraHeaped(q + ${SUNWARD});
  float slope = sunward - height;
  vec3 snow = slope < -0.04 ? ${c.snowLight} : slope > 0.1 ? ${c.snowDeep} : slope > 0.03 ? ${c.snowShade} : ${c.snow};
  if (speck > 0.99) snow = ${c.snowLight};
  vec3 moss = mottle > 0.5 ? ${c.moss} : ${c.mossDark};
  if (speck > 0.9) moss = speck > 0.95 ? ${c.stone} : ${c.stoneDark};
  float rise = tundraCover(q + ${SUNWARD}, mottle, sunward) - depth;
  return mix(far, tundraBank(moss, snow, depth, rise), detail);
}

// The ground nothing is kept on: deep drifts in shadow, and dark scree the wind keeps clear.
vec3 tundraWild(vec2 p, float detail) {
  vec2 t = floor(p / ${TEXEL});
  vec2 q = (t + 0.5) * ${TEXEL};
  float mottle = vnoise(q / 6.0 + 3.0);
  float bare = 0.62 * vnoise(q / 30.0 + 40.0) + 0.38 * vnoise(q / 13.0 + 7.0) + (mottle - 0.5) * 0.2;
  vec3 far = mix(
    mix(${c.driftDark}, ${c.drift}, smoothstep(0.35, 0.65, mottle)),
    mix(${c.screeDark}, ${c.scree}, smoothstep(0.35, 0.65, mottle)),
    smoothstep(0.5, 0.56, bare));
  if (detail <= 0.0) return far;
  float speck = hash21(t + 91.0);
  vec3 drift = mottle > 0.5 ? ${c.drift} : ${c.driftDark};
  vec3 scree = speck > 0.6 ? ${c.scree} : ${c.screeDark};
  if (speck > 0.94) scree = ${c.stone};
  float thin = (bare - 0.47) / 0.12;
  return mix(far, hash21(t + 57.0) < thin ? scree : drift, detail);
}

// How deep the snow lies on a road at q, from 0 where there's none to 1 on a drift's flat top:
// blown in from its sides in drifts, with a few out in its middle.
float tundraDrift(vec2 q, float across) {
  float side = clamp(across / 10.0, 0.0, 1.0);
  float lying = vnoise(q / 9.0 + 71.0) + 0.2 * side * side * side - 0.8;
  return clamp(lying / 0.03, 0.0, 1.0);
}

// A road: asphalt with drifts of snow banked on it, and the lines along its sides the yellow of
// its dashes, which shows against snow, kept clear.
vec3 tundraRoad(Surface s) {
  vec3 col = asphalt(s);
  vec2 q = (floor(s.at.xz / ${TEXEL}) + 0.5) * ${TEXEL};
  float depth = tundraDrift(q, s.across);
  float rise = tundraDrift(q + ${SUNWARD}, s.across) - depth;
  col = mix(depth > 0.0 ? ${c.snow} : col, tundraBank(col, ${c.snow}, depth, rise), s.detail);
  return roadSides(col, s, ${c.line});
}

// The drop's face: dark rock in beds, snow lying along each bed's ledge, under a lip of snow with
// icicles hanging from it.
vec3 tundraFace(Surface s) {
  float along = abs(s.normal.x) >= abs(s.normal.z) ? s.at.z : s.at.x;
  vec2 t = floor(vec2(along, s.at.y) / ${TEXEL});
  vec2 f = (t + 0.5) * ${TEXEL};
  float bed = (f.y + 1.6 * vnoise(vec2(f.x / 11.0, 3.0))) / 1.3;
  vec3 col = mix(${c.rockDark}, ${c.rock}, hash21(vec2(floor(bed), 7.0)));
  if (fract(bed) > 0.84) col = mix(col, ${c.snowShade}, s.detail);
  if (hash21(t) > 0.9) col = mix(col, ${c.rockDark}, s.detail);
  if (s.at.y > -0.4 && s.at.y < 0.0) return ${c.snow};
  float hang = 0.4 + 1.5 * hash21(vec2(t.x, 5.0)) * step(0.55, hash21(vec2(t.x, 11.0)));
  return s.at.y > -hang && s.at.y < 0.0 ? mix(col, ${c.icicle}, s.detail) : col;
}

// What a road stands on: concrete, poured in panels, rimed along its top, in shade under a deck.
vec3 tundraWall(Surface s) {
  if (s.normal.y < -0.5) return ${c.concreteDark} * 0.8;
  float along = abs(s.normal.x) >= abs(s.normal.z) ? s.at.z : s.at.x;
  vec2 f = floor(vec2(along, s.at.y) / ${TEXEL});
  vec3 col = hash21(floor(vec2(along / 4.0, 3.0))) > 0.5 ? ${c.concrete} : mix(${c.concrete}, ${c.concreteDark}, 0.5);
  if (hash21(f) > 0.9) col = mix(col, ${c.concreteDark}, s.detail);
  return mix(col, ${c.joint}, gridLine1(along, 4.0, 0.05) * s.detail);
}

vec3 tundraGround(Surface s) {
  if (s.part > 4.5) return tundraWall(s);
  if (s.part > 3.5) return tundraFace(s);
  if (s.part > 2.5) return mix(${c.kerb}, ${c.kerbDark}, gridLine(s.at.xz, 2.0, 0.04) * s.detail);
  if (s.part > 1.5) return tundraWild(s.at.xz, s.detail);
  if (s.part > 0.5) return tundraRoad(s);
  return tundraSnow(s.at.xz, s.detail);
}
`;

export const TUNDRA: Day = {
  noon: {
    zenith: [0.27, 0.5, 0.8],
    horizon: [0.8, 0.89, 0.96],
    haze: [0.78, 0.85, 0.92],
    fog: [0.64, 0.74, 0.87],
    key: [0.95, 0.97, 1],
    fill: [0.66, 0.76, 0.94],
    bounce: [0.5, 0.56, 0.66],
    ground: [0.94, 0.94, 0.94],
    sun: [1, 0.98, 0.9],
    cloud: [1, 1, 1],
    cloudShade: [0.76, 0.82, 0.92],
  },
  twilight: {
    zenith: [0.08, 0.14, 0.32],
    horizon: [0.86, 0.6, 0.42],
    haze: [0.46, 0.46, 0.56],
    fog: [0.3, 0.33, 0.46],
    key: [1, 0.8, 0.66],
    fill: [0.42, 0.5, 0.74],
    bounce: [0.26, 0.3, 0.4],
    ground: [0.62, 0.56, 0.6],
    sun: [1, 0.66, 0.36],
    cloud: [0.96, 0.7, 0.56],
    cloudShade: [0.36, 0.36, 0.52],
  },
  ground: GROUND,
  cover: { height: MOUNDS.height, lies: heaped, covers: snowy, footfall: 'snow' },
  caps: C.snowLight,
  air: {
    colour: [0.72, 0.8, 0.93],
    wind: [1.1, -0.5],
    falling: { flecks: 2400, speed: 1.3, size: 0.055, spells: { every: 6, lasts: 3 } },
    whisks: { every: [6, 14], seconds: [1.2, 2.2], speed: 7 },
  },
  map: {
    outside: css(C.driftDark),
    floor: css(C.snow),
    road: css(ROAD.asphalt),
    roadSide: null,
    grid: null,
    edge: css(C.kerbDark),
    deck: css(ROAD.asphaltLight),
    climb: css(ROAD.line, 0.85),
    dull: css(C.screeDark, 0.72),
    lit: css(ROAD.line, 0.2),
  },
};
