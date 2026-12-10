// The music playing (game/Conductor.ts), credited beside a spinning disc: in the menu's head, and on
// a mouse device under the corner's buttons.
import { creditLine, type Credit } from '@world/shared';

const DISC = `<svg class="disc" viewBox="0 0 16 16" aria-hidden="true">
<circle cx="8" cy="8" r="7.5" fill="#c9d1dc"/>
<path d="M8 8 L8 0.5 A7.5 7.5 0 0 1 15.5 8 Z" fill="#9ad7ff"/>
<path d="M8 8 L8 15.5 A7.5 7.5 0 0 1 0.5 8 Z" fill="#f6a8ff"/>
<circle cx="8" cy="8" r="2.6" fill="#5b6472"/>
<circle cx="8" cy="8" r="1.1" fill="#05070c"/>
</svg>`;

const SCROLL_SPEED = 30; // px/s

export class NowPlaying {
  readonly el = document.createElement('div');
  private readonly track = document.createElement('div');
  private readonly line = document.createElement('span');
  private shown: Credit | null = null;

  constructor() {
    this.el.className = 'now-playing hidden';
    this.el.innerHTML = DISC;
    this.track.className = 'track';
    this.track.append(this.line);
    const credit = document.createElement('div');
    credit.className = 'credit';
    credit.append(Object.assign(document.createElement('small'), { textContent: 'now playing' }), this.track);
    this.el.append(credit);
    new ResizeObserver(() => this.fit()).observe(this.track);
  }

  set(credit: Credit | null): void {
    if (credit === this.shown) return;
    this.shown = credit;
    this.el.classList.toggle('hidden', !credit);
    if (!credit) return;
    this.line.replaceChildren(
      Object.assign(document.createElement('b'), { textContent: credit.title }),
      ` ${creditLine(credit)}`,
    );
    this.fit();
  }

  // A credit too long for its line scrolls to its end and back.
  private fit(): void {
    const over = this.line.scrollWidth - this.track.clientWidth;
    const scrolls = over > 0 && this.track.clientWidth > 0;
    this.track.classList.toggle('scrolls', scrolls);
    this.line.style.setProperty('--over', `${-Math.max(over, 0)}px`);
    this.line.style.setProperty('--scroll', `${2 + over / SCROLL_SPEED}s`);
  }
}
