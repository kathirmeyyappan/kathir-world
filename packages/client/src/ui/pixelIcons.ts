// Tiny pixel-art icons as inline SVGs, drawn from bitmap strings so they stay crisp at any
// size. '.' is empty; every other character is a pixel, with a CSS class per character so the
// stylesheet picks the colours.
const NS = 'http://www.w3.org/2000/svg';

export type PixelArt = string[];

export function pixelSvg(rows: PixelArt, cls: string, classes: Record<string, string> = {}): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${rows[0].length} ${rows.length}`);
  svg.setAttribute('class', `pixel ${cls}`);
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch === '.') return;
      const r = document.createElementNS(NS, 'rect');
      r.setAttribute('x', String(x));
      r.setAttribute('y', String(y));
      r.setAttribute('width', '1');
      r.setAttribute('height', '1');
      if (classes[ch]) r.setAttribute('class', classes[ch]);
      svg.append(r);
    });
  });
  return svg;
}

// 9x8 heart. '+' is the highlight.
export const HEART = [
  '.##...##.',
  '#+##.####',
  '#########',
  '#########',
  '.#######.',
  '..#####..',
  '...###...',
  '....#....',
];

// 8x8 dagger: blade from the top right ('#'), guard ('G'), hilt ('H').
export const KNIFE = ['......##', '.....###', '....###.', '...###..', 'GG###...', '.GG.....', 'HGG.....', 'H.......'];

// 8x8 skull with eye holes and teeth.
export const SKULL = ['..####..', '.######.', '##.##.##', '##.##.##', '########', '.######.', '..#.#.#.', '..#.#.#.'];

// 8x8 crown: three points over a band.
export const CROWN = ['........', '#..##..#', '#..##..#', '##.##.##', '########', '########', '########', '........'];

// 8x8 ghost: a dome with two eyes over a scalloped hem.
export const GHOST = ['..####..', '.######.', '########', '#.##.###', '#.##.###', '########', '########', '#.##.##.'];

// 8x8 sun with its rays, and a crescent moon.
export const SUN = ['...##...', '.#....#.', '..####..', '#.####.#', '#.####.#', '..####..', '.#....#.', '...##...'];
export const MOON = ['...###..', '..###...', '.###....', '.###....', '.###....', '.####..#', '..######', '...####.'];

// 8x8 two beamed quavers.
export const NOTES = ['..######', '..######', '..#....#', '..#....#', '..#....#', '###..###', '###..###', '.#....#.'];

// 8x8 music controls: back, pause, play and next.
export const BACK = ['.#....#.', '.#...##.', '.#..###.', '.#.####.', '.#.####.', '.#..###.', '.#...##.', '.#....#.'];
export const PAUSE = ['.##..##.', '.##..##.', '.##..##.', '.##..##.', '.##..##.', '.##..##.', '.##..##.', '.##..##.'];
export const PLAY = ['..#.....', '..##....', '..###...', '..####..', '..####..', '..###...', '..##....', '..#.....'];
export const NEXT = ['.#....#.', '.##...#.', '.###..#.', '.####.#.', '.####.#.', '.###..#.', '.##...#.', '.#....#.'];

// 8x8 speaker, sounding and muted.
export const SPEAKER = ['...#..#.', '..##...#', '####.#.#', '####.#.#', '####.#.#', '####.#.#', '..##...#', '...#..#.'];
export const SPEAKER_MUTED = [
  '...#....',
  '..##....',
  '####.#.#',
  '####..#.',
  '####.#.#',
  '####....',
  '..##....',
  '...#....',
];

export function showSpeaker(host: HTMLElement, speaking: boolean): void {
  const icon = host.lastElementChild;
  if (speaking && !icon) {
    const speaker = pixelSvg(SPEAKER, 'speaking');
    speaker.setAttribute('role', 'img');
    speaker.setAttribute('aria-label', 'Speaking');
    host.append(speaker);
  } else if (!speaking && icon?.classList.contains('speaking')) icon.remove();
}

// 8x8 robot head: antenna, visor eyes, a mouth grille.
export const ROBOT = ['...##...', '...##...', '.######.', '#.#..#.#', '#.#..#.#', '#.####.#', '.#.##.#.', '.######.'];

// 16x12 open book: covers and spine ('#'), lines of text on its pages ('o').
export const BOOK = [
  '.######..######.',
  '#......##......#',
  '#.oooo.##.oooo.#',
  '#......##......#',
  '#.oooo.##.oooo.#',
  '#......##......#',
  '#.ooo..##.oooo.#',
  '#......##......#',
  '#.oooo.##.ooo..#',
  '#......##......#',
  '#######..#######',
  '.......##.......',
];

// 16x12 camera: its body ('#') round a lens and a flash ('o').
export const CAMERA = [
  '....#####.......',
  '...#######......',
  '################',
  '#####.....##oo##',
  '####..ooo..#####',
  '###..ooooo..####',
  '###..ooooo..####',
  '###..ooooo..####',
  '####..ooo..#####',
  '#####.....######',
  '################',
  '################',
];

// 16x15 GitHub mark: a disc with the octocat cut out of it, ears up and tail curling left.
export const GITHUB = [
  '.....######.....',
  '...##########...',
  '..############..',
  '.###.######.###.',
  '.###..####..###.',
  '####........####',
  '###..........###',
  '###..........###',
  '###..........###',
  '####........####',
  '.#.###....#####.',
  '.##.##....#####.',
  '..##......####..',
  '...###....###...',
  '.....#....#.....',
];

// 8x8 cross: what closes a card.
export const CLOSE = ['##....##', '###..###', '.######.', '..####..', '..####..', '.######.', '###..###', '##....##'];

// What the item wheel shows of each thing on it: fire ('f'), ice ('i') and the sign's red ('r') in their own colours.
export const PISTOL = [
  '.##.........#...',
  '.##############.',
  '.##############.',
  '.#############..',
  '.######..#......',
  '..####.#.#......',
  '..####..#.......',
  '.####...........',
  '.####...........',
  '.####...........',
];
export const RIFLE = [
  '.........#######..........',
  '........#########.........',
  '.........#######..........',
  '..........#...#...........',
  '###....###################',
  '#################.........',
  '################..........',
  '####..##.#................',
  '###...##..................',
  '......##..................',
];
export const FLAMETHROWER = [
  '...............f....',
  '..............ff.f..',
  '.............fff.ff.',
  '############.ffffff.',
  '##############fffff.',
  '############.ffffff.',
  '.##..###.....fff.f..',
  '.##..###......ff....',
  '.....###............',
  '.....###............',
];
export const ICE_BLOWER = [
  '................i...',
  '.............i.iii..',
  '............iii.i...',
  '############.i....i.',
  '##############.i.iii',
  '############..iii.i.',
  '.##..###.....i.i....',
  '.##..###....iii..i..',
  '.....###.....i......',
  '.....###............',
];
export const JETPACK = [
  '..##.....##..',
  '.####...####.',
  '.####...####.',
  '.###########.',
  '.####...####.',
  '.####...####.',
  '.###########.',
  '.####...####.',
  '..##.....##..',
  '.ffff...ffff.',
  '..ff.....ff..',
  '..f.......f..',
];
export const PROHIBITED = [
  '....rrrrrr....',
  '...rrrrrrrr...',
  '..rrr....rrr..',
  '.rrrr.....rrr.',
  'rrrrrr.....rrr',
  'rr..rrr.....rr',
  'rr...rrr....rr',
  'rr....rrr...rr',
  'rr.....rrr..rr',
  'rrr.....rrrrrr',
  '.rrr.....rrrr.',
  '..rrr....rrr..',
  '...rrrrrrrr...',
  '....rrrrrr....',
];
