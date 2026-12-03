// Bubbles blown out of something for as long as it blows (SpongeBob's foghorn, sounded): pixel
// rings with a glint, drawn with nearest sampling, puffed out the way it points, braking, then
// rising, each popping (blinking out) at the end of its own life. One stream; the particle system
// disposes itself, texture and all.
import { Color4, DynamicTexture, ParticleSystem, Texture, Vector3 } from '@babylonjs/core';
import type { Engine } from './Engine';

const MOST = 48; // alive at once
const RATE = 22; // bubbles a second
const SIZES = [0.08, 0.26]; // metres across, smallest and biggest
const LIFE = [0.9, 2.2]; // seconds
const PUFF = [0.8, 2.4]; // m/s they leave at
const SPREAD = 0.45; // how far off the way it points they leave, as a share of their speed
const RISE = 0.9; // m/s² they float up at

// A bubble: a blue rim that reads against a pale wall as against the dark, a faint film inside it,
// a white glint up and to the left and a fainter one across from it.
const INKS: Record<string, string> = {
  '#': '#4f9fe8',
  o: 'rgba(205, 235, 255, 0.3)',
  w: '#ffffff',
  l: 'rgba(255, 255, 255, 0.6)',
};
const PIXELS = [
  '...####...',
  '.##oooo##.',
  '.#owwooo#.',
  '#owwooooo#',
  '#owoooooo#',
  '#oooooooo#',
  '#oooooolo#',
  '.#ooooll#.',
  '.##oooo##.',
  '...####...',
];

function bubbleTexture(engine: Engine): DynamicTexture {
  const size = PIXELS.length;
  const tex = new DynamicTexture('bubble', size, engine.scene, false, Texture.NEAREST_SAMPLINGMODE, undefined, false);
  tex.hasAlpha = true;
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, size, size);
  PIXELS.forEach((row, y) =>
    [...row].forEach((pixel, x) => {
      if (pixel === '.') return;
      ctx.fillStyle = INKS[pixel];
      ctx.fillRect(x, y, 1, 1);
    }),
  );
  tex.update(false);
  return tex;
}

// Blows bubbles for `seconds` out of a mouth `across` metres wide with its middle at `from`, the
// way `way` points (a unit vector).
export function bubbles(engine: Engine, from: Vector3, way: Vector3, across: number, seconds: number): void {
  const ps = new ParticleSystem('bubbles', MOST, engine.scene);
  ps.particleTexture = bubbleTexture(engine);
  ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
  ps.updateSpeed = 1 / 60; // so lifetimes are seconds and powers metres per second
  ps.emitter = from.clone();
  const r = across / 2;
  ps.minEmitBox = new Vector3(-r, -r, -r);
  ps.maxEmitBox = new Vector3(r, r, r);
  const off = new Vector3(SPREAD, SPREAD, SPREAD);
  ps.direction1 = way.subtract(off);
  ps.direction2 = way.add(off);
  [ps.minEmitPower, ps.maxEmitPower] = PUFF;
  ps.addVelocityGradient(0, 1);
  ps.addVelocityGradient(0.4, 0.2); // puffed out, then hanging where the puff left them
  ps.gravity = new Vector3(0, RISE, 0);
  [ps.minSize, ps.maxSize] = SIZES;
  [ps.minLifeTime, ps.maxLifeTime] = LIFE;
  ps.color1 = ps.color2 = ps.colorDead = new Color4(1, 1, 1, 1); // no fade: they pop
  ps.emitRate = RATE;
  ps.targetStopDuration = seconds; // no more are blown from then, and it's gone as the last pops
  ps.disposeOnStop = true;
  ps.start();
}
