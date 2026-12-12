// GLSL for the environment. Kept in one place so the ground and sky share helpers.
import { DAY_IDS, LEVELS, OUTSIDE_HEIGHT } from '@world/shared';
import { BASE_FOG_DENSITY } from './Engine';
import { KERB_HEIGHT, KERB_WIDTH } from './Floor';
import { CELL, DASHES, EDGE_STEP, HEIGHT_STEP, TRACK_HALF } from './RoadMasks';
import { DAYS } from './scenery/days';
import { NIGHT } from './scenery/night';

// The floor's fog: 1 - exp(-d² × GROUND_FOG × fogScale) at d metres from the camera, the scene's
// own EXP2 fog, so the floor under anything far off fades exactly as much as it does.
export const GROUND_FOG = BASE_FOG_DENSITY ** 2;
// How much of a pixel of the ground is fog before it's drawn as fog alone, its own colour not
// worked out: a step of a shade at the most, about 195 m off, half again as far as SIGHT.
const FOGGED = 0.996;

// The sky's colour in a direction: at the horizon and under it the haze the ground past the edge
// fades to (the sky's `fogColor`), so the two meet as one, the glow above that, and the dark
// overhead. Needs fogColor declared first.
const SKY_GRADIENT = `
uniform vec3 zenithColor;
uniform vec3 horizonColor;

vec3 skyColor(vec3 dir) {
  vec3 col = mix(horizonColor, zenithColor, pow(clamp(dir.y, 0.0, 1.0), 0.6));
  return mix(fogColor, col, smoothstep(-0.02, 0.12, dir.y));
}
`;

// How bright a surface bent out of the level is, from its normal: 1 level, darker as it tips, and
// lighter on the slopes facing RELIEF_LIGHT than on those facing away, so a ridge reads as one.
// GroundRipple.ts shades a structure's top the same way on the CPU (reliefShade there).
export const RELIEF_LIGHT = { x: 0.6, z: -0.8 }; // level, unit length
export const RELIEF_TILT = 0.9; // darkening from level to a slope of 45 degrees, about
export const RELIEF_SIDE = 0.9; // the difference between a slope facing the light and one facing away
// How much of a ripple's glow it shines with (reliefLight): RELIEF_POOL in the middle, falling off
// to nothing at the rim as (1 - out)^RELIEF_FALLOFF with `out` its share of the radius, and
// RELIEF_CREST more at a crest's full height.
export const RELIEF_POOL = 0.8;
export const RELIEF_FALLOFF = 1.4;
export const RELIEF_CREST = 0.3;
const RELIEF_SHADE = `
float reliefLight(float out_, float crest, float strength) {
  return strength * ${RELIEF_POOL.toFixed(2)} * pow(max(0.0, 1.0 - out_), ${RELIEF_FALLOFF.toFixed(2)}) + ${RELIEF_CREST.toFixed(2)} * crest;
}

float reliefShade(vec3 n) {
  return max(0.0, 1.0 - ${RELIEF_TILT.toFixed(2)} * (1.0 - n.y) + ${RELIEF_SIDE.toFixed(2)} * dot(n.xz, vec2(${RELIEF_LIGHT.x.toFixed(2)}, ${RELIEF_LIGHT.z.toFixed(2)})));
}
`;

// Noise for whatever is painted by rule: a number from 0 to 1 for a cell, the same blended smoothly
// between cells, and three octaves of that.
export const NOISE = `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y);
}

float fbm(vec2 p) {
  return 0.5 * vnoise(p) + 0.3 * vnoise(p * 2.03 + 11.0) + 0.2 * vnoise(p * 4.01 + 23.0);
}
`;

