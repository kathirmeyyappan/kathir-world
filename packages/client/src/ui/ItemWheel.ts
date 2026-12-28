// The item wheel: a ring of everything there is to equip, up while its control is held (on touch,
// from a tap on ITEMS to the next tap). Unequip has the bottom, always as big, and the rest share
// what's left clockwise from there, numbered. One is picked by letting go with the dot on it (the
// mouse or the right stick moves the dot, which springs back to the middle once they rest), by its
// number, or by a tap, and picking it only sends its chat command (`onPick`), so the Room's answer
// is the one it gives the command typed.
import { captive, classOf, paired, type PlayerState } from '@world/shared';
import type { Stick } from '../input/Pad';
import { equipment, type EquipmentId, type Row } from './commands';
import {
  CLOSE,
  FLAMETHROWER,
  ICE_BLOWER,
  JETPACK,
  PISTOL,
  PROHIBITED,
  RIFLE,
  pixelSvg,
  type PixelArt,
} from './pixelIcons';

// A dragon's breaths are its own, never drawn by command, so they're never on the wheel.
const ICONS: Record<EquipmentId, PixelArt | null> = {
  gun: PISTOL,
  sniper: RIFLE,
  flamethrower: FLAMETHROWER,
  'ice-blower': ICE_BLOWER,
  jetpack: JETPACK,
  unequip: PROHIBITED,
  firebreath: null,
  frostbreath: null,
};
const ICON_CLASSES = { f: 'flame', i: 'ice', r: 'red' };

// In the drawing's units, its middle at the origin. Angles are degrees clockwise from the top.
const OUTER = 196;
const INNER = 98;
const GAP = 6; // between two slices
const UNEQUIP_SPAN = 90;
const ICON_PIXEL = 2.5;
const CLOSE_PIXEL = 4;
const KNOB_REACH = INNER + 0.75 * (OUTER - INNER);

interface Slice {
  id: EquipmentId;
  row: Row;
  el: SVGGElement;
}

export class ItemWheel {
  private readonly el = document.getElementById('item-wheel')!;
  private readonly knob = svg('circle', { class: 'knob', r: 9 });
  private readonly slices: Slice[]; // by number: unequip, then the rest clockwise from it
  private readonly span: number; // of each but unequip
  private open = false;
  private pointed: Slice | null = null;
  private numbered = false; // picked by number since the control was pressed
  // Why the room's game refuses a row's command right now, or null (commands.ts `refusedBy`).
  refused: ((row: Row) => string | null) | null = null;
  onOpen: (() => void) | null = null;
  onPick: ((row: Row) => void) | null = null;
  onDismiss: (() => void) | null = null; // put away with its control still held: a tap, or nothing left to equip

