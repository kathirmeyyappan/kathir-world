// The guide (world.kathirm.com/guide/): every character, item, place, bot and command, in tabs. A
// character or item is picked from a list and shown in a 3D view of its own (BodyView, the menu's
// player view: a character standing, an item floating on its own) beside what it is and its numbers; the numbers come from stats.ts, read off the
// game's registries, and the words from content.ts. The tab and the pick are in the URL's hash
// (#characters/gary), so a link goes straight to one.
import { reloadOnStaleChunks } from '../staleBuild';
import {
  AVATARS,
  AVATAR_IDS,
  BOTS,
  BOT_IDS,
  ANNEX,
  BUILDING_GROUNDS,
  BUILDING_LEVELS,
  BUILDING_NAMES,
  CUBES,
  DUNE_HEIGHT,
  GEAR_IDS,
  ITEMS,
  ITEM_IDS,
  KART_IDS,
  KRUSTY_KRAB_FLOOR,
  KRUSTY_KRAB_GROUNDS,
  KRUSTY_KRAB_PROFILE,
  PICKUP_AREAS,
  PINEAPPLE_LEVELS,
  PINEAPPLE_PROFILE,
  TERRACE,
  TOWER_LEVELS,
  defaultBotsFor,
  botArguments,
  CORPSE_DROP,
  NAMED_COLORS,
  ownColour,
  type Appearance,
  type AvatarId,
  type BotId,
  type KartId,
  type Region,
  GAME_MODES,
  creditLine,
  MUSIC,
  MUSIC_IDS,
  SCENERIES,
  SCENERY_KINDS,
  type SceneryKind,
} from '@world/shared';
import { BodyView, type Shown, type Thing } from '../render/BodyView';
import { emblemBadge, named } from '../ui/emblem';
import { Elevation } from '../ui/Elevation';
import { MapCanvas } from '../ui/MapCanvas';
import { MapControls } from '../ui/mapControls';
import { commandSections, shortcutsOf } from '../ui/commands';
import {
  ABILITIES,
  BOT_EXAMPLES,
  BOT_FLAG_TEXT,
  BOT_DIAGRAM_TEXT,
  BOT_NOTE,
  CHARACTERS,
  CONTROL_SHEETS,
  GEAR_TEXT,
  GALLERY,
  INTRO,
  KART_TEXT,
  PICKUP_TEXT,
  PLACES,
  WORLD_PHOTOS,
  RESUME_CUBE,
  SPEEDY,
  ITEM_TEXT,
  type Entry,
  type Photo,
  type Place,
  MODES,
  MODE_ORDER,
  MUSIC_TEXT,
} from './content';
import { audition } from '../audio/Sfx';
import { botDiagram } from './botDiagrams';
import { linesOf, type Line } from './sounds';
import { cubeThing, gearThing, itemThing, kartThing, pickupThing } from './things';
import {
  abilityStats,
  botFlagRows,
  characterStats,
  gearStats,
  itemStats,
  kartMoves,
  kartStats,
  num,
  pickupStats,
  speedyStats,
  type Stat,
} from './stats';

const COLOR = '#ff7043'; // the standard body's paint in the views
const SEATS_IN: KartId = 'standard'; // the kart a character is shown sat in, in their own paint

// What a pick's view draws: a body, or a thing on its own.
type Showing = { body: Shown } | { thing: Thing };

// One way a pick's view shows it (a character on foot or sat in its kart), as whoever it's shown as.
interface View {
  label: string;
  show: (who: Appearance) => Showing;
}

// Whoever a pick can be shown as (the standard body in each colour, a big heart as each look
// leaves it), picked from a row of their emblems.
interface Look {
  label: string;
  who: Appearance;
  command?: string; // what's typed to be shown so, in the look's own command's place
}

const PLAIN: Appearance = { avatar: 'standard', color: COLOR };

// One thing a catalog lists: its words, its numbers, the ways its view shows it (none for a thing
// with nothing to show) and whoever it can be shown as.
interface Pick {
  id: string;
  entry: Entry;
  badge?: Appearance; // whose emblem stands before its name
  stats: (look?: Look) => Stat[];
  // More of its numbers, each table under a heading: a character's special abilities, a kart's moves.
  more?: () => { title: string; stats: Stat[] }[];
  lines?: Line[]; // its sounds (voice lines and its moves' own), each a button that plays it
  views: View[];
  looks?: Look[];
}

interface Section {
  title: string;
  picks: Pick[];
}

