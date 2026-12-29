// What the YAML Mines look like, in the ground's own shader (shaders.ts, MINES), so the hill is the
// day's ground risen in facets and the cave's rock is painted in the same texels: dark slate in broad
// beds, each facet of it as light as it lies, with seams of mineral through it that shine by
// themselves, their colour drifting from green to teal and back across the whole of the cave and,
// very slowly, with time. By night they're most of what there is to see by, and the ground's grid is
// carried on in there, faintly; by day the rock has a light of its own and they shine less.
import { MINES_YAW, atMines } from '@world/shared';
import { TEXEL, glslOf } from '../scenery/colours';
import type { Underground } from '../scenery/days';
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

// Needs `time`, `daylight` and `dayLight`, the texels' noise, the lattice's and the grid (shaders.ts).
export const MINES_LOOK = `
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

// Whatever of the mines isn't the hill's ground, \`of\` what (facets.ts), with \`sky\` of the daylight on it.
vec3 minesRock(float of, float sky) {
  float night = minesNight();
  vec3 n = vPlanNormal;
  if (of > ${f1(OF.lantern - 0.5)}) return ${c.flame} * (abs(n.y) > 0.5 ? 0.35 : 1.25);
  if (of > ${f1(OF.light - 0.5)}) {
    // A shine runs along them.
    float run = fract(vPlan.x * 0.03 - time * 0.1);
    float shine = smoothstep(0.86, 0.95, run) * (1.0 - smoothstep(0.95, 1.0, run));
    return ${c.green} * (n.z < -0.5 ? 0.92 : 0.5) + 0.45 * shine;
  }

  // Lit from all round, more from above than below, and by whatever of the day gets in.
  vec3 light = mix(${c.glowDay}, ${c.glowNight}, night) * (0.74 + 0.3 * n.y + 0.2 * n.x - 0.12 * n.z);
  light += vLamps.rgb;
  light += sky * mix(dayLight, ${c.nightLight}, night) * (0.72 + 0.2 * n.y - 0.24 * n.z);
  light *= vLamps.a;

  if (of > ${f1(OF.stone - 0.5)}) {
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
