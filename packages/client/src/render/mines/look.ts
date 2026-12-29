// What the YAML Mines look like, in the ground's own shader (shaders.ts, MINES), so the hill is the
// day's ground risen in facets and the cave's rock is painted in the same texels: dark slate in broad
// beds, each facet of it as light as it lies, with seams of mineral through it that shine by
// themselves, their colour drifting from green to teal and back across the whole of the cave and,
// very slowly, with time. By night they're most of what there is to see by, and the ground's grid is
// carried on in there, faintly; by day the rock has a light of its own and they shine less.
import { MINES_CARPET, MINES_YAW, atMines } from '@world/shared';
import { TEXEL, glslOf } from '../scenery/colours';
import type { Underground } from '../scenery/days';
import { PAINTINGS, onAtlas } from './art';
import { OF, SEAM } from './facets';

// The ground shader's `side` for the mines' meshes (rock.ts), whose uv is what a facet is of (OF) and
// how much of the daylight gets there, and whose colour is the light of the lamps on it and how much
// of all light does.
export const HILL_SIDE = 4;

// What anyone in there is lit by, and what they fade to.
export const MINES_AIR: Underground = {
  night: { fog: [0.008, 0.024, 0.026], key: [0.5, 0.86, 0.66], fill: [0.3, 0.52, 0.5], bounce: [0.1, 0.26, 0.2] },
  day: { fog: [0.022, 0.036, 0.036], key: [0.86, 0.92, 0.8], fill: [0.46, 0.55, 0.52], bounce: [0.2, 0.3, 0.24] },
  deep: 14,
};
const { night, day } = MINES_AIR;

const c = glslOf({
  rock: [0.27, 0.32, 0.33],
  rockDark: [0.17, 0.205, 0.22],
  stone: [0.2, 0.225, 0.235],
  joint: [0.09, 0.1, 0.11],
  green: [0.36, 0.95, 0.3],
  teal: [0.1, 0.8, 0.72],
  flame: [1, 0.72, 0.3],
  carpet: [0.84, 0.71, 0.52],
  carpetDark: [0.52, 0.41, 0.29],
  cloth: [0.13, 0.42, 0.2],
  slats: [0.3, 0.56, 0.26],
  wood: [0.42, 0.27, 0.16],
  metal: [0.17, 0.19, 0.21],
  shell: [0.74, 0.69, 0.57],
  screen: [0.012, 0.045, 0.04],
  white: [0.86, 0.95, 0.88],
  ochre: [0.72, 0.3, 0.12],
  charcoal: [0.045, 0.04, 0.04],
  chalk: [0.9, 0.86, 0.74],
  // The cave's own light, by night and by day, and what it fades to.
  glowNight: [0.24, 0.36, 0.38],
  glowDay: [0.55, 0.6, 0.57],
  darkNight: night.fog,
  darkDay: day.fog,
  // What of the night's light comes in by the ways in.
  nightLight: [0.18, 0.26, 0.4],
});

const DRIFT = 80; // metres from one end of the minerals' colours to the other
const TURN = 240; // seconds they take to drift there and back

const f1 = (v: number) => v.toFixed(1);
const { x: X, z: Z } = atMines(0, 0);
const [COS, SIN] = [Math.cos(MINES_YAW).toFixed(6), Math.sin(MINES_YAW).toFixed(6)];
// A way across the world's floor turned to the plan's.
const turned = (v: string) => `vec3(${v}.x * ${COS} - ${v}.z * ${SIN}, ${v}.y, ${v}.x * ${SIN} + ${v}.z * ${COS})`;

export const MINES_VERTEX = {
  head: `
attribute vec4 color;
varying vec3 vPlan; // where it is on the mines' plan, u, up and v
varying vec3 vPlanNormal;
varying vec4 vLamps;
`,
  main: `
  vec3 off = vWorld - vec3(${X.toFixed(4)}, 0.0, ${Z.toFixed(4)});
  vPlan = ${turned('off')};
  vPlanNormal = ${turned('vNormal')};
  vLamps = color;
`,
};

const isOf = (kind: number) => `(of > ${f1(kind - 0.5)} && of < ${f1(kind + 0.5)})`;
// Where a pixel is across a painting and down it, and where on the atlas that is.
const paintingAt = ({ region, axis, left, right, low, high }: (typeof PAINTINGS)[number]): string => {
  const [[x0, y0], [x1, y1]] = [onAtlas(region, 0, 0), onAtlas(region, 1, 1)];
  const v2 = (a: number, b: number) => `vec2(${a.toFixed(5)}, ${b.toFixed(5)})`;
  return `
    s = (vec2(vPlan.${axis === 0 ? 'x' : 'z'}, vPlan.y) - ${v2(left, high)}) / ${v2(right - left, low - high)};
    at = ${v2(x0, y0)} + s * ${v2(x1 - x0, y1 - y0)};`;
};

