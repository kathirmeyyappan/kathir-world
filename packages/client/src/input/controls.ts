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

// A control's key cap, in a line of HTML; hidden on a device with no key or button for it.
export function kbd(control: Control): string {
  const hidden = controlName(control, current) === null ? ' hidden' : '';
  return `<kbd translate="no" data-control="${control}"${hidden}>${capOf(control)}</kbd>`;
}

// What goes inside a key cap for a name a hint gives in brackets ("[X]", "[south]"), named for the
// player's device: the name, or on a pad for a face button all four as a diamond, the one meant a
// solid dot and the rest faint rings. A key and a pad input can share a name (L, R).
export function cap(name: string): string {
  if (current !== 'pad' || !isPadInput(name)) return name;
  if (name === 'L' || name === 'R') return shoulder(name);
  if (name === 'plus' || name === 'minus') return small(name);
  if (isDpad(name)) return dpad(name);
  if (!isFace(name)) return PAD_WORDS[name];
  const dots = (Object.entries(FACE_AT) as [Face, [number, number]][]).map(([face, [x, y]]) =>
    face === name ? `<circle cx="${x}" cy="${y}" r="4.2" class="on"/>` : `<circle cx="${x}" cy="${y}" r="3"/>`,
  );
  return `<svg class="pad-face" viewBox="0 0 24 24" role="img" aria-label="${PAD_WORDS[name]}">${dots.join('')}</svg>`;
}

// A shoulder button as the pad's own outline, rounded over the top and flat beneath, with its side's
// letter in it: the bumper and the trigger on that side alike.
function shoulder(side: 'L' | 'R'): string {
  return `<svg class="pad-shoulder" viewBox="0 0 30 18" role="img" aria-label="${side}"><path d="M2 16 V9 Q2 2 9 2 H21 Q28 2 28 9 V16 Z"/><text x="15" y="13">${side}</text></svg>`;
}

// The D-pad's outline, the arm meant filled in.
function dpad(arm: Dpad): string {
  const turn = `rotate(${DPAD_TURN[arm]} 12 12)`;
  return `<svg class="pad-dpad" viewBox="0 0 24 24" role="img" aria-label="${PAD_WORDS[arm]}"><path d="M8.5 1.5 H15.5 V8.5 H22.5 V15.5 H15.5 V22.5 H8.5 V15.5 H1.5 V8.5 H8.5 Z"/><path class="on" d="M8.5 1.5 H15.5 V10 H8.5 Z" transform="${turn}"/></svg>`;
}

// One of the two small round buttons in the middle of a pad, its sign in a ring: + the one on the
// right (Start, Options, Menu), − the one on the left (Select, Share, View).
function small(button: 'plus' | 'minus'): string {
  const upright = button === 'plus' ? '<path d="M12 7.5 V16.5"/>' : '';
  return `<svg class="pad-small" viewBox="0 0 24 24" role="img" aria-label="${PAD_WORDS[button]}"><circle cx="12" cy="12" r="9.5"/><path d="M7.5 12 H16.5"/>${upright}</svg>`;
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
    if (isControl(control)) {
      el.innerHTML = capOf(control);
      el.hidden = controlName(control, current) === null;
    } else if (isControl(button)) el.textContent = buttonOf(button);
  }
}

// Whether a key event is one of the controls' keys.
export function isKey(e: KeyboardEvent, ...controls: Control[]): boolean {
  return controls.some((control) => CONTROLS[control].keys.includes(e.code));
}

type Face = Extract<PadInput, 'north' | 'west' | 'east' | 'south'>;

// Where each face button's dot sits in the glyph's 24-unit square.
const FACE_AT: Record<Face, [number, number]> = {
  north: [12, 4.5],
  west: [4.5, 12],
  east: [19.5, 12],
  south: [12, 19.5],
};

type Dpad = Extract<PadInput, `D-${string}`>;

// Degrees clockwise from the top arm to each.
const DPAD_TURN: Record<Dpad, number> = { 'D-up': 0, 'D-right': 90, 'D-down': 180, 'D-left': 270 };

function isDpad(input: PadInput): input is Dpad {
  return Object.hasOwn(DPAD_TURN, input);
}

function isFace(input: PadInput): input is Face {
  return Object.hasOwn(FACE_AT, input);
}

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
  'D-up': 'D-pad ↑',
  'D-down': 'D-pad ↓',
  'D-left': 'D-pad ←',
  'D-right': 'D-pad →',
  'L-up': 'L stick ↑',
  'L-down': 'L stick ↓',
  'L-left': 'L stick ←',
  'L-right': 'L stick →',
  'L-stick': 'L stick',
  'R-stick': 'R stick',
};

function isPadInput(name: string): name is PadInput {
  return Object.hasOwn(PAD_WORDS, name);
}
