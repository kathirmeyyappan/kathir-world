// The kinds of row the menu is made of, and how each draws itself. A row is plain data: what it says,
// and functions that read and change what it's about. The menu's content (tabs.ts) never touches the
// DOM, and a new kind of row is a type here and a case in `draw`.
import { Picker, type Choice } from '../../app/Picker';
import type { Control } from '@world/shared';
import { kbd } from '../../input/controls';
import type { Row as Command } from '../commands';
import { IS_TOUCH } from '../../input/touch';
import { pixelSvg, SPEAKER, SPEAKER_MUTED } from '../pixelIcons';
import { named, type Listed } from '../emblem';
import { pressTwice } from '../pressTwice';

export interface Tab {
  title: string;
  sections: Section[];
  shown?: () => boolean; // whether it's there right now; always, unless said
  first?: () => boolean; // whether the menu opens on it right now, rather than on the tab it was left on
}

export interface Section {
  title: string;
  rows: Row[];
  shown?: () => boolean; // whether it's there right now; always, unless said
  wide?: boolean; // takes the room of two where a tab's sections stand side by side (a phone on its side)
}

export type Row =
  Toggle | Mutes | Slider | Stepper | Choices | Field | Select | Buttons | Links | Share | Words | Board | Commands;

// A setting with a few values: its button reads the one it's on and moves it to the next.
export interface Toggle {
  kind: 'toggle';
  label: string;
  control?: Control; // its control in play, shown where this device has a key for it
  value: () => string;
  press: () => void;
  can?: () => boolean; // whether it can be pressed now; always, unless said
}

// A volume: a speaker that mutes it and unmutes it, and a slider from 0 to 100.
export interface Slider {
  kind: 'slider';
  label: string;
  value: () => number;
  muted: () => boolean;
  set: (value: number, muted: boolean) => void;
}

// A setting stepped through its values, < and > either side of the one it's on. With `auto`, a
// button before them hands the choice to the game, lit while it has it; a step takes it back.
export interface Stepper {
  kind: 'stepper';
  label: string;
  value: () => string;
  step: (by: 1 | -1) => void;
  can: (by: 1 | -1) => boolean; // whether there's a value that way
  auto?: { label: () => string; on: () => boolean; press: () => void };
  hint?: () => string | null; // a warning under it, while there's one to give
}

// A setting with a few values, all in view: its name over a row of them, the one it's on lit.
export interface Choices {
  kind: 'choices';
  label: string;
  options: () => { value: string; label: string }[];
  value: () => string;
  pick: (value: string) => void;
  can?: () => boolean; // whether it can be changed now; always, unless said
}

// Something typed and sent, a name or a room code. `note` is what to say under it (an error, or how
// the sending went), read again whenever the menu refreshes.
export interface Field {
  kind: 'field';
  label: string;
  placeholder: string;
  maxLength: number;
  action: string; // the button's label
  value?: () => string; // what the box shows while it isn't being typed in
  submit: (text: string) => void;
  note: () => Note | null;
  hint?: string; // said under it, dimmed, while there's no note
}

// One of a list picked from a dropdown (app/Picker.ts): the box shows the one it's on.
export interface Select {
  kind: 'select';
  label: string;
  choices: Choice[];
  value: () => string; // the choice it's on, by its value
  pick: (value: string) => void;
  can?: () => boolean; // whether it can be changed now; always, unless said
  icon?: string[]; // a pixel icon before its label (pixelIcons.ts)
  hint?: string; // said over its box, dimmed
}

export interface Note {
  text: string;
  tone: 'ok' | 'bad' | 'busy' | 'hint';
}

export interface Buttons {
  kind: 'buttons';
  buttons: Button[];
}

// Words to read, as they are right now: `big` for what the rows under them are about.
export interface Words {
  kind: 'words';
  text: () => string;
  big?: boolean;
}

// Players in columns, a team to each: its name in its colour over who's on it. While they `can` be
// moved, a player goes to another column by a drag of their name onto it, or by a tap on the name
// and then on the column (a touch has no drag).
export interface Board {
  kind: 'board';
  columns: () => Column[];
  can: () => boolean;
  move: (player: string, to: number) => void; // a player, by id, to the column at that place
  hint?: () => string | null; // said under it, while there's something to say
}

