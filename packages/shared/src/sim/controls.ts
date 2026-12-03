// Everything a player does with a key or a button, and what does it on each device. Input reads
// which keys and buttons are down through this table, and every hint, legend, menu and guide page
// names them from it, so a control is bound and named in one place.
import type { ActionMode, ActionModes, ItemAction } from './items';

export type Device = 'keyboard' | 'touch';

export type Control =
  | ItemAction
  | 'move'
  | 'forward'
  | 'back'
  | 'left'
  | 'right'
  | 'jump'
  | 'select'
  | 'perspective'
  | 'bare'
  | 'fullscreen'
  | 'map'
  | 'commands'
  | 'chat'
  | 'menu'
  | 'mouse'
  | 'close';

export interface Binding {
  keys: readonly string[]; // KeyboardEvent codes, the first the one it's named by; none for the mouse's
  key?: string; // its name, where the first code's isn't it
  touch: string | null; // the touch button it's on, by the name it shows; null where touch has none
  latches?: boolean; // its touch button turns it on at a tap and off at the next, where a key is held
}

export const CONTROLS: Record<Control, Binding> = {
  move: {
    keys: ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'],
    key: 'WASD',
    touch: null,
  },
  // On touch the pad is the stick; only a kart's pedals are buttons.
  forward: { keys: ['KeyW', 'ArrowUp'], touch: 'GAS' },
  back: { keys: ['KeyS', 'ArrowDown'], touch: 'BRAKE' },
  left: { keys: ['KeyA', 'ArrowLeft'], touch: null },
  right: { keys: ['KeyD', 'ArrowRight'], touch: null },
  jump: { keys: ['Space'], touch: 'JUMP' },
  run: { keys: ['ShiftLeft', 'ShiftRight'], touch: null },
  float: { keys: ['Space'], touch: 'JUMP' },
  thrust: { keys: ['Space'], touch: 'JUMP' },
  crouch: { keys: ['KeyX'], touch: 'CROUCH', latches: true },
  pound: { keys: ['KeyX'], touch: 'POUND' },
  strike: { keys: ['KeyX'], touch: 'BAT' },
  tongue: { keys: ['KeyX'], touch: 'TONGUE' },
  'swap-left': { keys: ['KeyA'], touch: 'SWAP' },
  'swap-right': { keys: ['KeyD'], touch: null },
  select: { keys: [], key: 'click', touch: 'SELECT' },
  shoot: { keys: [], key: 'click', touch: 'FIRE' },
  scope: { keys: ['KeyF'], touch: 'SCOPE' },
  'roar-1': { keys: ['KeyA'], touch: null },
  'roar-2': { keys: ['KeyS'], touch: null },
  'roar-3': { keys: ['KeyD'], touch: null },
  drift: { keys: ['Space'], touch: 'DRIFT' },
  exit: { keys: ['KeyE'], touch: 'OUT' },
  perspective: { keys: ['KeyZ'], touch: null },
  bare: { keys: ['KeyL'], touch: null },
  fullscreen: { keys: ['KeyO'], touch: null },
  map: { keys: ['KeyP'], touch: null },
  commands: { keys: ['KeyC'], touch: 'CMDS' },
  chat: { keys: ['Enter'], touch: 'CHAT' },
  menu: { keys: ['KeyM'], touch: null },
  mouse: { keys: ['Escape'], key: 'Esc', touch: null },
  close: { keys: ['KeyQ'], touch: null },
};

export function isControl(v: unknown): v is Control {
  return typeof v === 'string' && Object.hasOwn(CONTROLS, v);
}

// What a control is called on a device: its key or its touch button, or null where it has none.
export function controlName(control: Control, device: Device): string | null {
  const binding = CONTROLS[control];
  if (device === 'touch') return binding.touch;
  return binding.key ?? (binding.keys.length > 0 ? keyName(binding.keys[0]) : null);
}

// KeyX is X, ShiftLeft is Shift.
function keyName(code: string): string {
  return code.replace(/^Key/, '').replace(/(Left|Right)$/, '');
}

// A line of help with its controls named for a device: "{scope} to scope" is "[F] to scope" on a
// keyboard and "[SCOPE] to scope" on touch, and "{hold crouch}" is "hold [X]" where it's held. A
// control the device has no key or button for is its own word.
export function say(template: string, device: Device): string {
  return template.replace(/\{(hold )?([a-z0-9-]+)\}/g, (_, hold: string | undefined, control: string) => {
    if (!isControl(control)) throw new Error(`no control '${control}' in "${template}"`);
    const name = controlName(control, device);
    if (name === null) return control;
    const held = hold && !(device === 'touch' && CONTROLS[control].latches);
    return held ? `hold [${name}]` : `[${name}]`;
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
    if (action === 'shoot') lines.set(mode === 'hold' ? 'click and hold to spray' : 'click to shoot', []);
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
  drift: 'drift, tap it in the air to trick',
  exit: 'get out',
};