function shown({ avatar, color }: Appearance): Shown {
  return {
    name: '',
    avatar,
    color,
    item: null,
    gear: null,
    chilled: false,
    ghost: false,
    shattered: [],
    kart: null,
  };
}

// The skins anyone can wear, the ones only bots can wear left out.
function characters(): Section[] {
  const listed = AVATAR_IDS.filter((id) => AVATARS[id].command && !AVATARS[id].hidden);
  const pick = (id: AvatarId): Pick => ({
    id,
    entry: CHARACTERS[id],
    badge: { avatar: id, color: ownColour(id) ?? COLOR },
    stats: (look) => characterStats(id, look?.command),
    more: () =>
      abilityStats(id).map((a) => ({ title: `Special ability: ${ABILITIES[a.id]} (${a.use})`, stats: a.stats })),
    views: [
      { label: 'ON FOOT', show: (who) => ({ body: shown(who) }) },
      ...(AVATARS[id].class === 'walker'
        ? [{ label: 'IN KART', show: (who: Appearance) => ({ body: { ...shown(who), kart: SEATS_IN } }) }]
        : []),
    ],
    looks: id === 'standard' ? standardColours((name) => titleCase(name)) : colours(id),
    lines: linesOf(id),
  });
  return [
    { title: 'Characters', picks: listed.filter((id) => AVATARS[id].class === 'walker').map(pick) },
    { title: 'Dragons', picks: listed.filter((id) => AVATARS[id].class !== 'walker').map(pick) },
  ];
}

// The items as the commands card groups them: what you equip, each floating on its own (a dragon's
// breath, which comes with its look, left out); the karts you drop, each standing empty in its
// dropper's livery; the pickups (hearts, and the résumé cubes); and the speed boost, which is just
// a command.
function items(): Section[] {
  const item = (id: (typeof ITEM_IDS)[number]): Pick => ({
    id,
    entry: ITEM_TEXT[id],
    stats: () => itemStats(id),
    views: [thing(itemThing(id))],
  });
  const cube: Pick = {
    id: 'resume-cube',
    entry: RESUME_CUBE,
    stats: () => [{ label: 'Count', value: `${CUBES.length}` }],
    views: [thing(cubeThing(CUBES[0]))],
  };
  return [
    {
      title: 'Equip',
      picks: [
        ...ITEM_IDS.filter((id) => !ITEMS[id].own).map(item),
        ...GEAR_IDS.map((id): Pick => ({
          id,
          entry: GEAR_TEXT[id],
          stats: () => gearStats(id),
          views: [thing(gearThing(id))],
        })),
      ],
    },
    {
      title: 'Vehicles',
      picks: KART_IDS.map((id): Pick => ({
        id: `${id}-kart`,
        entry: KART_TEXT[id],
        stats: () => kartStats(id),
        more: () => kartMoves(id),
        views: [{ label: '', show: (who) => ({ thing: kartThing(id, who) }) }],
        looks: everyLook((avatar) => AVATARS[avatar].class === 'walker'),
      })),
    },
    {
      title: 'Pickups',
      picks: [
        ...(['heart', 'big-heart'] as const).map((kind): Pick => ({
          id: kind,
          entry: PICKUP_TEXT[kind],
          stats: () => pickupStats(kind),
          views: [{ label: '', show: (who) => ({ thing: pickupThing(kind, kind === CORPSE_DROP ? who : undefined) }) }],
          looks: kind === CORPSE_DROP ? everyLook(() => true) : undefined,
        })),
        cube,
      ],
    },
    { title: 'Other', picks: [{ id: 'speedy', entry: SPEEDY, stats: speedyStats, views: [] }] },
  ];
}

function thing(t: Thing): View {
  return { label: '', show: () => ({ thing: t }) };
}

// Every look `takes` (whoever can drop a kart, or leave a big heart), the standard body last in each
// of its colours.
function everyLook(takes: (avatar: AvatarId) => boolean): Look[] {
  const looks = AVATAR_IDS.filter((id) => id !== 'standard' && takes(id));
  return [
    ...looks.map((avatar) => ({ label: CHARACTERS[avatar].title, who: { avatar, color: ownColour(avatar) ?? COLOR } })),
    ...standardColours((name) => `${CHARACTERS.standard.title} (${name})`),
  ];
}

// The standard body in each colour anyone can switch to, each labelled by its name.
function standardColours(label: (name: string) => string): Look[] {
  return Object.entries(NAMED_COLORS).map(([name, color]) => ({
    label: label(name),
    who: { avatar: 'standard', color },
    command: name,
  }));
}

