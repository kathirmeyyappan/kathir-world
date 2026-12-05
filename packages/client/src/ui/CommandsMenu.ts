// The commands card: every chat command (commands.ts) as a button. Toggled by the commands control,
// it frees the mouse, as the menu does, so a button can be clicked; what a press does is the game's
// (`onUse`, Game.useCommand). One that does nothing without its arguments is greyed, and one the
// room's game refuses greyed further. The close or the commands control closes it, as does a click beside the card or,
// on touch, any tap. Blocks game input while open, like the cube card.
import { kbd, nameOf } from '../input/controls';
import { IS_TOUCH, onTap } from '../input/touch';
import { commandSections, type Row, type Section } from './commands';
import { railScroll } from './scrollRail';

export class CommandsMenu {
  private readonly el = document.getElementById('commands')!;
  private readonly sections = commandSections();
  private readonly rows = this.sections.flatMap((s) => s.groups.flatMap((g) => g.rows)); // in the order of their buttons
  private readonly body: HTMLElement;
  private readonly jumps: HTMLElement[];
  private readonly parts: HTMLElement[];
  private open = false;
  // Why the room's game refuses a row's command right now, or null (commands.ts `refusedBy`).
  refused: ((row: Row) => string | null) | null = null;
  onUse: ((row: Row) => void) | null = null; // a button pressed
  onPoint: ((row: Row) => void) | null = null; // a button pointed at, before it's pressed
  onOpenChange: ((open: boolean) => void) | null = null;

  constructor() {
    // The body scrolls; the footer (guide note + close hint) stays put under it.
    this.el.innerHTML = cardHtml(this.sections);
    this.body = this.el.querySelector<HTMLElement>('.body')!;
    this.jumps = [...this.el.querySelectorAll<HTMLElement>('.jumps button')];
    this.parts = [...this.el.querySelectorAll<HTMLElement>('.part')];
    railScroll(this.body);
    this.body.addEventListener('scroll', () => this.light(), { passive: true });
    // The last section is at least as tall as the body, so jumping to it brings it to the top.
    new ResizeObserver(() => (this.parts.at(-1)!.style.minHeight = `${this.body.clientHeight}px`)).observe(this.body);
    if (IS_TOUCH) {
      // Every tap closes the card, a button's after it has done its work. The tap hides the card on
      // its up, so the mouse events the browser follows it with would land on the world beneath;
      // swipes still scroll.
      onTap(this.el, (e) => {
        const target = e.target instanceof Element ? e.target : null;
        const button = target?.closest<HTMLElement>('.cmd-button');
        const jump = target?.closest<HTMLElement>('.jumps button');
        if (button) this.press(button);
        else if (jump) this.jump(this.jumps.indexOf(jump));
        else this.set(false);
      });
      this.el.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch') e.preventDefault();
      });
    } else {
      // Under the menu's button, as it is (on touch, CMDS stands with CHAT instead).
      const opener = document.createElement('button');
      opener.className = 'corner-button';
      opener.innerHTML = `<span class="slash">/</span><span>COMMANDS</span>${kbd('commands')}`;
      opener.addEventListener('click', () => this.set(true));
      document.getElementById('room-panel')!.before(opener);
      this.el.addEventListener('click', (e) => {
        const target = e.target instanceof Element ? e.target : null;
        const button = target?.closest<HTMLElement>('.cmd-button');
        const jump = target?.closest<HTMLElement>('.jumps button');
        if (button) this.press(button);
        else if (jump) this.jump(this.jumps.indexOf(jump));
        else if (e.target === this.el) this.set(false); // beside the card: back to the world
      });
    }
    this.el.addEventListener('pointerover', (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLElement>('.cmd-button') : null;
      const row = button && this.rowOf(button);
      if (row) this.onPoint?.(row);
    });
  }

  get isOpen(): boolean {
    return this.open;
  }

  // The card is a little page: the arrows and W/S scroll it from the keyboard (Game.ts).
  scroll(dy: number): void {
    this.el.querySelector('.body')?.scrollBy({ top: dy });
  }

  // Scrolls the body so section `i` stands at its top.
  private jump(i: number): void {
    const top = this.body.scrollTop + this.parts[i].getBoundingClientRect().top - this.body.getBoundingClientRect().top;
    this.body.scrollTo({ top: i === 0 ? 0 : top, behavior: 'smooth' });
  }

  // Lights the bar's button for the section at the body's top, or the last once it's scrolled to the end.
  private light(): void {
    const top = this.body.getBoundingClientRect().top + 8;
    const end = this.body.scrollTop + this.body.clientHeight >= this.body.scrollHeight - 2;
    const at = end
      ? this.parts.length - 1
      : this.parts.filter((part) => part.getBoundingClientRect().top <= top).length - 1;
    this.jumps.forEach((button, i) => button.classList.toggle('on', i === Math.max(at, 0)));
  }

  toggle(): void {
    this.set(!this.open);
  }

  // Greys what the room's game refuses right now, each with why.
  refresh(): void {
    this.el.querySelectorAll<HTMLElement>('.cmd-button').forEach((button, i) => {
      button.classList.toggle('refused', (this.refused?.(this.rows[i]) ?? null) !== null);
    });
  }

  set(open: boolean): void {
    if (open === this.open) return;
    this.open = open;
    if (open) this.refresh();
    this.el.classList.toggle('hidden', !open);
    if (open) this.light(); // measured once shown
    if (open && document.pointerLockElement) document.exitPointerLock(); // the mouse is free over the card
    this.onOpenChange?.(open);
  }

  private press(button: HTMLElement): void {
    const row = this.rowOf(button);
    if (row) this.onUse?.(row);
  }

  private rowOf(button: HTMLElement): Row | undefined {
    return this.rows[Number(button.dataset.i)];
  }
}

