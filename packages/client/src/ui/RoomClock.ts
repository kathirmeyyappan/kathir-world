// The time on the room's clock (the shared package's hourAt), beside the sun or the moon: in the
// menu's head, and on a mouse device in the corner over the music playing.
import { MOON, SUN, pixelSvg } from './pixelIcons';

const STEP = 15; // minutes it counts in

export interface ClockTime {
  hour: number; // from 0, midnight, up to 24
  day: boolean; // under the sun
}

export class RoomClock {
  readonly el = document.createElement('div');
  private readonly time = document.createElement('span');
  private shown = -1;

  constructor() {
    this.el.className = 'clock';
    this.el.append(pixelSvg(SUN, 'sun'), pixelSvg(MOON, 'moon'), this.time);
  }

  set({ hour, day }: ClockTime): void {
    this.el.classList.toggle('day', day);
    const minutes = Math.floor((hour * 60) / STEP) * STEP;
    if (minutes === this.shown) return;
    this.shown = minutes;
    this.time.textContent = clockText(hour);
  }
}

// An hour on the clock as it reads, to the quarter hour: 12:00 AM up to 11:45 PM.
export function clockText(hour: number): string {
  const minutes = Math.floor((hour * 60) / STEP) * STEP;
  const h = Math.floor(minutes / 60);
  return `${((h + 11) % 12) + 1}:${String(minutes % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
