import { RawTexture, Texture, type Scene } from '@babylonjs/core';
import type { Pixels } from './pictures';

// Pixels as a texture, sampled to the nearest like the game's pixel art.
export function pixelTexture(scene: Scene, { data, width, height }: Pixels): Texture {
  const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  return RawTexture.CreateRGBATexture(bytes, width, height, scene, true, false, Texture.NEAREST_NEAREST_MIPLINEAR);
}
