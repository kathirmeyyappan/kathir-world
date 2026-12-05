// Bots a player can call from chat. Each runs on one of the bots app's Modal workers (see
// modal-bots/) and joins the caller's room as a flagged player for a while. The registry key is
// what the worker takes; the player name is what everyone sees. A row here needs a bot module
// under modal-bots/bots/, registered with its worker; a module without a row is only started by
// hand with `modal run`.
import { BOT_LEVELS } from '../modes/bots';
import { lookName, lookNamed, type AvatarId } from './avatars';
import type { Vec3 } from './types';

export type BotId = 'fighter' | 'sniper' | 'circle' | 'stalker' | 'dumb';

// The bots app's workers, each with its own arguments. A dumb bot takes only how long to stay; a
// combat bot takes the names it hunts as well.
export type BotWorker = 'dumb' | 'combat';

export interface BotSpec {
  id: BotId;
  playerName: string; // in-game name, `<id>-bot`
  worker: BotWorker;
  blurb: string; // one plain line for the commands menu
  look?: AvatarId; // the look it always wears, which then takes no skin
  ahead?: boolean; // a called one lands in front of its caller (CALLED_AHEAD), else anywhere near them
  levels?: boolean; // it plays at a level (BOT_LEVELS), as a game's bots do
}

export const BOT_DEFAULT_SECONDS = 300; // a called bot's stay when the caller doesn't say
export const BOT_MAX_SECONDS = 3500; // the Modal workers' own cap (MAX_BOT_SECONDS)

export const BOTS: Record<BotId, BotSpec> = {
  fighter: {
    id: 'fighter',
    playerName: 'fighter-bot',
    worker: 'combat',
    blurb: 'combat-oriented bot that will hunt you down.',
    levels: true,
  },
  sniper: {
    id: 'sniper',
    playerName: 'sniper-bot',
    worker: 'combat',
    blurb: 'snipes targets from afar.',
  },
  circle: {
    id: 'circle',
    playerName: 'circle-bot',
    worker: 'dumb',
    blurb: 'goes in circles around the nearest target.',
    ahead: true,
  },
  stalker: {
    id: 'stalker',
    playerName: 'stalker-bot',
    worker: 'dumb',
    blurb: 'stands still and turns to watch the nearest person.',
    ahead: true,
    look: 'sahur',
  },
  dumb: {
    id: 'dumb',
    playerName: 'dumb-bot',
    worker: 'dumb',
    blurb: 'bot that does nothing. spawns in front of you.',
    ahead: true,
  },
};

// The flags a bot command takes, in any order, each at most once. commands.ts parses them and the
// usage lines and the commands menu's bot rows are written from here, so a new flag is a row here and its case in
// the parser. Each has a short form where one's free, a long form, and the bots it's for.
export type BotFlag = 'time' | 'name' | 'skin' | 'level' | 'target' | 'respawn';

export interface BotFlagSpec {
  short: string | null; // '-t'; null when only the long form exists
  long: string; // '--time'
  value: string | null; // what follows it, for usage lines; null for a switch
  takes: (bot: BotSpec) => boolean;
}

export const BOT_FLAGS: Record<BotFlag, BotFlagSpec> = {
  time: { short: '-t', long: '--time', value: 'seconds', takes: () => true },
  name: { short: '-n', long: '--name', value: 'name', takes: () => true },
  skin: { short: '-s', long: '--skin', value: 'skin', takes: (bot) => bot.look === undefined },
  level: {
    short: '-l',
    long: '--level',
    value: `${BOT_LEVELS.least}-${BOT_LEVELS.most}`,
    takes: (bot) => bot.levels === true,
  },
  target: { short: null, long: '--target', value: 'name substrings', takes: (bot) => bot.worker === 'combat' },
  respawn: { short: null, long: '--respawn', value: null, takes: () => true },
};

export const BOT_FLAG_IDS = Object.keys(BOT_FLAGS) as BotFlag[];

export function botFlagFor(word: string): BotFlag | null {
  return BOT_FLAG_IDS.find((f) => BOT_FLAGS[f].short === word || BOT_FLAGS[f].long === word) ?? null;
}

export const BOT_IDS = Object.keys(BOTS) as BotId[];

