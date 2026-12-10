// Every piece of music the game has (music.json, written by packages/client/scripts/music.py): its
// credit, and what it's `fit` for, the places it's dealt to when a room leaves its music to chance
// (modes/soundtracks.ts). Its recording is the client's (audio/music.ts), streamed from the music volume.
import type { GameModeId } from '../modes';
import catalogue from './music.json';

export type MusicId = keyof typeof catalogue;

// Where a piece is dealt to: a game's lobby, or a game in a mode.
export type Stage = 'lobby' | GameModeId;

// What it's from (a game, a show) and who it's by (a singer or a band, for a song that isn't a score),
// either or both
export type Credit = { title: string } & ({ from: string; by?: string } | { from?: string; by: string });

// As its credit reads after its title: "from …, by …"
export function creditLine({ from, by }: Credit): string {
  return [from && `from ${from}`, by && `by ${by}`].filter(Boolean).join(', ');
}

export type MusicSpec = Credit & { fit: readonly Stage[] };

export const MUSIC: Record<MusicId, MusicSpec> = catalogue as Record<MusicId, MusicSpec>;
// By title, as every list of them shows them
export const MUSIC_IDS = (Object.keys(catalogue) as MusicId[]).sort((a, b) =>
  MUSIC[a].title.localeCompare(MUSIC[b].title),
);

export function isMusicId(v: unknown): v is MusicId {
  return typeof v === 'string' && v in catalogue;
}
