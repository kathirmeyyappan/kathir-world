// What the YAML Mines look like, in the ground's own shader (shaders.ts), so the hill is the day's
// ground risen and the cave's rock begins where that gives out: dark rock in texels, with seams of
// mineral through it that shine by themselves, their colour drifting from violet through plum to
// dark orange across the whole of the cave and, very slowly, with time. By night they're all there
// is to see by; by day the rock has a warmth of its own and they shine less.
import { TEXEL, glslOf } from '../scenery/colours';
import type { Underground } from '../scenery/days';

// The ground shader's `side` for the mines' meshes (rock.ts), whose uv is how much of a spot is the
// cave's rock rather than the hill's ground, and how much of the daylight gets there.
export const HILL_SIDE = 4;

// What anyone in there is lit by, and what they fade to.
export const MINES_AIR: Underground = {
  night: { fog: [0.022, 0.016, 0.04], key: [0.62, 0.42, 0.86], fill: [0.42, 0.34, 0.62], bounce: [0.34, 0.18, 0.2] },
  day: { fog: [0.05, 0.036, 0.045], key: [0.9, 0.72, 0.66], fill: [0.52, 0.45, 0.5], bounce: [0.4, 0.26, 0.2] },
  deep: 14,
};
const { night, day } = MINES_AIR;

const c = glslOf({
  rock: [0.33, 0.29, 0.31],
  rockDark: [0.19, 0.165, 0.19],
  violet: [0.42, 0.2, 0.95],
  plum: [0.78, 0.2, 0.62],
  orange: [0.95, 0.42, 0.12],
  // The cave's own light, by night and by day, and what it fades to.
  glowNight: [0.26, 0.2, 0.43],
  glowDay: [0.36, 0.3, 0.31],
  darkNight: night.fog,
  darkDay: day.fog,
  // What of the night's light comes in by the ways in.
  nightLight: [0.12, 0.17, 0.3],
});

const DRIFT = 90; // metres from one end of the minerals' colours to the other
const TURN = 240; // seconds they take to drift there and back

// Needs `time`, `daylight` and `dayLight`, and the texels' noise (shaders.ts).
export const MINES_LOOK = `
float hash31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1137, 0.1379));
  p += dot(p, p.yzx + 19.19);
  return fract((p.x + p.y) * p.z);
}

float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec2 o = vec2(0.0, 1.0);
  return mix(
    mix(mix(hash31(i), hash31(i + o.yxx), f.x), mix(hash31(i + o.xyx), hash31(i + o.yyx), f.x), f.y),
    mix(mix(hash31(i + o.xxy), hash31(i + o.yxy), f.x), mix(hash31(i + o.xyy), hash31(i + o.yyy), f.x), f.y),
    f.z);
}

// The minerals' colour at a spot.
vec3 minesMineral(vec3 at) {
  float t = abs(fract(dot(at, vec3(0.8, 1.3, 0.6)) / ${(2 * DRIFT).toFixed(1)} + time / ${TURN.toFixed(1)}) * 2.0 - 1.0) * 2.0;
  return t < 1.0 ? mix(${c.violet}, ${c.plum}, t) : mix(${c.plum}, ${c.orange}, t - 1.0);
}

// The cave's rock at a spot, with \`sky\` of the daylight on it.
vec3 minesRock(vec3 at, vec3 n, float sky) {
  // From a little under the surface, so one that lies along the texels' edges is wholly in them.
  vec3 t = floor((at - 0.03 * n) / ${TEXEL});
  vec3 q = (t + 0.5) * ${TEXEL};
  float speck = hash31(t);
  float lump = vnoise3(q / vec3(3.4, 1.9, 3.4));
  vec3 rock = mix(${c.rockDark}, ${c.rock}, smoothstep(0.3, 0.7, lump));
  if (speck > 0.92) rock *= 1.3;
  else if (speck < 0.1) rock *= 0.72;
  // A seam runs where a wide noise crosses its middle, broader where the rock is paler.
  float off = abs(vnoise3(q / 8.0 + 31.0) - 0.5);
  float seam = 1.0 - smoothstep(0.012, 0.02 + 0.05 * lump, off + 0.02 * speck);
  vec3 mineral = minesMineral(at);
  float night = 1.0 - smoothstep(0.3, 0.7, daylight);
  // Lit from all round, more from above than below, and by whatever of the day gets in.
  float round = 0.72 + 0.28 * n.y + 0.12 * dot(n.xz, vec2(0.6, -0.8));
  vec3 light = mix(${c.glowDay}, ${c.glowNight}, night) * (0.75 + mineral * 1.1) * round;
  light += sky * mix(dayLight, ${c.nightLight}, night) * (0.8 + 0.2 * n.y);
  float shine = seam * (0.55 + 0.45 * speck) * mix(0.42, 0.85, night) * (1.0 - 0.6 * sky);
  return rock * light * 1.6 + mineral * shine;
}

// What the cave fades to \`dist\` off where \`sky\` of the daylight reaches: its own dark, and from far
// enough off to see it in no more than outline, what the rest of the world does.
vec3 minesFog(float sky, float dist) {
  vec3 dark = mix(${c.darkNight}, ${c.darkDay}, smoothstep(0.3, 0.7, daylight));
  return mix(dark, fogColor, max(smoothstep(0.05, 0.6, sky), smoothstep(50.0, 130.0, dist)));
}
`;
