// Night: the world's own look, a party on an old poster. The floor dark under a grid of neon whose
// colour travels out from the world's middle, tiles of it lighting by turns; roads plain dark between
// lit lines; and over it stars, a drift of far-off dust and searchlights swaying up from past the
// horizon. The moon is a picture of the sky's (SkyObject.ts).
//
// All of it is painted by rule from where a pixel is and what time it is: nothing is kept, sent or
// fetched for it, and each part is worked out only where it could show.
import type { MapLook, Palette } from './days';

type Rgb = readonly [number, number, number];
const glsl = (rgb: Rgb): string => `vec3(${rgb.map((v) => v.toFixed(3)).join(', ')})`;

// The party's lights, from the grid's mint round to pink.
const NEON = {
  mint: [0.2, 1, 0.65],
  azure: [0.15, 0.55, 1],
  violet: [0.62, 0.3, 1],
  pink: [1, 0.22, 0.68],
} as const;
const C = {
  ...NEON,
  floor: [0.02, 0.025, 0.055],
  road: [0.012, 0.012, 0.028],
  gold: [1, 0.86, 0.45],
  cream: [1, 0.95, 0.78],
  star: [0.9, 0.95, 1],
} as const;
const c = Object.fromEntries(Object.entries(C).map(([name, rgb]) => [name, glsl(rgb)])) as Record<
  keyof typeof C,
  string
>;

const WAVE = 400; // metres from one band of mint to the next
const TURN = 50; // seconds a band takes to travel that far
const TILE = 2; // metres across a tile, the grid's own
const DUST_TEXELS = 110; // the dust's texels to a radian, about

// Needs `time`, the noise and the grid's lines (shaders.ts).
const GROUND = `
// The lights' colour \`out_\` metres from the world's middle.
vec3 nightNeon(float out_) {
  float t = abs(fract(out_ / ${WAVE.toFixed(1)} - time / ${TURN.toFixed(1)}) * 2.0 - 1.0);
  vec3 col = mix(${c.mint}, ${c.azure}, smoothstep(0.0, 0.4, t));
  col = mix(col, ${c.violet}, smoothstep(0.3, 0.7, t));
  return mix(col, ${c.pink}, smoothstep(0.6, 1.0, t));
}

// A tile's glow: one in a dozen lit at a time, each in one of the lights' colours, swelling and
// dying away over a beat of its own. Which are lit is a hash of the tile and the beat it's on.
vec3 nightTile(vec2 p) {
  // None where a tile is too few pixels to tell from the next.
  float far = 1.0 - smoothstep(0.4, 1.6, length(fwidth(p)));
  if (far <= 0.0) return vec3(0.0);
  vec2 tile = floor(p / ${TILE.toFixed(1)});
  float beat = time * 0.45 + hash21(tile) * 9.0;
  float pick = hash21(tile + floor(beat) * 13.7);
  if (pick < 0.92) return vec3(0.0);
  vec2 f = abs(fract(p / ${TILE.toFixed(1)}) - 0.5);
  float inset = 1.0 - smoothstep(0.34, 0.47, max(f.x, f.y));
  float which = fract(pick * 57.0) * 4.0;
  vec3 col = which < 1.0 ? ${c.mint} : which < 2.0 ? ${c.azure} : which < 3.0 ? ${c.violet} : ${c.pink};
  return col * sin(fract(beat) * 3.14159) * inset * far;
}

// The ground by night, with its lights at \`lamps\` of their brightness.
vec3 nightGround(Surface s, float lamps) {
  bool wild = s.part > 1.5 && s.part < 2.5;
  bool road = s.part > 0.5 && s.part < 1.5;
  // How bright the lights are: all of them on the floor, dim where nobody is meant, between on the kerb.
  float inside = wild ? 0.0 : s.part < 1.5 ? 1.0 : 0.8;
  float drop = (1.0 - s.bold) * (1.0 - s.rim);
  float bold = max(s.bold, s.border);
  // What lies level has the floor's two families of lines; a face has its own.
  float minor;
  float major;
  if (s.part < 2.5) {
    minor = gridLine(s.at.xz, 2.0, 0.045);
    major = gridLine(s.at.xz, 10.0, 0.09);
  } else {
    minor = surfaceGridLine(s.at, s.normal, 2.0, 0.045);
    major = surfaceGridLine(s.at, s.normal, 10.0, 0.09);
  }
  minor = max(minor * drop, bold);
  major = max(major * drop, bold);
  float out_ = length(s.at.xz);
  vec3 neon = nightNeon(out_) * (0.85 + 0.15 * sin(time * 1.5 - out_ * 0.15));
  vec3 col = road ? ${c.road} : ${c.floor};
  if (s.part < 0.5 && lamps > 0.0) col += nightTile(s.at.xz) * 0.3 * lamps;
  // A road is plain between its lines, the grid only a ghost on it.
  float grid = road ? 0.3 * (1.0 - bold) + bold : 1.0;
  col = mix(col, neon * 0.8, minor * 0.55 * (0.4 + 0.6 * inside) * grid * lamps);
  col = mix(col, mix(neon, vec3(1.0), 0.25), major * 0.9 * (0.5 + 0.5 * inside) * grid * lamps);
  if (road) {
    float soft = fwidth(s.across);
    float dash = s.dash * (1.0 - smoothstep(0.2 - soft, 0.2 + soft, s.across));
    col = mix(col, ${c.gold}, dash * lamps);
    col = mix(col, mix(neon, vec3(1.0), 0.35), s.edge * lamps);
  }
  // Grey wherever it isn't the floor: past the edge, off the track, down the drop.
  col = mix(col, vec3(dot(col, vec3(0.299, 0.587, 0.114))), wild ? 1.0 : 1.0 - s.up);
  return mix(col, neon * 0.45, s.rim * lamps);
}
`;