export interface Column {
  name: string;
  colour: string;
  players: Entry[];
}

// Someone on a board: their emblem before their name, and after it, for one with something of
// their own that's set (a bot's level), what it's on.
export interface Entry extends Listed {
  set?: Setting;
  restyle?: () => void; // where it's the player's to do, a press on their emblem gives them another look
}

// What something is set to, and where it's the player's to change, how: the - and + either side
// of it `step` it, each while it `can` go that way.
export interface Setting {
  value: string;
  step?: (by: 1 | -1) => void;
  can?: (by: 1 | -1) => boolean;
}

export interface Button {
  label: string; // its words, or with an icon what it's called
  icon?: string[]; // a pixel icon drawn in its words' place (pixelIcons.ts)
  press: () => void;
  shown?: () => boolean; // whether it's there right now; always, unless said
  enabled?: () => boolean; // whether it can be pressed right now, or is greyed; always, unless said
  // What a press has to be warned of first, right now, if anything: said under the buttons, the
  // press then to be made again (pressTwice.ts).
  warning?: () => string | null;
  // Why a press can't go through right now, if it can't: said under the buttons at a press, in its
  // place, and taken back once it no longer holds, so a reason that comes and goes as the room
  // changes never moves the row.
  refused?: () => string | null;
  danger?: boolean; // red: a way out of the room
}

// Other pages to go and see, side by side as the home screen has them (`.home-link` in styles.css):
// a pixel icon over the words, each opening in a new tab.
export interface Links {
  kind: 'links';
  links: Link[];
}

export interface Link {
  label: string;
  href: string;
  icon: string[]; // a bitmap of ui/pixelIcons.ts
  classes?: Record<string, string>; // the CSS class of each of the bitmap's characters that has one
}

// Chat commands (ui/commands.ts) as buttons, as the commands card has them: each its command over
// what it does, one that needs its options typed dimmed and one the room's game refuses greyed.
export interface Commands {
  kind: 'commands';
  title?: string; // the group's name, over its buttons
  commands: Command[];
  refused: (command: Command) => string | null; // why the room's game refuses it right now, or null
  use: (command: Command) => void;
  point: (command: Command) => void; // pointed at, before it's pressed
}

// A link to hand on: copied, or on a phone sent through the share sheet, and shown to copy by hand.
export interface Share {
  kind: 'share';
  name: string; // what it's a link to ("global")
  link: string;
  note?: string;
}

// A drawn row, and how to bring it up to date with what it shows.
export interface Drawn {
  el: HTMLElement;
  refresh?: () => void;
}

const SAID_MS = 1500; // how long a share button says what it did

export function draw(row: Row): Drawn {
  switch (row.kind) {
    case 'toggle':
      return toggle(row);
    case 'mutes':
      return mutes(row);
    case 'slider':
      return slider(row);
    case 'stepper':
      return stepper(row);
    case 'choices':
      return choices(row);
    case 'field':
      return field(row);
    case 'select':
      return select(row);
    case 'buttons':
      return buttons(row);
    case 'links':
      return links(row);
    case 'share':
      return share(row);
    case 'words':
      return words(row);
    case 'board':
      return board(row);
    case 'commands':
      return commands(row);
  }
}