function cardHtml(sections: Section[]): string {
  let i = 0; // each button's place among the rows
  const parts = sections.map((section) => {
    const groups = section.groups.map((g) => {
      const buttons = g.rows.map((r) => {
        const shortcuts = r.shortcuts.length
          ? `<span class="shortcuts" translate="no">${r.shortcuts.join(' ')}</span>`
          : '';
        const args = r.args ? `<span class="args" translate="no">${r.args}</span>` : '';
        return `<button class="cmd-button${r.needsArgs ? ' needs-args' : ''}" data-i="${i++}">
        <span class="cmd" translate="no">${r.name}${shortcuts}</span>${args}<span class="note">${r.note}</span></button>`;
      });
      const title = section.groups.length > 1 ? `<h3>${g.title}</h3>` : '';
      return `<div class="group">${title}<div class="buttons">${buttons.join('')}</div></div>`;
    });
    const note = section.note ? `<p class="about">${section.note}</p>` : '';
    return `<section class="part"><h2>${section.title}</h2>${note}${groups.join('')}</section>`;
  });
  const jumps = sections.map((section) => `<button>${section.title.toUpperCase()}</button>`);
  const how = IS_TOUCH ? 'tap to use' : 'click to use';
  const guide = IS_TOUCH
    ? 'MORE IN THE GUIDE, IN THE MENU'
    : `MORE IN THE GUIDE: PRESS <span data-control="menu">${nameOf('menu')}</span> FOR THE MENU`;
  const close = IS_TOUCH ? 'TAP TO EXIT' : `PRESS ${kbd('close')} TO CLOSE`;
  return `
    <div class="card">
      <h1>COMMANDS</h1>
      <nav class="jumps">${jumps.join('')}</nav>
      <div class="scroller">
        <div class="body">
          <p class="how">${how}<span class="or">or type any of these in chat, options and all</span></p>
          <div class="groups">${parts.join('')}</div>
        </div>
      </div>
      <div class="footer">
        <div class="guide">${guide}</div>
        <div class="close-hint">${close}<span class="cursor">▮</span></div>
      </div>
    </div>`;
}
