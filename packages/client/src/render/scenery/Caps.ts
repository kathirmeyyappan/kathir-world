// What a day cakes the tops of what's built with (a day's `caps`, days.ts: tundra's snow): only
// drawn, and by the materials what's built already has, so it costs no mesh and no texture. A
// material that takes it is `capped`: a few lines of its own shader lay the day's colour over a
// pixel that's on a top open to the sky, and in a ragged lip down the sides under one. Which
// pixels those are is its mesh's to say, one of two ways: the structures' vertices carry it (in
// their colour's fourth number: metres below a top open to the sky), and a model, whose mesh says
// nothing of the kind, takes whatever faces up from `above` a height.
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

// What a vertex's colour carries where no top open to the sky is over it: metres, past any lip.
export const UNCAPPED = 1;
// The lip down a side under a caked top: metres at its least, and how much deeper it hangs here
// and there along the face, in steps.
const LIP = { least: 0.15, more: 0.45, step: 0.15 };
// How far down a piece `height` tall its lip may hang, of its deepest: a thin piece (a step, a
// deck) keeps most of its side, so what a vertex carries is metres as that share has them.
const SIDE = 0.4;
export function lipOn(height: number): number {
  return Math.min(1, (SIDE * height) / (LIP.least + LIP.more));
}
const TEXEL = 0.2; // metres across a pixel of it, the ground's own (colours.ts)
const UP = 0.5; // how far up a model's face has to point to be caked

// The caps a scene is drawn with: their colour as the day lights it, and how much of them shows.
const SHOWN = perScene(() => ({ colour: new Color3(), amount: 0 }));

// From now on `scene` is drawn caked in `colour`, `amount` of the way (0: not at all).
export function cake(scene: Scene, colour: Color3 | null, amount: number): void {
  const shown = SHOWN(scene);
  if (colour) shown.colour.copyFrom(colour);
  shown.amount = colour ? amount : 0;
}

// Has `material` take the day's caps, before anything is drawn with it: where its mesh's vertices
// say a top is open to the sky, or with `above`, on whatever faces up past that height in the world.
export function capped(material: StandardMaterial, above?: number): void {
  new CapsPlugin(material, above);
}

class CapsPlugin extends MaterialPluginBase {
  constructor(
    material: Material,
    private readonly above?: number,
  ) {
    super(material, 'Caps', 210, { CAPS: true, CAPS_ABOVE: false }, true, true);
  }

  getClassName(): string {
    return 'CapsPlugin';
  }

  prepareDefines(defines: MaterialDefines): void {
    defines.CAPS = true;
    defines.CAPS_ABOVE = this.above !== undefined;
  }

  getUniforms(): { ubo: { name: string; size: number; type: string }[]; fragment: string } {
    return {
      ubo: [
        { name: 'caps', size: 4, type: 'vec4' },
        { name: 'capsAbove', size: 1, type: 'float' },
      ],
      fragment: '#ifdef CAPS\nuniform vec4 caps;\nuniform float capsAbove;\n#endif',
    };
  }

  bindForSubMesh(uniformBuffer: UniformBuffer, scene: Scene): void {
    const { colour, amount } = SHOWN(scene);
    uniformBuffer.updateFloat4('caps', colour.r, colour.g, colour.b, amount);
    uniformBuffer.updateFloat('capsAbove', this.above ?? 0);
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
        float capsHash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
        #ifdef VERTEXCOLOR
        varying float capsUnder;
        #endif
        #endif
      `,
      // Before the fog, so a cap far off fades as what it lies on does.
      CUSTOM_FRAGMENT_BEFORE_FOG: `
        #if defined(CAPS) && defined(CAPS_ABOVE)
        if (caps.a > 0.0 && vPositionW.y > capsAbove) {
          float ragged = 0.12 * sin(vPositionW.x * 2.7 + vPositionW.z * 1.9) * sin(vPositionW.z * 3.1 - vPositionW.x * 1.3);
          if (normalW.y + ragged > ${UP.toFixed(2)}) {
            color.rgb = mix(color.rgb, caps.rgb * (0.86 + 0.14 * normalW.y), caps.a);
          }
        }
        #elif defined(CAPS) && defined(VERTEXCOLOR)
        if (caps.a > 0.0 && capsUnder < ${(LIP.least + LIP.more + 0.01).toFixed(2)}) {
          // A column of the lip, a pixel wide along the face whichever way the face runs.
          float column = floor((vPositionW.x + vPositionW.z * 0.618) / ${TEXEL.toFixed(1)});
          float hang = 0.6 * (0.5 + 0.5 * sin(column * 0.31 + 2.0 * sin(column * 0.113))) + 0.4 * capsHash(column);
          float lip = ${LIP.least.toFixed(2)} + ${LIP.step.toFixed(2)} * floor(${(LIP.more / LIP.step).toFixed(2)} * hang + 0.5);
          if (capsUnder < 0.001 || capsUnder < lip) {
            color.rgb = mix(color.rgb, caps.rgb * vColor.rgb, caps.a);
          }
        }
        #endif
      `,
    };
  }
}
