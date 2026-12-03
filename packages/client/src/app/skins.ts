// The looks a person can pick from a dropdown, on the home screen before joining and in the menu
// while playing: each by the guide's name for it with its chat command beside it, a look that
// comes in colours once in each, then the standard body in each named color.
import { AVATARS, AVATAR_IDS, NAMED_COLORS, colourOf, isAvatarId, type Appearance, type AvatarId } from '@world/shared';
import { CHARACTERS } from '../guide/content';
import type { Choice } from './Picker';

export const COLOR = 'color:'; // before a NAMED_COLORS name, a choice of the standard body in that color
const IN = ':'; // between a look and the name of one of the colours it comes in, a choice of it in that one

// Every look a person can switch to by command that the menus list (not a `hidden` one), the
// standard body first, and after a look that comes in colours, it in each of the rest; then,
// always last, the standard body in each named color. On foot alone unless `flying`: a join takes
// only those, while a command in the game takes a person into a dragon too.
export function skinChoices(flying = false): Choice[] {
  const choices: Choice[] = [];
  for (const id of AVATAR_IDS) {
    const { command, colours = {} } = AVATARS[id];
    if (command === null || AVATARS[id].hidden || (!flying && AVATARS[id].class !== 'walker')) continue;
    const { title } = CHARACTERS[id];
    choices.push({ value: id, label: title, note: `/${command}` });
    for (const name of Object.keys(colours).slice(1))
      choices.push({ value: id + IN + name, label: `${titled(name)} ${title}`, note: `/${name}-${command}` });
  }
  for (const name of Object.keys(NAMED_COLORS))
    choices.push({ value: COLOR + name, label: `${name[0].toUpperCase()}${name.slice(1)}`, note: `/${name}` });
  return choices;
}

// A colour's name as a label has it: "light-blue" as "Light Blue".
function titled(name: string): string {
  return name.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

// The name of a color a player wears, if it's one of NAMED_COLORS.
export function colorName(hex: string): string | null {
  return Object.keys(NAMED_COLORS).find((name) => NAMED_COLORS[name] === hex) ?? null;
}

// The choice of a look (null for the standard body) in the colour called `color`: the look itself
// where it comes in none called that but its own, or the standard body has no color of that name.
export function choiceOf(avatar: AvatarId | null, color: string | null): string {
  if (!avatar || avatar === 'standard') return color && Object.hasOwn(NAMED_COLORS, color) ? COLOR + color : 'standard';
  const others = Object.keys(AVATARS[avatar].colours ?? {}).slice(1);
  return color && others.includes(color) ? avatar + IN + color : avatar;
}

// The choice a body is.
export function skinChoice(who: Appearance): string {
  return choiceOf(who.avatar, who.avatar === 'standard' ? colorName(who.color) : colourOf(who));
}

// What a choice is: its look (null for the standard body) and the name of the colour it's in (null
// for a look's own, or the standard body's unnamed).
export function skinOf(value: string): { avatar: AvatarId | null; color: string | null } {
  if (value.startsWith(COLOR)) return { avatar: null, color: value.slice(COLOR.length) };
  const [id, color = null] = value.split(IN);
  return isAvatarId(id) && id !== 'standard' ? { avatar: id, color } : { avatar: null, color: null };
}

// The chat command that makes a person the choice: a look's own, after a colour's name for it in
// that one, or a color's name.
export function skinCommand(value: string): string | null {
  const { avatar, color } = skinOf(value);
  if (!avatar) return color ?? (value === 'standard' ? AVATARS.standard.command : null);
  const { command } = AVATARS[avatar];
  return command && color ? `${color}-${command}` : command;
}
