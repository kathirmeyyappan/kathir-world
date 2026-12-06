// The music playing (game/Conductor.ts), credited beside a spinning disc: in the menu's head, and on
// a mouse device under the corner's buttons.
import type { Credit } from '../audio/music';

const DISC = `<svg class="disc" viewBox="0 0 16 16" aria-hidden="true">
<circle cx="8" cy="8" r="7.5" fill="#c9d1dc"/>
<path d="M8 8 L8 0.5 A7.5 7.5 0 0 1 15.5 8 Z" fill="#9ad7ff"/>
<path d="M8 8 L8 15.5 A7.5 7.5 0 0 1 0.5 8 Z" fill="#f6a8ff"/>
<circle cx="8" cy="8" r="2.6" fill="#5b6472"/>
<circle cx="8" cy="8" r="1.1" fill="#05070c"/>
</svg>`;

export class NowPlaying {
  readonly el = document.createElement('div');
  private shown: Credit | null = null;

  constructor() {
    this.el.className = 'now-playing hidden';
  }

  set(credit: Credit | null): void {
    if (credit === this.shown) return;
    this.shown = credit;
    this.el.classList.toggle('hidden', !credit);
    if (!credit) return;
    const text = document.createElement('span');
    text.append(Object.assign(document.createElement('b'), { textContent: credit.title }), ` from ${credit.from}`);
    this.el.innerHTML = DISC;
    this.el.append(text);
  }
}