// A look in each colour it comes in, each labelled by its name and got by its own command.
function colours(id: AvatarId): Look[] | undefined {
  const { command, colours } = AVATARS[id];
  if (!command || !colours) return undefined;
  return Object.entries(colours).map(([name, color], i) => ({
    label: titleCase(name),
    who: { avatar: id, color },
    command: i ? `${name}-${command}` : command,
  }));
}

// A name as the game shouts it ("ANIME BUILDING") in the guide's case ("Anime Building").
function titleCase(name: string): string {
  return name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

// A registry's one-line blurb ("circles the nearest player.") as a sentence.
function sentence(blurb: string): string {
  return `${blurb[0].toUpperCase()}${blurb.slice(1)}`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  return e;
}

function heading(title: string, badge?: Appearance): HTMLElement {
  const h = el('h2');
  h.append(...named(title, badge ?? null));
  return h;
}

function statTable(stats: Stat[]): HTMLTableElement {
  const table = el('table', 'stats');
  for (const s of stats) {
    const row = table.insertRow();
    const value = el('td', '', s.value);
    if (s.shortcuts?.length) value.append(shortcutsNote(s.shortcuts));
    row.append(el('th', '', s.label), value);
  }
  return table;
}

// A command's other spellings, dimmed and smaller beside it.
function shortcutsNote(shortcuts: string[]): HTMLElement {
  return el('span', 'shortcuts', ` ${shortcuts.join(' ')}`);
}

function list(lines: string[]): HTMLUListElement {
  const ul = el('ul', 'facts');
  for (const line of lines) ul.append(el('li', '', line));
  return ul;
}

function facts(lines: string[]): HTMLElement[] {
  return lines.length === 0 ? [] : [el('h3', '', 'Fun facts'), list(lines)];
}

// A row of small tabs over one body at a time, `first` showing to begin with.
function subTabs(tabs: { title: string; body: HTMLElement }[], first = 0): HTMLElement {
  const box = el('div', 'subtabs');
  const row = el('nav');
  const buttons = tabs.map(({ title }, i) => {
    const b = el('button', '', title);
    b.addEventListener('click', () => pick(i));
    row.append(b);
    return b;
  });
  const pick = (at: number) => {
    buttons.forEach((b, i) => b.classList.toggle('on', i === at));
    tabs.forEach(({ body }, i) => body.classList.toggle('hidden', i !== at));
  };
  box.append(row, ...tabs.map((t) => t.body));
  pick(first);
  return box;
}

// A button per line a character says, each playing it in place of the last.
function soundboard(lines: Line[]): HTMLElement[] {
  if (!lines.length) return [];
  const board = el('div', 'soundboard');
  for (const line of lines) {
    const b = el('button', '', `▶ ${line.label}`);
    b.addEventListener('click', () => audition(line.id, line.rate));
    board.append(b);
  }
  return [el('h3', 'ability', 'Sounds'), board];
}

// A list to pick from beside one thing shown in full, its 3D view (where it has one) kept across
// picks; with a toggle over the view between the pick's views and a row of emblems over it between
// its looks, where it has more than one, each kept across picks that have one of the same label.
class Catalog {
  readonly el = el('div', 'catalog');
  private readonly view = new BodyView(1 / devicePixelRatio);
  private readonly viewBox = el('div', 'view');
  private readonly toggle = el('div', 'toggle');
  private readonly badges = el('div', 'badges');
  private readonly variantName = el('span', 'variant');
  private chosenView = '';
  private chosenLook = '';
  private showing: Showing | null = null;
  private table = el('table');
  private readonly text = el('div', 'text');
  private readonly list = el('nav', 'picker');
  private readonly buttons = new Map<string, HTMLButtonElement>();
  private readonly picks = new Map<string, Pick>();
  current: Pick;

  constructor(
    readonly tab: string,
    sections: Section[],
    private readonly go: (tab: string, id: string) => void,
  ) {
    const list = this.list;
    for (const section of sections) {
      list.append(el('h3', '', section.title));
      for (const pick of section.picks) {
        const b = el('button');
        b.append(...named(pick.entry.title, pick.badge ?? null));
        b.addEventListener('click', () => this.go(this.tab, pick.id));
        list.append(b);
        this.buttons.set(pick.id, b);
        this.picks.set(pick.id, pick);
      }
    }
    const zoom = matchMedia('(pointer: coarse)').matches ? 'pinch' : 'scroll';
    this.viewBox.append(
      this.view.canvas,
      this.toggle,
      this.variantName,
      el('span', 'hint', `drag to turn · ${zoom} to zoom`),
    );
    const detail = el('article', 'detail');
    detail.append(this.badges, this.viewBox, this.text);
    this.el.append(list, detail);
    this.current = sections[0].picks[0];
    this.show(this.current.id);
  }

  has(id: string): boolean {
    return this.picks.has(id);
  }

  show(id: string): void {
    const pick = this.picks.get(id) ?? this.current;
    this.current = pick;
    for (const [key, b] of this.buttons) b.classList.toggle('on', key === pick.id);
    // On a phone the list is one scrolling row: bring the pick into it, once the fonts that size the
    // buttons have come.
    const b = this.buttons.get(pick.id)!;
    void document.fonts.ready.then(() => {
      const { scrollLeft, clientWidth } = this.list;
      if (b.offsetLeft < scrollLeft || b.offsetLeft + b.offsetWidth > scrollLeft + clientWidth)
        this.list.scrollLeft = b.offsetLeft - 8;
    });
    this.viewBox.classList.toggle('none', pick.views.length === 0);
    const looks = pick.looks ?? [];
    this.toggle.replaceChildren(
      ...(pick.views.length < 2 ? [] : pick.views.map((v) => this.button(v.label, () => (this.chosenView = v.label)))),
    );
    this.badges.replaceChildren(...looks.map((l) => this.button(l.label, () => (this.chosenLook = l.label), l.who)));
    this.badges.classList.toggle('hidden', looks.length < 2);
    const { entry } = pick;
    const more = pick.more?.() ?? [];
    audition(null);
    this.text.replaceChildren(
      heading(entry.title, pick.badge),
      ...(entry.summary ? [el('p', 'summary', entry.summary)] : []),
      this.table,
      ...soundboard(pick.lines ?? []),
      ...(more.length ? [el('hr', 'rule')] : []),
      ...more.flatMap((m) => [el('h3', 'ability', m.title), statTable(m.stats)]),
      ...facts(entry.facts),
    );
    this.select();
    this.view.resize();
  }

  frame(visible: boolean): void {
    const v = this.showing;
    if (v && 'thing' in v) this.view.syncThing(v.thing, visible);
    else if (v) this.view.sync(v.body, visible);
    else this.view.sync(shown(PLAIN), false);
  }

  // A button that picks a view, or with `who` a look by its emblem.
  private button(label: string, choose: () => void, who?: Appearance): HTMLButtonElement {
    const b = el('button', '', who ? '' : label);
    if (who) {
      b.title = label;
      b.append(emblemBadge(who));
    }
    b.addEventListener('click', () => {
      choose();
      this.select();
    });
    return b;
  }

  // What the view shows of the current pick, by the view and the look chosen, each marked lit.
  private select(): void {
    const { views, looks = [], badge } = this.current;
    const view = views.find((v) => v.label === this.chosenView) ?? views[0];
    const look = looks.find((l) => l.label === this.chosenLook) ?? looks[0];
    [...this.toggle.children].forEach((b, i) => b.classList.toggle('on', views[i] === view));
    [...this.badges.children].forEach((b, i) => b.classList.toggle('on', looks[i] === look));
    this.variantName.textContent = look?.label ?? '';
    this.showing = view?.show(look?.who ?? badge ?? PLAIN) ?? null;
    const table = statTable(this.current.stats(look));
    this.table.replaceWith(table);
    this.table = table;
  }
}

// How many hearts float about in these regions.
function heartsIn(regions: Region[]): number {
  return PICKUP_AREAS.filter((a) => a.kind === 'heart' && regions.includes(a.region)).reduce((n, a) => n + a.count, 0);
}

// The height of the highest floor in these regions.
function topOf(regions: Region[]): Stat {
  return { label: 'Height', value: `${num(Math.max(...regions.map((r) => r.y)))} m` };
}

function placeStats(place: Place): Stat[] {
  switch (place.id) {
    case 'pineapple':
      return [
        // To the deck on the crown, the top of the house anyone stands on.
        { label: 'Height', value: `${num(DUNE_HEIGHT + PINEAPPLE_PROFILE.attic.deck.y)} m` },
        { label: 'Floors', value: `${PINEAPPLE_LEVELS.length}` },
        { label: 'Heart pickups', value: `${heartsIn(PINEAPPLE_LEVELS)}` },
      ];
    case 'krusty-krab':
      return [
        // To the tops of the arches, the highest of it anyone stands on.
        { label: 'Height', value: `${num(KRUSTY_KRAB_PROFILE.size.h)} m` },
        { label: 'Heart pickups', value: `${heartsIn([KRUSTY_KRAB_FLOOR])}` },
      ];
    case 'welcome-building':
    case 'anime-building':
    case 'building4': {
      const ground = BUILDING_GROUNDS[place.building ?? 0];
      const levels = BUILDING_LEVELS.filter((r) => Math.hypot(r.x - ground.x, r.z - ground.z) < 1);
      return [topOf(levels), { label: 'Heart pickups', value: `${heartsIn(levels)}` }];
    }
    case 'tower':
      return [
        topOf(TOWER_LEVELS),
        { label: 'Floors', value: `${TOWER_LEVELS.length - 1}` },
        { label: 'Heart pickups', value: `${heartsIn(TOWER_LEVELS)}` },
      ];
    case 'terrace':
      return [topOf([TERRACE]), { label: 'Heart pickups', value: `${heartsIn([TERRACE])}` }];
  }
}

// Where the guide's photos are, a folder to an album: each photo full size, with a `-thumb` for its gallery.
const PHOTOS = '/assets/guide';
type Album = 'places' | 'gallery' | 'modes';

// One photo at a time over the page, big, with its caption: arrows (or the keys) step through the
// gallery it came from, and Esc, the X or a click beside it closes it.
class Lightbox {
  private readonly el = el('div', 'lightbox hidden');
  private readonly img = el('img');
  private readonly video = el('video');
  private readonly caption = el('p', 'caption');
  private album: Album = 'places';
  private photos: Photo[] = [];
  private at = 0;

  constructor() {
    const close = el('button', 'close', '✕');
    const prev = el('button', 'step prev', '‹');
    const next = el('button', 'step next', '›');
    close.addEventListener('click', () => this.close());
    prev.addEventListener('click', () => this.step(-1));
    next.addEventListener('click', () => this.step(1));
    this.el.addEventListener('click', (e) => e.target === this.el && this.close());
    Object.assign(this.video, { controls: true, loop: true, muted: true, playsInline: true });
    const frame = el('figure');
    frame.append(this.img, this.video, this.caption);
    this.el.append(frame, prev, next, close);
    document.body.append(this.el);
    window.addEventListener('keydown', (e) => {
      if (this.el.classList.contains('hidden')) return;
      if (e.key === 'Escape') this.close();
      else if (e.key === 'ArrowLeft') this.step(-1);
      else if (e.key === 'ArrowRight') this.step(1);
    });
  }

  open(album: Album, photos: Photo[], at: number): void {
    this.album = album;
    this.photos = photos;
    this.at = at;
    this.show();
    this.el.classList.remove('hidden');
  }

  private step(by: number): void {
    this.at = (this.at + by + this.photos.length) % this.photos.length;
    this.show();
  }

  private show(): void {
    const photo = this.photos[this.at];
    const file = `${PHOTOS}/${this.album}/${photo.file}`;
    this.img.classList.toggle('hidden', !!photo.video);
    this.video.classList.toggle('hidden', !photo.video);
    if (photo.video) {
      this.video.poster = `${file}.jpg`;
      this.video.src = `${file}.mp4`;
      void this.video.play().catch(() => {});
    } else {
      this.video.removeAttribute('src');
      this.video.load();
      this.img.src = `${file}.jpg`;
      this.img.alt = photo.caption;
    }
    this.caption.textContent = `${photo.caption} (${this.at + 1} of ${this.photos.length})`;
    this.el.classList.toggle('single', this.photos.length < 2);
  }

  private close(): void {
    this.el.classList.add('hidden');
    this.video.pause();
  }
}

// A row of photos, each opening big at a click; with `lead`, the first of them big across the row.
function gallery(album: Album, photos: Photo[], lightbox: Lightbox, { lead = false } = {}): HTMLElement {
  const row = el('div', lead ? 'gallery lead' : 'gallery');
  photos.forEach((photo, i) => {
    const b = el('button');
    const img = el('img');
    img.src = `${PHOTOS}/${album}/${photo.file}${lead && i === 0 ? '' : '-thumb'}.jpg`;
    img.alt = photo.caption;
    img.loading = 'lazy';
    b.title = photo.caption;
    b.classList.toggle('video', !!photo.video);
    b.append(img);
    b.addEventListener('click', () => lightbox.open(album, photos, i));
    row.append(b);
  });
  return row;
}

// Where each place is on the map, to name it under the pointer and pick it with a click: its
// grounds, and while the map shows heights, the terrace's deck over them all.
interface PlaceSpot {
  id: Place['id'];
  x: number;
  z: number;
  r: number;
  inner?: number; // metres from the middle out to a ring's inside edge
  raised?: boolean; // only while the map shows heights: it stands over other places' grounds
}

function placeSpots(): PlaceSpot[] {
  const spots: PlaceSpot[] = [];
  if (TERRACE.kind === 'ring') spots.push({ id: 'terrace', ...TERRACE, raised: true });
  spots.push({ id: 'tower', ...ANNEX }, { id: 'krusty-krab', ...KRUSTY_KRAB_GROUNDS });
  for (const place of PLACES) {
    const n = place.id === 'pineapple' ? 0 : place.building;
    if (n !== undefined) spots.push({ id: place.id, ...BUILDING_GROUNDS[n] });
  }
  return spots;
}

function placeTitle(place: Place): string {
  return place.building === undefined ? place.title : titleCase(BUILDING_NAMES[place.building]);
}

const CLICK_SLOP = 5; // CSS pixels a press may move and still be a click rather than a drag

// The world's map at the top of the World tab, the game's own (MapCanvas: the minimap's WORLD view,
// with no one on it), to drag about and zoom, as the game's map shows it or as its heights: the MAP
// and ELEVATION toggle, elevation being the floor under how high everything on it stands (Elevation:
// the buildings, the terrace and its walkways, the roads' banks), with the scale it's coloured by
// in the corner, and in the corner under it the sceneries it can be drawn as, night to start with.
// A place under the pointer is named beside it, with how high the spot is while heights show, and
// a click on one picks it.
class WorldMap {
  readonly el = el('section', 'card wide world-map');
  private readonly canvas = el('canvas');
  private readonly map = new MapCanvas(this.canvas);
  private readonly controls = new MapControls(this.canvas, () => this.map.baseScale('world'));
  private readonly toggle = el('div', 'toggle');
  private readonly sceneries = el('div', 'toggle sceneries');
  private scenery: SceneryKind = 'night';
  private readonly box = el('div', 'view');
  private heights: Elevation | null = null; // made, with its scale, the first time heights are shown
  private showsHeights = false;
  private readonly label = el('span', 'label');
  private readonly spots = placeSpots();
  private pressed: { x: number; y: number } | null = null;

  constructor(onPick: (id: Place['id']) => void) {
    const zoom = matchMedia('(pointer: coarse)').matches ? 'pinch' : 'scroll';
    for (const heights of [false, true]) {
      const button = el('button', '', heights ? 'ELEVATION' : 'MAP');
      button.addEventListener('click', () => this.show(heights));
      this.toggle.append(button);
    }
    this.show(false);
    for (const kind of SCENERY_KINDS) {
      const button = el('button', '', SCENERIES[kind].name);
      button.addEventListener('click', () => this.paint(kind));
      this.sceneries.append(button);
    }
    this.paint(this.scenery);
    this.canvas.addEventListener('pointerdown', (e) => (this.pressed = { x: e.clientX, y: e.clientY }));
    this.canvas.addEventListener('pointermove', (e) => this.hover(e));
    this.canvas.addEventListener('pointerleave', () => this.name(null, 0));
    this.canvas.addEventListener('click', (e) => {
      const from = this.pressed;
      if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > CLICK_SLOP) return;
      const spot = this.spotAt(e);
      if (spot) onPick(spot.id);
    });
    this.box.append(
      this.canvas,
      this.label,
      this.toggle,
      this.sceneries,
      el('span', 'hint', `drag to slide · ${zoom} to zoom`),
    );
    this.el.append(el('h2', '', 'Map'), this.box);
  }

  draw(): void {
    this.map.drawWorld(this.scenery, this.controls.framing, this.showsHeights ? this.heights : null);
  }

  private paint(scenery: SceneryKind): void {
    this.scenery = scenery;
    [...this.sceneries.children].forEach((b, i) => b.classList.toggle('on', SCENERY_KINDS[i] === scenery));
  }

  private show(heights: boolean): void {
    this.showsHeights = heights;
    if (heights && !this.heights) {
      this.heights = new Elevation();
      this.box.append(this.heights.legend());
    }
    this.box.classList.toggle('heights', heights);
    [...this.toggle.children].forEach((b, i) => b.classList.toggle('on', i === Number(heights)));
  }

  // The world point under the pointer.
  private pointAt(e: MouseEvent): { x: number; z: number } {
    const r = this.canvas.getBoundingClientRect();
    return this.map.worldAt(e.clientX - r.left, e.clientY - r.top, this.controls.framing);
  }

  private spotAt(e: MouseEvent): PlaceSpot | null {
    const at = this.pointAt(e);
    return (
      this.spots.find((s) => {
        const d = Math.hypot(at.x - s.x, at.z - s.z);
        return (!s.raised || this.showsHeights) && d <= s.r && d >= (s.inner ?? 0);
      }) ?? null
    );
  }

  private hover(e: PointerEvent): void {
    if (e.buttons) return this.name(null, 0); // dragging
    const at = this.pointAt(e);
    this.name(this.spotAt(e), this.showsHeights && this.heights ? this.heights.at(at.x, at.z) : 0);
    const r = this.canvas.getBoundingClientRect();
    this.label.style.left = `${e.clientX - r.left}px`;
    this.label.style.top = `${e.clientY - r.top}px`;
  }

  // Names the place under the pointer beside it, with how high the spot is, `height` metres over
  // the floor, where it's up off it; neither, and the label is put away.
  private name(spot: PlaceSpot | null, height: number): void {
    const place = spot && PLACES.find((p) => p.id === spot.id);
    const high = height >= 0.5 ? `${Math.round(height)} m` : '';
    this.label.textContent = [place ? placeTitle(place) : '', high].filter(Boolean).join(' · ');
    this.label.classList.toggle('on', this.label.textContent !== '');
    this.canvas.classList.toggle('over', !!place);
  }
}

