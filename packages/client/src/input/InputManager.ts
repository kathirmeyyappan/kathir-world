// Collects keyboard, mouse, touch and gamepad input into a per-tick InputFrame.
// Look (yaw/pitch) is integrated here every frame; movement and jump are sampled per tick.
// Keys, touch buttons and a pad's buttons are read as the controls they're bound to (the shared
// package's `CONTROLS`), so nothing past here knows which did it, and whichever was used last is
// the device every hint names (`useDevice`).
import {
  CONTROLS,
  MAX_PITCH,
  SHORT_HOP,
  TICK_RATE,
  type Control,
  type InputFrame,
  type ItemAction,
} from '@world/shared';
import { useDevice } from './controls';
import { Pad, type Stick } from './Pad';

const LOOK_SENSITIVITY = 0.002;
const TOUCH_LOOK_MULTIPLIER = 3; // a thumb travels far fewer pixels than a mouse
// Chrome can report one enormous movementX/Y right after the pointer locks (the distance the
// cursor travelled while unlocked, or a synthetic jump), which reads as the view snapping to a
// random direction. Motion inside this window after a lock change is dropped, and any single
// event past this many pixels is treated as such a glitch, not a flick.
const LOCK_SETTLE_MS = 150;
const MAX_EVENT_MOTION = 400;
const LEAN_PX = 32; // the mouse's travel from the middle to leaning all the way over
const STICK_LEAN = 0.75; // of the right stick's travel, to lean all the way over
const REST_MS = 350; // the mouse still or the stick let go this long lets the lean go, so letting go of everything at once still picks
const SPRING = 18; // how fast a lean let go comes back to the middle, 1/s
const SETTLED = 0.02; // of a lean, near enough the middle to be there
const NUDGE_PX = 3; // the mouse's travel in a frame that takes hold of a lean on its way back
const PAD_LOOK_SPEED = 3.2; // rad/s the view turns with the right stick full over, before its curve

// How a frame's movement is read: a walker's one direction, no faster on a diagonal; a dragon's
// keys each a control of its own (its throttle and its roars), flat out at once; or a kart's gas
// and brake with its wheel on the steering.
export type Steering = 'walk' | 'fly' | 'drive';

// From a fixed camera, a push of the movement keys that weakens to under this share of what it
// was (one key of two let go) points the look only once it has lasted this many ticks: two keys are
// never let go on the same tick, and letting go of a diagonal should leave the look on it.
const LET_GO = { share: 0.8, ticks: 3 };

export class InputManager {
  yaw = 0;
  pitch = 0;
  // The yaw of a camera that stands still while its player watches their body from it, or null:
  // the view is the look's own. From such a camera the look is the way the movement keys point
  // across its picture, level, kept while none is held, and nothing else turns it.
  fixedCamera: number | null = null;
  private push = 0; // how hard the movement keys pushed as they last pointed the look from one
  private weaker = 0; // ticks they've pushed less hard than that since
  lookScale = 1; // <1 while scoped
  joystick = { x: 0, y: 0 };
  // While something is picked by leaning toward it (the item wheel), which way and how far, up to 1:
  // the mouse and the right stick move this and leave the look alone. Null the rest of the time.
  lean: Stick | null = null;
  private leaned = -Infinity; // when the mouse or the stick last moved it
  private stickLeaned = -Infinity; // when the right stick was last all the way over
  private stickSpent = false; // the right stick is still over from a lean, and turns nothing until it's let go
  pointerLocked = false;
  fireHeld = false; // mouse button while the pointer is locked, or the touch FIRE button
  // A control pressed afresh by a key or a pad, blocked or not (a key held down repeats into none):
  // what opens and closes the menu, the commands and the like, whatever has the mouse.
  onPress?: (control: Control) => void;

  private readonly keys = new Set<string>(); // KeyboardEvent codes held
  private readonly buttons = new Set<string>(); // touch buttons held
  private readonly pad = new Pad();
  private lastUpdate = performance.now();
  private readonly pressed = new Set<Control>(); // controls pressed since the last sample
  private jumpHeld: number | null = null; // samples the jump key has been down since its press; null while it's up
  private lookDx = 0;
  private lookDy = 0;
  private blocked = false;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private lockChangedAt = -Infinity;

