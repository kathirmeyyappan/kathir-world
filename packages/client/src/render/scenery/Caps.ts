// What a day cakes what's built with (a day's `caps`, days.ts: tundra's snow): only drawn, and by
// the materials what's built already has, so it costs no mesh and no texture. A material that
// takes it is `capped`: a few lines of its own shader lay the day's colour over a pixel on a top
// open to the sky, in a ragged lip down the sides under one, and thinning down a tall side past
// that, as it clings to a wall. Which pixels those are is its mesh's to say, one of two ways: the
// structures' vertices carry it (in their colour's fourth number, `underCap`), and a model, whose
// mesh says nothing of the kind, is caked over a `Span` of heights, by how far up each face points.
import {
  Color3,
  MaterialPluginBase,
  type Material,
  type MaterialDefines,
  type Scene,
  type StandardMaterial,
  type UniformBuffer,
} from '@babylonjs/core';
import { perScene } from '../perScene';

// The lip down a side under a caked top: metres at its least, and how much deeper it hangs here
// and there along the face, in steps.
const LIP = { least: 0.15, more: 0.45, step: 0.15 };
// How far down a piece `height` tall its lip may hang, of its deepest: a thin piece (a step, a
// deck) keeps most of its side.
const SIDE = 0.4;
function lipOn(height: number): number {
  return Math.min(1, (SIDE * height) / (LIP.least + LIP.more));
}
// Metres down a tall side it clings, thinning out.
export const DRIFT = 5;
const TEXEL = 0.2; // metres across a pixel of it, the ground's own (colours.ts)

// What a structure's vertex carries where nothing is caked.
export const UNCAPPED = 100;
// What one carries `down` metres below the top of a piece `height` tall: metres on a side it
// `drifts` down, and on any other side under a caked top less than none, as the piece's lip has them.
export function underCap(down: number, height: number, drifts: boolean): number {
  return drifts ? down : -down / lipOn(height);
}

// The heights in the world a model is caked over: nothing below `from`, only what faces up just
// over it, and more and more of what leans as it climbs to `sheer`, where an upright face is caked
// too. A model that stops well short of `sheer` is caked on what faces up alone.
export interface Span {
  from: number;
  sheer: number;
}
const UP = 0.5; // how far up a face at a span's foot has to point to be caked
const STEEPER = 0.55; // how much less far one at its `sheer` has to

// The caps a scene is drawn with: their colour as the day lights it, and how much of them shows.
const SHOWN = perScene(() => ({ colour: new Color3(), amount: 0 }));

// From now on `scene` is drawn caked in `colour`, `amount` of the way (0: not at all).
export function cake(scene: Scene, colour: Color3 | null, amount: number): void {
  const shown = SHOWN(scene);
  if (colour) shown.colour.copyFrom(colour);
  shown.amount = colour ? amount : 0;
}

// Has `material` take the day's caps, before anything is drawn with it: where its mesh's vertices
// say, or over a `span` of the world's heights.
export function capped(material: StandardMaterial, span?: Span): void {
  new CapsPlugin(material, span);
}

class CapsPlugin extends MaterialPluginBase {
  constructor(
    material: Material,
    private readonly span?: Span,
  ) {
    super(material, 'Caps', 210, { CAPS: true, CAPS_SPAN: false }, true, true);
  }

  getClassName(): string {
    return 'CapsPlugin';
  }

  prepareDefines(defines: MaterialDefines): void {
    defines.CAPS = true;
    defines.CAPS_SPAN = this.span !== undefined;
  }

  getUniforms(): { ubo: { name: string; size: number; type: string }[]; fragment: string } {
    return {
      ubo: [
        { name: 'caps', size: 4, type: 'vec4' },
        { name: 'capsSpan', size: 2, type: 'vec2' },
      ],
      fragment: '#ifdef CAPS\nuniform vec4 caps;\nuniform vec2 capsSpan;\n#endif',
    };
  }