// Drawn afresh whenever what it shows changes, and otherwise left alone, so a drag isn't cut short.
function board(row: Board): Drawn {
  const el = element('div', 'board');
  const columns = element('div', 'columns');
  const hint = element('div', 'hint');
  el.append(columns, hint);
  let picked: string | null = null; // the player tapped, to go where the next tap lands
  let shown = '';
  const fill = (cols: Column[], can: boolean) => {
    // On a board where anyone has something set, those without it hold the room it takes, so every
    // row is as tall as another however a narrow column wraps it.
    const aligned = cols.some((col) => col.players.some((p) => p.set));
    columns.replaceChildren(
      ...cols.map((col, to) => {
        const column = element('div', can ? 'column open' : 'column');
        column.style.setProperty('--team', col.colour);
        const head = element('div', 'head');
        head.append(element('span', 'name', col.name), element('span', 'count', String(col.players.length)));
        column.append(head);
        for (const p of col.players) {
          const player = element('div', p.id === picked ? 'player picked' : 'player');
          const who = element('span', 'who');
          who.append(...named(p.name, p.appearance));
          const badge = who.querySelector('.emblem');
          if (p.restyle && badge instanceof HTMLElement) restyles(badge, p.restyle);
          player.append(who);
          player.translate = false;
          if (p.set) {
            const { value, step, can: goes } = p.set;
            // Between - and + where it's the player's to step either way, and only read otherwise.
            if (step && goes && (goes(-1) || goes(1))) {
              const box = steps(['-', '+'], (by, press) => {
                press.stopPropagation(); // a press of its own, not one on the column it's in
                step(by);
              });
              box.show(value, goes);
              player.append(box.el);
            } else player.append(element('span', 'reading', value));
          } else if (aligned) {
            const spacer = element('span', 'reading blank');
            spacer.setAttribute('aria-hidden', 'true');
            player.append(spacer);
          }
          if (can) {
            player.draggable = true;
            player.addEventListener('dragstart', (e) => e.dataTransfer?.setData('text/plain', p.id));
            player.addEventListener('click', (e) => {
              if (picked !== null && picked !== p.id) return; // a tap on their column, for the one picked
              e.stopPropagation();
              picked = picked === p.id ? null : p.id;
              refresh();
            });
          }
          column.append(player);
        }
        if (!can) return column;
        column.addEventListener('dragover', (e) => e.preventDefault());
        column.addEventListener('drop', (e) => {
          e.preventDefault();
          const id = e.dataTransfer?.getData('text/plain');
          if (id) row.move(id, to);
        });
        column.addEventListener('click', () => {
          if (picked === null) return;
          row.move(picked, to);
          picked = null;
          refresh();
        });
        return column;
      }),
    );
  };
  const refresh = () => {
    const cols = row.columns();
    const can = row.can();
    if (!can || !cols.some((col) => col.players.some((p) => p.id === picked))) picked = null;
    // Which way each setting on it can be stepped is part of what it shows.
    const ways = cols.map((col) => col.players.map((p) => [p.set?.can?.(-1), p.set?.can?.(1), !!p.restyle]));
    const now = JSON.stringify([cols, ways, can, picked]);
    if (now !== shown) {
      shown = now;
      fill(cols, can);
    }
    const text = row.hint?.() ?? '';
    if (hint.textContent !== text) hint.textContent = text;
    hint.hidden = !text;
  };
  return { el, refresh };
}

// An emblem on a board made a button that gives its player another look: a press of its own, not
// one on the player (which picks them up to move) or the column they're in.
function restyles(badge: HTMLElement, restyle: () => void): void {
  badge.classList.add('restyles');
  badge.setAttribute('role', 'button');
  badge.title = 'Another look';
  badge.addEventListener('click', (press) => {
    press.stopPropagation();
    restyle();
  });
}

function commands(row: Commands): Drawn {
  const el = element('div', 'commands');
  if (row.title) el.append(element('h3', '', row.title));
  const grid = element('div', 'buttons');
  const buttons = row.commands.map((command) => {
    const button = element('button', command.needsArgs ? 'command needs-args' : 'command');
    button.translate = false;
    const name = element('span', 'cmd', command.name);
    if (command.shortcuts.length > 0) name.append(element('span', 'shortcuts', command.shortcuts.join(' ')));
    button.append(name);
    if (command.args) button.append(element('span', 'args', command.args));
    const note = element('span', 'note', command.note);
    note.translate = true;
    button.append(note);
    button.addEventListener('click', () => row.use(command));
    button.addEventListener('pointerover', () => row.point(command));
    grid.append(button);
    return button;
  });
  el.append(grid);
  const refresh = () =>
    row.commands.forEach((command, i) => buttons[i].classList.toggle('refused', row.refused(command) !== null));
  return { el, refresh };
}

