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

// What a room's theme is set to: the shuffle through the lobby's pieces, nothing, or one by name.
export type ThemePick = 'shuffle' | 'none' | MusicId;

// A room's theme: as set, the piece it's on, and whether its master has paused it.
export interface Theme {
  pick: ThemePick;
  on: MusicId | null;
  paused: boolean;
}

// What a freeplay room's master can do to its theme as it plays: back and next only on the shuffle.
export const THEME_CONTROLS = ['back', 'pause', 'play', 'next'] as const;
export type ThemeControl = (typeof THEME_CONTROLS)[number];

// Seconds the shuffle stays on each piece.
export const SHUFFLE_SECONDS = 150;

// A change its room master makes: a game's soundtrack, or a freeplay room's theme.
export type MusicChange = { soundtrack: SoundtrackPick } | { theme: ThemePick } | { control: ThemeControl };

export function isMusicChange(v: unknown): v is MusicChange {
  if (typeof v !== 'object' || v === null) return false;
  if ('soundtrack' in v) return v.soundtrack === 'random' || v.soundtrack === 'none' || isMusicId(v.soundtrack);
  if ('control' in v) return THEME_CONTROLS.some((c) => c === v.control);
  return 'theme' in v && (v.theme === 'shuffle' || v.theme === 'none' || isMusicId(v.theme));
}

// The lobby's pieces in an order dealt by `random`.
export function shuffled(random: () => number): MusicId[] {
  const order = MUSIC_IDS.filter((id) => MUSIC[id].fit.includes('lobby'));
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

// The track `pick` comes to next, by `random` (0 up to 1): left to chance, one fit for `stage`
// that isn't among the latest half as many as there are of those `heard` (oldest first).
export function deal(
  pick: SoundtrackPick,
  stage: Stage,
  heard: readonly MusicId[],
  random: () => number,
): MusicId | null {
  if (pick !== 'random') return pick === 'none' ? null : pick;
  const fits = MUSIC_IDS.filter((id) => MUSIC[id].fit.includes(stage));
  const recent = heard.slice(heard.length - Math.floor(fits.length / 2));
  const fresh = fits.filter((id) => !recent.includes(id));
  return fresh.length > 0 ? fresh[Math.floor(random() * fresh.length)] : null;
}
