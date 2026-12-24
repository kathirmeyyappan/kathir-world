// Weapons: the items a player holds. One at a time; chat commands swap freely, except that a look
// may come with one of its own (AvatarSpec.item: a dragon's breath), held for good while it's worn.
// Gear (sim/gear.ts) is the other kind of item, worn in its own slot beside the weapon. Adding a weapon means adding a row here, a shape in the client's Weapons.ts (a hold weapon
// with an element gets a tank and a jet in that element's colours too), a sound in the client's
// ITEM_SOUNDS, and nothing on the wire: every item action travels inside the input frame.
import { CHILL_SECONDS, TICK_RATE } from './constants';
import { actionHelp, plain } from './controls';
import { headshotRange } from './health';

export type ItemId = 'gun' | 'sniper' | 'flamethrower' | 'ice-blower' | 'firebreath' | 'frostbreath';

// Things an item, or a player's class (classes.ts), can do. Each is bound to a key and a touch button
// (controls.ts) and reported in InputFrame.actions:
//   tap     fires on the press (the first tick the action is held), then the cooldown
//   hold    works while held, burning fuel: a flamethrower fires every cooldown, a jetpack pushes every tick
//   toggle  a state the client flips and reports while on (the sniper's scope)
// The swaps are a climber's, not an item's: a tap to go round a ladder to its other face by its
// left or its right (walker.ts). The run is a walker's too, held: its walk at RUN_MULTIPLIER
// (walker.ts). The crouch, the pound, the strike, the tongue and the float are a look's own moves (avatars.ts).
// The brake, the drift and getting out are a kart driver's (vehicles/garage.ts).
export type ItemAction =
  | 'shoot'
  | 'scope'
  | 'thrust'
  | 'roar-1'
  | 'roar-2'
  | 'roar-3'
  | 'swap-left'
  | 'swap-right'
  | 'run'
  | 'pound'
  | 'crouch'
  | 'strike'
  | 'tongue'
  | 'float'
  | 'brake'
  | 'drift'
  | 'exit';
export type ActionMode = 'tap' | 'hold' | 'toggle';

export type ActionModes = Partial<Record<ItemAction, ActionMode>>;

// How a shot finds its targets. hitscan: one ray, nearest player, headshots count. cone: every
// player inside the cone, flat damage.
export type FireShape = { kind: 'hitscan' } | { kind: 'cone'; halfAngle: number };

// What a hold weapon sprays: the client's jet in the element's colours, and what a hit does besides
// its damage (ice chills, constants.ts).
export type Element = 'fire' | 'ice';

export interface ItemSpec {
  id: ItemId;
  name: string; // what the hint calls it
  range: number; // metres a shot can reach
  damage: number; // hearts a hit takes; hitscan headshots multiply it (health.ts)
  cooldownTicks: number; // between shots, or between damage ticks while holding
  actions: ActionModes;
  fire: FireShape;
  element: Element | null; // what it sprays; null for bullets
  shatters: boolean; // whether a hit of it shatters a dragon's crystal (dragon.ts hurt): a bullet does, a spray washes over one
  fireNeedsScope: boolean; // can only shoot while scoped
  fuelSeconds: number | null; // hold items: seconds of continuous fire from full; refills at FUEL_REFILL_RATE
  own: boolean; // a look's own (a dragon's breath): never drawn by command, tagged, listed or shown in a hand
  blurb: string; // one plain line for the commands menu
}

