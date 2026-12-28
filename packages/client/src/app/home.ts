// Home screen: the room on the left, under two tabs: JOIN one that's running (the global room, one
// by code, or a public one from the list of those running) or CREATE a room under a code no one is
// using, private or public, in a game mode picked from those there are, with its line under it, the player on the right (their
// name, and a skin from a dropdown shown on a turning stage with the name over its head, as the
// guide and the menu show bodies, on foot or sat in a kart). Resolves with a live Connection. Also honours
// ?room= for invite links (its code filled in), with &name=&avatar=&color= to join it at once, and
// ?error=&tab=&code= for a join the lobby turned away, which it sends back here.
import {
  GAME_MODES,
  GAME_MODE_IDS,
  NAMED_COLORS,
  colourCalled,
  isAvatarId,
  isSceneryPick,
  picked,
  stepTime,
  isValidRoomId,
  sanitizeName,
  type AvatarId,
  type GameModeId,
  type KartId,
  type RoomListing,
} from '@world/shared';
import { audition } from '../audio/Sfx';
import { VOICES, take } from '../audio/voices';
import { LocalConnection, type Connection } from '../net/Connection';
import {
  GLOBAL_ROOM,
  HOME,
  LobbyUnavailableError,
  SERVED_BY_ROOM_HOST,
  forgetRoom,
  homeUrl,
  joinRoom,
  madeOf,
  madeQuery,
  publicRooms,
  rememberRoom,
  NAME_KEY,
  SKIN_KEY,
  rememberedRoom,
  warmLobby,
  type JoinMode,
  type Joiner,
  type Making,
} from '../net/lobby';
import type { BodyView, Shown } from '../render/BodyView';
import { nameColour } from '../render/liveries';
import { counted } from '../ui/counted';
import { BOOK, CAMERA, GITHUB, pixelSvg } from '../ui/pixelIcons';
import { Choice } from './Choice';
import { SCENERY_CHOICES } from '../modes/scenery';
import { clockText } from '../ui/RoomClock';
import { Picker } from './Picker';
import { choiceOf, skinChoices, skinOf } from './skins';

export interface HomeResult {
  connection: Connection;
  roomId: string;
  name: string;
}

// The dropdown's first choice: the standard body in a named color drawn afresh each time the page
// loads, so that people who keep it don't all join alike. The choice is kept, never the color.
const STANDARD = 'standard';
const ROLLED = Object.keys(NAMED_COLORS)[Math.floor(Math.random() * Object.keys(NAMED_COLORS).length)];
const UNPAINTED = '#ffffff'; // what the stage paints a skin of its own, which takes no paint
const SEATS_IN: KartId = 'standard'; // the kart the stage's body is shown sat in, in its own paint
const ROOMS_EVERY_MS = 15_000; // between looks at which public rooms are running
const ROOMS_RETRY_MS = 2_000; // between looks while none has been answered yet (a lobby still waking)
const TAG_PX = 16; // the least the name over the stage's body is drawn at: the view is small and close

// What each tab's button says, and the line under its code, if any.
const TABS: Record<JoinMode, { action: string; hint: string }> = {
  create: {
    action: 'CREATE',
    hint: 'by creating this room, you become the room master and have control over game settings in-game',
  },
  join: { action: 'JOIN', hint: '' },
};

