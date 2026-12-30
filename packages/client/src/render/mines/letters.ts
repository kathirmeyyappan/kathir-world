// Letters a pixel at a time, for what's written up at the YAML Mines (lights.ts, signposts.ts).

// Each letter from its top row down.
const LETTERS: Record<string, string[]> = {
  Y: ['X...X', 'X...X', '.X.X.', '..X..', '..X..', '..X..', '..X..'],
  A: ['.XXX.', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'],
  M: ['X...X', 'XX.XX', 'X.X.X', 'X.X.X', 'X...X', 'X...X', 'X...X'],
  L: ['X....', 'X....', 'X....', 'X....', 'X....', 'X....', 'XXXXX'],
  I: ['XXX', '.X.', '.X.', '.X.', '.X.', '.X.', 'XXX'],
  N: ['X...X', 'XX..X', 'XX..X', 'X.X.X', 'X..XX', 'X..XX', 'X...X'],
  E: ['XXXXX', 'X....', 'X....', 'XXXX.', 'X....', 'X....', 'XXXXX'],
  S: ['.XXXX', 'X....', 'X....', '.XXX.', '....X', '....X', 'XXXX.'],
  D: ['XXXX.', 'X...X', 'X...X', 'X...X', 'X...X', 'X...X', 'XXXX.'],
  O: ['.XXX.', 'X...X', 'X...X', 'X...X', 'X...X', 'X...X', '.XXX.'],
  W: ['X...X', 'X...X', 'X...X', 'X.X.X', 'X.X.X', 'X.X.X', '.X.X.'],
};
const HIGH = 7;
const SPACE = Array.from({ length: HIGH }, () => '..');

// Some words as the bars they're made of, in pixels from their middle: right and up.
interface Bar {
  right: [from: number, to: number];
  up: [from: number, to: number];
}
export function lettered(words: string): Bar[] {
  const bars: Bar[] = [];
  for (let row = 0; row < HIGH; row++) {
    const line = [...words].map((letter) => (LETTERS[letter] ?? SPACE)[row]).join('.');
    const top = HIGH / 2 - row;
    for (const run of line.matchAll(/X+/g)) {
      const from = run.index - line.length / 2;
      const to = from + run[0].length;
      const over = bars.find(({ right, up }) => up[0] === top && right[0] === from && right[1] === to);
      if (over) over.up[0] = top - 1;
      else bars.push({ right: [from, to], up: [top - 1, top] });
    }
  }
  return bars;
}
