// A pen for the pictures in the YAML Mines (art.ts): strokes, shapes and lettering, clean on a screen
// or, on rock, by an unsteady hand.
import { createRng } from '@world/shared';

export type Point = readonly [x: number, y: number];

// Each character's strokes on a grid 4 across and 6 down, a digit each for x and y.
const LETTERS: Record<string, string> = {
  A: '062046 1434',
  B: '06003041423303 3344453606',
  C: '4130100105163645',
  D: '06002042442606',
  E: '40000646 0333',
  F: '400006 0333',
  G: '41301001051636454323',
  H: '0006 4046 0343',
  I: '1030 2026 1636',
  J: '4045361605',
  K: '0006 400346',
  L: '000646',
  M: '0600234046',
  N: '06004640',
  O: '100105163645413010',
  P: '06003041423303',
  Q: '100105163645413010 3446',
  R: '06003041423303 2346',
  S: '413010010213334445361605',
  T: '0040 2026',
  U: '000516364540',
  V: '002640',
  W: '0016233640',
  X: '0046 4006',
  Y: '002340 2326',
  Z: '00400646',
  0: '100105163645413010 4105',
  1: '112026 1636',
  2: '01103041420646',
  3: '01103041423323 334445361605',
  4: '36300444',
  5: '400002324345361605',
  6: '30100105163645443303',
  7: '004016',
  8: '1001021333444536160504133342413010',
  9: '43130201103041453616',
  '*': '2125 0244 4204',
  '=': '0242 0444',
  '-': '0343',
  '+': '0343 2125',
  _: '0646',
  '.': '2526',
  ',': '2517',
  ':': '2223 2526',
  ';': '2223 2517',
  "'": '2022',
  '"': '1012 3032',
  '(': '30212536',
  ')': '10232516',
  '[': '30202636',
  ']': '10202616',
  '{': '30202213242636',
  '}': '10202233242616',
  '<': '410345',
  '>': '014305',
  '/': '4006',
  '|': '2026',
  '#': '1016 3036 0242 0444',
  '@': '343212144441301001051646',
  '!': '2024 2526',
};
const ADVANCE = 5.6; // of the grid, from one character to the next
const SMALL = 0.8; // a small letter is a capital this much the size
const THIN = 0.15; // of its height, the widest a letter's strokes are

export interface Hand {
  wide: number; // pixels across a stroke
  shaky?: number; // pixels it wanders by
  seed?: number;
}

export class Pen {
  colour = '#fff';
  private readonly dice: () => number;

  constructor(
    readonly ctx: CanvasRenderingContext2D,
    private readonly hand: Hand,
  ) {
    this.dice = createRng(hand.seed ?? 1);
    ctx.lineCap = ctx.lineJoin = 'round';
  }

  private off(): number {
    return (this.hand.shaky ?? 0) * (this.dice() - 0.5) * 2;
  }

  // A line through some points, on rock a stretch at a time, each a little off and as heavy as it falls.
  stroke(points: readonly Point[], wide = this.hand.wide): void {
    const { ctx } = this;
    ctx.strokeStyle = this.colour;
    ctx.lineWidth = wide;
    if (!this.hand.shaky) {
      ctx.beginPath();
      points.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
      return;
    }
    let from: Point = [points[0][0] + this.off(), points[0][1] + this.off()];
    points.slice(1).forEach(([x, y], k) => {
      const [px, py] = points[k];
      const steps = Math.max(1, Math.round(Math.hypot(x - px, y - py) / 9));
      for (let step = 1; step <= steps; step++) {
        const t = step / steps;
        const to: Point = [px + (x - px) * t + this.off(), py + (y - py) * t + this.off()];
        ctx.lineWidth = wide * (0.75 + 0.5 * this.dice());
        ctx.beginPath();
        ctx.moveTo(...from);
        ctx.lineTo(...to);
        ctx.stroke();
        from = to;
      }
    });
  }

  box(x: number, y: number, w: number, h: number): void {
    this.stroke([
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
      [x, y],
    ]);
  }

  arrow(points: readonly Point[], head = 6): void {
    this.stroke(points);
    const [[ax, ay], [bx, by]] = points.slice(-2);
    const a = Math.atan2(by - ay, bx - ax);
    const barb = (turn: number): Point => [bx - head * Math.cos(a + turn), by - head * Math.sin(a + turn)];
    this.stroke([barb(0.5), [bx, by], barb(-0.5)]);
  }

  // Lettering, its capitals `high` pixels, from its top left corner or, `centred`, its top's middle.
  text(words: string, x: number, y: number, high: number, centred = false): void {
    const unit = high / 6;
    const sized = (char: string) => (/[a-z]/.test(char) ? SMALL * unit : unit);
    const long = [...words].reduce((sum, char) => sum + ADVANCE * sized(char), 0) - (ADVANCE - 4) * unit;
    let at = centred ? x - long / 2 : x;
    for (const char of words) {
      const scale = sized(char);
      const strokes = LETTERS[char.toUpperCase()]?.split(' ') ?? [];
      for (const line of strokes)
        this.stroke(
          (line.match(/../g) ?? []).map(([gx, gy]): Point => [at + +gx * scale, y + high - (6 - +gy) * scale]),
          Math.min(this.hand.wide, THIN * high),
        );
      at += ADVANCE * scale;
    }
  }

  // A smooth shape round some points, filled.
  shape(points: readonly Point[]): void {
    const { ctx } = this;
    const at = (k: number) => points[(k + points.length) % points.length];
    ctx.fillStyle = this.colour;
    ctx.beginPath();
    ctx.moveTo(...at(0));
    points.forEach((_, k) => {
      const [a, b, c, d] = [at(k - 1), at(k), at(k + 1), at(k + 2)];
      ctx.bezierCurveTo(
        b[0] + (c[0] - a[0]) / 6,
        b[1] + (c[1] - a[1]) / 6,
        c[0] - (d[0] - b[0]) / 6,
        c[1] - (d[1] - b[1]) / 6,
        ...c,
      );
    });
    ctx.fill();
  }

  // Paint blown at the rock: specks round a spot, thinning out `far` from it.
  spray(x: number, y: number, far: number, specks: number): void {
    this.ctx.fillStyle = this.colour;
    for (let k = 0; k < specks; k++) {
      const off = far * Math.sqrt(this.dice()) * (0.55 + 0.45 * this.dice());
      const turn = 2 * Math.PI * this.dice();
      this.ctx.beginPath();
      this.ctx.arc(x + off * Math.cos(turn), y + off * Math.sin(turn), 0.6 + 1.4 * this.dice(), 0, 7);
      this.ctx.fill();
    }
  }
}
