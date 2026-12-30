// The pictures in the YAML Mines, all drawn on one atlas as its inside is built and let go with it:
// what the television shows, how a sticky session finds its container, and under it what's scribbled
// on the cave's walls (scribbles.ts), a cell to each, three deep: one in the red, one in the green and
// one in the blue, which the rock's shader (look.ts) paints whichever facets it's on by.
import { RawTexture, Texture, type Scene } from '@babylonjs/core';
import { Pen } from './pen';
import { CELL, SCRIBBLES } from './scribbles';
import { PICTURE, SESSIONS, type Tint } from './sessions';

export const SIZE = 1024; // pixels to a side
interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
}
// Where some shares of the way across a region and down it are on the atlas.
export const onAtlas = ({ x, y, w, h }: Region, across: number, down: number): [number, number] => [
  (x + 0.5 + across * (w - 1)) / SIZE,
  (y + 0.5 + down * (h - 1)) / SIZE,
];

export const TELEVISED: Region = { x: 0, y: 0, w: 676, h: 380 };
const SHOWN = 0.96; // pixels of it to one of its picture's (sessions.ts), which has bare screen all round
// The scribbles' cells: how far down they start, how many are side by side, and how many there are.
const ACROSS = SIZE / CELL.w;
export const CELLS = {
  y: TELEVISED.h,
  across: ACROSS,
  many: ACROSS * Math.floor((SIZE - TELEVISED.h) / CELL.h),
};
const TINTS: Record<Tint, string> = { start: '#f5a524', request: '#4fa8f7', metrics: '#6fe05a' };

// As the television has it.
function televise(pen: Pen): void {
  const { ctx } = pen;
  const { planes, groups, boxes, wires, words } = SESSIONS;
  const named = (name: string, x: number, y: number) => {
    pen.colour = '#8b9488';
    pen.text(name, x, y, 7);
  };
  for (const [name, x, y, w, h] of planes) {
    pen.colour = '#59625a';
    ctx.setLineDash([5, 4]);
    pen.box(x, y, w, h);
    ctx.setLineDash([]);
    named(name, x + 8, y + h - 14);
  }
  for (const [name, x, y, w, h] of groups) {
    pen.colour = '#3a423b';
    pen.box(x, y, w, h);
    if (name === 'Session Relay') named(name, x + 16, y + h - 14);
    else named(name, x + 8, y + 7);
  }
  for (const [tint, ...points] of wires) {
    pen.colour = TINTS[tint];
    pen.stroke(points, 2);
  }
  for (const [lines, x, y, w, h] of boxes) {
    ctx.fillStyle = '#1a1f1a';
    ctx.fillRect(x, y, w, h);
    pen.colour = '#5d685e';
    pen.box(x, y, w, h);
    pen.colour = '#f2f5ef';
    lines.forEach((line, k) => pen.text(line, x + w / 2, y + h / 2 + 13 * (k - lines.length / 2) + 2, 8, true));
  }
  for (const [tint, name, x, y] of words) {
    pen.colour = TINTS[tint];
    pen.text(name, x, y, 7, true);
  }
}

// How far along its wire each pixel of one is, a turn of it every PULSE pixels: what the shader runs
// the requests along them by.
const PULSE = 56;
function alongWires(ctx: CanvasRenderingContext2D): void {
  ctx.lineWidth = 4;
  for (const [, ...points] of SESSIONS.wires) {
    let run = 0;
    points.slice(1).forEach(([x, y], k) => {
      const [px, py] = points[k];
      const long = Math.hypot(x - px, y - py);
      for (let at = 0; at < long; at += 2) {
        const level = Math.round(20 + 235 * (((run + at) / PULSE) % 1));
        const [a, b] = [at / long, Math.min(1, (at + 2) / long)];
        ctx.strokeStyle = `rgb(${level}, ${level}, ${level})`;
        ctx.beginPath();
        ctx.moveTo(px + (x - px) * a, py + (y - py) * a);
        ctx.lineTo(px + (x - px) * b, py + (y - py) * b);
        ctx.stroke();
      }
      run += long;
    });
  }
}

function canvas(w: number, h: number): CanvasRenderingContext2D {
  const ctx = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', {
    willReadFrequently: true,
  });
  if (!ctx) throw new Error('no 2d canvas');
  return ctx;
}

// The television's screen, bare, to be drawn on where its picture goes.
function bareScreen(colour: string): CanvasRenderingContext2D {
  const { w, h } = TELEVISED;
  const ctx = canvas(w, h);
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, w, h);
  ctx.setTransform(SHOWN, 0, 0, SHOWN, (w - SHOWN * PICTURE.w) / 2, (h - SHOWN * PICTURE.h) / 2);
  return ctx;
}

// The atlas, as a loader's job (Loader.ts) that yields between its pictures. Each is read back as it's
// drawn, which is when the browser draws it.
export function* minesArt(scene: Scene): Generator<void, Texture> {
  const atlas = new Uint8Array(4 * SIZE * SIZE);
  // A picture laid on the atlas, some channels of it each into one of the atlas's.
  const lay = (ctx: CanvasRenderingContext2D, { x, y, w, h }: Region, channels: [from: number, to: number][]) => {
    const { data } = ctx.getImageData(0, 0, w, h);
    for (const [from, to] of channels)
      for (let row = 0; row < h; row++) {
        const [read, write] = [4 * row * w + from, 4 * ((y + row) * SIZE + x) + to];
        for (let k = 0; k < w; k++) atlas[write + 4 * k] = data[read + 4 * k];
      }
  };
  const screen = bareScreen('#10130f');
  televise(new Pen(screen, { wide: 1.1 }));
  yield;
  lay(screen, TELEVISED, [
    [0, 0],
    [1, 1],
    [2, 2],
  ]);
  yield;
  const wires = bareScreen('#000');
  alongWires(wires);
  yield;
  lay(wires, TELEVISED, [[0, 3]]);
  if (SCRIBBLES.length > 3 * CELLS.many) throw new Error('more scribbles than there are cells for');
  const cell = canvas(CELL.w, CELL.h);
  for (const [k, { paint }] of SCRIBBLES.entries()) {
    yield;
    cell.save();
    cell.fillStyle = '#000';
    cell.fillRect(0, 0, CELL.w, CELL.h);
    paint(new Pen(cell, { wide: 1.6, shaky: 0.4, seed: k + 3 }));
    cell.restore();
    const at = k % CELLS.many;
    const [x, y] = [(at % CELLS.across) * CELL.w, CELLS.y + Math.floor(at / CELLS.across) * CELL.h];
    lay(cell, { x, y, ...CELL }, [[0, Math.floor(k / CELLS.many)]]);
  }
  yield;
  const picture = RawTexture.CreateRGBATexture(atlas, SIZE, SIZE, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  picture.wrapU = picture.wrapV = Texture.CLAMP_ADDRESSMODE;
  return picture;
}