// The searchlights: where on the horizon each stands (radians round from east), how far it leans
// either way, how long a sway takes, and its colour.
const BEAMS: { at: number; lean: number; seconds: number; colour: keyof typeof NEON }[] = [
  { at: 0.5, lean: 0.5, seconds: 11, colour: 'pink' },
  { at: 1.9, lean: 0.4, seconds: 14, colour: 'azure' },
  { at: 3.0, lean: 0.55, seconds: 9, colour: 'violet' },
  { at: 4.2, lean: 0.45, seconds: 13, colour: 'mint' },
  { at: 5.4, lean: 0.5, seconds: 10, colour: 'pink' },
];
const BEAM_WIDTH = { foot: 0.012, top: 0.05 }; // a shaft's half width, in radians about
// Where the searchlights lean this frame, worked out once for every pixel of the sky: for each, the
// slope it stands at and one over that slope's length.
const SWAY = 'nightSway';
const sways = new Array<number>(BEAMS.length * 2);
function swaysAt(time: number): number[] {
  BEAMS.forEach((b, i) => {
    const slope = Math.tan(b.lean) * Math.sin((time * 2 * Math.PI) / b.seconds + b.at);
    sways[i * 2] = slope;
    sways[i * 2 + 1] = 1 / Math.hypot(1, slope);
  });
  return sways;
}
const DUST_BAND = 1.5; // how far out from its middle the dust's band reaches, in its own widths