  constructor(canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => {
      if (isTyping(e)) return;
      useDevice('keyboard');
      if (!e.repeat) for (const control of CONTROLS_BY_KEY.get(e.code) ?? []) this.onPress?.(control);
      if (this.blocked) return;
      if (e.code === 'Space' || e.code === 'Tab' || e.code.startsWith('Arrow')) e.preventDefault();
      this.keys.add(e.code);
      for (const control of CONTROLS_BY_KEY.get(e.code) ?? []) this.pressed.add(control);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('touchstart', () => useDevice('touch'), { capture: true, passive: true });
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('click', () => {
      if (!this.blocked && !this.pointerLocked) canvas.requestPointerLock?.();
    });
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === canvas;
      this.lockChangedAt = performance.now();
    });
    // Pointer events, not mouse events: Babylon preventDefaults every canvas pointerdown, which
    // suppresses the compatibility mousedown/mousemove/mouseup while a button is held (always in
    // Firefox, unlocked in Chrome). Touch has its own handlers below.
    document.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      if (e.movementX !== 0 || e.movementY !== 0) useDevice('keyboard');
      if (this.blocked) return;
      if (this.pointerLocked) {
        const sinceLock = performance.now() - this.lockChangedAt;
        const spike = Math.abs(e.movementX) > MAX_EVENT_MOTION || Math.abs(e.movementY) > MAX_EVENT_MOTION;
        if (sinceLock < LOCK_SETTLE_MS || spike) {
          if (spike)
            console.warn(
              `look: dropped a ${e.movementX},${e.movementY} px jump ${Math.round(sinceLock)} ms after pointer lock`,
            );
          return;
        }
        this.lookDx += e.movementX;
        this.lookDy += e.movementY;
      } else if (this.dragging) {
        this.lookDx += e.clientX - this.lastX;
        this.lookDy += e.clientY - this.lastY;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
      }
    });
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || this.blocked || e.pointerType === 'touch') return;
      if (this.pointerLocked) this.fireHeld = true;
      else {
        this.dragging = true;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
      }
    });
    const release = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return; // the touch FIRE button owns fireHeld on touch
      this.dragging = false;
      this.fireHeld = false;
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);

    let touchId: number | null = null;
    canvas.addEventListener('touchstart', (e) => {
      for (const t of Array.from(e.touches)) {
        if (t.clientX > window.innerWidth * 0.3) {
          touchId = t.identifier;
          this.lastX = t.clientX;
          this.lastY = t.clientY;
          break;
        }
      }
    });
    canvas.addEventListener('touchmove', (e) => {
      for (const t of Array.from(e.touches)) {
        if (t.identifier === touchId) {
          this.lookDx += (t.clientX - this.lastX) * TOUCH_LOOK_MULTIPLIER;
          this.lookDy += (t.clientY - this.lastY) * TOUCH_LOOK_MULTIPLIER;
          this.lastX = t.clientX;
          this.lastY = t.clientY;
        }
      }
    });
    canvas.addEventListener('touchend', (e) => {
      for (const t of Array.from(e.changedTouches)) if (t.identifier === touchId) touchId = null;
    });
  }

  setBlocked(blocked: boolean): void {
    this.blocked = blocked;
    if (blocked) {
      this.keys.clear();
      this.buttons.clear();
      this.pressed.clear();
      this.fireHeld = false;
      this.lookDx = this.lookDy = 0;
      this.dragging = false;
    }
  }

  // The touch button `control` is on, held down or let go: holding it holds every control on it.
  hold(control: Control, held: boolean): void {
    const button = CONTROLS[control].touch;
    if (button === null) return;
    if (!held) this.buttons.delete(button);
    else if (!this.blocked && !this.buttons.has(button)) {
      this.buttons.add(button);
      this.pressButton(button);
    }
  }

  // The touch button `control` is on, tapped: a latching one turns on or off, any other is pressed once.
  press(control: Control): void {
    const { touch: button, latches } = CONTROLS[control];
    if (button === null) return;
    if (latches) this.hold(control, !this.buttons.has(button));
    else if (!this.blocked) this.pressButton(button);
  }

  private pressButton(button: string): void {
    for (const control of CONTROLS_BY_BUTTON.get(button) ?? []) this.pressed.add(control);
  }

  // Once per rendered frame: read the pad, and fold the mouse's motion and the right stick's turn
  // into the view angles.
  update(): void {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastUpdate) / 1000);
    this.lastUpdate = now;
    this.readPad(dt, now);
    if (this.lean) this.leanMouse(this.lean, now, dt);
    else if (this.fixedCamera === null) {
      const k = LOOK_SENSITIVITY * this.lookScale;
      this.yaw += this.lookDx * k;
      this.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.pitch + this.lookDy * k));
    }
    this.lookDx = this.lookDy = 0;
  }

  // Starts a lean from the middle, or ends it.
  setLeaning(on: boolean): void {
    if (on === (this.lean !== null)) return;
    this.lean = on ? { x: 0, y: 0 } : null;
    this.stickLeaned = -Infinity;
    if (!on) this.stickSpent = true;
  }

  // The mouse's lean goes with it, and whatever leaned, it springs back to the middle once let go.
  private leanMouse(lean: Stick, now: number, dt: number): void {
    const out = Math.hypot(lean.x, lean.y);
    const springing = out > 0 && now - this.leaned > REST_MS;
    if (Math.hypot(this.lookDx, this.lookDy) > (springing ? NUDGE_PX : 0)) {
      const x = lean.x + this.lookDx / LEAN_PX;
      const y = lean.y - this.lookDy / LEAN_PX;
      const over = Math.max(1, Math.hypot(x, y));
      this.lean = { x: x / over, y: y / over };
      this.leaned = now;
    } else if (springing) {
      const left = out < SETTLED ? 0 : Math.exp(-SPRING * dt);
      this.lean = { x: lean.x * left, y: lean.y * left };
    }
  }

  // The right stick's lean is where it's held, but not followed back as it's let go.
  private leanStick({ x, y }: Stick, now: number): void {
    const over = Math.hypot(x, y);
    if (over >= STICK_LEAN) {
      this.lean = { x: x / over, y: y / over };
      this.leaned = this.stickLeaned = now;
    } else if (over > 0 && now - this.stickLeaned > REST_MS) {
      this.lean = { x, y };
      this.leaned = now;
    }
  }

  // The pad's presses as controls, and its right stick turning the view: faster the further over,
  // on a curve so a small push aims finely.
  private readPad(dt: number, now: number): void {
    const { pressed, active } = this.pad.read();
    if (active) useDevice('pad');
    if (import.meta.env.DEV && pressed.length > 0) console.debug('pad:', pressed.join(' '));
    for (const input of pressed)
      for (const control of CONTROLS_BY_PAD.get(input) ?? []) {
        this.onPress?.(control);
        if (!this.blocked) this.pressed.add(control);
      }
    if (this.blocked) return;
    const { x, y } = this.pad.right;
    if (this.lean) return this.leanStick(this.pad.right, now);
    if (x === 0 && y === 0) this.stickSpent = false;
    if (this.stickSpent) return;
    const turn = (PAD_LOOK_SPEED * dt) / LOOK_SENSITIVITY;
    this.lookDx += Math.sign(x) * x * x * turn;
    this.lookDy -= Math.sign(y) * y * y * turn;
  }

  // Whether any key, touch button or pad input bound to the control is held.
  isDown(control: Control): boolean {
    const { keys, touch, pad } = CONTROLS[control];
    return (
      keys.some((code) => this.keys.has(code)) ||
      (touch !== null && this.buttons.has(touch)) ||
      (!this.blocked && pad.some((input) => this.pad.held.has(input)))
    );
  }

  // Whether the control was pressed since the last sample, so a tap shorter than a tick still counts.
  wasPressed(control: Control): boolean {
    return this.pressed.has(control);
  }

  // Once per sim tick: everything the server needs to move us, plus the item actions in play.
  sampleFrame(
    seq: number,
    reading: string | null,
    actions: ItemAction[],
    view: number | undefined,
    steering: Steering,
  ): InputFrame {
    const stick = this.blocked ? { x: 0, y: 0 } : this.pad.left;
    let mx = this.joystick.x + stick.x + axis(this.isDown('right'), this.isDown('left'));
    let my =
      this.joystick.y +
      (steering === 'drive' ? Number(this.isDown('gas')) : stick.y + axis(this.isDown('forward'), this.isDown('back')));
    const len = Math.hypot(mx, my);
    if (steering !== 'walk') {
      mx = Math.max(-1, Math.min(1, mx));
      my = Math.max(-1, Math.min(1, my));
    } else if (len > 1) {
      mx /= len;
      my /= len;
    }
    if (this.fixedCamera !== null) {
      this.weaker = len > 0 && len < LET_GO.share * this.push ? this.weaker + 1 : 0;
      if (len === 0) this.push = 0;
      else if (this.weaker === 0 || this.weaker > LET_GO.ticks) {
        this.yaw = this.fixedCamera + Math.atan2(mx, my);
        this.push = len;
        this.weaker = 0;
      }
      this.pitch = 0;
      my = Math.hypot(mx, my);
      mx = 0;
    }
    const jump = this.wasPressed('jump');
    // A key held repeats its press, so a tap is timed from the press that found it up.
    if (jump && this.jumpHeld === null) this.jumpHeld = 0;
    let shortHop = false;
    if (this.jumpHeld !== null && this.isDown('jump')) this.jumpHeld += 1;
    else if (this.jumpHeld !== null) {
      shortHop = this.jumpHeld < Math.round(SHORT_HOP * TICK_RATE);
      this.jumpHeld = null;
    }
    this.pressed.clear();
    return { seq, mx, my, yaw: this.yaw, pitch: this.pitch, jump, shortHop, reading, actions, view };
  }
}

// Which controls each key and each touch button is bound to.
const CONTROLS_BY_KEY = groupBy((control) => CONTROLS[control].keys);
const CONTROLS_BY_PAD = groupBy((control) => CONTROLS[control].pad);
const CONTROLS_BY_BUTTON = groupBy((control) => {
  const { touch } = CONTROLS[control];
  return touch === null ? [] : [touch];
});

function groupBy(inputs: (control: Control) => readonly string[]): Map<string, Control[]> {
  const map = new Map<string, Control[]>();
  for (const control of Object.keys(CONTROLS) as Control[])
    for (const input of inputs(control)) map.set(input, [...(map.get(input) ?? []), control]);
  return map;
}

// Two opposing keys as one axis: 1, -1, or 0 for both or neither.
function axis(plus: boolean, minus: boolean): number {
  return Number(plus) - Number(minus);
}

function isTyping(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA');
}