const FLASH_MS = 1600; // how long a picked place's card stays lit, as .card.flash's animation runs

function worldPanel(lightbox: Lightbox): { panel: HTMLElement; map: WorldMap } {
  const panel = el('div', 'cards');
  const cards = new Map<Place['id'], HTMLElement>();
  const map = new WorldMap((id) => {
    const card = cards.get(id);
    if (!card) return;
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    card.classList.remove('flash');
    void card.offsetWidth; // restarts the animation on a second pick
    card.classList.add('flash');
    window.setTimeout(() => card.classList.remove('flash'), FLASH_MS);
  });
  map.el.append(gallery('places', WORLD_PHOTOS, lightbox));
  panel.append(map.el);
  for (const place of PLACES) {
    const card = el('section', 'card');
    card.append(
      el('h2', '', placeTitle(place)),
      gallery('places', place.photos, lightbox, { lead: true }),
      el('p', 'summary', place.summary),
      statTable(placeStats(place)),
      ...facts(place.facts),
    );
    cards.set(place.id, card);
    panel.append(card);
  }
  return { panel, map };
}

// The photo gallery: the game as it's played, three to a row.
function galleryPanel(lightbox: Lightbox): HTMLElement {
  const panel = gallery('gallery', GALLERY, lightbox);
  panel.classList.add('wall');
  return panel;
}

