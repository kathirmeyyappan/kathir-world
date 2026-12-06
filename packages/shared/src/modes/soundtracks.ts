// The music a game is played to (docs/game-modes.md). Any of them can be set for a game in any
// mode; `modes` are the ones whose games pick it when it's left to chance. Its recording and its
// credit are the client's (audio/music.ts).
import type { GameModeId } from './index';

export const SOUNDTRACK_IDS = ['twelfth-street-rag', 'battle-with-colgera'] as const;
export type SoundtrackId = (typeof SOUNDTRACK_IDS)[number];

export const SOUNDTRACK_MODES: Record<SoundtrackId, readonly GameModeId[]> = {
  'twelfth-street-rag': ['racing', 'shootout'],
  'battle-with-colgera': ['racing'],
};

// What its room master sets a game's soundtrack to: picked by chance from its mode's, nothing, or
// one by name.
export type SoundtrackPick = 'random' | 'none' | SoundtrackId;

// A game's soundtrack: as set, and the one it's being played to, dealt as it begins (and in a
// game of rounds, as each does); null in its lobby, or set to none.
export interface Soundtrack {
  pick: SoundtrackPick;
  on: SoundtrackId | null;
}

export interface SoundtrackChange {
  soundtrack: SoundtrackPick;
}

export function isSoundtrackPick(v: unknown): v is SoundtrackPick {
  return v === 'random' || v === 'none' || (SOUNDTRACK_IDS as readonly unknown[]).includes(v);
}

export function isSoundtrackChange(v: unknown): v is SoundtrackChange {
  return typeof v === 'object' && v !== null && 'soundtrack' in v && isSoundtrackPick(v.soundtrack);
}

// The soundtrack a game in `mode` set to `pick` is played to next, by `random` (0 up to 1): left
// to chance, one of its mode's other than the `last`, where there's another.
export function dealSoundtrack(
  pick: SoundtrackPick,
  mode: GameModeId,
  last: SoundtrackId | null,
  random: () => number,
): SoundtrackId | null {
  if (pick !== 'random') return pick === 'none' ? null : pick;
  const fits = SOUNDTRACK_IDS.filter((id) => SOUNDTRACK_MODES[id].includes(mode));
  const fresh = fits.length > 1 ? fits.filter((id) => id !== last) : fits;
  return fresh.length > 0 ? fresh[Math.floor(random() * fresh.length)] : null;
}
