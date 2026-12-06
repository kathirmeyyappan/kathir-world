// What every mode's settings have for its music: a game's soundtrack, or a room's theme where the
// mode has none (the shared package's modes/soundtracks.ts).
import { SOUNDTRACK_IDS, type GameModeId } from '@world/shared';
import type { Choice } from '../app/Picker';
import { MUSIC } from '../audio/music';
import type { Select } from '../ui/menu/rows';
import { NOTES } from '../ui/pixelIcons';
import { settable } from './bots';
import type { ModeHooks } from './index';

// A game's soundtrack: how loud it plays (dB, as scripts/sound-levels.py measures it: about as loud
// as a building's theme) and what its random pick is called. Null: the mode has none, and the room
// master picks the room's theme instead.
export const MODE_MUSIC: Record<GameModeId, { plays: number; random: string } | null> = {
  freeplay: null,
  racing: { plays: -40.6, random: 'Random track per race' },
  shootout: { plays: -42.6, random: 'Random' },
};

const TRACKS: Choice[] = SOUNDTRACK_IDS.map((id) => ({
  value: id,
  label: MUSIC[id].credit.title,
  note: MUSIC[id].credit.from,
}));
const NONE: Choice = { value: 'none', label: 'None', note: '' };

export function musicRow(hooks: ModeHooks, mode: GameModeId): Select {
  const soundtrack = MODE_MUSIC[mode];
  const can = () => settable(hooks);
  if (!soundtrack)
    return {
      kind: 'select',
      label: 'MUSIC',
      icon: NOTES,
      choices: [NONE, ...TRACKS],
      value: () => hooks.game().theme ?? 'none',
      pick: (value) => hooks.set({ theme: value === 'none' ? null : value }),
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
