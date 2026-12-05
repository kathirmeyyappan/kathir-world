// Every chat command, grouped, built from the item, gear, kart, bot and avatar registries so a new one
// shows up without anyone remembering to add it: what the commands card (CommandsMenu.ts) offers as
// buttons and what the chat (Hud.ts) completes a slash into.
import {
  AVATARS,
  AVATAR_IDS,
  BOTS,
  BOT_IDS,
  COMMAND_SHORTCUTS,
  GEAR,
  GEAR_IDS,
  ITEMS,
  ITEM_IDS,
  KARTS,
  KART_IDS,
  botArguments,
  parseCommand,
  refusal,
  type AvatarId,
  type Family,
  type GameState,
} from '@world/shared';

export interface Row {
  name: string; // the command, with its slash
  shortcuts: string[]; // what else types it, with slashes
  note: string;
  args?: string; // dimmed after the command
  tap: string; // what choosing it sends
  needsArgs?: boolean; // nothing without its options, so typed in chat and never sent from a button
  like?: string; // a command of the kind it stands for, where what it puts in chat isn't one yet
}

export interface Group {
  title: string;
  rows: Row[];
}

// A part of the card its bar jumps to: commands of one kind, in groups, and under its title what to
// know of them all.
export interface Section {
  title: string;
  note?: string;
  groups: Group[];
}

const TAKES_ARGS = "these commands can be called with args as shown. you'll have to use chat to tap into this.";

// The skins menu's groups, in this order.
const FAMILIES: Record<Family, string> = {
  mario: 'mario',
  spongebob: 'spongebob',
  dragon: 'dragons',
  other: 'other',
  standard: 'standard',
};
const COLOR: Row = {
  name: '/[color]',
  shortcuts: [],
  note: 'change your color.',
  tap: '/',
  needsArgs: true,
  like: '/red',
};

const COMPLETIONS = 8; // offered at most: typing more narrows them

export function commandSections(): Section[] {
  return sections().map((section) => {
    const args = section.groups.some((group) => group.rows.some((row) => row.args));
    return args ? { ...section, note: TAKES_ARGS } : section;
  });
}

function sections(): Section[] {
  const skins = AVATAR_IDS.filter((id) => AVATARS[id].command && !AVATARS[id].hidden);
  const family = (f: Family): Row[] =>
    skins
      .filter((id) => AVATARS[id].family === f)
      .flatMap((id) => [command(AVATARS[id].command ?? id, AVATARS[id].blurb), ...inColours(id)]);
  const items = ITEM_IDS.filter((id) => !ITEMS[id].own);
  return [
    {
      title: 'items',
      groups: [
        {
          title: 'equip',
          rows: [
            ...items.map((id) => command(id, ITEMS[id].blurb)),
            ...GEAR_IDS.map((id) => command(id, GEAR[id].blurb)),
            command('unequip', 'put away your weapon and gear.'),
          ],
        },
        { title: 'vehicle', rows: KART_IDS.map((id) => command(KARTS[id].command, KARTS[id].blurb)) },
      ],
    },
    {
      title: 'skins',
      groups: (Object.keys(FAMILIES) as Family[]).map((f) => ({
        title: FAMILIES[f],
        rows: [...family(f), ...(f === 'standard' ? [COLOR] : [])],
      })),
    },
    {
      title: 'summon bots',
      groups: [
        {
          title: 'bots',
          rows: BOT_IDS.map((id) => ({
            ...command(BOTS[id].playerName, BOTS[id].blurb),
            args: nobreak(botArguments(id)),
          })),
        },
      ],
    },
    {
      title: 'other',
      groups: [
        {
          title: 'misc',
          rows: [
            {
              ...command('yoshi-party', 'spawns yoshis in a ring around you. jump on them to ride.'),
              args: '[--count N]',
            },
            command('speedy', 'run faster for a bit.'),
            { ...command('teleport', 'jump straight to a spot.'), args: 'x y z', tap: '/teleport ', needsArgs: true },
            command('kill-bots', 'every bot in the room drops dead.'),
          ],
        },
      ],
    },
  ];
}

// A look that comes in colours has a row for each of the rest of them: its command after the
// colour's name.
function inColours(id: AvatarId): Row[] {
  const { command: word, colours = {} } = AVATARS[id];
  if (!word) return [];
  return Object.keys(colours)
    .slice(1)
    .map((name) => command(`${name}-${word}`, `become ${name.replace(/-/g, ' ')} ${word}.`));
}

export function commandRows(): Row[] {
  return commandSections().flatMap((section) => section.groups.flatMap((group) => group.rows));
}

// Why a row's command is refused of the player (`me`, null before they're in the world) as the
// room's game stands, by the answer the Room enforces (the shared package's `refusal`), or null:
// what's offered greyed.
export function refusedBy(game: GameState, me: { ghost: boolean } | null, row: Row): string | null {
  const command = parseCommand(row.like ?? row.tap.trim());
  return command && refusal(game, me ?? { ghost: false }, command);
}

// The commands `text` could be the start of, where it's a command being typed (from the slash, no
// arguments yet), best first: the ones named so, then the ones with a shortcut named so.
export function completionsOf(rows: Row[], text: string): Row[] {
  const typed = text.trim().toLowerCase();
  if (!typed.startsWith('/') || text.includes(' ')) return [];
  const byName = rows.filter((row) => row.tap !== '/' && row.name.startsWith(typed));
  const byShortcut = rows.filter(
    (row) => row.tap !== '/' && !byName.includes(row) && row.shortcuts.some((name) => name.startsWith(typed)),
  );
  return [...byName, ...byShortcut].slice(0, COMPLETIONS);
}

// What else types `name` (no slash), with slashes.
export function shortcutsOf(name: string): string[] {
  return Object.entries(COMMAND_SHORTCUTS)
    .filter(([, c]) => c === name)
    .map(([shortcut]) => `/${shortcut}`);
}

function command(name: string, note: string): Row {
  return { name: `/${name}`, shortcuts: shortcutsOf(name), note, tap: `/${name}` };
}

// Flags and their values unbreakable, so a line wraps only between "-t [seconds]" and the next,
// never inside "--skin" or "[name substrings]".
function nobreak(text: string): string {
  return text
    .replaceAll('-', '‑')
    .replace(/\[[^\]]*\]/g, (value) => value.replaceAll(' ', ' '))
    .replaceAll(' [', ' [');
}