  constructor() {
    const all = equipment();
    const things = [...all.filter(({ id }) => id === 'unequip'), ...all.filter(({ id }) => id !== 'unequip')];
    this.span = (360 - UNEQUIP_SPAN) / (things.length - 1);
    this.slices = things.map(({ id, name, row }, i) => {
      const from = i === 0 ? 180 - UNEQUIP_SPAN / 2 : 180 + UNEQUIP_SPAN / 2 + (i - 1) * this.span;
      return { id, row, el: sliceOf(name, ICONS[id], i, from, i === 0 ? UNEQUIP_SPAN : this.span) };
    });
    const ring = svg('svg', { viewBox: '-210 -210 420 420' });
    const cross = pixelSvg(CLOSE, 'cross');
    place(cross, CLOSE, 0, 0, CLOSE_PIXEL);
    ring.append(...this.slices.map(({ el }) => el), this.knob, cross);
    this.el.append(ring);
    // Taken on the touch, and kept from the mouse events that would follow it onto the world beneath.
    this.el.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
        const slice = this.slices.find(({ el }) => e.target instanceof Node && el.contains(e.target));
        this.set(false);
        this.onDismiss?.();
        if (slice) this.onPick?.(slice.row);
      },
      { passive: false },
    );
  }

  get isOpen(): boolean {
    return this.open;
  }

  // Whether there's anything on it for a body to equip: the Room refuses a dragon, a driver, either
  // of a pair and the eaten, and the room's game may refuse every slice.
  offers(me: PlayerState): boolean {
    if (!classOf(me.avatar).kit || me.riding || paired(me) || captive(me)) return false;
    return this.slices.some(({ row }) => !this.refused?.(row));
  }

  // Once a frame: whether the wheel's control is held, or null while the wheel can't be used, which
  // puts it away with nothing picked; which way the player leans; and their body.
  update(held: boolean | null, lean: Stick | null, me: PlayerState): void {
    if (!held) {
      const pick = held === false && this.open ? this.pointed : null;
      if (held === null && this.open) this.onDismiss?.();
      this.set(false);
      this.numbered = false;
      if (pick) this.onPick?.(pick.row);
      return;
    }
    if (this.numbered) return;
    this.set(true);
    const { x, y } = lean ?? { x: 0, y: 0 };
    this.knob.setAttribute('transform', `translate(${x * KNOB_REACH} ${-y * KNOB_REACH})`);
    const onRing = Math.hypot(x, y) * KNOB_REACH >= INNER;
    this.pointed = onRing ? this.at((Math.atan2(x, y) * 180) / Math.PI) : null;
    for (const slice of this.slices) {
      slice.el.classList.toggle('on', slice === this.pointed);
      slice.el.classList.toggle('held', slice.id === me.item?.id || slice.id === me.gear?.id);
      slice.el.classList.toggle('refused', (this.refused?.(slice.row) ?? null) !== null);
    }
  }

  // A number pressed with the control held: the wheel goes, and until the control is let go only
  // numbers pick, so a weapon and a jetpack are two numbers in one hold.
  pick(number: number): void {
    const slice = this.slices[number];
    if (!slice) return;
    this.set(false);
    this.numbered = true;
    this.onPick?.(slice.row);
  }

  private at(angle: number): Slice {
    const past = (angle - 180 - UNEQUIP_SPAN / 2 + 720) % 360;
    return this.slices[past < 360 - UNEQUIP_SPAN ? 1 + Math.floor(past / this.span) : 0];
  }

  private set(open: boolean): void {
    if (open === this.open) return;
    this.open = open;
    this.pointed = null;
    this.el.classList.toggle('hidden', !open);
    if (open) this.onOpen?.();
  }
}

function sliceOf(name: string, icon: PixelArt | null, number: number, from: number, span: number): SVGGElement {
  const middle = from + span / 2;
  const [out, sin, cos] = [(INNER + OUTER) / 2, Math.sin(rad(middle)), -Math.cos(rad(middle))];
  const g = svg('g', { class: 'slice' });
  g.style.setProperty('--out-x', `${sin * 8}px`); // the way it leans out when pointed at
  g.style.setProperty('--out-y', `${cos * 8}px`);
  g.append(svg('path', { d: wedge(from, from + span) }));
  const [x, y] = [sin * (out + 7), cos * (out + 7) - 5];
  if (icon) {
    const art = pixelSvg(icon, 'icon', ICON_CLASSES);
    place(art, icon, x, y, ICON_PIXEL);
    g.append(art);
  }
  const label = svg('text', { class: 'name', x, y: y + 31 });
  label.textContent = name;
  const digit = svg('text', { class: 'number', x, y: y - 20 });
  digit.textContent = number < 10 ? String(number) : '';
  g.append(label, digit);
  return g;
}

// A slice of the ring, its sides drawn in so two neighbours are GAP apart all the way along.
function wedge(from: number, to: number): string {
  const at = (r: number, angle: number, side: number) => {
    const a = rad(angle) + side * Math.asin(GAP / 2 / r);
    return `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`;
  };
  const large = to - from > 180 ? 1 : 0;
  return [
    `M${at(OUTER, from, 1)}`,
    `A${OUTER} ${OUTER} 0 ${large} 1 ${at(OUTER, to, -1)}`,
    `L${at(INNER, to, -1)}`,
    `A${INNER} ${INNER} 0 ${large} 0 ${at(INNER, from, 1)}Z`,
  ].join('');
}

// Centres pixel art on a spot, its pixels `size` units across.
function place(art: SVGSVGElement, rows: PixelArt, x: number, y: number, size: number): void {
  const [width, height] = [rows[0].length * size, rows.length * size];
  const box = { x: x - width / 2, y: y - height / 2, width, height };
  for (const [name, value] of Object.entries(box)) art.setAttribute(name, String(value));
}

function rad(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, String(value));
  return el;
}
