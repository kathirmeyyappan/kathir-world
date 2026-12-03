// The key legend along the bottom, a cell to each control, read off what the player is doing: each
// class has a board of its own (the record makes a new class say what its controls are), and a
// board may change with the body's state, as a walker's does on a ladder, where left and right go
// round it. Driving a kart, whatever the body, the controls drive it.
import {
  canPart,
  captive,
  classOf,
  controlName,
  moveControls,
  type Control,
  type PlayerClass,
  type PlayerState,
} from '@world/shared';

export interface LegendCell {
  keys: string[];
  does: string;
}

// A control's key, as the legend and the guide name it.
export function keyOf(control: Control): string {
  return controlName(control, 'keyboard') ?? control;
}

const cell = (controls: Control[], does: string): LegendCell => ({ keys: controls.map(keyOf), does });

// What every board ends with.
const COMMON: LegendCell[] = [
  { keys: [], does: 'Click select' },
  cell(['perspective'], 'toggle perspective'),
  cell(['bare'], 'toggle HUD'),
  cell(['fullscreen'], 'fullscreen'),
  cell(['mouse'], 'mouse'),
];

// A look's own moves come after the jump; on a ladder, only those that work there; eaten
// (sim/eating.ts), the keys only break the egg.
const BOARDS: Record<PlayerClass, (p: PlayerState) => LegendCell[]> = {
  walker: (p) => {
    const moves = moveControls(p.avatar)
      .filter((move) => !p.climb || move.climbing)
      .map(({ control, does }) => cell([control], does));
    if (captive(p)) return [cell(['move'], 'break out')];
    return p.climb
      ? [
          cell(['forward', 'back'], 'climb'),
          cell(['swap-left', 'swap-right'], 'swap side'),
          cell(['jump'], 'let go'),
          ...moves,
        ]
      : [cell(['move'], 'move'), cell(['run'], 'run'), cell(['jump'], 'jump'), ...moves];
  },
  'asian-dragon': () => [cell(['forward'], 'fly forward'), cell(['roar-1', 'roar-2', 'roar-3'], 'roar')],
};

// A driver's controls, whatever the body, and the one out of the kart, for a driver who may get out.
export const DRIVING: LegendCell[] = [
  cell(['forward'], 'gas'),
  cell(['back'], 'brake'),
  cell(['left', 'right'], 'steer'),
  cell(['drift'], 'drift / hop / trick'),
];
export const GET_OUT = cell(['exit'], 'get out');

// How each of a pair ends the ride (the shared package's sim/mounts.ts).
const GET_OFF = cell(['exit'], 'get off');
const SHAKE_OFF = cell(['exit'], 'shake off');

// `kept`: the room's game keeps a driver in their kart (the shared package's `Rules.seated`).
// `steed`: the body they ride, whose controls are theirs for as long as they do; ridden, there's
// only the one that throws their rider off, once it would.
export function legendOf(p: PlayerState, kept: boolean, steed: PlayerState | null): LegendCell[] {
  const driving = kept ? DRIVING : [...DRIVING, GET_OUT];
  const own = () =>
    steed
      ? [...BOARDS[classOf(steed.avatar).id](steed), GET_OFF]
      : p.mounted?.as === 'steed'
        ? canPart(p)
          ? [SHAKE_OFF]
          : []
        : BOARDS[classOf(p.avatar).id](p);
  return [...(p.riding ? driving : own()), ...COMMON];
}
