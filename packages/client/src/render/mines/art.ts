// The pictures in the YAML Mines, all drawn on one atlas as its inside is built and let go with it:
// what the television shows, how a sticky session finds its container, and the paintings on the cave's
// walls, which the rock's shader (look.ts) lays on whatever facets a painting's box takes in. A
// painting is in three pigments, a channel each: ochre, charcoal and chalk.
import { RawTexture, Texture, type Scene } from '@babylonjs/core';
import { DEEP, HALL } from '@world/shared';
import { OF, type Spot } from './facets';
import { Pen, type Point } from './pen';

const SIZE = 1024; // pixels to a side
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

const [OCHRE, CHARCOAL, CHALK] = ['#f00', '#0f0', '#00f'];

// --- The sticky sessions' architecture ----------------------------------------------------------

export const TELEVISED: Region = { x: 0, y: 0, w: 640, h: 360 };
type Tint = 'start' | 'request' | 'metrics';
const TINTS: Record<Tint, string> = { start: '#f5a524', request: '#4fa8f7', metrics: '#6fe05a' };
interface Plan {
  planes: [name: string, x: number, y: number, w: number, h: number][];
  groups: [name: string, x: number, y: number, w: number, h: number][];
  boxes: [lines: string[], x: number, y: number, w: number, h: number][];
  wires: [Tint, ...Point[]][];
  words: [Tint, words: string, x: number, y: number][];
}
const SESSIONS: Plan = {
  planes: [
    ['Routing Plane', 128, 88, 240, 200],
    ['Compute Plane', 396, 92, 238, 262],
  ],
  groups: [
    ['fprs', 236, 108, 122, 156],
    ['Container Y', 404, 100, 222, 78],
    ['Container X', 404, 186, 222, 148],
    ['Session Relay', 412, 204, 116, 122],
  ],
  boxes: [
    [['Client', 'SDK / HTTP'], 6, 196, 98, 56],
    [['NLB'], 148, 196, 60, 56],
    [['Start Request', 'Queue'], 244, 138, 106, 50],
    [['Autoscaler'], 412, 10, 200, 40],
    [['Session Relay'], 412, 122, 108, 46],
    [['Replica A'], 544, 122, 76, 46],
    [['Session 1'], 422, 222, 96, 28],
    [['Session 2'], 422, 266, 96, 28],
    [['Replica B'], 544, 210, 76, 114],
  ],
  wires: [
    ['start', [104, 214], [148, 214]],
    ['start', [178, 196], [178, 163], [244, 163]],
    ['start', [350, 163], [384, 163], [384, 152], [412, 152]],
    ['start', [384, 163], [384, 212], [412, 212]],
    ['request', [104, 236], [148, 236]],
    ['request', [208, 236], [374, 236], [374, 138], [412, 138]],
    ['request', [374, 236], [422, 236]],
    ['request', [374, 236], [374, 280], [422, 280]],
    ['request', [520, 145], [544, 145]],
    ['request', [518, 236], [544, 236]],
    ['request', [518, 280], [544, 280]],
    ['metrics', [296, 108], [296, 30], [412, 30]],
    ['metrics', [452, 50], [452, 92]],
    ['metrics', [586, 122], [586, 50]],
  ],
  words: [
    ['start', 'start', 126, 201],
    ['request', 'request', 126, 244],
    ['metrics', 'metrics', 354, 16],
    ['metrics', 'scale', 474, 60],
    ['metrics', 'containers', 494, 73],
    ['metrics', 'metrics', 560, 60],
  ],
};