// Needs `time`, `daylight` and `dayLight`, the texels' noise, the lattice's and the grid (shaders.ts).
export const MINES_LOOK = `
uniform sampler2D minesArt; // every picture in there (art.ts), once the inside is here
varying vec3 vPlan;
varying vec3 vPlanNormal;
varying vec4 vLamps;

float hash31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1137, 0.1379));
  p += dot(p, p.yzx + 19.19);
  return fract((p.x + p.y) * p.z);
}

float minesNight() {
  return 1.0 - smoothstep(0.3, 0.7, daylight);
}

// The minerals' colour at a spot.
vec3 minesMineral(vec3 at) {
  float t = abs(fract(dot(at, vec3(0.8, 1.3, 0.6)) / ${f1(2 * DRIFT)} + time / ${f1(TURN)}) * 2.0 - 1.0);
  return mix(${c.green}, ${c.teal}, smoothstep(0.25, 0.75, t));
}

// How far off the nearest seam of them the pixel is, in metres, and how far it reaches there
// (facets.ts, offSeam): most are a line, and one in a few a lode.
vec2 minesSeam() {
  vec2 p = vec2(vPlan.x + 0.7 * vPlan.y, vPlan.z - 0.4 * vPlan.y) / ${f1(SEAM.side)};
  vec2 i = floor(p);
  vec2 t = p - i;
  const vec2 shift = vec2(${SEAM.shift.map(f1).join(', ')});
  float b = latticeCell(i + vec2(1.0, 0.0), shift).x;
  float c = latticeCell(i + vec2(0.0, 1.0), shift).x;
  bool far = t.x + t.y >= 1.0;
  float corner = latticeCell(far ? i + 1.0 : i, shift).x;
  vec2 rise = far ? vec2(c, b) - corner : vec2(b, c) - corner;
  if (far) t = 1.0 - t;
  float off = abs(corner + dot(rise, t) - 0.5) / max(0.05, length(rise)) * ${f1(SEAM.side)};
  float lode = hash21(i + float(far) * 0.5);
  return vec2(off, lode < 0.3 ? 0.0 : lode < 0.8 ? 0.09 : 0.26);
}

// A screen of code going by, or in one of three a graph of something: \`p\` across it and down.
vec3 minesScreen(vec2 p, float seed) {
  bool old = seed > 39.5; // green alone
  vec3 ink = old ? ${c.green} : ${c.teal};
  vec3 col = ${c.screen};
  if (!old && fract(seed * 0.37) > 0.66) {
    vec2 bars = vec2(18.0, 12.0);
    float bar = floor(p.x * bars.x);
    float high = 0.15 + 0.7 * vnoise(vec2((bar + floor(time * 3.0)) * 0.35, seed));
    float lit = step(1.0 - p.y, high) * step(0.22, fract(p.x * bars.x)) * step(0.2, fract(p.y * bars.y));
    return mix(col, mix(ink, ${c.flame}, step(0.72, 1.0 - p.y)), lit * 0.9);
  }
  float rows = old ? 9.0 : 15.0;
  float cols = old ? 20.0 : 40.0;
  float line = floor(p.y * rows);
  float row = line + floor(time * (1.0 + 3.0 * hash21(vec2(seed, 3.0))));
  float cell = floor(p.x * cols - 1.0);
  float from = 2.0 * floor(3.5 * hash21(vec2(row, seed)));
  float wide = cols * (0.15 + 0.6 * hash21(vec2(row, seed + 9.0)));
  float word = floor((cell + 7.0 * hash21(vec2(row, 1.0))) / 5.0);
  float lit = step(from, cell) * step(cell, from + wide) * step(0.16, hash21(vec2(cell + 41.0 * row, seed)));
  lit *= step(0.25, fract(p.y * rows)) * step(fract(p.y * rows), 0.8);
  float kind = hash21(vec2(word + 13.0 * row, seed));
  vec3 colour = old ? ink : kind < 0.45 ? ${c.white} * 0.8 : kind < 0.75 ? ink : kind < 0.9 ? ${c.green} : ${c.flame};
  return mix(col, colour, lit) + ink * 0.05 * (1.0 - p.y);
}

// The front of a rack: a unit to each row, its lights blinking.
vec3 minesRack(vec2 p, float seed) {
  vec2 grid = vec2(14.0, 18.0);
  vec2 cell = floor(p * grid);
  vec2 f = fract(p * grid);
  vec3 col = ${c.metal} * (0.24 + 0.2 * step(0.12, f.y));
  float h = hash21(cell + 17.0 * seed);
  bool lamp = cell.x > 0.5 && cell.x < 8.5 && h > 0.35;
  if (lamp && abs(f.x - 0.5) < 0.28 && abs(f.y - 0.55) < 0.24) {
    float on = step(0.45, hash21(cell + seed + floor(time * (1.0 + 7.0 * h) + 9.0 * h)));
    col = mix(col, (h > 0.93 ? ${c.flame} : h > 0.7 ? ${c.teal} : ${c.green}), 0.12 + 0.88 * on);
  }
  return col;
}

// Whatever in there shines by itself.
vec3 minesShining(float of, vec3 n, float night) {
  if (${isOf(OF.lantern)}) return ${c.flame} * (abs(n.y) > 0.5 ? 0.35 : 1.25);
  if (${isOf(OF.light)}) {
    // A shine runs along them.
    float run = fract(vPlan.x * 0.03 - time * 0.1);
    float shine = smoothstep(0.86, 0.95, run) * (1.0 - smoothstep(0.95, 1.0, run));
    return ${c.green} * (n.z < -0.5 ? 0.92 : 0.5) + 0.45 * shine;
  }
  if (${isOf(OF.crystal)}) {
    // Clearer toward its point, each face as light as it lies, with its edges caught.
    float edge = abs(vLamps.g - 0.5) * 2.0;
    float shade = 0.62 + 0.24 * n.y + 0.2 * n.x - 0.16 * n.z;
    vec3 col = minesMineral(vPlan) * shade * (0.3 + 0.75 * vLamps.r) * mix(0.9, 1.05, night);
    return col + ${c.white} * (0.22 * smoothstep(0.8, 1.0, edge) * vLamps.r + 0.1 * smoothstep(0.7, 1.0, vLamps.r));
  }
  if (${isOf(OF.code)}) return minesScreen(vLamps.rg, vLamps.b);
  if (${isOf(OF.leds)}) return minesRack(vLamps.rg, vLamps.b);
  vec4 shown = texture2D(minesArt, vLamps.rg);
  float pulse = shown.a > 0.05 ? smoothstep(0.7, 1.0, fract(shown.a - time * 0.7)) : 0.0;
  return shown.rgb * (1.0 + 0.9 * pulse) + 0.25 * pulse * step(0.25, max(shown.r, max(shown.g, shown.b)));
}

// What the furniture is made of.
vec3 minesFurnished(float of, vec3 n) {
  float fine = hash31(floor((vPlan - 0.01 * n) / 0.05));
  if (${isOf(OF.carpet)}) {
    vec2 in_ = min(vPlan.xz - vec2(${f1(MINES_CARPET.u[0])}, ${f1(MINES_CARPET.v[0])}), vec2(${f1(MINES_CARPET.u[1])}, ${f1(MINES_CARPET.v[1])}) - vPlan.xz);
    float edge = min(in_.x, in_.y);
    float band = step(0.45, edge) * step(edge, 0.75) + step(0.95, edge) * step(edge, 1.05);
    return mix(${c.carpet}, ${c.carpetDark}, 0.75 * band) * (0.9 + 0.12 * fine);
  }
  if (${isOf(OF.cloth)}) return ${c.cloth} * (0.88 + 0.24 * fine);
  if (${isOf(OF.slats)}) return ${c.slats} * (0.92 + 0.14 * fine);
  if (${isOf(OF.wood)}) {
    float grain = vnoise(vec2((vPlan.x + vPlan.z) * 1.6, 0.0) + vPlan.y * vec2(3.0, 11.0));
    return ${c.wood} * (0.82 + 0.36 * grain);
  }
  if (${isOf(OF.metal)}) return ${c.metal};
  if (${isOf(OF.keys)} && n.y > 0.5) {
    vec2 key = abs(fract(vPlan.xz / 0.04) - 0.5);
    return mix(${c.shell}, ${c.metal}, 0.7 * step(max(key.x, key.y), 0.36));
  }
  return ${c.shell} * (0.95 + 0.08 * fine);
}

// Rock where one of the paintings is on it, worn where the rock's grain stands up, and how far in
// from the painting's edge the pixel is, a share of the way to where it's all there.
vec4 minesPainted(float k, vec3 col, vec3 light) {
  vec2 s;
  vec2 at;
  ${PAINTINGS.map((painting, k) => `if (k < ${k}.5) {${paintingAt(painting)}\n  }`).join(' else ')}
  float edge = min(min(s.x, s.y), min(1.0 - s.x, 1.0 - s.y));
  float in_ = step(0.0, edge);
  vec3 paint = texture2D(minesArt, at).rgb * in_ * (0.7 + 0.3 * step(0.3, hash31(floor(vPlan / 0.07))));
  light = light * 1.1 + 0.36;
  col = mix(col, ${c.ochre} * light, paint.r);
  col = mix(col, ${c.charcoal} * light, paint.g);
  return vec4(mix(col, ${c.chalk} * light, paint.b), smoothstep(0.0, 0.08, edge));
}

// Whatever of the mines isn't the hill's ground, \`of\` what (facets.ts), with \`sky\` of the daylight on it.
vec3 minesRock(float of, float sky) {
  float night = minesNight();
  vec3 n = vPlanNormal;
  if (of > ${f1(OF.light - 0.5)} && of < ${f1(OF.picture + 0.5)}) return minesShining(of, n, night);

  // Lit from all round, more from above than below, and by whatever of the day gets in.
  vec3 light = mix(${c.glowDay}, ${c.glowNight}, night) * (0.74 + 0.3 * n.y + 0.2 * n.x - 0.12 * n.z);
  light += vLamps.rgb;
  light += sky * mix(dayLight, ${c.nightLight}, night) * (0.72 + 0.2 * n.y - 0.24 * n.z);
  light *= vLamps.a;

  if (of > ${f1(OF.carpet - 0.5)} && of < ${f1(OF.painted - 0.5)}) {
    // In lamplight more than the cave's own, so its colours are its own.
    light = mix(light, vec3(dot(light, vec3(0.36, 0.38, 0.26))), 0.7);
    return minesFurnished(of, n) * 1.5 * light / (0.5 + light);
  }
  if (${isOf(OF.stone)}) {
    // Dressed stone, in courses.
    vec2 f = abs(n.x) > 0.5 ? vPlan.zy : abs(n.y) > 0.5 ? vPlan.xz : vPlan.xy;
    float joints = gridLine1(f.y + 0.35, 1.5, 0.05);
    return mix(${c.stone}, ${c.joint}, joints) * light * 1.2;
  }

  // From a little under the surface, so one that lies along the texels' edges is wholly in them.
  vec3 q = (floor((vPlan - 0.03 * n) / ${TEXEL}) + 0.5) * ${TEXEL};
  // Broad beds, wavering, each a shade of its own.
  float bed = (q.y + 1.8 * vnoise(q.xz / 13.0)) / 2.6;
  float speck = hash31(q * 5.0);
  float shade = 0.1 + 0.75 * hash21(vec2(floor(bed), 7.0)) + 0.08 * (step(0.88, speck) - step(speck, 0.1));
  vec3 col = mix(${c.rockDark}, ${c.rock}, shade) * light * 1.75;

  vec2 seam = minesSeam();
  if (of > ${f1(OF.painted - 0.5)}) {
    vec4 painted = minesPainted(of - ${f1(OF.painted)}, col, light);
    col = painted.rgb;
    seam.y *= 1.0 - painted.a; // the seams thin out to nothing at one
  }
  float soft = min(fwidth(seam.x), length(fwidth(vPlan))); // it steps from one triangle of theirs to the next
  if (seam.y > 0.0 && seam.x < seam.y + soft) {
    float in_ = 1.0 - smoothstep(seam.y - soft, seam.y + soft, seam.x);
    float core = 1.0 - smoothstep(0.35 * seam.y - soft, 0.35 * seam.y + soft, seam.x);
    vec3 mineral = minesMineral(vPlan) * (0.5 + 0.5 * core) * mix(0.8, 1.0, night) + 0.2 * core;
    col = mix(col, mineral, in_);
  }
  // The ground's grid, by night.
  if (night > 0.0) col += ${c.green} * surfaceGridLine(vPlan, n, 2.0, 0.03) * 0.07 * night * vLamps.a;
  return col;
}

// How light a facet of the hill is that leans \`toward\` the light.
float hillShade(float toward) {
  return 0.66 + 0.44 * toward;
}

// What the cave fades to \`dist\` off where \`sky\` of the daylight reaches: its own dark, and from far
// enough off to see it in no more than outline, what the rest of the world does.
vec3 minesFog(float sky, float dist) {
  vec3 dark = mix(${c.darkNight}, ${c.darkDay}, 1.0 - minesNight());
  return mix(dark, fogColor, max(smoothstep(0.05, 0.6, sky), smoothstep(50.0, 130.0, dist)));
}
`;