export function showHome(): Promise<HomeResult> {
  const root = document.getElementById('home')!;
  const nameInput = document.getElementById('home-name') as HTMLInputElement;
  const roomInput = document.getElementById('home-room') as HTMLInputElement;
  const joinBtn = document.getElementById('home-join') as HTMLButtonElement;
  const globalBtn = document.getElementById('home-global') as HTMLButtonElement;
  const offlineBtn = document.getElementById('home-offline') as HTMLButtonElement;
  const status = document.getElementById('home-status')!;
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('.home-tabs [role=tab]')];
  const modeHint = document.getElementById('home-mode-hint')!;
  const buttons = [joinBtn, globalBtn, offlineBtn, ...tabs];
  document.getElementById('home-guide')!.prepend(pixelSvg(BOOK, 'home-icon', { o: 'ink' }));
  document.getElementById('home-gallery')!.prepend(pixelSvg(CAMERA, 'home-icon', { o: 'ink' }));
  document.getElementById('home-source')!.prepend(pixelSvg(GITHUB, 'home-icon'));

  const params = new URLSearchParams(location.search);
  // The game mode a create makes its room in, and under it what that mode's form asks (a field
  // marked with a `data-setup` is there for the modes whose `setup` names it).
  const createRows = root.querySelectorAll<HTMLElement>('.home-create');
  const gameBlurb = document.getElementById('home-game-blurb')!;
  let mode: JoinMode = 'join';
  const asks = (id: GameModeId | null, row: HTMLElement) =>
    !row.dataset.setup || (id !== null && GAME_MODES[id].setup.some((setup) => setup === row.dataset.setup));
  const describe = (id: GameModeId | null) => {
    gameBlurb.textContent = id === null ? '' : GAME_MODES[id].blurb;
    for (const row of createRows) row.classList.toggle('hidden', mode !== 'create' || !asks(id, row));
    joinBtn.classList.toggle('greyed', mode === 'create' && id === null);
  };
  const game = new Choice<GameModeId>(
    document.getElementById('home-game')!,
    GAME_MODE_IDS.map((id) => ({ value: id, label: GAME_MODES[id].name.toUpperCase() })),
    (id) => {
      describe(id);
      status.textContent = '';
    },
    null,
  );
  // The scenery a create sets, and the hour a held one is held at, stepped as the menu's TIME is.
  let setting = picked('dynamic');
  const [earlier, hour, later] = document.getElementById('home-hour')!.children;
  const showSetting = () => {
    scenery.choose(setting.scenery);
    hour.textContent = clockText(setting.hour);
    for (const step of [earlier, later]) (step as HTMLButtonElement).disabled = setting.scenery === 'dynamic';
  };
  const scenery = new Picker(document.getElementById('home-scenery')!, SCENERY_CHOICES, (value) => {
    if (isSceneryPick(value)) setting = picked(value);
    showSetting();
  });
  for (const [step, by] of [
    [earlier, -1],
    [later, 1],
  ] as const) {
    step.addEventListener('click', () => {
      setting = stepTime(setting, by);
      showSetting();
    });
  }
  showSetting();
  const open = new Choice(document.getElementById('home-open')!, [
    { value: 'public', label: 'PUBLIC' },
    { value: 'private', label: 'PRIVATE' },
  ]);
  const making = (id: GameModeId): Making => ({
    game: id,
    public: open.value === 'public',
    scenery: GAME_MODES[id].setup.includes('scenery') ? setting : picked('dynamic'),
  });
  // A create turned away comes back with what it would have made.
  if (params.get('tab') === 'create' && params.has('game')) {
    const made = madeOf(params);
    game.choose(made.game);
    open.choose(made.public ? 'public' : 'private');
    setting = made.scenery;
    showSetting();
  }

  const globalRow = document.getElementById('home-global-row')!;
  const pick = (to: JoinMode) => {
    mode = to;
    globalRow.classList.toggle('hidden', to !== 'join');
    describe(game.value);
    for (const tab of tabs) tab.setAttribute('aria-selected', String(tab.dataset.mode === to));
    joinBtn.textContent = TABS[to].action;
    modeHint.textContent = TABS[to].hint;
  };
  for (const tab of tabs) tab.addEventListener('click', () => pick(tab.dataset.mode === 'join' ? 'join' : 'create'));

  const loading = document.getElementById('loading')!;
  nameInput.value = params.get('name') ?? stored(NAME_KEY) ?? '';
  roomInput.value = params.get('room') ?? params.get('code') ?? '';
  pick(params.get('tab') === 'create' ? 'create' : 'join');
  // Picking a look says its intro, as switching to it in the game does, and stops the last one's.
  const skin = new Picker(document.getElementById('home-skin')!, skinChoices(), (value) => {
    audition(take(VOICES[lookOf(value).avatar ?? 'standard'].enter) ?? null);
  });
  const asked = params.has('avatar') || params.has('color');
  skin.choose(asked ? choiceOf(avatarOf(params.get('avatar')), params.get('color')) : (stored(SKIN_KEY) ?? STANDARD));
  const stage = new Stage(document.getElementById('home-view')!, skin, () => sanitizeName(nameInput.value));
  const refused = params.get('error');

  const joiner = (): Joiner => ({
    name: sanitizeName(nameInput.value),
    ...lookOf(skin.value),
  });
  const keep = (you: Joiner) => {
    store(NAME_KEY, you.name);
    store(SKIN_KEY, skin.value);
  };

  // The page loads showing the loading screen. Only reveal the home screen when there is
  // nothing to auto-join (or an auto-join fails), so arriving via the lobby never flashes it.
  // `why` is the line under it, and `roomId` the room that line is about.
  //
  // The room host never reveals it. Everything its page fetches (a look's chunk and atlas, a sound,
  // the guide) goes through the room's session, which ends a minute after the room is left, and a
  // form outliving it draws every look in Babylon's missing texture, a red checkerboard. So home
  // opens on the launcher the player came from in this page's place, saying the same.
  let busy = false;
  const showForm = (why = '', roomId = roomInput.value) => {
    if (HOME) {
      forgetRoom();
      const back = new URLSearchParams({ error: why, tab: mode, code: roomId });
      if (mode === 'create' && game.value) madeQuery(back, making(game.value));
      location.replace(homeUrl(why ? back : undefined));
      return;
    }
    busy = false;
    buttons.forEach((b) => (b.disabled = false));
    loading.classList.add('hidden');
    root.classList.remove('hidden');
    status.textContent = why;
    stage.start();
  };
  const hideForm = () => {
    root.classList.add('hidden');
    stage.stop();
  };
  // Back from the lobby restores this page from the back/forward cache as it was left: mid-join,
  // waiting on a navigation that has already happened. Hand the form back.
  const restore = (e: PageTransitionEvent) => {
    if (!e.persisted) return;
    showForm();
  };
  window.addEventListener('pageshow', restore);

  return new Promise((finish) => {
    let listing = 0; // the timer of the next look at the rooms running
    let joined = false; // the page is done: no more looks
    const resolve = (result: HomeResult) => {
      window.removeEventListener('pageshow', restore);
      joined = true;
      window.clearTimeout(listing);
      stage.dispose();
      finish(result);
    };
    // `mode` null: the room host's own room, which the lobby has already let this page into.
    // `making`: what a create makes.
    const attempt = async (roomId: string, mode: JoinMode | null, making?: Making) => {
      if (busy) return;
      const you = joiner();
      roomId = roomId.trim().toLowerCase();
      if (!isValidRoomId(roomId)) {
        showForm('room codes are 1-24 letters, digits or dashes', roomId);
        return;
      }
      busy = true;
      buttons.forEach((b) => (b.disabled = true));
      status.textContent = `connecting to ${roomId}...`;
      keep(you);
      // The wait is mostly the lobby round trip and the room's session start, and on the
      // launcher that is a page navigation this page stays visible through. Show the loading
      // screen for it, so the join looks like one continuous load; a failure brings the form back.
      hideForm();
      loading.classList.remove('hidden');
      try {
        const connection = await joinRoom(roomId, you, mode, making);
        if (SERVED_BY_ROOM_HOST) {
          rememberRoom(roomId, you);
          history.replaceState(null, '', location.pathname);
        }
        resolve({ connection, roomId, name: you.name });
      } catch (err) {
        if (err instanceof LobbyUnavailableError) {
          showForm('no multiplayer server here. play offline instead?', roomId);
          offlineBtn.classList.remove('hidden');
        } else {
          showForm(err instanceof Error ? err.message : 'could not connect', roomId);
        }
      }
    };

    const joinTyped = () => {
      if (mode === 'create' && !game.value) {
        status.textContent = 'pick a game mode';
        return;
      }
      if (!roomInput.value.trim()) {
        status.textContent = 'enter a room code';
        roomInput.focus();
        return;
      }
      attempt(roomInput.value, mode, game.value && mode === 'create' ? making(game.value) : undefined);
    };
    joinBtn.addEventListener('click', joinTyped);
    roomInput.addEventListener('keydown', (e) => {
      if (e.code === 'Enter') joinTyped();
    });
    nameInput.addEventListener('keydown', (e) => {
      if (e.code === 'Enter') roomInput.value ? joinTyped() : roomInput.focus();
    });
    globalBtn.addEventListener('click', () => attempt(GLOBAL_ROOM, 'join'));
    // The public rooms running, each a button that joins it, and on global's own button who's in it:
    // looked up as the form shows, then every ROOMS_EVERY_MS while it's up. Until the lobby has
    // answered (it may be waking) the row says it's loading, and it and the form while it's away are
    // checked every ROOMS_RETRY_MS, so neither a cold start nor a join that fell back to the form
    // leaves its list empty for a whole period.
    const roomsRow = document.getElementById('home-rooms-row')!;
    const globalCount = globalBtn.querySelector('.count')!;
    const listRooms = async () => {
      let next = ROOMS_RETRY_MS;
      if (!root.classList.contains('hidden')) {
        const running = await publicRooms();
        if (running) {
          next = ROOMS_EVERY_MS;
          const global = running.find(({ room }) => room === GLOBAL_ROOM);
          globalCount.textContent = global?.people ? countOf(global) : '';
          const others = running.filter((listing) => listing !== global);
          roomsRow.dataset.state = others.length === 0 ? 'none' : 'some';
          document.getElementById('home-rooms')!.replaceChildren(
            ...others.map((listing) => {
              const { room, game } = listing;
              const button = document.createElement('button');
              const span = (className: string, textContent: string) =>
                Object.assign(document.createElement('span'), { className, textContent });
              const mode = span('mode', GAME_MODES[game].name);
              mode.dataset.game = game;
              button.append(span('code', room), mode, span('count', countOf(listing)));
              button.addEventListener('click', () => attempt(room, 'join'));
              return button;
            }),
          );
        }
      }
      if (!joined) listing = window.setTimeout(listRooms, next);
    };
    offlineBtn.addEventListener('click', () => {
      const you = joiner();
      keep(you);
      hideForm();
      // A film's room has nothing floating about to stray into a shot, and its dead lie until the
      // script takes them away, each leaving its heart then (docs/filming.md).
      const options = params.has('film') ? { pickupAreas: [], cubes: [], botCorpseSeconds: Infinity } : {};
      resolve({
        connection: new LocalConnection(you.name, you.avatar, you.color, options),
        roomId: 'offline',
        name: you.name,
      });
    });

    // On the room host, ?room= is where the lobby sent this page; anywhere else it's an invite,
    // which waits on the form unless it says who's joining.
    const remembered = SERVED_BY_ROOM_HOST ? rememberedRoom() : null;
    if (refused) {
      // Turned away on the way to another room: this tab is out of the one it was in.
      forgetRoom();
      history.replaceState(null, '', location.pathname);
      showForm(refused);
      roomInput.focus();
    } else if (params.get('room') && (SERVED_BY_ROOM_HOST || params.has('name')))
      attempt(params.get('room')!, SERVED_BY_ROOM_HOST ? null : 'join');
    else if (remembered) {
      nameInput.value = remembered.name || nameInput.value;
      skin.choose(choiceOf(remembered.avatar, remembered.color));
      attempt(remembered.roomId, null);
    } else if (params.get('offline') !== null) offlineBtn.click();
    else {
      showForm();
      if (!SERVED_BY_ROOM_HOST) warmLobby();
      (nameInput.value ? roomInput : nameInput).focus();
    }
    void listRooms();
  });
}