// What a day's ground is painted from (scenery/days.ts, a `<id>Ground(Surface s)` to each day):
// the pixel's place in the world and which part of the ground it's on, worked out once for every
// day alike, so a day says only what each part looks like.
export const PART = { grounds: 0, road: 1, wild: 2, kerb: 3, face: 4, wall: 5 };
const SURFACE = `
struct Surface {
  vec3 at; // where it is, in world metres
  vec3 normal;
  // ${PART.grounds} the floor that's no road, ${PART.road} a road, ${PART.wild} the ground nobody is meant on (past the edge, and off the
  // track in play), ${PART.kerb} the kerb along the floor's edge, ${PART.face} the face of the drop under it, ${PART.wall} a risen
  // road's sides and a deck's underside.
  float part;
  float across; // on a road: metres from its middle
  float dash; // on a road: 1 along a dash of the line down its middle
  float edge; // on a road: 1 on the line along its side
  float border; // 1 on the line along the side of the track in play
  float up; // 1 on what's stood on at its own level: the floor, a road's top, the kerb's top
  float bold; // 1 on the lines the border is drawn in: the kerb's rims, a risen road's sides
  float rim; // on the kerb: 1 on its inner face
  float detail; // 1 up close, down to 0 where the ground's texels are smaller than the picture's
};
`;

// A road mask's reading at the pixel (RoadMasks.ts), as GLSL: `<name>Near(uv)` one texel's, on
// whichever of its two levels is at the pixel's own height, with which level that is and how far
// over the pixel the road runs there, and `<name>Reading(rise)` that blended from the four texels
// round the pixel, the levels told apart texel by texel, which a filtered read of the picture
// couldn't do. A reading is how far from the road's middle the pixel is (its edge at ${TRACK_HALF.toFixed(1)}), and
// with `dashes`, the picture of where its dashes fall, that turn's cosine and sine and how far to
// the right of the middle. Most of the floor is nowhere near a road, and there one texel is read
// and no more; and the dashes' picture is read only near a road's middle.
const NOWHERE = 25.5; // a reading on no road: the furthest a texel holds
// A reading from which the pixel is on no road whatever the texels round it say: a reading changes
// no faster than the ground does, and the four are within a texel and a half of each other.
const CLEAR = TRACK_HALF + 1.5 * Math.SQRT2 * CELL;
const MIDDLE = 5; // metres from a road's middle its dashes' picture says how far across it is
const SIDE_LINE = 0.3; // metres across the line along a road's side
// A bank lower than LOW is lined as the floor is, round the roads' outline; by RIM_RISE up it has
// a rim of its own along its edge, widening from the line's to a kerb's.
const LOW = 0.1;
const RIM_RISE = 0.4;
const UNLINED = 'vec3(0.0, 0.0, 12.7)'; // no dash, and as far right as the picture holds
function maskReading(name: string, dashes: boolean): string {
  const corners = [0, 1, 2, 3];
  const blend = (at: (corner: number) => string) =>
    `mix(mix(${at(0)}, ${at(1)}, f.x), mix(${at(2)}, ${at(3)}, f.x), f.y)`;
  return `
uniform sampler2D ${name}Mask;
${dashes ? `uniform sampler2D ${name}Dashes;` : ''}
uniform vec2 ${name}Corner; // the world's x and z at the picture's corner
uniform vec2 ${name}Size; // its texels across and deep

vec3 ${name}Near(vec2 uv) {
  vec4 m = texture2D(${name}Mask, uv) * 255.0;
  float lower = m.g * ${HEIGHT_STEP.toFixed(2)} - vWorld.y;
  float upper = m.a * ${HEIGHT_STEP.toFixed(2)} - vWorld.y;
  if (min(abs(lower), abs(upper)) > ${LEVELS.toFixed(1)}) return vec3(${NOWHERE}, 0.0, 0.0);
  return abs(lower) <= abs(upper) ? vec3(m.r * ${EDGE_STEP.toFixed(2)}, 0.0, lower) : vec3(m.b * ${EDGE_STEP.toFixed(2)}, 1.0, upper);
}

${
  dashes
    ? `// The line at a texel, on the level its reading is of: its dash's turn, and metres to the right
// of the middle.
vec3 ${name}Line(vec2 uv, vec2 near) {
  if (near.x > ${CLEAR.toFixed(2)}) return ${UNLINED};
  vec3 l = texture2D(${name}Dashes, vec2(uv.x, (uv.y + near.y) / 2.0)).rgb * 255.0 - 128.0;
  return vec3(l.xy / 127.0, l.z * ${EDGE_STEP.toFixed(2)});
}
`
    : ''
}
${dashes ? 'vec4' : 'float'} ${name}Reading(out float rise) {
  rise = 0.0;
  vec2 t = (vWorld.xz - ${name}Corner) / ${CELL.toFixed(1)} - 0.5;
  float nearest = ${name}Near((floor(t + 0.5) + 0.5) / ${name}Size).x;
  if (nearest > ${CLEAR.toFixed(2)}) return ${dashes ? `vec4(nearest, ${UNLINED})` : 'nearest'};
  vec2 i = floor(t);
  vec2 f = t - i;
${corners
  .map(
    (k) => `  vec2 uv${k} = (i + vec2(${k % 2}.5, ${k >> 1}.5)) / ${name}Size;
  vec3 near${k} = ${name}Near(uv${k});`,
  )
  .join('\n')}
  float reading = ${blend((k) => `near${k}.x`)};
  rise = ${blend((k) => `near${k}.z`)};
${
  dashes
    ? `  // Away from a road's middle nothing is drawn from the line.
  if (reading > ${MIDDLE.toFixed(1)} + 2.0 * fwidth(reading)) return vec4(reading, ${UNLINED});
  return vec4(reading, ${blend((k) => `${name}Line(uv${k}, near${k}.xy)`)});`
    : '  return reading;'
}
}
`;
}

