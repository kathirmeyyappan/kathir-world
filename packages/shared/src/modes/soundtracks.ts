// The music a room plays (docs/game-modes.md): a game's soundtrack, over all other music while it's
// played, and a room's theme, heard among the world's others (a building's, a dragon's). Any track
// can be set wherever a choice is offered; what each is `fit` for is what's dealt when it's left to
// chance. Its recording and its credit are the client's (audio/music.ts).
import type { GameModeId } from './index';

export const SOUNDTRACK_IDS = ['rake-hornpipe', 'twelfth-street-rag', 'battle-with-colgera'] as const;
export type SoundtrackId = (typeof SOUNDTRACK_IDS)[number];

// Where a track is dealt from when it's left to chance: a game's lobby, or a game in a mode.
export type Stage = 'lobby' | GameModeId;

export const SOUNDTRACKS: Record<SoundtrackId, { fit: readonly Stage[] }> = {
  'rake-hornpipe': { fit: ['lobby'] },
  'twelfth-street-rag': { fit: ['lobby', 'racing', 'shootout'] },
  'battle-with-colgera': { fit: ['racing'] },
};

// What its room master sets a game's soundtrack to: dealt from its mode's, nothing, or one by name.
export type SoundtrackPick = 'random' | 'none' | SoundtrackId;

// A game's soundtrack: as set, and the one it's played to, dealt as it begins (and in a game of
// rounds, as each does); null in its lobby, or set to none.
export interface Soundtrack {
  pick: SoundtrackPick;
  on: SoundtrackId | null;
}

// A change its room master makes: a game's soundtrack, or a freeplay room's theme.
export type MusicChange = { soundtrack: SoundtrackPick } | { theme: SoundtrackId | null };

export function isSoundtrackId(v: unknown): v is SoundtrackId {
  return (SOUNDTRACK_IDS as readonly unknown[]).includes(v);
}

export function isMusicChange(v: unknown): v is MusicChange {
  if (typeof v !== 'object' || v === null) return false;
  if ('soundtrack' in v) return v.soundtrack === 'random' || v.soundtrack === 'none' || isSoundtrackId(v.soundtrack);
  return 'theme' in v && (v.theme === null || isSoundtrackId(v.theme));
}

// The track `pick` comes to next, by `random` (0 up to 1): left to chance, one fit for `stage`
// other than the `last`, where there's another.
export function deal(
  pick: SoundtrackPick,
  stage: Stage,
  last: SoundtrackId | null,
  random: () => number,
): SoundtrackId | null {
  if (pick !== 'random') return pick === 'none' ? null : pick;
  const fits = SOUNDTRACK_IDS.filter((id) => SOUNDTRACKS[id].fit.includes(stage));
  const fresh = fits.length > 1 ? fits.filter((id) => id !== last) : fits;
  return fresh.length > 0 ? fresh[Math.floor(random() * fresh.length)] : null;
}
