// Every chat command, grouped, built from the item, gear, kart, bot and avatar registries so a new one
// shows up without anyone remembering to add it: what the commands card (CommandsMenu.ts) offers as
// buttons and what the chat (Hud.ts) completes a slash into.
import {
  AREAS,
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
  wordFor,
  type AvatarId,
  type GearId,
  type ItemId,
  type Area,
  type Family,
  type GameState,
} from '@world/shared';
import { names, suggest, type Choice } from './suggest';

export interface Row {
  name: string; // the command, with its slash
  shortcuts: string[]; // what else types it, with slashes
  note: string;
  args?: string; // dimmed after the command
  tap: string; // what choosing it sends
  needsArgs?: boolean; // nothing without its options, so typed in chat and never sent from a button
  offers?: (others: Other[]) => Offer[]; // what it can be given, to complete in chat
  like?: string; // a command of the kind it stands for, where what it puts in chat isn't one yet
}

// Another player in the room, as a command can name them.
export interface Other {
  name: string;
  bot: boolean;
}

export interface Offer {
  word: string;
  note: string;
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

// What there is to equip, and putting it all away.
export type EquipmentId = ItemId | GearId | 'unequip';

export interface Equipment {
  id: EquipmentId;
  name: string;
  row: Row;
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
  return [
    {
      title: 'items',
      groups: [
        {
          title: 'equip',
          rows: equipment().map(({ row }) => row),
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
            {
              ...command('teleport', 'jump straight to a player, a place or a spot.'),
              args: '[player], [place] or x y z',
              tap: '/teleport ',
              needsArgs: true,
              offers: destinations,
            },
            command('kill-bots', 'every bot in the room drops dead.'),
          ],
        },
      ],
    },
  ];
}

// Every weapon and piece of gear there's a command for, then unequip.
export function equipment(): Equipment[] {
  const items = ITEM_IDS.filter((id) => !ITEMS[id].own);
  return [
    ...items.map((id) => ({ id, name: ITEMS[id].name, row: command(id, ITEMS[id].blurb) })),
    ...GEAR_IDS.map((id) => ({ id, name: id, row: command(id, GEAR[id].blurb) })),
    { id: 'unequip', name: 'unequip', row: command('unequip', 'put away your weapon and gear.') },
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

// What the chat offers for what's typed so far: a command, or something to give one.
export interface Completion extends Choice {
  label: string;
  note: string;
  fill: string; // the box's text with it taken
  row: Row; // the command it is or is given to
}

// What's being typed at the end of `text`, a command (`others` in the room with you), and every
// completion there is of it: of what the command is given, where it says what that can be, else of
// the command itself, whatever follows it kept; and whether it `stands`, needing no completing.
// Null where there's nothing to complete.
function completing(
  rows: Row[],
  text: string,
  others: Other[],
): { typed: string; choices: Completion[]; stands: boolean } | null {
  const [, word, given] = /^\/(\S*)(?:\s+(.*))?$/.exec(text.trimStart()) ?? [];
  if (word === undefined) return null;
  const known = parseCommand(`/${word}`)?.name !== 'unknown';
  const commands = rows.filter((row) => row.tap !== '/').map((row) => ({ row, words: wordsOf(row) }));
  if (given === undefined || !known) {
    const choices = commands.map(({ row, words }) => ({
      words,
      label: [row.name, ...row.shortcuts].join(', '),
      note: row.note,
      fill: given ? `${row.name} ${given}` : row.tap,
      row,
    }));
    return { typed: word, choices, stands: known };
  }
  const row = commands.find((command) => names(command, word))?.row;
  if (!row?.offers) return null;
  const choices = row
    .offers(others)
    .map(({ word, note }) => ({ words: [word], label: word, note, fill: `${row.name} ${word}`, row }));
  const typed = given.trim();
  return { typed, choices, stands: choices.some((choice) => names(choice, typed)) };
}

// The completions of `text`, best first.
export function completionsOf(rows: Row[], text: string, others: Other[]): Completion[] {
  const at = completing(rows, text, others);
  return at ? suggest(at.typed, at.choices).slice(0, COMPLETIONS) : [];
}

// What `text` most likely means, where it isn't a command as it stands but is close to one; null
// where it's fine, or close to nothing.
export function correctionOf(rows: Row[], text: string, others: Other[]): Completion | null {
  const at = completing(rows, text, others);
  if (!at?.typed || at.stands) return null;
  return suggest(at.typed, at.choices)[0] ?? null;
}

function wordsOf(row: Row): string[] {
  return [row.name, ...row.shortcuts].map((name) => name.slice(1));
}

// /teleport to a place, as a button sends it.
export function teleportRow(to: Area): Row {
  return { ...command('teleport', to.name), tap: `/teleport ${wordFor(to.name)}` };
}

// Where /teleport goes by name: the other players, then the places, a name shared by any once, as
// the first of them.
function destinations(others: Other[]): Offer[] {
  const all = [
    ...others.map(({ name, bot }) => ({ word: name, note: bot ? 'bot' : 'player' })),
    ...AREAS.map(({ name }) => ({ word: wordFor(name), note: 'place' })),
  ];
  const first = new Map<string, Offer>();
  for (const offer of all) if (!first.has(offer.word.toLowerCase())) first.set(offer.word.toLowerCase(), offer);
  return [...first.values()];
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
