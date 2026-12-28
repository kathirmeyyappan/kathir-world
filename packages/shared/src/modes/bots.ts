// The bots a game brings of its own (docs/game-modes.md): set in its settings, each at a level and
// in a look the room draws for it as it's added, asked of the host as the game starts, playing in
// it as anyone does, and gone with it. Every game keeps and changes its bots the one way
// (game.ts), so every game's settings do too.
import { AVATARS, AVATAR_IDS, type AvatarId, type Worn } from '../sim/avatars';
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
// What a game's bots are drawn from, as its master sets it: every skin, the standard body alone,
// or every skin but the standard body. Every skin to start with.
export const BOT_SKINS = ['all', 'standard', 'custom'] as const;
export type BotSkins = (typeof BOT_SKINS)[number];

export function isBotSkins(v: unknown): v is BotSkins {
  return BOT_SKINS.some((skins) => skins === v);
}

// A look a game's bot can be drawn in, and how likely it is beside the others.
export interface BotLook {
  look: Worn;
  weight: number;
}

// How likely a look is to be drawn, beside a plain look at 1 (a bot's chance of one is its weight
// over the sum of all of them): a look that comes in colours (Yoshi's nine) each of them at a half,
// and the standard body each of the named colours at a third, so every colour is met without
// either crowding the rest out; and the looks met rarely, each at its own.
export const BOT_WEIGHTS: { colour: number; standard: number; rare: Partial<Record<AvatarId, number>> } = {
  colour: 1 / 2,
  standard: 1 / 3,
  rare: { plankton: 1 / 10, gary: 1 / 8 },
};

// Every look a game's bot can be drawn in: each look on foot a person can take, in each colour it
// comes in, and the standard body in each named colour.
export const BOT_LOOKS: readonly BotLook[] = [
  ...AVATAR_IDS.filter(
    (id) => id !== 'standard' && AVATARS[id].class === 'walker' && AVATARS[id].command !== null && !AVATARS[id].hidden,
  ).flatMap((avatar) => {
    const colours = Object.keys(AVATARS[avatar].colours ?? {});
    if (colours.length === 0) return [{ look: { avatar, colour: null }, weight: BOT_WEIGHTS.rare[avatar] ?? 1 }];
    // Its own colour is the look by its own command, so asked for with none.
    return colours.map((colour, i) => ({
      look: { avatar, colour: i === 0 ? null : colour },
      weight: BOT_WEIGHTS.colour,
    }));
  }),
  ...Object.keys(NAMED_COLORS).map((colour) => ({
    look: { avatar: 'standard' as const, colour },
    weight: BOT_WEIGHTS.standard,
  })),
];

// The looks a game's bots are drawn from, with `skins` as set and none of the looks its mode keeps
// them out of.
export function botLooks(skins: BotSkins, unfit: readonly AvatarId[]): BotLook[] {
  return BOT_LOOKS.filter(
    ({ look }) =>
      !unfit.includes(look.avatar) && (skins === 'all' || (skins === 'standard') === (look.avatar === 'standard')),
  );
}

// The most seconds a game's start waits for the bots it asked for, before it's counted down without
// the ones that haven't come, which are taken in as they do. Long enough for a host with every
// container cold.
export const BOT_WAIT = 15;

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
// among them, to a level or to another look, or the skins all of them are drawn from.
export type BotsChange =
  { bots: 'more' | 'fewer' } | { bot: number; level: number } | { bot: number; look: 'another' } | { skins: BotSkins };

export function isBotsChange(v: unknown): v is BotsChange {
  if (typeof v !== 'object' || v === null) return false;
  if ('bots' in v) return v.bots === 'more' || v.bots === 'fewer';
  if ('skins' in v) return isBotSkins(v.skins);
  if (!('bot' in v) || !Number.isInteger(v.bot)) return false;
  if ('look' in v) return v.look === 'another';
  if (!('level' in v) || !Number.isInteger(v.level)) return false;
  return Number(v.level) >= BOT_LEVELS.least && Number(v.level) <= BOT_LEVELS.most;
}
