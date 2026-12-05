// The first gamepad the browser knows of, read once a frame: which of its inputs are held (the
// shared package's `PadInput`s) and where its sticks are. Buttons are read by where they sit in the
// browser's standard layout, so a Switch, an Xbox and a PlayStation pad read alike.
import type { PadInput } from '@world/shared';

// The standard layout's buttons by index: face buttons, bumpers, triggers, the two small ones,
// the sticks pressed in, then the D-pad. Each side's bumper and trigger are one input.
const BUTTONS: readonly (PadInput | null)[] = [
  'south',
  'east',
  'west',
  'north',
  'L',
  'R',
  'L',
  'R',
  'minus',
  'plus',
  null,
  'R-press',
  'D-up',
  'D-down',
  'D-left',
  'D-right',
];

const DEADZONE = 0.15; // of a stick's travel, as resting drift
const NUDGE = 0.6; // of the left stick's travel one way, to count as pushed that way (`L-left`...)
const PRESSED = 0.5; // of an analog button's travel (a trigger's)

export interface Stick {
  x: number; // -1 left to 1 right
  y: number; // -1 down to 1 up
}

export class Pad {
  readonly held = new Set<PadInput>();
  left: Stick = { x: 0, y: 0 };
  right: Stick = { x: 0, y: 0 };

  // Reads the pad: the inputs that went down since the last read, and whether anything on it is
  // in use (a button held or a stick off rest).
  read(): { pressed: PadInput[]; active: boolean } {
    const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard');
    if (!pad) {
      this.held.clear();
      this.left = this.right = { x: 0, y: 0 };
      return { pressed: [], active: false };
    }
    this.left = stick(pad.axes[0], pad.axes[1]);
    this.right = stick(pad.axes[2], pad.axes[3]);
    const now = new Set<PadInput>();
    pad.buttons.forEach((button, i) => {
      const input = BUTTONS[i];
      if (input && button.value > PRESSED) now.add(input);
    });
    if (this.left.x < -NUDGE) now.add('L-left');
    if (this.left.x > NUDGE) now.add('L-right');
    if (this.left.y > NUDGE) now.add('L-up');
    if (this.left.y < -NUDGE) now.add('L-down');
    const pressed = [...now].filter((input) => !this.held.has(input));
    this.held.clear();
    for (const input of now) this.held.add(input);
    const moved = [this.left, this.right].some(({ x, y }) => x !== 0 || y !== 0);
    return { pressed, active: now.size > 0 || moved };
  }
}

// A stick's axes with its resting drift taken out and the rest stretched back to full travel.
function stick(x = 0, y = 0): Stick {
  const length = Math.hypot(x, y);
  if (length < DEADZONE) return { x: 0, y: 0 };
  const k = Math.min(1, (length - DEADZONE) / (1 - DEADZONE)) / length;
  return { x: x * k, y: -y * k };
}