// Needs `time` and the noise (shaders.ts).
const SKY = `
uniform vec2 ${SWAY}[${BEAMS.length}];

// A wave from -1 to 1 and back each turn, in straight lines.
float nightWave(float turns) {
  return abs(fract(turns) * 4.0 - 2.0) - 1.0;
}

// A direction on the face of a cube round the camera that it points through: where on the face,
// -1 to 1 each way, and which face, so whatever is cut into cells of it is spread evenly down to
// the horizon.
vec3 nightFace(vec3 d) {
  vec3 a = abs(d);
  if (a.y >= a.x && a.y >= a.z) return vec3(d.xz / a.y, d.y > 0.0 ? 0.0 : 1.0);
  if (a.x >= a.z) return vec3(d.zy / a.x, d.x > 0.0 ? 2.0 : 3.0);
  return vec3(d.xy / a.z, d.z > 0.0 ? 4.0 : 5.0);
}

// Stars: a field of points a few pixels each, tinted, and among them a few bright ones drawn as
// a "+" that swells and shrinks; \`dust\` more of the points where the far-off dust lies. A cell is
// a star by its hash, and only a star's cell works out its colour and its twinkle. None low in
// the sky.
vec3 nightStars(vec3 d, float dust) {
  if (d.y < 0.06) return vec3(0.0);
  vec3 face = nightFace(d);
  vec2 cell = floor(face.xy * 200.0) + vec2(face.z * 500.0, 0.0);
  vec3 col = vec3(0.0);
  if (hash21(cell) > 0.995 - 0.02 * dust) {
    float tint = hash21(cell + 2.0);
    vec3 colour = tint < 0.6 ? ${c.star} : tint < 0.8 ? mix(${c.star}, ${c.pink}, 0.6) : mix(${c.star}, ${c.azure}, 0.6);
    col = colour * (0.48 + 0.32 * nightWave(time * 0.32 + hash21(cell + 1.0)));
  }
  vec2 big = face.xy * 26.0;
  vec2 id = floor(big) + vec2(face.z * 100.0, 0.0);
  if (hash21(id) > 0.955) {
    // Drawn in texels of its own, as a pixel sprite is.
    vec2 f = (floor(fract(big) * 13.0) - 6.0) + (floor(vec2(hash21(id + 3.0), hash21(id + 4.0)) * 5.0) - 2.0);
    float arm = 1.0 + floor(1.6 + 1.5 * nightWave(time * 0.2 + hash21(id + 5.0)));
    float plus = max(step(abs(f.x), 0.5) * step(abs(f.y), arm + 0.5), step(abs(f.y), 0.5) * step(abs(f.x), arm + 0.5));
    float t = hash21(id + 6.0);
    col = max(col, (t < 0.5 ? ${c.cream} : t < 0.75 ? ${c.pink} : ${c.azure}) * plus);
  }
  return col * smoothstep(0.06, 0.3, d.y);
}

// The far-off dust: a band of it right round the sky, in texels of its own, violet into azure.
// Its noise is worked out only inside the band.
vec4 nightDust(vec3 d) {
  vec3 q = (floor(d * ${DUST_TEXELS.toFixed(1)}) + 0.5) / ${DUST_TEXELS.toFixed(1)};
  float off = dot(q, vec3(0.42, 0.56, 0.71)) / 0.26;
  float band = 1.0 - off * off / ${(DUST_BAND * DUST_BAND).toFixed(2)};
  if (band <= 0.0) return vec4(0.0);
  vec2 at = q.xz * 3.1 + q.y * 2.3 + 4.0;
  float fine = vnoise(at * 2.03 + 11.0);
  float there = band * band * smoothstep(0.3, 0.75, 0.6 * vnoise(at) + 0.4 * fine);
  return vec4(mix(${c.violet}, ${c.azure}, smoothstep(0.3, 0.7, fine)), there);
}

// A searchlight standing at \`foot\` on the horizon, swaying along it as far as a slope of \`reach\`
// either way and at \`sway\` this frame: how bright it is in a direction, a shaft that widens as it
// climbs and thins out toward its top. Worked out only inside the fan it sways through, in front
// of it.
float nightBeam(vec3 d, vec2 foot, float reach, vec2 sway) {
  float facing = dot(d.xz, foot);
  float across = dot(d.xz, vec2(-foot.y, foot.x));
  if (facing < -0.05 || abs(across) > reach * d.y + ${(1.3 * (BEAM_WIDTH.foot + BEAM_WIDTH.top)).toFixed(3)}) return 0.0;
  float off = abs(across - sway.x * d.y) * sway.y;
  float up = (d.y + sway.x * across) * sway.y;
  float shaft = 1.0 - smoothstep(0.0, ${BEAM_WIDTH.foot} + ${BEAM_WIDTH.top} * up, off);
  return shaft * (1.0 - smoothstep(0.1, 0.95, up)) * smoothstep(-0.05, 0.3, facing) * step(0.0, up);
}

vec3 nightBeams(vec3 d) {
  vec3 col = vec3(0.0);
${BEAMS.map(
  (b, i) =>
    `  col += ${c[b.colour]} * nightBeam(d, vec2(${Math.cos(b.at).toFixed(3)}, ${Math.sin(b.at).toFixed(3)}), ${Math.tan(b.lean).toFixed(3)}, ${SWAY}[${i}]);`,
).join('\n')}
  return col * smoothstep(0.0, 0.12, d.y);
}

// A shooting star now and then: a short streak that crosses a stretch of sky and is gone.
float nightStreak(vec3 d) {
  float turn = time / 6.0;
  float n = floor(turn);
  float t = fract(turn) / 0.12;
  if (t > 1.0 || hash21(vec2(n, 3.0)) < 0.35) return 0.0;
  float a = hash21(vec2(n, 1.0)) * 6.283;
  vec3 from = normalize(vec3(cos(a), 0.55 + 0.4 * hash21(vec2(n, 2.0)), sin(a)));
  vec3 way = normalize(cross(from, vec3(sin(a * 3.0), 0.3, cos(a * 3.0))));
  vec3 head = normalize(from + way * 0.35 * t);
  float along = dot(d - head, -way);
  float off = length(d - head + way * along);
  return step(0.0, along) * (1.0 - smoothstep(0.0, 0.12, along)) * (1.0 - smoothstep(0.0015, 0.004, off)) * (1.0 - t);
}

// The night sky over \`col\`, the sky's own colour in a direction, as much there as \`there\` says.
vec3 nightSky(vec3 d, vec3 col, float there) {
  // None of it reaches down to the horizon.
  if (d.y <= 0.0) return col;
  vec4 dust = nightDust(d);
  col += dust.rgb * dust.a * 0.16 * smoothstep(0.04, 0.3, d.y) * there;
  col += nightStars(d, dust.a) * there;
  col += nightBeams(d) * 0.13 * there;
  return col + ${c.star} * nightStreak(d) * there;
}
`;

