// A pad's way through whatever card is up (the menu, the commands, a cube's card, the death screen):
// a highlight on one of its buttons, moved to the nearest one the way the stick or D-pad is pushed,
// and pressed by the confirm button. A card is any element marked `data-pad-card`; of those showing,
// the one drawn on top is the one moved through. The highlight goes where the Tab key would (so not
// a scroll rail's arrows, which are the mouse's), starts in the part of a card marked
// `data-pad-start` (the menu's tabs, the commands card's commands), and shows only while the pad
// is what the player last used (styles.css), so the mouse and keys work the card as they always do.
import type { Control } from '@world/shared';
import { device } from '../input/controls';

type Way = 'up' | 'down' | 'left' | 'right';

export const NAV: Partial<Record<Control, Way>> = {
  'nav-up': 'up',
  'nav-down': 'down',
  'nav-left': 'left',
  'nav-right': 'right',
};

const OFF_COURSE = 1e5; // added to a candidate's distance when it lies off at more than 45°

const PRESSABLE = 'button, a[href], input, select, textarea, [tabindex]';

export class PadCursor {
  private at: HTMLElement | null = null;
  private shown: HTMLElement | null = null; // the card on top as of the last frame

  // Once a frame: a card that comes up starts afresh, on its first button if the pad is in use.
  update(): void {
    const card = this.card();
    if (card === this.shown) return;
    this.shown = card;
    this.light(card && device() === 'pad' ? start(card) : null);
  }

  // The card on top, if one is showing.
  card(): HTMLElement | null {
    const shown = [...document.querySelectorAll<HTMLElement>('[data-pad-card]')].filter((el) => el.checkVisibility());
    return shown.sort((a, b) => zIndex(b) - zIndex(a))[0] ?? null;
  }

  // The highlight one step that way; with none yet, the first press only puts it on its first button.
  move(way: Way): void {
    const card = this.card();
    if (!card) return;
    const from = this.within(card);
    if (!from) return this.light(start(card));
    const next = nearest(from, pressables(card), way);
    if (next) this.light(next);
  }

  // Presses what the highlight is on: a field takes the keys, anything else is clicked.
  press(): void {
    const card = this.card();
    if (!card) return;
    const at = this.within(card);
    if (!at) return this.light(start(card));
    if (at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement) at.focus();
    else at.click();
  }

  // The highlighted element if it's still a button showing on this card.
  private within(card: HTMLElement): HTMLElement | null {
    return this.at && card.contains(this.at) && usable(this.at) ? this.at : null;
  }

  private light(el: HTMLElement | null): void {
    this.at?.classList.remove('pad-at');
    this.at = el;
    el?.classList.add('pad-at');
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}

function start(card: HTMLElement): HTMLElement | null {
  const marked = card.querySelector<HTMLElement>('[data-pad-start]');
  return pressables(marked ?? card)[0] ?? pressables(card)[0] ?? null;
}

function pressables(card: HTMLElement): HTMLElement[] {
  return [...card.querySelectorAll<HTMLElement>(PRESSABLE)].filter(usable);
}

function usable(el: HTMLElement): boolean {
  return (
    el.tabIndex >= 0 &&
    !(el as HTMLButtonElement).disabled &&
    el.checkVisibility({ visibilityProperty: true }) &&
    el.getClientRects().length > 0
  );
}

// Of the candidates wholly past `from` that way, the nearest: the gap to them that way, and twice the
// gap across it (none for two that overlap across it, as a wide row under a narrow button does), so
// the highlight keeps to a row or a column where it can; one further across than along (off at more
// than 45°) only where none lies nearer that way.
function nearest(from: HTMLElement, candidates: HTMLElement[], way: Way): HTMLElement | null {
  const a = from.getBoundingClientRect();
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const el of candidates) {
    if (el === from) continue;
    const b = el.getBoundingClientRect();
    const along = { up: a.top - b.bottom, down: b.top - a.bottom, left: a.left - b.right, right: b.left - a.right }[
      way
    ];
    const across =
      way === 'up' || way === 'down'
        ? apart(a.left, a.right, b.left, b.right)
        : apart(a.top, a.bottom, b.top, b.bottom);
    if (along < -1) continue;
    const score = along + 2 * across + (across > along ? OFF_COURSE : 0);
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  return best;
}

// The gap between two spans on one axis, none where they overlap.
function apart(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, b0 - a1, a0 - b1);
}

function zIndex(el: HTMLElement): number {
  return Number(getComputedStyle(el).zIndex) || 0;
}
