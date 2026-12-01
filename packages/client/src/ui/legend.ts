// The key legend along the bottom, a cell to each control, read off what the player is doing: each
// class has a board of its own (the record makes a new class say what its controls are), and a
// board may change with the body's state, as a walker's does on a ladder, where left and right go
// round it. Driving a kart, whatever the body, the controls drive it. Each is named on the player's
// device, and one the device has no key or button for is left off.
import {
  CONTROLS,
  classOf,
  controlName,
  moveControls,
  type Control,
  type PlayerClass,
  type PlayerState,
} from '@world/shared';
import { device } from '../input/controls';

export interface LegendCell {
  keys: string[];
  does: string;
}

// Controls and what they do, as the legend and the guide list them.
export type Entry = [Control[], string];

const COMMON: Entry[] = [
  [['select'], 'select'],
  [['perspective'], 'toggle perspective'],
  [['bare'], 'toggle HUD'],
  [['fullscreen'], 'fullscreen'],
  [['mouse'], 'mouse'],
];

// A look's own moves come after the jump; on a ladder, only those that work there.
const BOARDS: Record<PlayerClass, (p: PlayerState) => Entry[]> = {
  walker: (p) => {
    const moves = moveControls(p.avatar)
      .filter((move) => !p.climb || move.climbing)
      .map(({ control, does }): Entry => [[control], does]);
    return p.climb
      ? [[['forward', 'back'], 'climb'], [['swap-left', 'swap-right'], 'swap side'], [['jump'], 'let go'], ...moves]
      : [[['move'], 'move'], [['run'], 'run'], [['jump'], 'jump'], ...moves];
  },
  'asian-dragon': () => [
    [['forward'], 'fly forward'],
    [['roar-1', 'roar-2', 'roar-3'], 'roar'],
  ],
};

export const DRIVING: Entry[] = [
  [['gas'], 'gas'],
  [['brake'], 'brake'],
  [['left', 'right'], 'steer'],
  [['drift'], 'drift / hop / trick'],
];
export const GET_OUT: Entry = [['exit'], 'get out'];

// `kept`: the room's game keeps a driver in their kart (the shared package's `Rules.seated`).
export function legendOf(p: PlayerState, kept: boolean): LegendCell[] {
  const board = p.riding ? [...DRIVING, ...(kept ? [] : [GET_OUT])] : BOARDS[classOf(p.avatar).id](p);
  return [...board, ...COMMON].flatMap(([controls, does]) => cellOf(controls, does));
}

// Each control's key cap, but the mouse's, which is said in words ("Click select"), and a name
// two of them share (the stick that steers) once; none where nothing names them.
function cellOf(controls: Control[], does: string): LegendCell[] {
  const keys: string[] = [];
  const words: string[] = [];
  for (const control of controls) {
    const name = controlName(control, device());
    if (name === null || keys.includes(name)) continue;
    if (device() === 'keyboard' && CONTROLS[control].keys.length === 0) words.push(capitalized(name));
    else keys.push(name);
  }
  return keys.length + words.length > 0 ? [{ keys, does: [...words, does].join(' ') }] : [];
}

function capitalized(word: string): string {
  return word[0].toUpperCase() + word.slice(1);
}