function countOf({ people, bots }: RoomListing): string {
  return `${people} online · ${counted(bots, 'bot')}`;
}

// What a dropdown choice joins as.
function lookOf(value: string): { avatar: AvatarId | null; color: string | null } {
  return value === STANDARD ? { avatar: null, color: ROLLED } : skinOf(value);
}

function avatarOf(id: string | null): AvatarId | null {
  return isAvatarId(id) ? id : null;
}

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage blocked: the home screen won't offer it next time.
  }
}

// The chosen skin on its stage. Babylon comes in with the game's own chunk, so the view is fetched
// the first time the form is shown (never on an auto-join) and drawn each frame while it's up.
class Stage {
  private view: BodyView | null = null;
  private loading = false;
  private disposed = false; // the chunk can arrive after a quick join has already left the form
  private frame = 0;
  private readonly tag = document.createElement('div');
  private readonly seat: Choice<'foot' | 'kart'>;

  constructor(
    private readonly box: HTMLElement,
    private readonly skin: Picker,
    private readonly name: () => string,
  ) {
    this.tag.className = 'name-tag';
    box.append(this.tag);
    this.seat = new Choice(box.querySelector<HTMLElement>('.home-seat')!, [
      { value: 'foot', label: 'ON FOOT' },
      { value: 'kart', label: 'IN KART' },
    ]);
  }