// As the television has it.
function televise(pen: Pen): void {
  const { ctx } = pen;
  ctx.fillStyle = '#10130f';
  ctx.fillRect(0, 0, TELEVISED.w, TELEVISED.h);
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

// --- What's painted ------------------------------------------------------------------------------

// A creature's outline, facing left, and its lines in charcoal, on a grid about 10 across and 7 down.
interface Creature {
  body: Point[];
  lines: Point[][];
  tusks?: Point[][];
}
const BISON: Creature = {
  body: [
    [0.4, 4.2],
    [0.9, 3],
    [1.6, 2.4],
    [3.2, 0.7],
    [5.5, 1.5],
    [8.2, 1.9],
    [9.1, 2.8],
    [9, 4.4],
    [9.1, 5.4],
    [8.8, 6.9],
    [8.3, 6.8],
    [7.9, 5.1],
    [6, 4.7],
    [4.5, 5],
    [4.2, 5.8],
    [4, 6.9],
    [3.4, 6.9],
    [3.1, 5.5],
    [2.3, 5.2],
    [1.7, 6],
    [1.2, 5],
  ],
  lines: [
    [
      [1.7, 2.3],
      [1, 1.7],
      [1.2, 0.9],
    ],
    [
      [2.2, 2],
      [1.8, 1.4],
      [2.1, 0.7],
    ],
    [
      [9.1, 2.8],
      [9.8, 3.6],
      [9.7, 4.7],
    ],
    [
      [1.5, 3.4],
      [1.7, 3.5],
    ],
    [
      [3, 1.4],
      [3.6, 2.6],
      [3.3, 4],
    ],
  ],
};
const MAMMOTH: Creature = {
  body: [
    [0.7, 6.8],
    [0.4, 5.2],
    [0.9, 3.2],
    [1.7, 1.2],
    [2.7, 0.7],
    [3.5, 1.5],
    [5, 0.5],
    [7.2, 1.4],
    [8.9, 3],
    [9.3, 5],
    [9.1, 7.2],
    [8.1, 7.2],
    [7.8, 5.8],
    [6.2, 5.6],
    [4.8, 5.7],
    [4.5, 7.2],
    [3.4, 7.2],
    [3.1, 5.3],
    [2.2, 4.5],
    [1.6, 4.4],
    [1.2, 5.4],
    [1.2, 6.9],
  ],
  lines: [
    [
      [2.3, 2.4],
      [2.5, 2.5],
    ],
    [
      [3.1, 1.9],
      [3.7, 3],
      [3.1, 3.8],
    ],
    [
      [5, 5.6],
      [5.2, 6.3],
    ],
    [
      [6, 5.6],
      [6.1, 6.4],
    ],
    [
      [7, 5.7],
      [7.1, 6.4],
    ],
  ],
  tusks: [
    [
      [1.7, 4.2],
      [1, 5.7],
      [-0.2, 5.9],
      [-0.7, 5],
    ],
    [
      [2.1, 4.4],
      [1.7, 5.9],
      [0.6, 6.4],
      [-0.1, 5.9],
    ],
  ],
};
function creature(pen: Pen, { body, lines, tusks = [] }: Creature, x: number, y: number, size: number, flip = 1): void {
  const at = ([px, py]: Point): Point => [x + flip * px * size, y + py * size];
  pen.colour = OCHRE;
  pen.shape(body.map(at));
  pen.colour = CHARCOAL;
  pen.stroke([...body, body[0]].map(at), 2.2);
  for (const line of lines) pen.stroke(line.map(at), 2.6);
  pen.colour = CHALK;
  for (const tusk of tusks) pen.stroke(tusk.map(at), 3.4);
}
// Someone hunting, their spear up, `size` pixels tall, running the way `flip` says.
function hunter(pen: Pen, x: number, y: number, size: number, flip = 1): void {
  const at = (points: Point[]): Point[] => points.map(([px, py]) => [x + flip * px * size, y + py * size]);
  pen.colour = OCHRE;
  pen.shape(
    at([
      [-0.07, 0.07],
      [0, 0],
      [0.07, 0.07],
      [0, 0.15],
    ]),
  );
  pen.stroke(
    at([
      [0, 0.12],
      [-0.03, 0.55],
    ]),
    size * 0.09,
  );
  for (const limb of [
    at([
      [-0.03, 0.55],
      [0.16, 0.74],
      [0.12, 1],
    ]),
    at([
      [-0.03, 0.55],
      [-0.14, 0.78],
      [-0.33, 0.9],
    ]),
    at([
      [0, 0.22],
      [0.2, 0.32],
      [0.32, 0.18],
    ]),
    at([
      [0, 0.22],
      [-0.2, 0.2],
      [-0.26, 0.02],
    ]),
  ])
    pen.stroke(limb, size * 0.05);
  pen.colour = CHALK;
  pen.arrow(
    at([
      [-0.62, 0.06],
      [0.5, -0.04],
    ]),
    size * 0.12,
  );
}
// A table of a database: its name, and its columns, the first its key.
function table(pen: Pen, name: string, columns: string[], x: number, y: number, w: number): void {
  const [head, line] = [24, 19];
  pen.colour = CHALK;
  pen.box(x, y, w, head + line * columns.length + 6);
  pen.stroke([
    [x, y + head],
    [x + w, y + head],
  ]);
  pen.text(name, x + w / 2, y + 6, 13, true);
  columns.forEach((column, k) => pen.text(column, x + 26, y + head + 6 + line * k, 11));
  pen.colour = OCHRE;
  pen.text('*', x + 8, y + head + 6, 12);
}
// One to many: a line with a crow's foot at the end of it.
function relation(pen: Pen, points: Point[]): void {
  pen.colour = OCHRE;
  pen.stroke(points, 3);
  const [[ax, ay], [bx, by]] = points.slice(-2);
  const [dx, dy] = [Math.sign(bx - ax) * 12, Math.sign(by - ay) * 12];
  for (const side of [-1, 1])
    pen.stroke(
      [
        [bx - dx, by - dy],
        [bx + (dy ? side * 8 : 0), by + (dx ? side * 8 : 0)],
      ],
      3,
    );
}

function hunt(pen: Pen): void {
  creature(pen, MAMMOTH, 34, 4, 19);
  table(pen, 'mammoths', ['id', 'tusks', 'cave_id'], 40, 156, 168);
  for (const [x, y, size] of [
    [250, 6, 14],
    [352, 74, 11.5],
    [238, 112, 10],
  ])
    creature(pen, BISON, x, y, size);
  hunter(pen, 498, 10, 92, -1);
  hunter(pen, 580, 30, 78, -1);
  table(pen, 'caves', ['id', 'name', 'depth'], 402, 158, 150);
  relation(pen, [
    [402, 200],
    [300, 200],
    [300, 236],
    [208, 236],
  ]);
  creature(pen, MAMMOTH, 650, 8, 15);
  creature(pen, BISON, 604, 128, 12);
  hunter(pen, 768, 124, 84, -1);
  table(pen, 'hunters', ['id', 'spear', 'cave_id'], 846, 14, 160);
  relation(pen, [
    [552, 232],
    [828, 232],
    [828, 94],
    [846, 94],
  ]);
}

function scrawl(pen: Pen, lines: string[], high: number, x = 18): void {
  pen.colour = CHALK;
  lines.forEach((line, k) => pen.text(line, x, 14 + k * high * 1.5, high));
}

// A hand held to the rock and paint blown round it, with its number.
function hand(pen: Pen, x: number, y: number, size: number, number: string): void {
  const { ctx } = pen;
  const blown = ctx.createRadialGradient(x, y, 0.3 * size, x, y, 0.95 * size);
  blown.addColorStop(0, '#e00');
  blown.addColorStop(1, '#000');
  ctx.fillStyle = blown;
  ctx.beginPath();
  ctx.arc(x, y, 0.95 * size, 0, 7);
  ctx.fill();
  pen.colour = OCHRE;
  pen.spray(x, y, size, 160);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = ctx.strokeStyle = '#000';
  ctx.beginPath();
  ctx.ellipse(x, y + 0.14 * size, 0.24 * size, 0.27 * size, 0, 0, 7);
  ctx.fill();
  for (const [turn, long] of [
    [-1.15, 0.52],
    [-0.42, 0.66],
    [-0.12, 0.74],
    [0.16, 0.7],
    [0.44, 0.58],
  ]) {
    ctx.lineWidth = 0.13 * size;
    ctx.beginPath();
    ctx.moveTo(x + 0.14 * size * Math.sin(turn), y + 0.05 * size);
    ctx.lineTo(x + long * size * Math.sin(turn), y + 0.1 * size - long * size * Math.cos(turn));
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'lighter';
  pen.colour = CHALK;
  pen.text(number, x, y + 0.62 * size, 0.24 * size, true);
}

// The same architecture as the television's, by someone who had it described to them.
function retold(pen: Pen): void {
  const by = 0.6;
  const { groups, boxes, wires, planes } = SESSIONS;
  pen.colour = CHALK;
  for (const [, x, y, w, h] of [...planes, ...groups]) pen.box(x * by, y * by, w * by, h * by);
  for (const [tint, ...points] of wires) {
    pen.colour = tint === 'request' ? CHALK : OCHRE;
    pen.arrow(points.map(([x, y]): Point => [x * by, y * by]));
  }
  for (const [lines, x, y, w, h] of boxes) {
    pen.colour = OCHRE;
    pen.box(x * by, y * by, w * by, h * by);
    pen.colour = CHALK;
    pen.text(lines[0].split(' ')[0], (x + w / 2) * by, (y + h / 2) * by - 4, 8, true);
  }
}

// Where on the plan a painting is: from its left to its right as it's looked at, along `axis`, how
// high, how far through the box of it is the other way, and the way it faces.
interface Painting {
  region: Region;
  axis: 0 | 2;
  left: number;
  right: number;
  low: number;
  high: number;
  through: readonly [from: number, to: number];
  faces: Spot;
  wide: number; // pixels across its strokes
  paint: (pen: Pen) => void;
}
const over = (floor: number, low: number, high: number) => ({ low: floor + low, high: floor + high });
export const PAINTINGS: Painting[] = [
  {
    // Up the hall's back wall, over the walk.
    ...{ region: { x: 0, y: 360, w: 1024, h: 256 }, axis: 0, left: 47, right: 75, ...over(HALL.floor, 5.9, 12.9) },
    ...{ through: [40.5, 44], faces: [0, 0, -1], wide: 3, paint: hunt },
  },
  {
    // Over the desks.
    ...{ region: { x: 0, y: 616, w: 512, h: 192 }, axis: 0, left: 71, right: 57, ...over(HALL.floor, 5.4, 10.6) },
    ...{ through: [16, 24], faces: [0, 0, 1], wide: 4 },
    paint: (pen) => scrawl(pen, ['SELECT *', 'FROM mammoths', 'WHERE tusks > 1;'], 36),
  },
  {
    // The hall's far end.
    ...{ region: { x: 640, y: 0, w: 384, h: 216 }, axis: 2, left: 35.6, right: 25.6, ...over(HALL.floor, 1.3, 6.9) },
    ...{ through: [90, 98], faces: [-1, 0, 0], wide: 2.4, paint: retold },
  },
  {
    // Low by the way down.
    ...{ region: { x: 512, y: 808, w: 256, h: 114 }, axis: 0, left: 86.4, right: 79.9, ...over(HALL.floor, 1.1, 4) },
    ...{ through: [16, 22], faces: [0, 0, 1], wide: 2.6 },
    paint: (pen) => [36, 97, 158, 219].forEach((x, k) => hand(pen, x, 48 + 8 * (k % 2), 42, `${k}`)),
  },
  {
    // Round the throat's bend.
    ...{ region: { x: 640, y: 216, w: 256, h: 144 }, axis: 2, left: 23.4, right: 29.8, low: -5.2, high: -1.6 },
    ...{ through: [9, 17], faces: [1, 0, 0], wide: 2.8 },
    paint: (pen) => {
      creature(pen, BISON, 24, 58, 9);
      hunter(pen, 172, 54, 58, -1);
      hunter(pen, 226, 66, 50, -1);
      scrawl(pen, ['hello world'], 19, 34);
    },
  },
  {
    ...{ region: { x: 512, y: 616, w: 512, h: 192 }, axis: 0, left: 67, right: 53, ...over(DEEP.floor, 1.6, 6.8) },
    ...{ through: [0, 5.5], faces: [0, 0, 1], wide: 3.6 },
    paint: (pen) => scrawl(pen, ['@app.server()', '@modal.sessioned()', 'class Cave:', '  fire = True'], 29),
  },
  {
    ...{ region: { x: 0, y: 808, w: 512, h: 192 }, axis: 0, left: 49.5, right: 63.5, ...over(DEEP.floor, 1.6, 6.8) },
    ...{ through: [11.5, 17], faces: [0, 0, -1], wide: 3.6 },
    paint: (pen) =>
      scrawl(pen, ['s = cave.sessions', 'me = s.start(', '  idle_timeout=600)', 's.terminate(me.token)'], 28),
  },
];

// What rock with these corners is of, facing `out`: painted, if a painting takes any of it in.
export function rockOf(corners: readonly Spot[], out: Spot): number {
  const k = PAINTINGS.findIndex(({ axis, left, right, low, high, through, faces }) => {
    const across = (n: number, from: number, to: number) =>
      corners.some((at) => at[n] >= from) && corners.some((at) => at[n] <= to);
    return (
      faces[0] * out[0] + faces[2] * out[2] > 0.3 &&
      across(axis, Math.min(left, right), Math.max(left, right)) &&
      across(axis === 0 ? 2 : 0, ...through) &&
      across(1, low, high)
    );
  });
  return k < 0 ? OF.rock : OF.painted + k;
}

function canvas(w: number, h: number): CanvasRenderingContext2D {
  const ctx = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', {
    willReadFrequently: true,
  });
  if (!ctx) throw new Error('no 2d canvas');
  ctx.fillRect(0, 0, w, h);
  return ctx;
}

