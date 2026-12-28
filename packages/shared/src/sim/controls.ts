// Everything a player does with a key or a button, and what does it on each device. Input reads
// which keys and buttons are down through this table, and every hint, legend, menu and guide page
// names them from it, so a control is bound and named in one place.
import type { ActionMode, ActionModes, ItemAction } from './items';

export type Device = 'keyboard' | 'touch' | 'pad';

// A gamepad's inputs, by where they are rather than what they're labelled, so one glyph fits every
// pad: the four face buttons by compass point, each side's bumper and trigger as one, the two small
// buttons in the middle, a stick pressed in, the D-pad, and the left stick pushed hard each way. The
// sticks themselves (`L-stick`, `R-stick`) are analog and never held; they're named, as what moves.
export type PadInput =
  | 'south'
  | 'east'
  | 'west'
  | 'north'
  | 'L'
  | 'R'
  | 'plus'
  | 'minus'
  | 'R-press'
  | 'D-up'
  | 'D-down'
  | 'D-left'
  | 'D-right'
  | 'L-up'
  | 'L-down'
  | 'L-left'
  | 'L-right'
  | 'L-stick'
  | 'R-stick';

// A number key, for the slot of the item wheel it picks.
export type SlotControl = `slot-${0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`;

export type Control =
  | ItemAction
  | SlotControl
  | 'move'
  | 'forward'
  | 'back'
  | 'left'
  | 'right'
  | 'gas'
  | 'jump'
  | 'select'
  | 'perspective'
  | 'bare'
  | 'fullscreen'
  | 'map'
  | 'wheel'
  | 'commands'
  | 'chat'
  | 'menu'
  | 'mouse'
  | 'close'
  | 'confirm'
  | 'nav-up'
  | 'nav-down'
  | 'nav-left'
  | 'nav-right';

export interface Binding {
  keys: readonly string[]; // KeyboardEvent codes, the first the one it's named by; none for the mouse's
  key?: string; // its name, where the first code's isn't it
  touch: string | null; // the touch button it's on, by the name it shows; null where touch has none
  latches?: boolean; // its touch button turns it on at a tap and off at the next, where a key is held
  pad: readonly PadInput[]; // the gamepad inputs it's on, the first the one it's named by
}

export const CONTROLS: Record<Control, Binding> = {
  move: {
    keys: ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'],
    key: 'WASD',
    touch: null,
    pad: ['L-stick'],
  },
  // On touch the pad is the stick, and on a gamepad the left stick.
  forward: { keys: ['KeyW', 'ArrowUp'], touch: null, pad: ['L-stick'] },
  back: { keys: ['KeyS', 'ArrowDown'], touch: null, pad: ['L-stick'] },
  left: { keys: ['KeyA', 'ArrowLeft'], touch: null, pad: ['L-stick'] },
  right: { keys: ['KeyD', 'ArrowRight'], touch: null, pad: ['L-stick'] },
  gas: { keys: ['KeyW', 'ArrowUp'], touch: 'GAS', pad: ['east', 'west'] },
  brake: { keys: ['KeyS', 'ArrowDown'], touch: 'BRAKE', pad: ['south'] },
  jump: { keys: ['Space'], touch: 'JUMP', pad: ['south', 'east'] },
  run: { keys: ['ShiftLeft', 'ShiftRight'], touch: null, pad: ['west'] },
  float: { keys: ['Space'], touch: 'JUMP', pad: ['south', 'east'] },
  thrust: { keys: ['Space'], touch: 'JUMP', pad: ['south', 'east'] },
  crouch: { keys: ['KeyX'], touch: 'CROUCH', latches: true, pad: ['L'] },
  pound: { keys: ['KeyX'], touch: 'POUND', pad: ['L'] },
  strike: { keys: ['KeyX'], touch: 'BAT', pad: ['L'] },
  tongue: { keys: ['KeyX'], touch: 'TONGUE', pad: ['L'] },
  'swap-left': { keys: ['KeyA'], touch: 'SWAP', pad: ['L-left'] },
  'swap-right': { keys: ['KeyD'], touch: null, pad: ['L-right'] },
  select: { keys: [], key: 'click', touch: 'SELECT', pad: ['R'] },
  shoot: { keys: [], key: 'click', touch: 'FIRE', pad: ['R'] },
  scope: { keys: ['KeyF'], touch: 'SCOPE', pad: ['north'] },
  'roar-1': { keys: ['KeyA'], touch: null, pad: ['west', 'south'] },
  'roar-2': { keys: ['KeyS'], touch: null, pad: ['north'] },
  'roar-3': { keys: ['KeyD'], touch: null, pad: ['east'] },
  drift: { keys: ['Space'], touch: 'DRIFT', pad: ['R'] },
  exit: { keys: ['KeyE'], touch: 'OUT', pad: ['north'] },
  perspective: { keys: ['KeyZ'], touch: null, pad: ['R-press'] },
  bare: { keys: ['KeyL'], touch: null, pad: [] },
  fullscreen: { keys: ['KeyO'], touch: null, pad: [] },
  map: { keys: ['KeyP'], touch: null, pad: [] },
  wheel: { keys: ['Tab'], touch: 'ITEMS', latches: true, pad: ['D-up'] },
  'slot-0': number(0),
  'slot-1': number(1),
  'slot-2': number(2),
  'slot-3': number(3),
  'slot-4': number(4),
  'slot-5': number(5),
  'slot-6': number(6),
  'slot-7': number(7),
  'slot-8': number(8),
  'slot-9': number(9),
  commands: { keys: ['KeyC'], touch: 'CMDS', pad: ['minus'] },
  chat: { keys: ['Enter'], touch: 'CHAT', pad: [] },
  menu: { keys: ['KeyM'], touch: null, pad: ['plus'] },
  mouse: { keys: ['Escape'], key: 'Esc', touch: null, pad: [] },
  close: { keys: ['KeyQ'], touch: null, pad: ['south'] },
  // A card's own: a pad moves a highlight through its buttons and presses the one it's on.
  confirm: { keys: [], touch: null, pad: ['east'] },
  'nav-up': { keys: [], touch: null, pad: ['D-up', 'L-up'] },
  'nav-down': { keys: [], touch: null, pad: ['D-down', 'L-down'] },
  'nav-left': { keys: [], touch: null, pad: ['D-left', 'L-left'] },
  'nav-right': { keys: [], touch: null, pad: ['D-right', 'L-right'] },
};

