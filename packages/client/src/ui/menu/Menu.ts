// The menu, behind the gear over the room panel, the M key or Esc: tabs of rows (tabs.ts) for who
// you are, the room and its link, other rooms, every chat command, sound, the view and the guide,
// with the map and a look at your own body (Preview.ts) at the top of the first. It builds its own button and card and
// keeps its own look (menu.css), so the rest of the page knows it only as the button in the top-left
// corner. With a mouse it frees the pointer to click around in, and it is what Esc brings up from
// the world (the game opens it when the pointer is let go, since the browser answers that Esc
// itself); closing it with M, Esc, its corner button or a click beside the card puts the player
// back in the world, and C swaps it for the commands card. On touch a tap on its corner button or
// beside the card closes it.
import { isKey, kbd, nameOf } from '../../input/controls';
import { IS_TOUCH } from '../../input/touch';
import { rememberLook, rememberName } from '../../net/lobby';
import { railScroll } from '../scrollRail';
import { CLOSE, pixelSvg } from '../pixelIcons';
import { gearIcon } from './gearIcon';
import { RoomClock } from '../RoomClock';
import { NowPlaying } from '../NowPlaying';
import { Preview } from './Preview';
import { draw, type Drawn, type Section, type Tab } from './rows';
import { menuTabs, type Me, type MenuHooks } from './tabs';
import './menu.css';

export { toggleFullscreen } from './tabs';
export type { MenuHooks } from './tabs';

export class Menu {
  private readonly el = document.createElement('div');
  private readonly drawn: Drawn[] = [];
  private readonly specs: Tab[]; // what each tab is (tabs.ts), in the order of their buttons
  private readonly tabs: HTMLButtonElement[] = [];
  private readonly panels: HTMLElement[] = [];
  private readonly panes: HTMLElement[] = []; // each panel beside its scroll rail
  private readonly sections: { spec: Section; el: HTMLElement }[] = []; // the ones that come and go
  private readonly preview: Preview;
  private readonly clock = new RoomClock();
  private readonly playing = new NowPlaying();
  private readonly me: Me = {
    name: '',
    avatar: 'standard',
    color: '#ffffff',
    item: null,
    gear: null,
    chilled: false,
    ghost: false,
    shattered: [],
    kart: null,
  };
  private open = false;
  private shown = 0; // the tab selected
  private synced = false; // whether sync has had the player yet: what they joined as is already kept
  // After it opens or closes; `back` when the close should put the player back in the world.
  onOpenChange: ((open: boolean, back: boolean) => void) | null = null;

