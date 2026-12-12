// A scenery's colours, written once as numbers and read as GLSL by its ground and as CSS by its map.
export type Rgb = readonly [number, number, number];

export const glsl = (rgb: Rgb): string => `vec3(${rgb.map((v) => v.toFixed(3)).join(', ')})`;
export const css = (rgb: Rgb, alpha = 1): string => `rgba(${rgb.map((v) => Math.round(v * 255)).join(', ')}, ${alpha})`;

export function glslOf<Name extends string>(colours: Record<Name, Rgb>): Record<Name, string> {
  const out = {} as Record<Name, string>;
  for (const name in colours) out[name] = glsl(colours[name]);
  return out;
}

export const TEXEL = '0.2'; // metres to a texel of a day's ground