function words(row: Words): Drawn {
  const el = element('div', row.big ? 'words big' : 'words');
  const refresh = () => {
    const text = row.text();
    if (el.textContent !== text) el.textContent = text;
  };
  return { el, refresh };
}

function toggle(row: Toggle): Drawn {
  const el = element('div', 'row');
  const name = element('span', 'name', row.label);
  if (row.control) name.insertAdjacentHTML('beforeend', kbd(row.control));
  const button = element('button', 'value');
  button.translate = false;
  button.addEventListener('click', () => {
    row.press();
    refresh();
  });
  const refresh = () => {
    const value = row.value();
    if (button.textContent !== value) button.textContent = value;
    button.classList.toggle('off', value === 'OFF');
    button.disabled = !(row.can?.() ?? true);
  };
  el.append(name, button);
  return { el, refresh };
}

interface Mutes {
  kind: 'mutes';
  players: () => Listed[];
  muted: (id: string) => boolean;
  toggle: (id: string) => void;
}

function mutes(row: Mutes): Drawn {
  const el = element('details', 'mutes');
  const summary = element('summary');
  el.append(summary);
  let last = '';
  const refresh = () => {
    const players = row.players();
    el.hidden = !players.length;
    const count = players.filter((p) => row.muted(p.id)).length;
    const label = count ? `MUTE PLAYERS (${count} muted)` : 'MUTE PLAYERS';
    if (summary.textContent !== label) summary.textContent = label;
    if (!el.open) return;
    const key = JSON.stringify(players);
    if (last === key) return;
    last = key;
    el.replaceChildren(
      summary,
      ...players.map(({ id, name, appearance }) => {
        const line = element('div', 'row');
        const who = element('span', 'name');
        who.translate = false;
        who.append(...named(name, appearance));
        const button = element('button');
        const sync = () => {
          const muted = row.muted(id);
          button.textContent = muted ? 'UNMUTE' : 'MUTE';
          button.setAttribute('aria-label', (muted ? 'Unmute ' : 'Mute ') + name);
        };
        button.onclick = () => {
          row.toggle(id);
          sync();
        };
        sync();
        line.append(who, button);
        return line;
      }),
    );
  };
  return { el, refresh };
}

function slider(row: Slider): Drawn {
  const el = element('div', 'row slider');
  const speaker = element('button', 'speaker');
  const range = element('input');
  range.type = 'range';
  range.min = '0';
  range.max = '100';
  const reading = element('span', 'reading');
  reading.translate = false;
  speaker.addEventListener('click', () => {
    row.set(row.value(), !row.muted());
    refresh();
  });
  range.addEventListener('input', () => {
    row.set(range.valueAsNumber, false);
    refresh();
  });
  // Its keys move the slider, not the menu's highlight or the game.
  range.addEventListener('keydown', (e) => e.stopPropagation());
  let shown = '';
  const refresh = () => {
    const value = row.value();
    const muted = row.muted() || value === 0;
    if (document.activeElement !== range) range.valueAsNumber = value;
    reading.textContent = String(value);
    const now = muted ? 'muted' : 'on';
    if (now === shown) return;
    shown = now;
    speaker.replaceChildren(pixelSvg(muted ? SPEAKER_MUTED : SPEAKER, 'icon'));
    speaker.setAttribute('aria-label', muted ? 'unmute' : 'mute');
    el.classList.toggle('off', muted);
  };
  const controls = element('div', 'controls');
  controls.append(speaker, range, reading);
  el.append(element('span', 'name', row.label), controls);
  return { el, refresh };
}

// A value read between the two buttons that step it down and up, each saying what `signs` has for
// it. `show` brings it up to date: what it reads, and which way it can be stepped.
function steps(signs: readonly [string, string], step: (by: 1 | -1, press: MouseEvent) => void) {
  const el = element('div', 'steps');
  const reading = element('span', 'reading');
  reading.translate = false;
  const buttons = ([-1, 1] as const).map((by, i) => {
    const button = element('button', 'step', signs[i]);
    button.translate = false;
    button.addEventListener('click', (press) => step(by, press));
    return { by, button };
  });
  el.append(buttons[0].button, reading, buttons[1].button);
  const show = (value: string, can: (by: 1 | -1) => boolean) => {
    if (reading.textContent !== value) reading.textContent = value;
    for (const { by, button } of buttons) button.disabled = !can(by);
  };
  return { el, show };
}

