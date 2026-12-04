// Pictures read as pixels, for whatever paints one before it's drawn: a kart's body in a livery's
// colours, an emblem set on a kart's patch or inked in a primary.
export interface Pixels {
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
}

// The picture at `url`, read through a canvas.
export async function pixelsOf(url: string): Promise<ImageData> {
  const image = await createImageBitmap(await (await fetch(url)).blob());
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext('2d')!;
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, image.width, image.height);
}