function botPage(id: BotId): HTMLElement {
  const bot = BOTS[id];
  const page = el('div');
  const head = el('h2', 'command', `/${bot.playerName}`);
  head.append(shortcutsNote(shortcutsOf(bot.playerName)), el('span', 'args', ` ${botArguments(id)}`));
  const [cmd, what] = BOT_EXAMPLES[id];
  const example = el('p', 'example');
  example.append(el('code', '', cmd), el('span', '', what));
  page.append(
    head,
    ...botDiagram(id, BOT_DIAGRAM_TEXT[id] ?? ''),
    el('p', 'summary', sentence(bot.blurb)),
    statTable(botFlagRows(id, BOT_FLAG_TEXT)),
    el('h3', '', 'For example'),
    example,
  );
  return page;
}

function botsPanel(): HTMLElement {
  const panel = el('div', 'cards');
  const lineup = defaultBotsFor('guide', () => 0);
  const circles = lineup.filter((b) => b.bot === 'circle').length;
  const stalkers = lineup.filter((b) => b.bot === 'stalker').length;
  const about = el('section', 'card wide');
  about.append(
    el('h2', '', 'Bots'),
    el('p', 'summary', BOT_NOTE),
    el(
      'p',
      'summary',
      `Every room starts with ${circles} circle bots, each in a random skin, and ${stalkers} Tung Tung Tung Sahur stalkers in the tower. Flags go in any order, each at most once.`,
    ),
  );
  const bots = el('section', 'card wide');
  bots.append(subTabs(BOT_IDS.map((id) => ({ title: BOTS[id].playerName, body: botPage(id) }))));
  panel.append(about, bots);
  return panel;
}

