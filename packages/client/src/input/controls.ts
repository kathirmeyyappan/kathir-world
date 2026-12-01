// The controls (the shared package's `CONTROLS`) as the player's device has them: the device they
// last used, so picking up a gamepad turns every hint to its buttons and touching a key turns them
// back. Everything named for a control in the page (a `data-control`) is named afresh as it turns.
import { CONTROLS, controlName, isControl, type Control, type Device, type PadInput } from '@world/shared';
import { IS_TOUCH } from './touch';

let current: Device = IS_TOUCH ? 'touch' : 'keyboard';
document.documentElement.dataset.device = current;

export function device(): Device {
  return current;
}

// The device on the page's root too (`data-device`), for what only shows on some (styles.css).
export function useDevice(next: Device): void {
  if (next === current) return;
  current = next;
  document.documentElement.dataset.device = next;
  nameControls(document);
}

// What a control is called on the player's device, in plain words, or null where it has none.
export function nameOf(control: Control): string | null {
  const name = controlName(control, current);
  return name !== null && isPadInput(name) ? PAD_WORDS[name] : name;
}

// The touch button a control is on, whatever the device: what the touch buttons are labelled.
export function buttonOf(control: Control): string {
  return controlName(control, 'touch') ?? '';
}

// A control's key cap, in a line of HTML.
export function kbd(control: Control): string {
  return `<kbd translate="no" data-control="${control}">${capOf(control)}</kbd>`;
}

// What goes inside a key cap for a name a hint gives in brackets ("[X]", "[south]"): the name, or
// for a face button the four of them as rings, the one meant filled.
export function cap(name: string): string {
  if (!isPadInput(name)) return name;
  if (!FACE.includes(name)) return PAD_WORDS[name];
  const rings = FACE.map((face) => `<i class="${face}${face === name ? ' on' : ''}"></i>`).join('');
  return `<span class="pad-face" aria-label="${PAD_WORDS[name]}">${rings}</span>`;
}

function capOf(control: Control): string {
  return cap(controlName(control, current) ?? '');
}

// A hint's words, with each name it gives in square brackets drawn as a key cap.
export function capped(text: string): (string | HTMLElement)[] {
  return text.split(/\[([^\]]+)\]/).map((part, i) => {
    if (i % 2 === 0) return part;
    const key = document.createElement('kbd');
    key.translate = false;
    key.innerHTML = cap(part);
    return key;
  });
}

// Names every element under `root` marked as standing for a control: a `data-control` key cap for
// the player's device, a `data-button` touch button by its touch name.
export function nameControls(root: ParentNode): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-control], [data-button]')) {
    const { control, button } = el.dataset;
    if (isControl(control)) el.innerHTML = capOf(control);
    else if (isControl(button)) el.textContent = buttonOf(button);
  }
}

// Whether a key event is one of the controls' keys.
export function isKey(e: KeyboardEvent, ...controls: Control[]): boolean {
  return controls.some((control) => CONTROLS[control].keys.includes(e.code));
}

const FACE: readonly PadInput[] = ['north', 'west', 'east', 'south'];

const PAD_WORDS: Record<PadInput, string> = {
  south: 'bottom button',
  east: 'right button',
  west: 'left button',
  north: 'top button',
  L: 'L',
  R: 'R',
  plus: '+',
  minus: '−',
  'R-press': 'R stick press',
  'L-left': 'L stick ←',
  'L-right': 'L stick →',
  'L-stick': 'L stick',
  'R-stick': 'R stick',
};

function isPadInput(name: string): name is PadInput {
  return Object.hasOwn(PAD_WORDS, name);
}
