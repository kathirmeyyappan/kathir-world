// Chat commands: a message starting with "/" is parsed here and handled by the Room instead of
// being broadcast. Anyone seated can run them, bots included. Add a command by extending the
// union and the switch in Room.
import { BOT_LEVELS } from './modes/bots';
import { lookCalled, lookForCommand, type AvatarId } from './sim/avatars';
import { YOSHI_COLOUR_COUNT, YOSHI_PARTY_SIZE } from './sim/yoshiParty';
import {
  BOT_DEFAULT_SECONDS,
  BOT_MAX_SECONDS,
  botFlagFor,
  botFlags,
  botIdFor,
  type BotFlag,
  type BotId,
} from './sim/bots';
import { isGearId, type GearId } from './sim/gear';
import { NAMED_COLORS } from './sim/constants';
import { ITEMS, isItemId, type ItemId } from './sim/items';
import type { Vec3 } from './sim/types';
import { KARTS, KART_IDS, type KartId } from './sim/vehicles/karts';

export type Command =
  | { name: 'speedy' }
  | { name: 'equip'; item: ItemId }
  | { name: 'wear'; gear: GearId }
  | { name: 'unequip' }
  | { name: 'avatar'; avatar: AvatarId; color: string | null } // the colour of it asked for, where it comes in colours
  | { name: 'color'; color: string } // one of NAMED_COLORS' names
  | { name: 'bot'; bot: BotId; call: BotCallArgs | null } // null: the flags didn't parse
  | { name: 'kill-bots' }
  | { name: 'yoshi-party'; count: number | null } // dumb bots in Yoshi's colours round them (sim/yoshiParty.ts). null: a bad --count
  | { name: 'kart'; kart: KartId } // drops one in front of them (sim/vehicles/garage.ts)
  // Puts a walker's feet at a spot, or takes them to the player or the place of a name. null: neither given.
  | { name: 'teleport'; to: Vec3 | string | null }
  | { name: 'unknown'; raw: string };

export const COMMAND_SHORTCUTS: Readonly<
  Partial<Record<string, ItemId | GearId | AvatarId | `${BotId}-bot` | 'unequip' | 'teleport'>>
> = {
  g: 'gun',
  s: 'sniper',
  ft: 'flamethrower',
  ib: 'ice-blower',
  j: 'jetpack',
  u: 'unequip',
  t: 'teleport',
  cb: 'circle-bot',
  fb: 'fighter-bot',
  sb: 'sniper-bot',
  db: 'dumb-bot',
  wazowski: 'mike',
};

// The command a word stands for: itself unless it's a shortcut.
export function commandFor(word: string): string {
  return (Object.hasOwn(COMMAND_SHORTCUTS, word) && COMMAND_SHORTCUTS[word]) || word;
}

export function parseCommand(text: string): Command | null {
  if (!text.startsWith('/')) return null;

  const typed = text.slice(1).trim();
  const [raw, ...args] = typed.split(/\s+/);
  const normalized = commandFor(raw.toLowerCase());

  if (normalized === 'speedy') return { name: 'speedy' };
  if (isItemId(normalized) && !ITEMS[normalized].own) return { name: 'equip', item: normalized };
  if (isGearId(normalized)) return { name: 'wear', gear: normalized };
  if (normalized === 'unequip') return { name: 'unequip' };
  const look = lookForCommand(normalized);
  if (look) return { name: 'avatar', ...look };
  if (Object.hasOwn(NAMED_COLORS, normalized)) return { name: 'color', color: normalized };
  if (normalized === 'kill-bots') return { name: 'kill-bots' };
  if (normalized === 'yoshi-party') return { name: 'yoshi-party', count: partySize(args) };
  if (normalized === 'teleport') return { name: 'teleport', to: teleportTo(typed.slice(raw.length).trim()) };
  const kart = KART_IDS.find((id) => KARTS[id].command === normalized);
  if (kart) return { name: 'kart', kart };
  const bot = botIdFor(normalized);
  if (bot) return botCommand(bot, args);
  return { name: 'unknown', raw };
}

export const YOSHI_PARTY_USAGE = `usage: /yoshi-party [--count 1-${YOSHI_COLOUR_COUNT}]`;

// "/yoshi-party --count 3": YOSHI_PARTY_SIZE unless given.
function partySize(args: string[]): number | null {
  if (args.length === 0) return YOSHI_PARTY_SIZE;
  const n = Number(args[1]);
  const ok = args.length === 2 && args[0] === '--count' && Number.isInteger(n) && n >= 1 && n <= YOSHI_COLOUR_COUNT;
  return ok ? n : null;
}

export const TELEPORT_USAGE = 'usage: /teleport [player], [place] or x y z (metres, y where your feet go)';

// "/teleport 120 0 -40" is a spot, and anything else a name: "/teleport krusty-krab".
function teleportTo(where: string): Vec3 | string | null {
  const [x, y, z, ...rest] = where.split(/\s+/).map(Number);
  return [x, y, z].every(Number.isFinite) && rest.length === 0 ? { x, y, z } : where || null;
}

// What a bot command asked for: how long the bot stays, what it's called (null: its own name), how
// it looks (null: its own look) and in which of its colours (null: its own), whether it's brought back each time it dies, and, for a combat
// bot, the name substrings it goes after, and for one that plays at a level, that level.
export interface BotCallArgs {
  seconds: number;
  botName: string | null;
  avatar: AvatarId | null;
  colour: string | null;
  respawn: boolean;
  targets: string[];
  level: number | null; // null: drawn from BOT_LEVELS.called
}

// "/sniper-bot -t 60 -n hunter -s tung --target kat bob": the flags in BOT_FLAGS (short or long
// form), in any order, each at most once, and only those the bot takes (botFlags). Anything else (a
// bare word, an unknown or repeated flag, a flag with no value or a bad one) makes it null, and the
// room answers with the usage line.
function botCommand(bot: BotId, args: string[]): Command {
  const bad: Command = { name: 'bot', bot, call: null };
  const call: BotCallArgs = {
    seconds: BOT_DEFAULT_SECONDS,
    botName: null,
    avatar: null,
    colour: null,
    respawn: false,
    targets: [],
    level: null,
  };
  const given = new Set<BotFlag>();
  for (let i = 0; i < args.length; i++) {
    const flag = botFlagFor(args[i]);
    if (flag === null || given.has(flag) || !botFlags(bot).includes(flag)) return bad;
    given.add(flag);
    const value = (): string | null => (i + 1 < args.length && !args[i + 1].startsWith('-') ? args[++i] : null);
    switch (flag) {
      case 'time': {
        const n = Number(value());
        if (!Number.isFinite(n) || n <= 0) return bad;
        call.seconds = Math.min(BOT_MAX_SECONDS, Math.round(n));
        break;
      }
      case 'name':
        call.botName = value();
        if (call.botName === null) return bad;
        break;
      case 'skin': {
        const look = lookCalled(commandFor(value() ?? ''));
        if (look === null) return bad;
        call.avatar = look.avatar;
        call.colour = look.colour;
        break;
      }
      case 'level': {
        const n = Number(value());
        if (!Number.isInteger(n) || n < BOT_LEVELS.least || n > BOT_LEVELS.most) return bad;
        call.level = n;
        break;
      }
      case 'target':
        for (let word = value(); word !== null; word = value()) call.targets.push(word);
        if (call.targets.length === 0) return bad;
        break;
      case 'respawn':
        call.respawn = true;
        break;
    }
  }
  return { name: 'bot', bot, call };
}