// A card to each mode: its name, what it is and photos of it.
function modesPanel(lightbox: Lightbox): HTMLElement {
  const panel = el('div', 'cards');
  for (const id of MODE_ORDER) {
    const { text, photos } = MODES[id];
    const card = el('section', 'card wide');
    card.append(el('h2', '', GAME_MODES[id].name), ...text.map((p) => el('p', 'summary', p)));
    if (photos.length) card.append(gallery('modes', photos, lightbox));
    panel.append(card);
  }
  return panel;
}

// Every piece of music, credited, with a button that plays it.
function musicPanel(): HTMLElement {
  const panel = el('div', 'cards');
  const card = el('section', 'card wide');
  const list = el('div', 'music');
  for (const id of MUSIC_IDS) {
    const play = el('button', '', `▶ ${MUSIC[id].title}`);
    play.addEventListener('click', () => audition(id));
    const row = el('div');
    row.append(play, el('span', 'shortcuts', creditLine(MUSIC[id])));
    list.append(row);
  }
  card.append(el('h2', '', 'Music'), el('p', 'summary', MUSIC_TEXT), list);
  panel.append(card);
  return panel;
}

function commandsPanel(): HTMLElement {
  const panel = el('div', 'cards');
  const controls = el('section', 'card wide');
  controls.append(
    el('h2', '', 'Controls'),
    subTabs(
      CONTROL_SHEETS.map(({ title, keys }) => ({
        title,
        body: statTable(keys.map(([label, value]) => ({ label, value }))),
      })),
    ),
  );
  panel.append(controls);
  for (const section of commandSections()) {
    const rows = section.groups.flatMap((group) => group.rows);
    const card = el('section', 'card');
    const table = statTable(rows.map((r) => ({ label: r.name, value: r.note })));
    rows.forEach((r, i) => {
      if (r.shortcuts.length) table.rows[i].cells[0].append(shortcutsNote(r.shortcuts));
    });
    card.append(el('h2', '', section.title), table);
    panel.append(card);
  }
  return panel;
}

