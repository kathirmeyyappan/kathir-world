// What every mode's settings have for its music: a game's soundtrack, or a room's theme where the
// mode has none (the shared package's modes/soundtracks.ts).
import { MUSIC, MUSIC_IDS, type GameModeId } from '@world/shared';
import type { Choice } from '../app/Picker';
import type { Select } from '../ui/menu/rows';
import { NOTES } from '../ui/pixelIcons';
import { settable } from './bots';
import type { ModeHooks } from './index';

// A game's soundtrack: how loud it plays (dB, as scripts/sound-levels.py measures it: about as loud
// as a building's theme, a race's over its engines) and what its random pick is called. Null: the mode has none, and the room
// master picks the room's theme instead.
export const MODE_MUSIC: Record<GameModeId, { plays: number; random: string } | null> = {
  freeplay: null,
  racing: { plays: -30, random: 'Random track per race' },
  shootout: { plays: -42.6, random: 'Random' },
};

export const TRACKS: Choice[] = MUSIC_IDS.map((id) => ({ value: id, label: MUSIC[id].title, note: MUSIC[id].from }));
const NONE: Choice = { value: 'none', label: 'None', note: '' };
const SHUFFLE: Choice = { value: 'shuffle', label: 'Recommended lobby shuffle', note: '' };

export function musicRow(hooks: ModeHooks, mode: GameModeId): Select {
  const soundtrack = MODE_MUSIC[mode];
  const can = () => settable(hooks);
  if (!soundtrack)
    return {
      kind: 'select',
      label: 'MUSIC',
      icon: NOTES,
      choices: [SHUFFLE, NONE, ...TRACKS],
      value: () => hooks.game().theme.pick,
      pick: (value) => hooks.set({ theme: value }),
      can,
    };
  return {
    kind: 'select',
    label: 'SOUNDTRACK',
    icon: NOTES,
    choices: [{ value: 'random', label: soundtrack.random, note: '' }, NONE, ...TRACKS],
    value: () => hooks.game().soundtrack?.pick ?? 'random',
    pick: (value) => hooks.set({ soundtrack: value }),
    can,
  };
}