function stepper(row: Stepper): Drawn {
  const el = element('div', 'stepper');
  const line = element('div', 'row');
  const controls = element('div', 'controls');
  const refreshers: (() => void)[] = [];
  const box = steps(['<', '>'], (by) => {
    row.step(by);
    refresh();
  });
  if (row.auto) {
    const { label, on, press } = row.auto;
    const auto = element('button', 'auto');
    auto.translate = false;
    auto.addEventListener('click', () => {
      press();
      refresh();
    });
    refreshers.push(() => {
      const text = label();
      if (auto.textContent !== text) auto.textContent = text;
      auto.classList.toggle('on', on());
      box.el.classList.toggle('off', on());
    });
    controls.append(auto);
  }
  refreshers.push(() => box.show(row.value(), row.can));
  controls.append(box.el);
  line.append(element('span', 'name', row.label), controls);
  el.append(line);
  if (row.hint) {
    const { hint } = row;
    const warning = element('div', 'hint');
    refreshers.push(() => {
      const text = hint() ?? '';
      if (warning.textContent !== text) warning.textContent = text;
      warning.hidden = !text;
    });
    el.append(warning);
  }
  const refresh = () => refreshers.forEach((r) => r());
  return { el, refresh };
}

function field(row: Field): Drawn {
  const el = element('div', 'field');
  const input = element('input');
  input.type = 'text';
  input.maxLength = row.maxLength;
  input.placeholder = row.placeholder;
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.translate = false;
  const go = element('button', 'go', row.action);
  const note = element('div', 'note');
  const line = element('div', 'line');
  line.append(input, go);
  el.append(element('div', 'name', row.label), line, note);
  // The box shows what the row is about, and follows it when that changes; between, it's the
  // player's to type in, whatever has the focus (pressing the button takes it from the box).
  let shown: string | undefined;
  const refresh = () => {
    const now = row.value?.();
    if (now !== undefined && now !== shown) {
      shown = now;
      input.value = now;
    }
    const n = row.note() ?? (row.hint ? { text: row.hint, tone: 'hint' } : null);
    if (note.textContent !== (n?.text ?? '')) note.textContent = n?.text ?? '';
    note.dataset.tone = n?.tone ?? '';
  };
  const submit = () => {
    row.submit(input.value);
    input.blur(); // on a phone, puts the keyboard away
    refresh();
  };
  go.addEventListener('click', submit);
  // What's typed here is for this box, not for the game or the chat (whose keys listen on the window).
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') submit();
    else if (e.key === 'Escape') input.blur();
  });
  return { el, refresh };
}

function select(row: Select): Drawn {
  const el = element('div', 'field');
  const box = element('div', 'picker');
  const picker = new Picker(box, row.choices, row.pick);
  const name = element('div', 'name', row.label);
  if (row.icon) name.prepend(pixelSvg(row.icon, 'icon'));
  el.append(name);
  // Its note only ever says its hint, so one with none has no line kept for it.
  if (row.hint) {
    const note = element('div', 'note', row.hint);
    note.dataset.tone = 'hint';
    el.append(note);
  }
  el.append(box);
  // Its list drops under the box, where the menu's body may end: opened, it is brought into view.
  box.addEventListener('click', () => box.querySelector('.options:not(.hidden)')?.scrollIntoView({ block: 'nearest' }));
  // The box follows what the row is about, which the pick changes only once the game has heard of it.
  let shown: string | undefined;
  const refresh = () => {
    picker.enabled = row.can?.() ?? true;
    const now = row.value();
    if (now === shown) return;
    shown = now;
    picker.choose(now);
  };
  return { el, refresh };
}