function main(): void {
  const root = document.getElementById('guide')!;
  const header = el('header');
  const back = el('a', 'back', '← back to kathir world');
  back.href = '/';
  header.append(back, el('h1', '', 'KATHIR WORLD GUIDE'), ...INTRO.map((p) => el('p', 'intro', p)));

  const tabs: [string, string][] = [
    ['characters', 'CHARACTERS'],
    ['items', 'ITEMS'],
    ['world', 'WORLD'],
    ['modes', 'GAME MODES'],
    ['music', 'MUSIC'],
    ['bots', 'BOTS'],
    ['commands', 'COMMANDS'],
    ['gallery', 'GALLERY'],
  ];
  const nav = el('nav', 'tabs');
  const panels = new Map<string, HTMLElement>();
  const go = (tab: string, id = '') => {
    location.hash = id ? `${tab}/${id}` : tab;
  };
  const catalogs = [new Catalog('characters', characters(), go), new Catalog('items', items(), go)];
  panels.set('characters', catalogs[0].el);
  panels.set('items', catalogs[1].el);
  const lightbox = new Lightbox();
  const { panel: world, map: worldMap } = worldPanel(lightbox);
  panels.set('world', world);
  panels.set('modes', modesPanel(lightbox));
  panels.set('music', musicPanel());
  panels.set('bots', botsPanel());
  panels.set('commands', commandsPanel());
  panels.set('gallery', galleryPanel(lightbox));
  const buttons = new Map<string, HTMLButtonElement>();
  for (const [id, label] of tabs) {
    const b = el('button', '', label);
    b.addEventListener('click', () => go(id));
    nav.append(b);
    buttons.set(id, b);
  }
  const main = el('main');
  main.append(...panels.values());
  root.append(header, nav, main);

  let active = 'characters';
  const route = () => {
    const [tab, id] = location.hash.slice(1).split('/');
    active = panels.has(tab) ? tab : 'characters';
    for (const [key, panel] of panels) panel.classList.toggle('hidden', key !== active);
    for (const [key, b] of buttons) b.classList.toggle('on', key === active);
    const catalog = catalogs.find((c) => c.tab === active);
    if (catalog) catalog.show(id && catalog.has(id) ? id : catalog.current.id);
  };
  window.addEventListener('hashchange', route);
  route();

  const frame = () => {
    for (const c of catalogs) c.frame(c.tab === active);
    if (active === 'world') worldMap.draw();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

reloadOnStaleChunks();
main();
