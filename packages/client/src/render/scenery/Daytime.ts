// The time of day the world is drawn at, following what the room says (the shared package's
// modes/scenery.ts) no faster than the eye takes: the clock's dawn and dusk are followed as they
// come, and a change all at once (a game's own scenery as it starts, the lobby's as it's back)
// is eased over a few seconds. One kind of day turns into another by way of night, where the day's
// ground doesn't show, so nothing is ever seen to swap.
import { dayAt, daylightAt, type DayId, type Scenery } from '@world/shared';

const LIGHT_PER_SECOND = 0.4; // the most the light changes
const ACROSS_PER_SECOND = 0.25; // and the sun or the moon moves, of its whole way over

export class Daytime {
  day: DayId;
  light: number;
  sun: number;
  moon: number;

  // Begins as the room has it, with nothing to ease from.
  constructor(scenery: Scenery, tick: number) {
    const now = daylightAt(scenery, tick);
    this.day = dayAt(scenery, tick);
    this.light = now.light;
    this.sun = now.sun;
    this.moon = now.moon;
  }

  follow(scenery: Scenery, tick: number, dt: number): void {
    const want = daylightAt(scenery, tick);
    const day = dayAt(scenery, tick);
    const other = day !== this.day;
    const light = other ? 0 : want.light;
    this.light = toward(this.light, light, LIGHT_PER_SECOND * dt);
    if (other && this.light === 0) this.day = day;
    this.sun = across(this.sun, other ? 0 : want.sun, dt);
    this.moon = across(this.moon, want.moon, dt);
  }
}

// The sun or the moon a moment on, `now` through its time up and wanted at `want`: one that's down
// is wherever it's wanted at once, and one that's to be down goes down on whichever side it's nearer.
function across(now: number, want: number, dt: number): number {
  if (now <= 0 || now >= 1) return want;
  return toward(now, want > 0 ? want : Math.round(now), ACROSS_PER_SECOND * dt);
}

function toward(from: number, to: number, most: number): number {
  return from + Math.max(-most, Math.min(most, to - from));
}