// Its buttons made afresh whenever the values it offers change.
function choices(row: Choices): Drawn {
  const el = element('div', 'choosing');
  const line = element('div', 'choices');
  el.append(element('span', 'name', row.label), line);
  let offered = '';
  const refresh = () => {
    const options = row.options();
    if (JSON.stringify(options) !== offered) {
      offered = JSON.stringify(options);
      line.replaceChildren(
        ...options.map(({ value, label }) => {
          const button = element('button', '', label);
          button.dataset.value = value;
          button.addEventListener('click', () => row.pick(value));
          return button;
        }),
      );
    }
    const can = row.can?.() ?? true;
    for (const button of line.querySelectorAll('button')) {
      button.classList.toggle('on', button.dataset.value === row.value());
      button.disabled = !can;
    }
  };
  return { el, refresh };
}

function buttons(row: Buttons): Drawn {
  const el = element('div', 'asked');
  const line = element('div', 'buttons');
  const warning = element('div', 'warning');
  // Said under the buttons, where the menu's body may end: brought into view as it's said.
  const say = (text: string) => {
    warning.textContent = text;
    if (text) warning.scrollIntoView({ block: 'nearest' });
  };
  const live: (() => void)[] = []; // each button that comes and goes, greys or refuses, brought up to date
  line.classList.toggle(
    'icons',
    row.buttons.every((b) => b.icon),
  );
  for (const b of row.buttons) {
    const button = element('button', '', b.icon ? '' : b.label);
    if (b.icon) {
      button.append(pixelSvg(b.icon, 'icon'));
      button.setAttribute('aria-label', b.label);
      button.title = b.label;
    }
    if (b.danger) button.classList.add('danger');
    let refusing = false; // its refusal is what's said under the buttons
    const press = () => {
      const why = b.refused?.() ?? null;
      refusing = why !== null;
      if (why === null) b.press();
      else say(why);
    };
    pressTwice(button, b.warning ?? (() => null), say, press);
    if (b.shown || b.enabled || b.refused)
      live.push(() => {
        button.hidden = !(b.shown?.() ?? true);
        button.disabled = !(b.enabled?.() ?? true);
        if (refusing && b.refused?.() === null) {
          refusing = false;
          say('');
        }
      });
    line.append(button);
  }
  el.append(line, warning);
  return { el, refresh: () => live.forEach((update) => update()) };
}

function links(row: Links): Drawn {
  const el = element('div', 'home-links');
  for (const link of row.links) {
    const a = element('a', 'home-link');
    a.href = link.href;
    a.target = '_blank';
    a.rel = 'noopener';
    a.append(pixelSvg(link.icon, 'home-icon', link.classes), element('span', '', link.label));
    el.append(a);
  }
  return { el };
}

function share(row: Share): Drawn {
  const el = element('div', 'share');
  const title = element('p', 'code', row.name);
  title.translate = false;
  const label = canShare() ? 'SHARE JOIN LINK' : 'COPY JOIN LINK';
  const button = element('button', 'wide', label);
  const link = element('div', 'link', row.link);
  link.translate = false;
  el.append(title, button, link);
  if (row.note) el.append(element('p', 'warn', row.note));
  let timer = 0;
  const say = (text: string) => {
    button.textContent = text;
    clearTimeout(timer);
    timer = window.setTimeout(() => (button.textContent = label), SAID_MS);
  };
  // To the phone's share sheet where there is one, else the clipboard, and when neither works,
  // selected on the card to copy by hand.
  button.addEventListener('click', async () => {
    if (canShare()) {
      try {
        await navigator.share({ title: 'kathir world', url: row.link });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return; // the sheet was closed
      }
    }
    try {
      await navigator.clipboard.writeText(row.link);
      say('COPIED!');
    } catch {
      getSelection()?.selectAllChildren(link);
      say('COPY IT BELOW');
    }
  });
  return { el };
}

// On a phone the share sheet, which can copy too; with a mouse, the clipboard is what's expected.
function canShare(): boolean {
  return IS_TOUCH && 'share' in navigator;
}

// Text goes in as text, never markup: some of it (a link, a name) comes from the page's URL.
function element<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text) el.textContent = text;
  return el;
}