const PALETTE: Palette = {
  zenith: [0.012, 0.01, 0.055],
  horizon: [0.4, 0.07, 0.38],
  haze: [0.07, 0.035, 0.1],
  fog: [0.03, 0.02, 0.07],
  key: [0.82, 0.82, 1],
  fill: [0.55, 0.55, 0.95],
  bounce: [0.12, 0.1, 0.22],
  ground: [0.1, 0.12, 0.2],
  sun: [0, 0, 0],
  cloud: [0.07, 0.035, 0.1],
  cloudShade: [0.07, 0.035, 0.1],
};

const MINT = '127, 209, 174'; // the UI's accent
const MAP: MapLook = {
  outside: null,
  floor: `rgba(${MINT}, 0.11)`,
  road: null,
  grid: `rgba(${MINT}, 0.27)`,
  edge: `rgba(${MINT}, 0.9)`,
  deck: 'rgb(46, 84, 72)',
  climb: `rgba(${MINT}, 0.85)`,
  dull: 'rgba(9, 11, 16, 0.74)',
  lit: `rgba(${MINT}, 0.3)`,
};

export const NIGHT = {
  palette: PALETTE,
  ground: GROUND, // GLSL: `vec3 nightGround(Surface s, float lamps)` (shaders.ts)
  sky: SKY, // GLSL: `vec3 nightSky(vec3 dir, vec3 col, float there)`
  // What that asks of each frame: a uniform, and its value at a time.
  skyFrame: { uniform: SWAY, at: swaysAt },
  map: MAP,
};