export const GROUND_VERTEX = `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
uniform mat4 worldViewProjection;
uniform mat4 world;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vRim;
varying float vSide;
void main() {
  vec4 wp = world * vec4(position, 1.0);
  vWorld = wp.xyz;
  vNormal = mat3(world) * normal;
  vRim = uv.x;
  vSide = uv.y;
  gl_Position = worldViewProjection * vec4(position, 1.0);
}
`;

// Two-scale grid, anti-aliased with screen-space derivatives, fading with distance: the floor
// itself, with its kerb and its risen roads, to the fog's colour, as all that stands on it does,
// and the ground past the edge to a grey haze of its own (hazeColor), a little lighter, which the
// sky takes up at the horizon. So far off the world is one dark shape lying on ground that still
// reads as ground, out to where the sky begins. It's drawn on
// four parts (side): the floor, the ground past the edge OUTSIDE_HEIGHT down, the kerb along
// the edge between them (Floor.ts), and a road risen off the floor (RaisedGround.ts); past the edge
// the grid dims and turns grey, and the kerb is
// drawn as a bold line of the grid along the top of the drop (green on its top, grey down the face)
// and along its toe at the foot (grey), so where the floor ends reads from afar, its inner face
// (vRim) the grid's own colour. The kerb's face down the drop carries the grid on down from the
// floor to the ground below (surfaceGridLine). A risen road is the same again up off the floor: the
// floor's grid on what faces up, a bold green line down each side of it, and its walls the drop's
// grey face with a bold line along their top. While a track is in play (trackOn), the floor and
// the roads off it are grey like the ground past the edge, and a bold line of the grid runs along
// the track's sides and across its ends, so it reads as the one way through wherever it crosses
// open floor.
export const GROUND_FRAGMENT = `
precision highp float;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vRim;
varying float vSide;
// 0 the floor, 1 the ground past the edge, 2 the kerb, 3 a risen road; below 0 each vertex's own
// (vSide, the slab's meshes carrying the floor and the kerb both, Floor.ts).
uniform float sideOf;
uniform vec3 cameraPos;
uniform vec3 fogColor;
uniform vec3 hazeColor;
uniform float fogScale; // 1 normally, small while scoped so the far end is visible
uniform float time;
// A patch of the floor bent into ripples (render/GroundRipple.ts): shaded by its slope, as if lit
// low from one side, and glowing reliefGlow as a pool round reliefCentre (at reliefStrength,
// brightest in the middle and gone at reliefRadius) and a little more on its crests, reliefHeight
// over reliefBase. 0 everywhere else, where the floor is flat.
uniform float relief;
uniform float reliefBase;
uniform float reliefHeight;
uniform vec3 reliefGlow;
uniform vec2 reliefCentre;
uniform float reliefRadius;
uniform float reliefStrength;
// The track in play, as a picture of it from above (RoadMasks.ts): none while trackOn is 0.
uniform float trackOn;
${maskReading('track', false)}
// The day the ground is painted as (scenery/days.ts), and how much of it shows: daylight from 0,
// night, to 1; what it's lit by; and every road there is, as a picture of them from above.
uniform float daylight;
uniform float dayKind; // its place in DAY_IDS
uniform vec3 dayLight;
${maskReading('road', true)}
${NOISE}
${SURFACE}
float gridLine1(float v, float spacing, float width) {
  float g = abs(fract(v / spacing - 0.5) - 0.5) * spacing;
  float fw = fwidth(v) * 1.2;
  return 1.0 - smoothstep(width - fw, width + fw, g);
}

float gridLine(vec2 p, float spacing, float width) {
  return max(gridLine1(p.x, spacing, width), gridLine1(p.y, spacing, width));
}

// The grid on any surface, from its world position and its mesh's normal there (interpolated, so
// it turns smoothly over a curve and the family switches along one clean line): of the three axes,
// the one the normal lies nearest picks the grid (a level surface the floor's lines across x and z;
// one facing most along x the lines across z and up; along z, across x and up), so one family of
// lines runs over each face and a curve switches family where it turns past halfway rather than
// showing two at once. All three axes' lines are worked out everywhere and only then chosen between:
// a line's anti-aliasing reads how fast its coordinate changes from pixel to pixel, and fed a
// different coordinate on either side of the switch it would read a jump there and smear a strip of
// broken line along it.
float surfaceGridLine(vec3 w, vec3 normal, float spacing, float width) {
  float gx = gridLine1(w.x, spacing, width);
  float gy = gridLine1(w.y, spacing, width);
  float gz = gridLine1(w.z, spacing, width);
  vec3 n = abs(normalize(normal));
  return n.y >= max(n.x, n.z) ? max(gx, gz) : n.x >= n.z ? max(gz, gy) : max(gx, gy);
}

${RELIEF_SHADE}

${NIGHT.ground}
${DAY_IDS.map((id) => DAYS[id].ground).join('\n')}

vec3 dayGround(Surface s) {
${DAY_IDS.slice(1)
  .map((id, i) => `  if (dayKind > ${i}.5) return ${id}Ground(s);`)
  .reverse()
  .join('\n')}
  return ${DAY_IDS[0]}Ground(s);
}

void main() {
  float side = sideOf < -0.5 ? floor(vSide + 0.5) : sideOf;
  vec2 p = vWorld.xz;
  float dist = length(p - cameraPos.xz);
  bool past = side > 0.5 && side < 1.5;
  // Where the fog is whole there's nothing of the ground to work out.
  float fog = 1.0 - exp(-dist * dist * ${GROUND_FOG} * fogScale);
  if (fog > ${FOGGED} && relief < 0.5) {
    gl_FragColor = vec4(past ? hazeColor : fogColor, 1.0);
    return;
  }
  // On the kerb: lit along both rims of the drop, the top with the band of the face under it and
  // the toe with the band over it, so the border reads as bold seen from above or from the drop;
  // its inner face the grid's colour; and the drop between them gridded.
  float lit = 0.0;
  float rim = 0.0;
  // Risen floor (RaisedGround.ts): what faces up is the floor and the rest the drop's face, with a
  // bold line within a kerb's width of the edge its uv measures from.
  bool risen = side > 2.5;
  bool top = risen && normalize(vNormal).y > 0.7;
  float fromEdge = 0.0; // metres from the edge a risen road's line runs along
  float height = 0.0; // of a risen road's top over the floor
  float width = ${SIDE_LINE.toFixed(1)}; // of the line along a road's side
  if (risen) {
    fromEdge = (1.0 - abs(vRim)) * vSide;
    float soft = fwidth(fromEdge);
    height = top ? vWorld.y : vWorld.y + fromEdge;
    width = mix(${SIDE_LINE.toFixed(1)}, ${KERB_WIDTH.toFixed(3)}, min(1.0, height / ${RIM_RISE.toFixed(1)}));
    lit = (1.0 - smoothstep(width - soft, width + soft, fromEdge)) * smoothstep(${LOW.toFixed(1)}, ${(3 * LOW).toFixed(1)}, height);
  } else if (side > 1.5) {
    rim = vRim;
    lit = (1.0 - rim) * max(step(${-KERB_WIDTH / 2}, vWorld.y), step(vWorld.y, ${(OUTSIDE_HEIGHT + KERB_HEIGHT + KERB_WIDTH / 2).toFixed(3)}));
  }
  // Off the track in play, what would be floor is as the ground past the edge, and just inside the
  // track's edge runs a bold line: on what faces up alone (the floor, the kerb's top, a risen
  // road's), never down the drop under the track's edge.
  float offTrack = 0.0;
  float border = 0.0;
  bool kerbTop = side > 1.5 && !risen && vWorld.y > ${(KERB_HEIGHT - 0.001).toFixed(3)};
  bool up = side < 0.5 || top || kerbTop;
  if (trackOn > 0.5 && up) {
    float rise;
    float reading = trackReading(rise);
    float soft = fwidth(reading);
    offTrack = smoothstep(${TRACK_HALF.toFixed(1)} - soft, ${TRACK_HALF.toFixed(1)} + soft, reading);
    border = smoothstep(${(TRACK_HALF - KERB_WIDTH).toFixed(1)} - soft, ${(TRACK_HALF - KERB_WIDTH).toFixed(1)} + soft, reading) * (1.0 - offTrack);
  }
  Surface s;
  s.at = vWorld;
  s.normal = normalize(vNormal);
  s.across = 0.0;
  s.dash = 0.0;
  s.edge = 0.0;
  s.border = border;
  s.up = float(up);
  s.bold = lit;
  s.rim = rim;
  s.detail = 1.0 - smoothstep(0.6, 2.0, length(fwidth(vWorld)) / 0.2);
  if (past || offTrack > 0.5) {
    s.part = ${PART.wild}.0;
  } else if (side < 0.5 || top) {
    float rise;
    vec4 road = roadReading(rise);
    // Metres in from the roads' outline: where roads part the reading climbs slower than the ground.
    vec2 dx = dFdx(p);
    vec2 dz = dFdy(p);
    vec2 dr = vec2(dFdx(road.x), dFdy(road.x));
    float slope = length(vec2(dz.y * dr.x - dx.y * dr.y, dx.x * dr.y - dz.x * dr.x) / (dx.x * dz.y - dx.y * dz.x));
    float inside = (${TRACK_HALF.toFixed(1)} - road.x) / max(slope, 0.05);
    // A road over open floor is a shoulder wider than its line; under a bank the floor is the grounds.
    float banked = smoothstep(${LOW.toFixed(1)}, ${(3 * LOW).toFixed(1)}, top ? height : rise);
    float soft = length(fwidth(p));
    // The line along the roads' side: round their outline on the floor, and on a bank moving out
    // to the bank's own edge as it rises.
    float fromLine = top ? mix(inside, fromEdge, banked) : inside;
    float line = smoothstep(-soft, soft, fromLine + soft * banked)
      * (1.0 - smoothstep(width - soft, width + soft, fromLine)) * (top ? 1.0 : 1.0 - banked);
    s.part = top || line > 0.0 || inside > mix(-0.4, ${TRACK_HALF.toFixed(1)}, banked) ? ${PART.road}.0 : ${PART.grounds}.0;
    s.edge = line;
    if (top) s.bold = line;
    float turn = length(road.yz);
    // Sides that cross with the reading still high are two roads' texels, not one's middle.
    s.across = road.x < ${MIDDLE.toFixed(1)} ? abs(road.w) : road.x;
    s.dash = step(0.5, turn) * step(${Math.cos(Math.PI * DASHES.share).toFixed(3)} * turn, road.y);
  } else {
    // A bank's wall is the road's own until it stands as high as a step.
    bool low = risen && height < ${(2 * LOW).toFixed(1)};
    if (low) s.bold = 0.0;
    s.part = low ? ${PART.road}.0 : risen ? ${PART.wall}.0 : kerbTop || rim > 0.5 ? ${PART.kerb}.0 : ${PART.face}.0;
  }
  // The ground is night's or the day's, one giving way to the other in a moment halfway through
  // dusk: the day's ground goes dark, and only then do night's lights come on.
  float dark = 1.0 - smoothstep(0.48, 0.58, daylight);
  float lamps = 1.0 - smoothstep(0.42, 0.52, daylight);
  vec3 col = vec3(0.0);
  if (dark < 1.0) col = dayGround(s) * dayLight;
  if (dark > 0.0) col = mix(col, nightGround(s, lamps), dark);
  if (relief > 0.5) {
    vec3 n = normalize(vNormal);
    col *= reliefShade(n);
    float out_ = length(vWorld.xz - reliefCentre) / reliefRadius;
    float crest = clamp((vWorld.y - reliefBase) / reliefHeight, 0.0, 1.0);
    col += reliefGlow * reliefLight(out_, crest, reliefStrength);
  }
  col = mix(col, past ? hazeColor : fogColor, fog);
  gl_FragColor = vec4(col, 1.0);
}
`;