  start(): void {
    if (this.frame) return;
    if (!this.view && !this.loading) {
      this.loading = true;
      void import('../render/BodyView').then(({ BodyView }) => {
        if (this.disposed) return;
        this.view = new BodyView(1 / devicePixelRatio); // the home screen draws nothing else
        this.box.prepend(this.view.canvas);
      });
    }
    const draw = () => {
      const shown = this.shown();
      this.view?.sync(shown, true);
      this.label(shown);
      this.frame = requestAnimationFrame(draw);
    };
    this.frame = requestAnimationFrame(draw);
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.view?.sync(this.shown(), false);
  }

  // The name over the body's head, as the world's tags (ui/NameTags.ts) draw it.
  private label(shown: Shown): void {
    const at = this.view?.overHead();
    this.tag.style.display = at ? 'block' : 'none';
    if (!at) return;
    if (this.tag.textContent !== shown.name) this.tag.textContent = shown.name;
    this.tag.style.color = nameColour(shown);
    this.tag.style.fontSize = `${Math.max(TAG_PX, at.px)}px`;
    this.tag.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -50%)`;
  }

  private shown(): Shown {
    const { avatar, color } = lookOf(this.skin.value);
    const named = color && Object.hasOwn(NAMED_COLORS, color) ? NAMED_COLORS[color] : null;
    return {
      name: this.name(),
      avatar: avatar ?? 'standard',
      color: (avatar ? colourCalled(avatar, color) : named) ?? UNPAINTED,
      item: null,
      gear: null,
      chilled: false,
      ghost: false,
      shattered: [],
      kart: this.seat.value === 'kart' ? SEATS_IN : null,
    };
  }

  // Off for good: the game gets the GPU to itself.
  dispose(): void {
    this.disposed = true;
    this.stop();
    this.view?.dispose();
    this.view = null;
  }
}