// A number's key, over the letters or on the keypad.
function number(n: number): Binding {
  return { keys: [`Digit${n}`, `Numpad${n}`], key: String(n), touch: null, pad: [] };
}

export function isControl(v: unknown): v is Control {
  return typeof v === 'string' && Object.hasOwn(CONTROLS, v);
}

// What a control is called on a device: its key or its touch button, or null where it has none.
export function controlName(control: Control, device: Device): string | null {
  const binding = CONTROLS[control];
  if (device === 'touch') return binding.touch;
  if (device === 'pad') return binding.pad[0] ?? null;
  return binding.key ?? (binding.keys.length > 0 ? keyName(binding.keys[0]) : null);
}

// KeyX is X, ShiftLeft is Shift.
function keyName(code: string): string {
  return code.replace(/^Key/, '').replace(/(Left|Right)$/, '');
}

// A line of help with its controls named for a device: "{scope} to scope" is "[F] to scope" on a
// keyboard and "[SCOPE] to scope" on touch, and "{hold crouch}" is "hold [X]" where it's held. A
// control the device has no key or button for is its own word, and the mouse's ("click") no cap.
export function say(template: string, device: Device): string {
  return template.replace(/\{(hold )?([a-z0-9-]+)\}/g, (_, hold: string | undefined, control: string) => {
    if (!isControl(control)) throw new Error(`no control '${control}' in "${template}"`);
    const name = controlName(control, device);
    if (name === null) return control;
    const binding = CONTROLS[control];
    const named = device === 'keyboard' && binding.keys.length === 0 ? name : `[${name}]`;
    const held = hold && !(device === 'touch' && binding.latches);
    return held ? `hold ${named}` : named;
  });
}

// A said line without its key caps, for plain text: "[F] to scope" is "F to scope".
export function plain(text: string): string {
  return text.replace(/\[([^\]]+)\]/g, '$1');
}

// "click to shoot, [F] to scope": how to do each of a set of actions, those that do alike together
// ("[A], [S], [D] to roar"), leaving out any the device has no key or button for.
export function actionHelp(actions: ActionModes, device: Device, sep = ', '): string {
  const lines = new Map<string, string[]>();
  for (const [action, mode] of Object.entries(actions) as [ItemAction, ActionMode][]) {
    if (action === 'shoot')
      lines.set(say(mode === 'hold' ? '{shoot} and hold to spray' : '{shoot} to shoot', device), []);
    else if (controlName(action, device) !== null) {
      const key = say(`{${mode === 'hold' ? 'hold ' : ''}${action}}`, device);
      lines.set(DOES[action], [...(lines.get(DOES[action]) ?? []), key]);
    }
  }
  return [...lines].map(([does, keys]) => (keys.length > 0 ? `${keys.join(', ')} to ${does}` : does)).join(sep);
}

const DOES: Record<Exclude<ItemAction, 'shoot'>, string> = {
  scope: 'scope',
  thrust: 'fly',
  'roar-1': 'roar',
  'roar-2': 'roar',
  'roar-3': 'roar',
  'swap-left': 'go round the ladder',
  'swap-right': 'go round the ladder',
  run: 'run',
  pound: 'ground pound in the air',
  crouch: 'crouch',
  strike: 'strike',
  tongue: 'stick out your tongue',
  float: 'float in the air',
  brake: 'brake, or sharpen a drift',
  drift: 'drift, tap it in the air to trick',
  exit: 'get out',
};