export const ITEMS: Record<ItemId, ItemSpec> = {
  gun: {
    id: 'gun',
    name: 'gun',
    range: 20,
    damage: 2,
    cooldownTicks: 7,
    actions: { shoot: 'tap' },
    fire: { kind: 'hitscan' },
    element: null,
    shatters: true,
    fireNeedsScope: false,
    fuelSeconds: null,
    own: false,
    blurb: 'equip a handgun.',
  },
  sniper: {
    id: 'sniper',
    name: 'sniper',
    range: 1000, // past what a scope sees through the fog (SCOPED_SIGHT): a shot into it still lands
    damage: 4,
    cooldownTicks: 30,
    actions: { shoot: 'tap', scope: 'toggle' },
    fire: { kind: 'hitscan' },
    element: null,
    shatters: true,
    fireNeedsScope: true,
    fuelSeconds: null,
    own: false,
    blurb: 'equip a sniper rifle.',
  },
  flamethrower: {
    id: 'flamethrower',
    name: 'flamethrower',
    range: 20,
    damage: 0.5,
    cooldownTicks: 5,
    actions: { shoot: 'hold' },
    fire: { kind: 'cone', halfAngle: Math.PI / 8 },
    element: 'fire',
    shatters: false,
    fireNeedsScope: false,
    fuelSeconds: 7.5,
    own: false,
    blurb: 'equip a flamethrower.',
  },
  // The flamethrower's twin, spraying ice at half its burn: a touch also chills for CHILL_SECONDS
  // (constants.ts).
  'ice-blower': {
    id: 'ice-blower',
    name: 'ice blower',
    range: 20,
    damage: 0.25,
    cooldownTicks: 5,
    actions: { shoot: 'hold' },
    fire: { kind: 'cone', halfAngle: Math.PI / 8 },
    element: 'ice',
    shatters: false,
    fireNeedsScope: false,
    fuelSeconds: 7.5,
    own: false,
    blurb: 'equip an ice blower.',
  },
  // A dragon's: the flamethrower's burn and tank from a mouth, in a cone four times as wide.
  firebreath: {
    id: 'firebreath',
    name: 'fire breath',
    range: 30,
    damage: 0.5,
    cooldownTicks: 5,
    actions: { shoot: 'hold' },
    fire: { kind: 'cone', halfAngle: Math.PI / 5 },
    element: 'fire',
    shatters: false,
    fireNeedsScope: false,
    fuelSeconds: 7.5,
    own: true,
    blurb: 'breathe fire.',
  },
  // Colgera's: the ice blower's chill from a mouth, in the firebreath's cone.
  frostbreath: {
    id: 'frostbreath',
    name: 'frost breath',
    range: 30,
    damage: 0.5,
    cooldownTicks: 5,
    actions: { shoot: 'hold' },
    fire: { kind: 'cone', halfAngle: Math.PI / 5 },
    element: 'ice',
    shatters: false,
    fireNeedsScope: false,
    fuelSeconds: 7.5,
    own: true,
    blurb: 'breathe frost.',
  },
};

export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];
export const FUEL_REFILL_RATE = 7.5 / 25; // of the burn rate: a 7.5 s tank takes 25 s to refill

// What a player is holding, until they draw another or die. `locked` (a look's own item) can't be
// put down; `fuel` is seconds of fire left for hold items, null otherwise.
export interface ItemState {
  id: ItemId;
  locked: boolean;
  fuel: number | null;
}

export function createItem(id: ItemId, locked: boolean): ItemState {
  return { id, locked, fuel: ITEMS[id].fuelSeconds };
}

export function isItemId(v: unknown): v is ItemId {
  return typeof v === 'string' && Object.hasOwn(ITEMS, v);
}

export function isItemAction(v: unknown): v is ItemAction {
  return (
    v === 'shoot' ||
    v === 'scope' ||
    v === 'thrust' ||
    v === 'roar-1' ||
    v === 'roar-2' ||
    v === 'roar-3' ||
    v === 'swap-left' ||
    v === 'swap-right' ||
    v === 'run' ||
    v === 'pound' ||
    v === 'crouch' ||
    v === 'strike' ||
    v === 'tongue' ||
    v === 'float' ||
    v === 'brake' ||
    v === 'drift' ||
    v === 'exit'
  );
}

// A tank after `dt` seconds: down while `burning`, back up at FUEL_REFILL_RATE of the burn rate
// while `refilling`, kept between empty and `full` (float slop near empty counts as empty).
export function nextFuel(fuel: number, full: number, burning: boolean, refilling: boolean, dt: number): number {
  const next = burning ? fuel - dt : refilling ? Math.min(full, fuel + dt * FUEL_REFILL_RATE) : fuel;
  return next < 1e-9 ? 0 : next;
}

// "click to shoot, F to scope", for chat notices.
export function itemHelp(id: ItemId, sep = ', '): string {
  return plain(actionHelp(ITEMS[id].actions, 'keyboard', sep));
}

// "range: 20m, dmg: 2 (headshot 4-6)" or "range: 10m, dps: 1, chills 5s": the numbers that
// matter, for the hint bar. Derived from the spec so it can't drift from what the Room does.
export function itemStats(id: ItemId): string {
  const spec = ITEMS[id];
  const parts = [`range: ${spec.range}m`];
  if (spec.actions.shoot === 'hold') parts.push(`dps: ${round((spec.damage * TICK_RATE) / spec.cooldownTicks)}`);
  else
    parts.push(
      `dmg: ${spec.damage}${spec.fire.kind === 'hitscan' ? ` (headshot ${headshotRange(spec).join('-')})` : ''}`,
    );
  if (spec.element === 'ice') parts.push(`chills ${CHILL_SECONDS}s`);
  return parts.join(', ');
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

export function holding(item: ItemState | null, id?: ItemId): item is ItemState {
  return item !== null && (id === undefined || item.id === id);
}