// The day's clouds: whether one is over a direction, some texels of the clouds' own along from it.
// The sky overhead is a flat sheet of noise in texels, drifting, thinning out toward the horizon.
// Needs `time` (the sky's) and the noise.
export const CLOUDS = `
float cloudOver(vec3 d, vec2 texels) {
  vec2 sheet = d.xz / (d.y + 0.22) * 1.3 + vec2(time * 0.006, time * 0.002);
  vec2 texel = (floor(sheet * 44.0) + texels + 0.5) / 44.0;
  return step(0.57, fbm(texel * 2.3) * smoothstep(0.0, 0.16, d.y));
}
`;

export const SKY_VERTEX = `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = worldViewProjection * vec4(position, 1.0);
}
`;

// Vertical gradient with a horizon glow; by night what night's sky has (scenery/night.ts), and by
// day the sun and drifting clouds, each there by how light it is (scenery/days.ts).
export const SKY_FRAGMENT = `
precision highp float;
varying vec3 vDir;
uniform vec3 fogColor;
uniform float time;
uniform float stars; // how much of the night's sky is there, 1 by night
uniform float clouds; // how much of the clouds is there, 1 by day
uniform vec3 sunDir; // toward the sun
uniform vec3 sunColor;
uniform vec3 cloudColor; // a cloud's lit side
uniform vec3 cloudShade; // and its underside
${SKY_GRADIENT}
${NOISE}

${CLOUDS}
${NIGHT.sky}
void main() {
  vec3 d = normalize(vDir);
  vec3 col = skyColor(d);
  if (stars > 0.0) col = nightSky(d, col, stars);
  if (clouds > 0.0) {
    float toSun = dot(d, sunDir);
    // The sun: its disc, and the sky brighter round it.
    col += sunColor * (0.35 * pow(max(toSun, 0.0), 24.0) + 0.12 * pow(max(toSun, 0.0), 4.0)) * clouds;
    col = mix(col, sunColor, smoothstep(0.9988, 0.9992, toSun) * clouds);
    // A cloud is in shade along the side of it away from the sun, two of its texels deep.
    vec2 away = -floor(normalize(sunDir.xz + 0.0001) * 2.0 + 0.5);
    col = mix(col, mix(cloudShade, cloudColor, cloudOver(d, away)), cloudOver(d, vec2(0.0)) * clouds);
  }
  gl_FragColor = vec4(col, 1.0);
}
`;
