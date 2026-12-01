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

// How a line of help names controls on one device: each by `name`, and one held as "hold" it.
export interface Naming {
  device: Device;
  name(control: Control): string;
  hold(control: Control): string;
}

// `wrap` dresses a name (the hint bar's "[X]"); a control with no key or button there is called
// by its own word.
export function naming(device: Device, wrap: (name: string) => string = (name) => name): Naming {
  const name = (control: Control) => {
    const named = controlName(control, device);
    return named === null ? control : wrap(named);
  };
  return {
    device,
    name,
    hold: (control) => (device === 'touch' && CONTROLS[control].latches ? name(control) : `hold ${name(control)}`),
  };
}

// "click to shoot, F to scope": what each action does and how, those that read alike together
// ("A, S, D to roar"), leaving out any the device has no key or button for. A shot is a click.
export function actionHelp(actions: ActionModes, n: Naming, sep = ', '): string {
  const lines = new Map<string, string[]>();
  for (const [action, mode] of Object.entries(actions) as [ItemAction, ActionMode][]) {
    if (action === 'shoot') {
      lines.set(SHOT_HELP[mode], []);
      continue;
    }
    if (controlName(action, n.device) === null) continue;
    const line = mode === 'hold' ? `hold ${ACTION_HELP[action]}` : ACTION_HELP[action];
    lines.set(line, [...(lines.get(line) ?? []), n.name(action)]);
  }
  return [...lines].map(([line, names]) => line.replace('%', names.join(', '))).join(sep);
}

const SHOT_HELP: Record<ActionMode, string> = {
  tap: 'click to shoot',
  hold: 'click and hold to spray',
  toggle: 'click to shoot',
};

// Each action's help, `%` where its keys go.
const ACTION_HELP: Record<Exclude<ItemAction, 'shoot'>, string> = {
  scope: '% to scope',
  thrust: '% to fly',
  'roar-1': '% to roar',
  'roar-2': '% to roar',
  'roar-3': '% to roar',
  'swap-left': '% to go round the ladder',
  'swap-right': '% to go round the ladder',
  run: '% to run',
  pound: '% in the air to ground pound',
  crouch: 'hold % to crouch',
  strike: '% to strike',
  float: 'hold % in the air to float',
  drift: 'hold % to drift, tap it in the air to trick',
  exit: '% to get out',
};
