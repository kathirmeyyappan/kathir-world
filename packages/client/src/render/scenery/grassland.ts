// Grassland: turf in tussocks with flowers out in it and a patch of bare earth here and there,
// asphalt roads with a dashed yellow line down the middle, dry scrub and stones on the ground past
// the edge, and under a pale blue sky.
import type { Day } from './days';

type Rgb = readonly [number, number, number];
const glsl = (rgb: Rgb): string => `vec3(${rgb.map((v) => v.toFixed(3)).join(', ')})`;
const css = (rgb: Rgb, alpha = 1): string => `rgba(${rgb.map((v) => Math.round(v * 255)).join(', ')}, ${alpha})`;

// Its ground's colours, a few to each surface, as a pixel texture's are.
const C = {
  grass: [0.25, 0.47, 0.16],
  grassDark: [0.19, 0.39, 0.14],
  grassLight: [0.38, 0.58, 0.2],
  grassDeep: [0.13, 0.3, 0.12],
  daisy: [0.95, 0.94, 0.86],
  buttercup: [0.95, 0.8, 0.22],
  dirt: [0.5, 0.39, 0.23],
  dirtDark: [0.42, 0.33, 0.19],
  pebble: [0.62, 0.53, 0.38],
  straw: [0.52, 0.47, 0.27],
  strawDark: [0.42, 0.39, 0.22],
  dry: [0.4, 0.31, 0.21],
  dryDark: [0.3, 0.23, 0.16],
  stone: [0.5, 0.5, 0.48],
  stoneDark: [0.36, 0.36, 0.36],
  asphalt: [0.2, 0.21, 0.23],
  asphaltLight: [0.27, 0.28, 0.3],
  asphaltDark: [0.15, 0.16, 0.18],
  dash: [0.93, 0.74, 0.16],
  line: [0.88, 0.88, 0.84],
  rumble: [0.78, 0.16, 0.13],
  kerb: [0.7, 0.69, 0.64],
  kerbDark: [0.52, 0.51, 0.48],
  soil: [0.27, 0.19, 0.12],
  rock: [0.5, 0.43, 0.34],
  rockDark: [0.36, 0.3, 0.25],
  seam: [0.24, 0.2, 0.17],
  concrete: [0.56, 0.56, 0.54],
  concreteDark: [0.46, 0.46, 0.45],
  joint: [0.33, 0.33, 0.33],
} as const;
const c = Object.fromEntries(Object.entries(C).map(([name, rgb]) => [name, glsl(rgb)])) as Record<
  keyof typeof C,
  string
>;

const TEXEL = '0.2'; // metres to a texel of the ground

