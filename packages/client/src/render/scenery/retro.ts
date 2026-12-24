// Retro: the world's own look, a party on an old poster. The floor dark under a grid of neon whose
// colour travels out from the world's middle, tiles of it lighting by turns; roads plain dark between
// lines lit in neon of their own, travelling the other way; and over it, in a sky all but black,
// stars that twinkle and flare and a drift of far-off dust.
//
// All of it is painted by rule from where a pixel is and what time it is: nothing is kept, sent or
// fetched for it, and each part is worked out only where it could show.
import type { MapLook, Palette } from './days';

type Rgb = readonly [number, number, number];
const glsl = (rgb: Rgb): string => `vec3(${rgb.map((v) => v.toFixed(3)).join(', ')})`;

const C = {
  // The party's lights: the floor's green through mint to azure, the roads' orange through pink to
  // violet, and the sky's.
  green: [0.3, 1, 0.3],
  mint: [0.2, 1, 0.65],
  azure: [0.15, 0.55, 1],
  violet: [0.62, 0.3, 1],
  pink: [1, 0.22, 0.68],
  orange: [1, 0.55, 0.15],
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

const WAVE = 400; // metres from one band of green to the next, azure between (and on a road, orange and violet)
const TURN = 50; // seconds a band takes to travel that far
const TILE = 2; // metres across a tile, the grid's own
const DUST_TEXELS = 110; // the dust's texels to a radian, about

// Needs `time`, the noise and the grid's lines (shaders.ts).
const GROUND = `
// Three colours in turn at \`t\` from 0 to 1, each end held a little before the next comes in.
vec3 retroBands(float t, vec3 a, vec3 b, vec3 c) {
  float u = smoothstep(0.1, 0.9, t) * 2.0;
  return u < 1.0 ? mix(a, b, u) : mix(b, c, u - 1.0);
}

// The lights' colour \`out_\` metres from the world's middle: green, mint and azure.
vec3 retroNeon(float out_) {
  float t = abs(fract(out_ / ${WAVE.toFixed(1)} - time / ${TURN.toFixed(1)}) * 2.0 - 1.0);
  return retroBands(t, ${c.green}, ${c.mint}, ${c.azure});
}

// A road's lights \`out_\` metres from the world's middle: orange, pink and violet, their bands
// travelling in as the floor's travel out, so a road and the floor beside it are never one colour.
vec3 retroRoadNeon(float out_) {
  float t = abs(fract(out_ / ${WAVE.toFixed(1)} + time / ${TURN.toFixed(1)}) * 2.0 - 1.0);
  return retroBands(t, ${c.orange}, ${c.pink}, ${c.violet});
}

// A tile's glow: one in a dozen lit at a time, each in one of the grid's colours, swelling and
// dying away over a beat of its own. Which are lit is a hash of the tile and the beat it's on.
vec3 retroTile(vec2 p) {
  // None where a tile is too few pixels to tell from the next.
  float far = 1.0 - smoothstep(0.4, 1.6, length(fwidth(p)));
  if (far <= 0.0) return vec3(0.0);
  vec2 tile = floor(p / ${TILE.toFixed(1)});
  float beat = time * 0.45 + hash21(tile) * 9.0;
  float pick = hash21(tile + floor(beat) * 13.7);
  if (pick < 0.92) return vec3(0.0);
  vec2 f = abs(fract(p / ${TILE.toFixed(1)}) - 0.5);
  float inset = 1.0 - smoothstep(0.34, 0.47, max(f.x, f.y));
  vec3 col = fract(pick * 57.0) < 0.5 ? ${c.mint} : ${c.azure};
  return col * sin(fract(beat) * 3.14159) * inset * far;
}

// The ground by night, with its lights at \`lamps\` of their brightness.
vec3 retroGround(Surface s, float lamps) {
  bool wild = s.part > 1.5 && s.part < 2.5;
  bool road = s.part > 0.5 && s.part < 1.5;
  bool roads = s.road > 0.5; // lit in the road's lights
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
  vec3 neon = (roads ? retroRoadNeon(out_) : retroNeon(out_)) * (0.85 + 0.15 * sin(time * 1.5 - out_ * 0.15));
  vec3 col = road ? ${c.road} : ${c.floor};
  if (s.part < 0.5 && lamps > 0.0) col += retroTile(s.at.xz) * 0.3 * lamps;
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

const DUST_BAND = 1.5; // how far out from its middle the dust's band reaches, in its own widths

// Needs `time` and the noise (shaders.ts).
const SKY = `
// A wave from -1 to 1 and back each turn, in straight lines.
float retroWave(float turns) {
  return abs(fract(turns) * 4.0 - 2.0) - 1.0;
}

// A direction on the face of a cube round the camera that it points through: where on the face,
// -1 to 1 each way, and which face, so whatever is cut into cells of it is spread evenly down to
// the horizon.
vec3 retroFace(vec3 d) {
  vec3 a = abs(d);
  if (a.y >= a.x && a.y >= a.z) return vec3(d.xz / a.y, d.y > 0.0 ? 0.0 : 1.0);
  if (a.x >= a.z) return vec3(d.zy / a.x, d.x > 0.0 ? 2.0 : 3.0);
  return vec3(d.xy / a.z, d.z > 0.0 ? 4.0 : 5.0);
}

// How a star flares, 0 to 1, on a beat \`seconds\` long begun at \`phase\` of it: up in a moment and
// slowly down again, then dark the rest of the beat.
float retroFlare(float seconds, float phase) {
  float t = fract(time / seconds + phase);
  return smoothstep(0.0, 0.04, t) * (1.0 - smoothstep(0.04, 0.3, t));
}

// Stars, three sizes of them, each tinted: a field of points a texel each; fewer a little bigger,
// round; and a few bright ones, a soft glow each with a glint out to four sides, which now and then
// flares, the glow brighter and the glint reaching out further, and is still again. Each twinkles
// on its own beat; \`dust\` more of the points where the far-off dust lies. A cell is a star by its
// hash, and only a star's cell works out its colour and its twinkle. None low in the sky.
vec3 retroStars(vec3 d, float dust) {
  if (d.y < 0.06) return vec3(0.0);
  vec3 face = retroFace(d);
  vec2 cell = floor(face.xy * 200.0) + vec2(face.z * 500.0, 0.0);
  vec3 col = vec3(0.0);
  if (hash21(cell) > 0.992 - 0.02 * dust) {
    float tint = hash21(cell + 2.0);
    vec3 colour = tint < 0.7 ? ${c.star} : tint < 0.8 ? mix(${c.star}, ${c.pink}, 0.5) : mix(${c.star}, ${c.azure}, 0.6);
    float h = hash21(cell + 1.0);
    col = colour * (0.5 + 0.38 * retroWave(time * (0.25 + 0.6 * h) + h));
  }
  vec2 mid = face.xy * 70.0;
  vec2 mi = floor(mid) + vec2(face.z * 300.0, 0.0);
  if (hash21(mi) > 0.965) {
    vec2 f = fract(mid) - 0.5 - (vec2(hash21(mi + 3.0), hash21(mi + 4.0)) - 0.5) * 0.6;
    float dot_ = 1.0 - smoothstep(0.04, 0.13, length(f));
    float h = hash21(mi + 1.0);
    vec3 colour = h < 0.75 ? ${c.star} : mix(${c.star}, ${c.cream}, 0.7);
    col = max(col, colour * dot_ * (0.65 + 0.3 * retroWave(time * (0.2 + 0.4 * h) + h)));
  }
  vec2 big = face.xy * 26.0;
  vec2 id = floor(big) + vec2(face.z * 100.0, 0.0);
  if (hash21(id) > 0.93) {
    vec2 f = abs(fract(big) - 0.5 - (vec2(hash21(id + 3.0), hash21(id + 4.0)) - 0.5) * 0.3);
    float size = 0.05 + 0.06 * hash21(id + 7.0);
    float flare = retroFlare(4.0 + 6.0 * hash21(id + 8.0), hash21(id + 5.0));
    float glow = 1.0 - smoothstep(0.0, size * (1.0 + 0.4 * flare), length(f));
    float reach = size * (1.6 + 2.4 * flare);
    float arm = (1.0 - smoothstep(0.0, 0.025, min(f.x, f.y))) * max(1.0 - max(f.x, f.y) / reach, 0.0);
    glow = max(glow * glow, arm * (0.45 + 0.55 * flare));
    float t = hash21(id + 6.0);
    vec3 colour = t < 0.6 ? ${c.cream} : t < 0.85 ? ${c.azure} : ${c.pink};
    float twinkle = 0.8 + 0.2 * retroWave(time * 0.35 + hash21(id + 9.0));
    col = max(col, mix(colour, vec3(1.0), 0.5 * glow) * glow * (twinkle + 0.5 * flare));
  }
  return col * smoothstep(0.06, 0.3, d.y);
}

// The far-off dust: a band of it right round the sky, in texels of its own, violet into azure.
// Its noise is worked out only inside the band.
vec4 retroDust(vec3 d) {
  vec3 q = (floor(d * ${DUST_TEXELS.toFixed(1)}) + 0.5) / ${DUST_TEXELS.toFixed(1)};
  float off = dot(q, vec3(0.42, 0.56, 0.71)) / 0.26;
  float band = 1.0 - off * off / ${(DUST_BAND * DUST_BAND).toFixed(2)};
  if (band <= 0.0) return vec4(0.0);
  vec2 at = q.xz * 3.1 + q.y * 2.3 + 4.0;
  float fine = vnoise(at * 2.03 + 11.0);
  float there = band * band * smoothstep(0.3, 0.75, 0.6 * vnoise(at) + 0.4 * fine);
  return vec4(mix(${c.violet}, ${c.azure}, smoothstep(0.3, 0.7, fine)), there);
}

// A shooting star now and then: a short streak that crosses a stretch of sky and is gone.
float retroStreak(vec3 d) {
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

// Wrapped in whole turns so the curtains meet at the back of the dome.
vec3 retroAurora(vec3 d) {
  if (d.y > 0.85) return vec3(0.0);
  float t = time * 0.045;
  float angle = atan(d.x, d.z);
  float y = floor(d.y * 240.0) / 240.0;
  vec2 around = normalize(d.xz);
  float haze = vnoise(around * 5.0 + vec2(y * 4.0, t));
  float curve = 0.245 + 0.104 * sin(4.0 * angle + t) + 0.05 * sin(9.0 * angle - t) + 0.07 * (haze - 0.5);
  float high = y - curve;
  float band = smoothstep(-0.024, 0.011, high) * exp(-10.0 * max(0.0, high));
  vec2 stripe = around * (55.0 + 2.0 * y) + vec2(t, -t) + y * 4.0;
  float rays = 0.12 + 0.58 * vnoise(stripe) + 0.3 * vnoise(stripe * 3.1);
  vec3 tint = mix(vec3(0.08, 0.38, 0.98), vec3(0.03, 0.99, 0.68), smoothstep(0.2, 0.85, haze));
  vec3 dusk = mix(vec3(0.47, 0.105, 0.51), vec3(0.04, 0.054, 0.28), smoothstep(0.04, 0.36, y + 0.08 * (haze - 0.5)));
  dusk += vec3(0.12, 0.045, 0.29) * haze;
  return (dusk + tint * band * rays) * smoothstep(0.0, 0.082, d.y) * (1.0 - smoothstep(0.36, 0.85, d.y));
}

// Two fans sweep slowly past one another just above the horizon.
vec3 retroDisco(vec3 d) {
  if (d.y >= 0.34) return vec3(0.0);
  float a = atan(d.x, d.z);
  float t = time * 0.42;
  vec2 beams = a * vec2(8.0, 12.0) + d.y * vec2(7.0, -9.0) * sin(vec2(t, t * 0.79 + 2.0));
  vec2 width = abs(fract(beams / 6.283185) - 0.5) / (0.012 + d.y * 0.23);
  vec2 glow = 1.0 / (1.0 + width * width);
  vec3 light = ${c.pink} * glow.x + ${c.azure} * glow.y;
  return (light * 0.35 + ${c.violet} * 0.09) * smoothstep(0.0, 0.048, d.y) * (1.0 - smoothstep(0.05, 0.34, d.y));
}

// The Retro sky over \`col\`, the sky's own colour in a direction, as much there as \`there\` says.
vec3 retroSky(vec3 d, vec3 col, float there) {
  // None of it reaches down to the horizon.
  if (d.y <= 0.0) return col;
  if (aurora > 0.0) col += retroAurora(d) * aurora * there;
  if (disco > 0.0) col += retroDisco(d) * disco * there;
  vec4 dust = retroDust(d);
  col += dust.rgb * dust.a * 0.16 * smoothstep(0.04, 0.3, d.y) * there;
  col += retroStars(d, dust.a) * there;
  return col + ${c.star} * retroStreak(d) * there;
}
`;

const PALETTE: Palette = {
  zenith: [0.003, 0.003, 0.014],
  horizon: [0.1, 0.028, 0.14],
  haze: [0.05, 0.03, 0.085],
  fog: [0.03, 0.02, 0.07],
  key: [0.82, 0.82, 1],
  fill: [0.55, 0.55, 0.95],
  bounce: [0.12, 0.1, 0.22],
  ground: [0.1, 0.12, 0.2],
  sun: [0, 0, 0],
  cloud: [0.05, 0.03, 0.085],
  cloudShade: [0.05, 0.03, 0.085],
};

const MINT = '127, 209, 174'; // the UI's accent
const MAP: MapLook = {
  outside: null,
  floor: `rgba(${MINT}, 0.11)`,
  road: 'rgb(8, 10, 17)', // plain dark, as a road is at night
  roadSide: `rgba(${MINT}, 0.75)`,
  grid: `rgba(${MINT}, 0.27)`,
  edge: `rgba(${MINT}, 0.9)`,
  deck: 'rgb(16, 22, 28)', // a road's dark, a shade lighter so it reads over what it crosses
  climb: `rgba(${MINT}, 0.85)`,
  dull: 'rgba(9, 11, 16, 0.74)',
  lit: `rgba(${MINT}, 0.3)`,
};

export const RETRO = {
  palette: PALETTE,
  ground: GROUND, // GLSL: `vec3 retroGround(Surface s, float lamps)` (shaders.ts)
  sky: SKY, // GLSL: `vec3 retroSky(vec3 dir, vec3 col, float there)`
  map: MAP,
};
