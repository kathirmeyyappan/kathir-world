// The commands card: every chat command (commands.ts) as a button. Toggled by the commands control,
// it frees the mouse, as the menu does, so a button can be clicked; a button sends its
// command as a chat message and the card goes, so what it did is in view, and one that needs
// arguments is greyed and opens chat with it typed, to finish there, saying so (`onNotice`). One the
// room's game refuses is greyed further and says why, the card staying up. The close or the
// commands control closes it, as does a click beside the card or, on touch, any tap. Blocks game input while open, like the cube card.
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
  onCommand: ((text: string) => void) | null = null;
  onDraft: ((text: string) => void) | null = null; // opens chat with this typed
  onPoint: ((text: string) => void) | null = null; // a button pointed at, before it's pressed
  onNotice: ((text: string) => void) | null = null; // what a greyed button says as it's pressed
  onOpenChange: ((open: boolean) => void) | null = null;

  constructor() {
    // The body scrolls; the footer (guide note + close hint) stays put under it.
    this.el.innerHTML = cardHtml(this.sections);
    this.body = this.el.querySelector<HTMLElement>('.body')!;
    this.jumps = [...this.el.querySelectorAll<HTMLElement>('.jumps button')];
    this.parts = [...this.el.querySelectorAll<HTMLElement>('.part')];
    railScroll(this.body);
    this.body.addEventListener('scroll', () => this.light(), { passive: true });
    if (IS_TOUCH) {
      // Every tap closes the card, a button's after it has done its work. The tap hides the card on
      // its up, so the mouse events the browser follows it with would land on the world beneath
      // (taking focus from the chat a greyed button opens); swipes still scroll.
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
      if (button?.dataset.tap) this.onPoint?.(button.dataset.tap);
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
      const why = this.refused?.(this.rows[i]) ?? null;
      button.classList.toggle('refused', why !== null);
      if (why === null) delete button.dataset.refused;
      else button.dataset.refused = why;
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

  // A button sends its command, the card going first so what the command did is in view; a greyed
  // one opens chat with it typed, before the card goes so the mouse stays free for the typing, and
  // says to add the options there. One the game refuses says why and does nothing.
  private press(button: HTMLElement): void {
    const text = button.dataset.tap;
    if (!text) return;
    if (button.dataset.refused) return this.onNotice?.(button.dataset.refused);
    if (!('needsArgs' in button.dataset)) {
      this.set(false);
      this.onCommand?.(text);
      return;
    }
    this.onDraft?.(text);
    this.set(false);
    this.onNotice?.('add the options in chat, then send');
  }
}

function cardHtml(sections: Section[]): string {
  const parts = sections.map((section) => {
    const groups = section.groups.map((g) => {
      const buttons = g.rows.map((r) => {
        const shortcuts = r.shortcuts.length
          ? `<span class="shortcuts" translate="no">${r.shortcuts.join(' ')}</span>`
          : '';
        const args = r.args ? `<span class="args" translate="no">${r.args}</span>` : '';
        return `<button class="cmd-button${r.needsArgs ? ' needs-args' : ''}" data-tap="${r.tap}"${r.needsArgs ? ' data-needs-args' : ''}>
        <span class="cmd" translate="no">${r.name}${shortcuts}</span>${args}<span class="note">${r.note}</span></button>`;
      });
      const title = section.groups.length > 1 ? `<h3>${g.title}</h3>` : '';
      return `<div class="group">${title}<div class="buttons">${buttons.join('')}</div></div>`;
    });
    return `<section class="part"><h2>${section.title}</h2>${groups.join('')}</section>`;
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