  bindForSubMesh(uniformBuffer: UniformBuffer, scene: Scene): void {
    const { colour, amount } = SHOWN(scene);
    uniformBuffer.updateFloat4('caps', colour.r, colour.g, colour.b, amount);
    uniformBuffer.updateFloat2('capsSpan', this.span?.from ?? 0, this.span?.sheer ?? 1);
  }

  getCustomCode(shaderType: string): { [point: string]: string } | null {
    if (shaderType === 'vertex') {
      // A vertex colour's fourth number reaches the fragment only as alpha, which these aren't.
      return {
        CUSTOM_VERTEX_DEFINITIONS: `
          #if defined(CAPS) && defined(VERTEXCOLOR)
          varying float capsUnder;
          #endif
        `,
        CUSTOM_VERTEX_MAIN_END: `
          #if defined(CAPS) && defined(VERTEXCOLOR)
          capsUnder = color.a;
          #endif
        `,
      };
    }
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
        #ifdef CAPS
        float capsHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float capsNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = capsHash(vec3(i, 0.0));
          float b = capsHash(vec3(i + vec2(1.0, 0.0), 0.0));
          float c = capsHash(vec3(i + vec2(0.0, 1.0), 0.0));
          float d = capsHash(vec3(i + vec2(1.0, 1.0), 0.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        #ifdef VERTEXCOLOR
        varying float capsUnder;
        #endif
        #endif
      `,
      // Before the fog, so a cap far off fades as what it lies on does.
      CUSTOM_FRAGMENT_BEFORE_FOG: `
        #if defined(CAPS) && defined(CAPS_SPAN)
        if (caps.a > 0.0 && vPositionW.y > capsSpan.x) {
          float climb = min(1.0, (vPositionW.y - capsSpan.x) / (capsSpan.y - capsSpan.x));
          float ragged = 0.12 * sin(vPositionW.x * 2.7 + vPositionW.z * 1.9) * sin(vPositionW.z * 3.1 - vPositionW.x * 1.3);
          float grain = capsHash(floor(vPositionW / ${TEXEL.toFixed(1)} + 0.37)) - 0.5;
          // The way the face seen points: a model's normals may point in, and a sheet has two sides.
          float up = dot(normalW, vEyePosition.xyz - vPositionW) < 0.0 ? -normalW.y : normalW.y;
          if (up + ${STEEPER.toFixed(2)} * climb + ragged + 0.3 * grain > ${UP.toFixed(2)}) {
            color.rgb = mix(color.rgb, caps.rgb * (0.8 + 0.2 * max(0.0, up)), caps.a);
          }
        }
        #elif defined(CAPS) && defined(VERTEXCOLOR)
        float capsDown = abs(capsUnder);
        if (caps.a > 0.0 && capsDown < ${DRIFT.toFixed(2)}) {
          // A column of it, a pixel wide along the face whichever way the face runs.
          float column = floor((vPositionW.x * normalW.z - vPositionW.z * normalW.x) / ${TEXEL.toFixed(1)});
          float hang = 0.6 * (0.5 + 0.5 * sin(column * 0.31 + 2.0 * sin(column * 0.113))) + 0.4 * capsHash(vec3(column, 0.0, 0.0));
          float lip = ${LIP.least.toFixed(2)} + ${LIP.step.toFixed(2)} * floor(${(LIP.more / LIP.step).toFixed(2)} * hang + 0.5);
          bool caked = capsDown < lip;
          if (!caked && capsUnder > 0.0) {
            // Dashes of it two pixels long, in clumps, fewer the further down the side.
            vec2 dash = vec2(floor(column / 2.0), floor(vPositionW.y / ${TEXEL.toFixed(1)}));
            float thin = 1.0 - capsDown / ${DRIFT.toFixed(2)};
            caked = 0.65 * capsNoise(dash / 6.0) + 0.35 * capsHash(vec3(dash, 1.0)) < pow(thin, 1.1);
          }
          if (caked) color.rgb = mix(color.rgb, caps.rgb * vColor.rgb, caps.a);
        }
        #endif
      `,
    };
  }
}
