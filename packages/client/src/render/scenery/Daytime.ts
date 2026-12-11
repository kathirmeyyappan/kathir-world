// The time of day the world is drawn at, following what the room says (the shared package's
// modes/scenery.ts) no faster than the eye takes: the clock's dawn and dusk are followed as they
// come, and a change all at once (a game's own scenery as it starts, the lobby's as it's back)
// is eased over a few seconds. One kind of day turns into another by way of night, where the day's
// ground doesn't show, so nothing is ever seen to swap.
import { daylightAt, type DayId, type Scenery } from '@world/shared';

const LIGHT_PER_SECOND = 0.4; // the most the light changes
const SUN_PER_SECOND = 0.25; // and the sun moves, of its whole way over

export class Daytime {
  day: DayId;
  light: number;
  sun: number;
  moon: number;

  // Begins as the room has it, with nothing to ease from.
  constructor(scenery: Scenery, tick: number) {
    const now = daylightAt(scenery, tick);
    this.day = scenery.day;
    this.light = now.light;
    this.sun = now.sun;
    this.moon = now.moon;
  }

  follow(scenery: Scenery, tick: number, dt: number): void {
    const want = daylightAt(scenery, tick);
    const other = scenery.day !== this.day;
    const light = other ? 0 : want.light;
    this.light = toward(this.light, light, LIGHT_PER_SECOND * dt);
    if (other && this.light === 0) this.day = scenery.day;
    // With no day to come, the sun goes down on whichever side it's nearer.
    const sun = light > 0 ? want.sun : Math.round(this.sun);
    this.sun = this.light === 0 ? want.sun : toward(this.sun, sun, SUN_PER_SECOND * dt);
    this.moon = want.moon;
  }
}

function toward(from: number, to: number, most: number): number {
  return from + Math.max(-most, Math.min(most, to - from));
}
