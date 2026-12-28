// What every game's settings have for the bots it brings (the shared package's modes/bots.ts): how
// many, the skins they're drawn from, and each one as a board lists it among its
// players, with its level to step and its emblem to press for another look.
import {
  BOT_LEVELS,
  BOT_SKINS,
  MOST_BOTS,
  NAMED_COLORS,
  botName,
  colourCalled,
  isBotSkins,
  type Appearance,
  type BotSkins,
  type GameBot,
  type Worn,
} from '@world/shared';
import type { Choice } from '../app/Picker';
import { IS_TOUCH } from '../input/touch';
import type { Entry, Row } from '../ui/menu/rows';
import type { ModeHooks } from './index';

// The colour a bot still to come is listed in where its look's livery is its own whatever it's given.
const UNPAINTED = '#ffffff';

// Whether the game's settings are the player's to change: its room master's, in its lobby or in a
// room with no game.
export function settable(hooks: ModeHooks): boolean {
  const { phase } = hooks.game();
  return hooks.master() && (phase === null || phase === 'lobby');
}

// What each of the skins a game's bots can be drawn from is called.
const SKINS: Record<BotSkins, Choice> = {
  all: { value: 'all', label: 'All', note: 'any skin' },
  standard: { value: 'standard', label: 'Standard only', note: 'the standard body' },
  custom: { value: 'custom', label: 'Custom only', note: 'only custom skins' },
};

// How many bots the game brings, one more or one fewer at a press, and under it the skins they're
// drawn from.
export function botsRows(hooks: ModeHooks): Row[] {
  const count = () => hooks.game().bots.length;
  return [
    {
      kind: 'stepper',
      label: 'BOTS',
      value: () => String(count()),
      step: (by) => hooks.set({ bots: by > 0 ? 'more' : 'fewer' }),
      can: (by) => settable(hooks) && (by > 0 ? count() < MOST_BOTS : count() > 0),
    },
    {
      kind: 'select',
      label: 'BOT SKINS',
      choices: BOT_SKINS.map((skins) => SKINS[skins]),
      value: () => hooks.game().botSkins,
      pick: (skins) => {
        if (isBotSkins(skins)) hooks.set({ skins });
      },
      can: () => settable(hooks),
    },
  ];
}

// What a board of players with bots on it says of their emblems, while they can be pressed.
export function restyling(hooks: ModeHooks): string | null {
  const press = IS_TOUCH ? 'Tap' : 'Click';
  return settable(hooks) && hooks.game().bots.some((bot) => bot.id === null)
    ? `${press} a bot's emblem for another skin.`
    : null;
}

// One of the game's bots as a board lists it: until it has come, by its key and the name it will
// come as, in its look, and once it has as the player it is; with its level after it, to step,
// and its emblem to press for another look, while the settings are the player's to change.
export function botEntry(hooks: ModeHooks, bot: GameBot): Entry {
  const place = hooks.game().bots.findIndex((other) => other.key === bot.key);
  const listed =
    bot.id === null ? { id: bot.key, name: botName(place), appearance: appearanceOf(bot.look) } : hooks.listed(bot.id);
  const mine = settable(hooks);
  return {
    ...listed,
    set: {
      value: `LV ${bot.level}`,
      step: (by) => hooks.set({ bot: place, level: bot.level + by }),
      can: (by) => mine && bot.level + by >= BOT_LEVELS.least && bot.level + by <= BOT_LEVELS.most,
    },
    ...(mine && bot.id === null && { restyle: () => hooks.set({ bot: place, look: 'another' }) }),
  };
}

// How a bot in `look` appears before it has come.
export function appearanceOf(look: Worn): Appearance {
  return { avatar: look.avatar, color: paintOf(look) };
}

// The colour a look is drawn in: the standard body's named colour, a look's own of those it comes
// in, or for any other none of its own.
function paintOf({ avatar, colour }: Worn): string {
  if (avatar === 'standard') return (colour && NAMED_COLORS[colour]) || UNPAINTED;
  return colourCalled(avatar, colour) ?? UNPAINTED;
}