const GROUND = `
// Turf: tussocks of darker grass with flowers scattered through it in drifts, and bare earth where
// a slow noise runs high, the grass thinning out round each patch.
vec3 grasslandTurf(vec2 p, float detail) {
  vec2 t = floor(p / ${TEXEL});
  vec2 q = (t + 0.5) * ${TEXEL};
  float speck = hash21(t);
  float mottle = vnoise(q / 4.0 + 17.0);
  float bare = fbm(q / 24.0) + (mottle - 0.5) * 0.14;
  vec3 far = mix(
    mix(${c.grassDark}, ${c.grass}, smoothstep(0.35, 0.65, mottle)),
    mix(${c.dirtDark}, ${c.dirt}, smoothstep(0.35, 0.65, mottle)),
    smoothstep(0.685, 0.735, bare));
  if (detail <= 0.0) return far;
  vec3 grass = mottle > 0.5 ? ${c.grass} : ${c.grassDark};
  if (vnoise(q / 1.3 + 31.0) > 0.66) grass = speck > 0.45 ? ${c.grassDeep} : ${c.grassDark};
  else if (speck > 0.9) grass = ${c.grassLight};
  else if (speck < 0.08) grass = ${c.grassDeep};
  float flower = hash21(t + 53.0);
  if (flower > 0.992 && mottle > 0.56) grass = flower > 0.996 ? ${c.daisy} : ${c.buttercup};
  vec3 dirt = mottle > 0.5 ? ${c.dirt} : ${c.dirtDark};
  if (speck > 0.95) dirt = ${c.pebble};
  // 0 where the grass is whole, 1 where there's none; a bare texel out in the grass is worn turf,
  // nearer the grass's own colour than the earth's, which alone on green reads as a stain.
  float thin = (bare - 0.67) / 0.08;
  vec3 worn = mix(grass, dirt, clamp(thin * 1.4 - 0.2, 0.25, 1.0));
  return mix(far, speck < thin ? worn : grass, detail);
}

// The ground nothing is kept on: dry straw, cracked earth, and stones lying about.
vec3 grasslandWild(vec2 p, float detail) {
  vec2 t = floor(p / ${TEXEL});
  vec2 q = (t + 0.5) * ${TEXEL};
  float speck = hash21(t + 91.0);
  float mottle = vnoise(q / 5.0 + 3.0);
  float bare = fbm(q / 32.0 + 40.0) + (mottle - 0.5) * 0.2;
  float stones = vnoise(q / 1.7 + 60.0) * (0.6 + 0.4 * vnoise(q / 13.0));
  vec3 far = mix(
    mix(${c.strawDark}, ${c.straw}, smoothstep(0.35, 0.65, mottle)),
    mix(${c.dryDark}, ${c.dry}, smoothstep(0.35, 0.65, mottle)),
    smoothstep(0.47, 0.53, bare));
  if (detail <= 0.0) return far;
  vec3 straw = mottle > 0.5 ? ${c.straw} : ${c.strawDark};
  vec3 dry = mottle > 0.5 ? ${c.dry} : ${c.dryDark};
  if (speck > 0.93) dry = ${c.dryDark};
  float thin = (bare - 0.44) / 0.12;
  vec3 near = speck < thin ? dry : straw;
  if (stones > 0.62) near = speck > 0.7 ? ${c.stone} : ${c.stoneDark};
  return mix(far, near, detail);
}

vec3 grasslandRoad(Surface s) {
  vec2 p = s.at.xz;
  vec2 t = floor(p / ${TEXEL});
  float speck = hash21(t + 7.0);
  float worn = vnoise(p / 6.0 + 5.0);
  vec3 col = mix(${c.asphalt}, ${c.asphaltLight}, 0.35 * smoothstep(0.5, 0.8, worn));
  if (speck > 0.93) col = mix(col, ${c.asphaltLight}, 0.5 * s.detail);
  else if (speck < 0.1) col = mix(col, ${c.asphaltDark}, 0.5 * s.detail);
  float soft = fwidth(s.across);
  col = mix(col, ${c.dash}, s.dash * (1.0 - smoothstep(0.2 - soft, 0.2 + soft, s.across)));
  col = mix(col, ${c.line}, s.edge);
  // A track's side is a rumble strip, red and white by turns.
  float blocks = mod(floor(p.x / 1.5) + floor(p.y / 1.5), 2.0);
  return mix(col, blocks > 0.5 ? ${c.rumble} : ${c.line}, s.border);
}

// The drop's face: rock in beds a metre or so thick, wavering along it, under a lip of soil.
vec3 grasslandFace(Surface s) {
  float along = abs(s.normal.x) >= abs(s.normal.z) ? s.at.z : s.at.x;
  vec2 f = (floor(vec2(along, s.at.y) / ${TEXEL}) + 0.5) * ${TEXEL};
  float bed = (f.y + 1.6 * vnoise(vec2(f.x / 11.0, 3.0))) / 1.3;
  float tone = hash21(vec2(floor(bed), 7.0));
  vec3 col = mix(${c.rockDark}, ${c.rock}, tone);
  if (fract(bed) < 0.14) col = mix(col, ${c.seam}, s.detail);
  if (hash21(floor(f / ${TEXEL})) > 0.9) col = mix(col, ${c.rockDark}, s.detail);
  return s.at.y < 0.0 && s.at.y > -0.5 ? ${c.soil} : col;
}

// What a road stands on: concrete, poured in panels, in shade under a deck.
vec3 grasslandWall(Surface s) {
  if (s.normal.y < -0.5) return ${c.concreteDark} * 0.8;
  float along = abs(s.normal.x) >= abs(s.normal.z) ? s.at.z : s.at.x;
  vec2 f = floor(vec2(along, s.at.y) / ${TEXEL});
  vec3 col = hash21(floor(vec2(along / 4.0, 3.0))) > 0.5 ? ${c.concrete} : mix(${c.concrete}, ${c.concreteDark}, 0.5);
  if (hash21(f) > 0.9) col = mix(col, ${c.concreteDark}, s.detail);
  return mix(col, ${c.joint}, gridLine1(along, 4.0, 0.05) * s.detail);
}

vec3 grasslandGround(Surface s) {
  if (s.part > 4.5) return grasslandWall(s);
  if (s.part > 3.5) return grasslandFace(s);
  if (s.part > 2.5) return mix(${c.kerb}, ${c.kerbDark}, gridLine(s.at.xz, 2.0, 0.04) * s.detail);
  if (s.part > 1.5) return grasslandWild(s.at.xz, s.detail);
  if (s.part > 0.5) return grasslandRoad(s);
  return grasslandTurf(s.at.xz, s.detail);
}
`;

export const GRASSLAND: Day = {
  noon: {
    zenith: [0.2, 0.42, 0.8],
    horizon: [0.62, 0.78, 0.92],
    haze: [0.66, 0.76, 0.8],
    fog: [0.5, 0.62, 0.72],
    key: [1, 0.96, 0.88],
    fill: [0.62, 0.72, 0.9],
    bounce: [0.2, 0.3, 0.12],
    ground: [1, 1, 1],
    sun: [1, 0.96, 0.8],
    cloud: [0.98, 0.98, 1],
    cloudShade: [0.72, 0.78, 0.9],
  },
  twilight: {
    zenith: [0.1, 0.11, 0.3],
    horizon: [0.9, 0.42, 0.26],
    haze: [0.5, 0.36, 0.38],
    fog: [0.3, 0.24, 0.34],
    key: [1, 0.72, 0.55],
    fill: [0.5, 0.45, 0.7],
    bounce: [0.14, 0.16, 0.1],
    ground: [0.7, 0.52, 0.5],
    sun: [1, 0.55, 0.25],
    cloud: [0.98, 0.6, 0.45],
    cloudShade: [0.42, 0.3, 0.46],
  },
  ground: GROUND,
  map: {
    outside: css(C.strawDark),
    floor: css(C.grass),
    road: css(C.asphalt),
    roadSide: null,
    grid: null,
    edge: css(C.kerb),
    deck: css(C.asphaltLight),
    climb: css(C.line, 0.85),
    dull: css(C.dryDark, 0.72),
    lit: css(C.line, 0.2),
  },
};