// The atlas, as a loader's job (Loader.ts) that yields between its pictures. Each is read back as it's
// painted, which is when the browser draws it.
export function* minesArt(scene: Scene): Generator<void, Texture> {
  const pixels = new Uint8Array(4 * SIZE * SIZE);
  const read = ({ x, y, w, h }: Region, from: CanvasRenderingContext2D) => {
    const { data } = from.getImageData(x, y, w, h);
    for (let row = 0; row < h; row++)
      pixels.set(data.subarray(4 * row * w, 4 * (row + 1) * w), 4 * ((y + row) * SIZE + x));
  };
  const ctx = canvas(SIZE, SIZE);
  ctx.save();
  televise(new Pen(ctx, { wide: 1.1 }));
  ctx.restore();
  read(TELEVISED, ctx);
  yield;
  const wires = canvas(TELEVISED.w, TELEVISED.h);
  alongWires(wires);
  const runs = wires.getImageData(0, 0, TELEVISED.w, TELEVISED.h).data;
  for (let y = 0; y < TELEVISED.h; y++)
    for (let x = 0; x < TELEVISED.w; x++) pixels[4 * (y * SIZE + x) + 3] = runs[4 * (y * TELEVISED.w + x)];
  for (const [k, { region, wide, paint }] of PAINTINGS.entries()) {
    yield;
    const { x, y, w, h } = region;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 2, y + 2, w - 4, h - 4);
    ctx.clip();
    ctx.translate(x, y);
    ctx.globalCompositeOperation = 'lighter';
    paint(new Pen(ctx, { wide, shaky: 0.9, seed: k + 3 }));
    ctx.restore();
    read(region, ctx);
  }
  yield;
  const picture = RawTexture.CreateRGBATexture(pixels, SIZE, SIZE, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  picture.wrapU = picture.wrapV = Texture.CLAMP_ADDRESSMODE;
  return picture;
}
