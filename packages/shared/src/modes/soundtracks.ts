// The music a room plays (docs/game-modes.md): a game's soundtrack, over all other music while it's
// played, and a room's theme, heard among the world's others (a building's, a dragon's). Any track
// can be set wherever a choice is offered; what each is fit for (content/music.ts) is what's dealt
// when it's left to chance.
import { isMusicId, MUSIC_IDS, MUSIC, type Stage, type MusicId } from '../content/music';

// What its room master sets a game's soundtrack to: dealt from its mode's, nothing, or one by name.
export type SoundtrackPick = 'random' | 'none' | MusicId;

// A game's soundtrack: as set, and the one it's played to, dealt as it begins (and in a game of
// rounds, as each does); null in its lobby, or set to none.
export interface Soundtrack {
  pick: SoundtrackPick;
  on: MusicId | null;
}

// A change its room master makes: a game's soundtrack, or a freeplay room's theme.
export type MusicChange = { soundtrack: SoundtrackPick } | { theme: MusicId | null };

export function isMusicChange(v: unknown): v is MusicChange {
  if (typeof v !== 'object' || v === null) return false;
  if ('soundtrack' in v) return v.soundtrack === 'random' || v.soundtrack === 'none' || isMusicId(v.soundtrack);
  return 'theme' in v && (v.theme === null || isMusicId(v.theme));
}

// The track `pick` comes to next, by `random` (0 up to 1): left to chance, one fit for `stage`
// other than the `last`, where there's another.
export function deal(pick: SoundtrackPick, stage: Stage, last: MusicId | null, random: () => number): MusicId | null {
  if (pick !== 'random') return pick === 'none' ? null : pick;
  const fits = MUSIC_IDS.filter((id) => MUSIC[id].fit.includes(stage));
  const fresh = fits.length > 1 ? fits.filter((id) => id !== last) : fits;
  return fresh.length > 0 ? fresh[Math.floor(random() * fresh.length)] : null;
}
