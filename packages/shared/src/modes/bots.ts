// The bots a game brings of its own (docs/game-modes.md): set in its settings, each at a level and
// in a look the room draws for it as it's added, asked of the host as the game starts, playing in
// it as anyone does, and gone with it. Every game keeps and changes its bots the one way
// (game.ts), so every game's settings do too.
import { AVATARS, AVATAR_IDS, type Worn } from '../sim/avatars';
import type { BotWorker } from '../sim/bots';
import { NAMED_COLORS } from '../sim/constants';

// A bot's level: the least skilled there is and the most, the one a game's first is added at, and
// the range one called from chat with no level is drawn from.
export const BOT_LEVELS = { least: 1, most: 5, first: 3, called: { least: 3, most: 5 } };
// How many bots a game can be set to bring: with the lobby's own still lying dead as they come, inside the
// bots a room seats (MAX_BOTS).
export const MOST_BOTS = 16;
// The bots a new game's room brings before its master changes anything: one at each level, so with
// its master there are six, a shootout's two teams are even and a race has a field of every skill.
export const DEFAULT_BOTS = BOT_LEVELS.most - BOT_LEVELS.least + 1;
// The looks a game's bots play in, one drawn for each as it's added: every look on foot a person
// can take but the standard body, which is nobody's; or, where its master sets the game's bots to
// standard skins, the standard body in each of the named colours.
export const BOT_LOOKS: readonly Worn[] = AVATAR_IDS.filter(
  (id) => id !== 'standard' && AVATARS[id].class === 'walker' && AVATARS[id].command !== null && !AVATARS[id].hidden,
).map((avatar) => ({ avatar, colour: null }));
export const STANDARD_BOT_LOOKS: readonly Worn[] = Object.keys(NAMED_COLORS).map((colour) => ({
  avatar: 'standard',
  colour,
}));

export function botLooks(standard: boolean): readonly Worn[] {
  return standard ? STANDARD_BOT_LOOKS : BOT_LOOKS;
}

// Seconds past its countdown that a game's start waits for the bots it asked for, before it begins
// without the ones that haven't come, which are taken in as they do.
export const BOT_WAIT = 10;

// What a game's bots are called, the first of them bot 1.
export function botName(index: number): string {
  return `bot ${index + 1}`;
}

// The bot that plays a mode's game: the bots app's name for it (modal-bots/bots/), and the worker
// it runs on.
export interface Plays {
  bot: string;
  worker: BotWorker;
}

// One of the bots a game brings, as set.
export interface GameBot {
  key: string; // what it's known by wherever its mode lists it among its players, come or not
  level: number;
  look: Worn; // the look it plays in, which the room draws for it as it's added and again as asked
  id: string | null; // the player it came as, while it's in the room
}

// A change its room master makes to a game's bots: one more, one fewer, one of them, by its place
// among them, to a level or to another look, or all of them to standard skins or to any.
export type BotsChange =
  | { bots: 'more' | 'fewer' }
  | { bot: number; level: number }
  | { bot: number; look: 'another' }
  | { standard: boolean };

export function isBotsChange(v: unknown): v is BotsChange {
  if (typeof v !== 'object' || v === null) return false;
  if ('bots' in v) return v.bots === 'more' || v.bots === 'fewer';
  if ('standard' in v) return typeof v.standard === 'boolean';
  if (!('bot' in v) || !Number.isInteger(v.bot)) return false;
  if ('look' in v) return v.look === 'another';
  if (!('level' in v) || !Number.isInteger(v.level)) return false;
  return Number(v.level) >= BOT_LEVELS.least && Number(v.level) <= BOT_LEVELS.most;
}
