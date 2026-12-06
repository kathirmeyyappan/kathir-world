// Every piece of music the game has (music.json, written by packages/client/scripts/music.py): its
// credit, and what it's `fit` for, the places it's dealt to when a room leaves its music to chance
// (modes/soundtracks.ts). Its recording is the client's (audio/music.ts), streamed from the music volume.
import type { GameModeId } from '../modes';
import catalogue from './music.json';

export type MusicId = keyof typeof catalogue;

// Where a piece is dealt to: a game's lobby, or a game in a mode.
export type Stage = 'lobby' | GameModeId;

export interface Credit {
  title: string;
  from: string; // what it's from, as its credit reads: "**title** from …"
}

export interface MusicSpec extends Credit {
  fit: readonly Stage[];
}

export const MUSIC: Record<MusicId, MusicSpec> = catalogue as Record<MusicId, MusicSpec>;
// By title, as every list of them shows them
export const MUSIC_IDS = (Object.keys(catalogue) as MusicId[]).sort((a, b) =>
  MUSIC[a].title.localeCompare(MUSIC[b].title),
);

export function isMusicId(v: unknown): v is MusicId {
  return typeof v === 'string' && v in catalogue;
}