  constructor(private readonly hooks: MenuHooks) {
    this.specs = menuTabs(hooks, this.me);
    this.preview = new Preview(hooks.minimap, hooks.teleport);
    this.el.id = 'menu';
    this.el.className = 'hidden';
    this.el.dataset.padCard = '';
    this.el.translate = true;
    const card = this.card();
    this.el.append(card);
    document.getElementById('app')!.append(this.el);
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) this.hide(true);
    });
    document.addEventListener('fullscreenchange', () => this.refresh());
    // The mouse stays free while it's open, even when a capture asked for just before it opened lands
    // after (closing the chat by clicking the gear asks for one).
    document.addEventListener('pointerlockchange', () => {
      if (this.open && document.pointerLockElement) document.exitPointerLock();
    });
    // Ahead of everything else listening for keys, so nothing reaches the game or the chat while
    // it's open.
    window.addEventListener('keydown', (e) => this.key(e), { capture: true });

    const opener = document.createElement('button');
    opener.id = 'menu-button';
    opener.className = 'corner-button';
    opener.append(gearIcon('gear'), Object.assign(document.createElement('span'), { textContent: 'MENU' }));
    if (!IS_TOUCH) opener.insertAdjacentHTML('beforeend', kbd('menu') + '<span class="or">OR</span>' + kbd('mouse'));
    opener.addEventListener('click', () => this.show());
    document.getElementById('corner')!.prepend(opener);
  }

  get isOpen(): boolean {
    return this.open;
  }

  // Opens on the tab it was left on, unless one says the menu opens on it right now.
  show(): void {
    if (this.open) return;
    this.open = true;
    const first = this.specs.findIndex((tab) => there(tab) && tab.first?.());
    if (first >= 0) this.select(first);
    this.refresh();
    this.el.classList.remove('hidden');
    if (document.pointerLockElement) document.exitPointerLock();
    this.onOpenChange?.(true, false);
  }

  hide(back: boolean): void {
    if (!this.open) return;
    this.open = false;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.el.classList.add('hidden');
    this.onOpenChange?.(false, back);
  }

  // Once a frame, with the player as the room has them. A change of name or look after the first is
  // a rename or a switch going through, kept for the next page this tab or the home screen loads.
  // The preview draws while the PLAY tab is open.
  sync(me: Me): void {
    if (this.synced) {
      if (me.name !== this.me.name) rememberName(me.name);
      if (me.avatar !== this.me.avatar || me.color !== this.me.color) rememberLook(me);
    }
    this.synced = true;
    Object.assign(this.me, me);
    this.preview.sync(this.me, this.open && this.shown === 0);
    if (this.open) this.refresh();
  }

  // While it's open the menu has the keyboard: the menu key that opened it, Esc, which does too, or
  // the close key, which closes the other cards, goes back to the world; the commands key swaps it
  // for the commands card, as it would from the world; the map key turns the map, as in the world.
  // Keys typed into its fields are theirs (rows.ts).
  private key(e: KeyboardEvent): void {
    if (!this.open || (e.target instanceof HTMLInputElement && this.el.contains(e.target))) return;
    e.stopPropagation();
    if (e.repeat) return;
    if (isKey(e, 'menu', 'mouse', 'close')) this.hide(true);
    else if (isKey(e, 'commands')) {
      this.hooks.commands(); // up before the menu goes, so the mouse stays free for its buttons
      this.hide(true);
    } else if (isKey(e, 'map')) this.hooks.minimap.toggle();
  }

  // Every row brought up to date, and every section and tab that comes and goes: a tab that's gone
  // while it was the one shown gives way to the first.
  private refresh(): void {
    this.clock.set(this.hooks.time());
    this.playing.set(this.hooks.conductor.playing);
    for (const d of this.drawn) d.refresh?.();
    for (const { spec, el } of this.sections) el.hidden = !there(spec);
    this.specs.forEach((tab, i) => (this.tabs[i].hidden = !there(tab)));
    if (!there(this.specs[this.shown])) this.select(0);
  }

  // The tab shown. The others stay laid out under it, unseen and out of reach, so the card is as tall
  // as its tallest tab and doesn't jump when the tab changes.
  private select(i: number): void {
    this.shown = i;
    this.tabs.forEach((t, j) => t.classList.toggle('on', i === j));
    this.panes.forEach((p, j) => {
      p.classList.toggle('off', i !== j);
      p.inert = i !== j;
    });
  }

  private card(): HTMLElement {
    const card = document.createElement('div');
    card.className = 'card';
    const head = document.createElement('div');
    head.className = 'head';
    const close = Object.assign(document.createElement('button'), { className: 'close', title: 'close' });
    close.append(pixelSvg(CLOSE, 'close-icon'));
    close.addEventListener('click', () => this.hide(true));
    head.append(
      Object.assign(document.createElement('h1'), { textContent: 'MENU' }),
      this.clock.el,
      this.playing.el,
      close,
    );

    const nav = document.createElement('nav');
    nav.dataset.padStart = '';
    const body = document.createElement('div');
    body.className = 'body';
    this.specs.forEach((tab, i) => {
      const button = Object.assign(document.createElement('button'), { textContent: tab.title });
      button.addEventListener('click', () => this.select(i));
      this.tabs.push(button);
      const panel = document.createElement('div');
      panel.className = 'panel';
      for (const section of tab.sections) {
        const el = document.createElement('section');
        if (section.shown) this.sections.push({ spec: section, el });
        el.classList.toggle('wide', !!section.wide);
        el.append(Object.assign(document.createElement('h2'), { textContent: section.title }));
        for (const row of section.rows) {
          const d = draw(row);
          this.drawn.push(d);
          el.append(d.el);
        }
        panel.append(el);
      }
      this.panels.push(panel);
      const pane = document.createElement('div');
      pane.className = 'scroller';
      pane.append(panel);
      railScroll(panel);
      this.panes.push(pane);
      body.append(pane);
    });
    nav.append(...this.tabs);
    // The window of the body and the map, with the way to the commands under it.
    const top = document.createElement('div');
    top.className = 'top';
    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.innerHTML = IS_TOUCH
      ? `hint: tap ${nameOf('commands')} to see available commands`
      : `hint: press ${kbd('commands')} to see available commands`;
    top.append(this.preview.el, hint);
    this.panels[0].prepend(top);
    card.append(head, nav, body);
    // With a keyboard the footer teaches the key; on touch the corner button says it all.
    if (!IS_TOUCH) {
      const footer = document.createElement('div');
      footer.className = 'footer';
      footer.innerHTML = `PRESS ${kbd('menu')} TO CLOSE<span class="cursor">▮</span>`;
      card.append(footer);
    }
    this.select(0);
    return card;
  }
}

// Whether a tab is there right now.
function there(part: Tab | Section): boolean {
  return part.shown?.() ?? true;
}