export function botFlags(bot: BotId): BotFlag[] {
  return BOT_FLAG_IDS.filter((f) => BOT_FLAGS[f].takes(BOTS[bot]));
}

// "-t [seconds] -n [name] -s [skin] --respawn": a bot's flags, short forms where they have them.
export function botArguments(bot: BotId): string {
  return botFlags(bot)
    .map((f) => botFlagUsage(BOT_FLAGS[f].short ?? BOT_FLAGS[f].long, f))
    .join(' ');
}

// "-t [seconds]", or "--respawn" for a switch.
export function botFlagUsage(form: string, flag: BotFlag): string {
  const { value } = BOT_FLAGS[flag];
  return value === null ? form : `${form} [${value}]`;
}

export function isBotId(v: unknown): v is BotId {
  return typeof v === 'string' && Object.hasOwn(BOTS, v);
}

// "/circle-bot" and "/circle" both mean the circle bot.
export function botIdFor(word: string): BotId | null {
  const id = word.endsWith('-bot') ? word.slice(0, -4) : word;
  return isBotId(id) ? id : null;
}

// Where a bot stands when it joins and how it looks, all optional. The bot sends these when it
// joins and the room honours `spawn` for bots only: a feet position, clamped into the world and
// dropped onto whatever surface is under it. A bot's `avatar` is fixed for its whole run.
export interface BotPlacement {
  spawn?: Vec3;
  avatar?: AvatarId;
  // A colour's name: one of NAMED_COLORS' for the standard body, else one of them at random, or
  // one of those the avatar comes in, else its own.
  color?: string;
}

// A placement from a bot's join URL: `x`, `y` (feet) and `z` together, and `avatar`, a look's
// name (`lookName`: "yoshi", or "red-yoshi" with its colour). Anything missing or malformed is
// left out, so the bot spawns at random or in its own look.
export function placementFromQuery(get: (key: string) => string | null): BotPlacement {
  const placement: BotPlacement = {};
  const [x, y, z] = ['x', 'y', 'z'].map((k) => Number(get(k) ?? NaN));
  if ([x, y, z].every(Number.isFinite)) placement.spawn = { x, y, z };
  const look = lookNamed(get('avatar') ?? '');
  if (look) placement.avatar = look.avatar;
  if (look?.colour) placement.color = look.colour;
  return placement;
}

// What the room asks the host to start, on the bot's worker. `bot` is the worker's name for it
// (modal-bots/bots/__init__.py): one a player calls (a BotId), or one a game seats itself
// (modes/); `room` is the public room code the bot joins through the lobby, so it lands in the
// caller's session; `caller` is who asked ('room' for its starting bots and a game's own); `name`,
// when given, is what the bot plays as instead of its playerName. A combat bot's `targets` are
// parts of names, any case, that it goes after; none means every person (bots only when named),
// and never the bot itself.
interface BotCall extends BotPlacement {
  bot: string;
  room: string;
  seconds: number;
  caller: string;
  name?: string;
}

// A call as the bot is sent it: its look as the one name its join carries (`lookName`).
type Sent = Omit<BotCall, 'avatar' | 'color'> & { avatar?: string };

// What a combat bot is told besides where and how it joins: the names it goes after, and the level
// it plays at for one that `levels`.
export interface Orders {
  targets?: readonly string[];
  level?: number;
}

export type BotRequest = (Sent & { worker: 'dumb' }) | (Sent & { worker: 'combat'; targets: string[]; level?: number });

// The request for a bot a player calls: one with a look of its own wears it whatever it was
// dressed in.
export function botRequest(call: BotCall & { bot: BotId }, orders: Orders = {}): BotRequest {
  const { worker, look } = BOTS[call.bot];
  return workerRequest(look === undefined ? call : { ...call, avatar: look, color: undefined }, worker, orders);
}

export function workerRequest(call: BotCall, worker: BotWorker, { targets = [], level }: Orders = {}): BotRequest {
  const { avatar, color, ...rest } = call;
  const sent: Sent = avatar === undefined ? rest : { ...rest, avatar: lookName(avatar, color) };
  if (worker === 'dumb') return { ...sent, worker: 'dumb' };
  return { ...sent, worker: 'combat', targets: [...targets], ...(level !== undefined && { level }) };
}
