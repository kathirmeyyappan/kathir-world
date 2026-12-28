// What's in the menu: a tab for playing (who you are, the room you're in and its link, other rooms),
// one of every chat command as a button, and one for settings (sound, the view, the guide). Every row reads and changes something another
// part of the client keeps (the connection for a rename, Sfx's channels, View's perspective, the
// browser's fullscreen, the Picture's pixel size and frame rate), handed in as MenuHooks, so a new
// setting is a row here and nothing else has to know about it.
import {
  GAME_MODES,
  type Audibility,
  GAME_MODE_IDS,
  MAX_NAME_LENGTH,
  MAX_ROOM_ID_LENGTH,
  RENAME_SECONDS,
  cleanName,
  isMusicId,
  isValidRoomId,
  rulesOf,
  type Area,
  type AvatarId,
  type GameAction,
  type GameState,
  type GearId,
  type ItemId,
  type KartId,
} from '@world/shared';
import { skinChoice, skinChoices, skinCommand, skinOf } from '../../app/skins';
import type { Voice } from '../../voice/Voice';
import type { Channel, Sfx } from '../../audio/Sfx';
import type { Conductor } from '../../game/Conductor';
import type { View } from '../../game/View';
import { MODE_SETTINGS } from '../../modes';
import { musicRows, TRACKS } from '../../modes/music';
import { sceneryRows } from '../../modes/scenery';
import { commandSections, type Row as Command } from '../commands';
import { GLOBAL_ROOM, SERVED_BY_ROOM_HOST, inviteLink, leaveRoom, switchRoom } from '../../net/lobby';
import type { Picture } from '../../render/Picture';
import type { ClockTime } from '../RoomClock';
import type { Listed } from '../emblem';
import type { Minimap } from '../Minimap';
import { BOOK, GITHUB, NOTES } from '../pixelIcons';
import type { Field, Note, Row, Section, Select, Tab } from './rows';

const GUIDE_URL = '/guide/';
const REPO_URL = 'https://github.com/kathirmeyyappan/world';
// How long a rename may take to show in the room before the menu says it didn't: a snapshot comes
// thirty times a second, so this is a lost message, not a slow one.
const RENAME_TIMEOUT_MS = 3000;

export interface MenuHooks {
  roomId: string;
  online: boolean; // false offline, where no one else can come and there's no other room to go to
  sfx: Sfx;
  voice?: Voice;
  view: View;
  picture: Picture;
  minimap: Minimap; // the HUD's, whose view the PLAY tab's map shares
  rename: (name: string) => void; // asks the room to call this player `name` from now on
  // What leaving the room does besides, to warn of before any way out of it: closing it for
  // everyone, when it's the room master leaving (the shared package's modes/game.ts). Null: nothing.
  leaving: () => string | null;
  game: () => GameState; // the room's game as the Room last told of it (the shared package's modes/)
  master: () => boolean; // whether the player is its room master
  act: (action: GameAction) => void; // asks something of the game: the room master's to ask
  set: (change: unknown) => void; // asks for a change to the game's settings: the room master's too
  listed: (id: string) => Listed; // a player in the room as a board lists them
  commands: () => void; // opens the commands menu, which C does from the menu as from the world
  command: (word: string) => void; // sends a chat command, by its word ("mario" for /mario)
  // A command's button on the COMMANDS tab: why the room's game refuses it now (or null), pressed,
  // and pointed at before it's pressed.
  refusedCommand: (command: Command) => string | null;
  useCommand: (command: Command) => void;
  pointCommand: (command: Command) => void;
  teleport: (to: Area) => void; // a place's name double clicked on the PLAY tab's map
  conductor: Conductor; // the music: what's playing, credited at the top, and the player's stereo
  time: () => ClockTime; // the room's clock, at the top
}

// The player as the menu last saw them (Menu.sync, once a frame): their name, and the body the
// PLAY tab's preview draws, as it is.
export interface Me {
  name: string;
  avatar: AvatarId;
  color: string;
  item: ItemId | null;
  gear: GearId | null;
  chilled: boolean; // frosted over by an ice hit
  ghost: boolean; // in the room and not in its game: seen through
  shattered: number[]; // a dragon's weak points shot out (sim/dragon.ts DragonState)
  kart: KartId | null; // the kart they drive, or none
}

// The ROOM tab is there in a room with a master, and is the one its master's menu opens on where
// the room has a game.
export function menuTabs(hooks: MenuHooks, me: Me): Tab[] {
  return [
    {
      title: 'PLAY',
      sections: [you(hooks, me), ...(hooks.online ? [thisRoom(hooks)] : []), switching(hooks, me), more()],
    },
    { title: 'COMMANDS', sections: commands(hooks) },
    {
      title: 'ROOM',
      sections: [theGame(hooks), ...settings(hooks), voiceChat(hooks)],
      shown: () => hooks.game().master !== null,
      first: () => hooks.master(),
    },
    { title: 'SETTINGS', sections: [sound(hooks), picture(hooks.picture), seeing(hooks.view)] },
  ];
}

// The commands card's sections, each its note and then each group of its commands a row of buttons.
function commands(hooks: MenuHooks): Section[] {
  return commandSections().map(({ title, note, groups }) => ({
    title: title.toUpperCase(),
    rows: [
      ...(note ? [{ kind: 'words' as const, text: () => note }] : []),
      ...groups.map((group) => ({
        kind: 'commands' as const,
        title: groups.length > 1 ? group.title.toUpperCase() : undefined,
        commands: group.rows,
        refused: hooks.refusedCommand,
        use: hooks.useCommand,
        point: hooks.pointCommand,
      })),
    ],
  }));
}

// Each mode's own settings (modes/) and under them the scenery and music every mode has, there in
// a room whose game is in that mode.
function settings(hooks: MenuHooks): Section[] {
  return GAME_MODE_IDS.map((mode) => ({
    title: 'SETTINGS',
    rows: [...MODE_SETTINGS[mode](hooks), ...sceneryRows(hooks, () => hooks.time().hour), ...musicRows(hooks, mode)],
    shown: () => hooks.game().mode === mode,
    wide: true,
  }));
}

// How the room's voices can be heard, what each is called and what it means.
const VOICES: Record<Audibility, { label: string; means: string }> = {
  proximity: { label: 'PROXIMITY', means: 'Voices are heard based on proximity to a given player.' },
  static: { label: 'STATIC', means: 'All unmuted players are heard regardless of distance.' },
  team: { label: 'STATIC + TEAM ONLY', means: 'Only hear voices of your teammates.' },
};

function voiceChat(hooks: MenuHooks): Section {
  const audibility = () => hooks.game().audibility;
  return {
    title: 'VOICE CHAT',
    wide: true,
    shown: () => !!hooks.voice,
    rows: [
      {
        kind: 'choices',
        label: 'PLAYER AUDIBILITY',
        options: () => GAME_MODES[hooks.game().mode].voices.map((value) => ({ value, label: VOICES[value].label })),
        value: audibility,
        pick: (value) => hooks.set({ audibility: value }),
        can: hooks.master,
      },
      { kind: 'words', text: () => VOICES[audibility()].means },
    ],
  };
}

// The room's game (docs/game-modes.md): what it is, and the START that begins it from its lobby and
// the END GAME that takes it back there. Everyone sees them; they're the room master's to press,
// START once the game is set up to (the mode's rule, which the Room holds it to; a press before then
// says what's missing), and greyed for everyone else.
function theGame(hooks: MenuHooks): Section {
  const lobby = () => hooks.game().phase === 'lobby';
  const unready = () => (lobby() ? rulesOf(hooks.game()).starts(hooks.game()) : null);
  return {
    title: 'THIS GAME',
    shown: () => hooks.game().phase !== null,
    rows: [
      { kind: 'words', big: true, text: () => GAME_MODES[hooks.game().mode].name },
      { kind: 'words', text: () => GAME_MODES[hooks.game().mode].blurb },
      {
        kind: 'buttons',
        buttons: [
          {
            label: 'START GAME',
            press: () => hooks.act('start'),
            shown: lobby,
            enabled: hooks.master,
            refused: () => {
              const why = unready();
              return why === null ? null : `To start, ${why}.`;
            },
          },
          {
            label: 'END GAME',
            press: () => hooks.act('end'),
            shown: () => !lobby(),
            enabled: hooks.master,
            danger: true,
          },
        ],
      },
      {
        kind: 'words',
        text: () => (hooks.master() ? '' : 'Only the room master can set up, start and end the game.'),
      },
    ],
  };
}

// The page fullscreen, HUD included, or back out; the browser's own Esc comes out too.
export function toggleFullscreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.().catch(() => {});
}

function you(hooks: MenuHooks, me: Me): Section {
  return { title: 'YOU', rows: [nameField(hooks, me), skinSelect(hooks, me)] };
}

// The room's code and the link that brings a friend into it.
function thisRoom(hooks: MenuHooks): Section {
  return {
    title: 'THIS ROOM',
    rows: [
      {
        kind: 'share',
        name: hooks.roomId,
        link: inviteLink(hooks.roomId),
        // Anyone who opens the room host's address without its cookie is turned away before the page.
        note: SERVED_BY_ROOM_HOST ? 'send this link — the address bar only works for you' : undefined,
      },
    ],
  };
}

// Other rooms, and the way out. Offline there's no other room to go to, only home.
function switching(hooks: MenuHooks, me: Me): Section {
  const leave = { label: 'LEAVE ROOM', press: leaveRoom, warning: hooks.leaving, danger: true };
  if (!hooks.online) return { title: 'SWITCH ROOM', rows: [{ kind: 'buttons', buttons: [leave] }] };
  const global =
    hooks.roomId === GLOBAL_ROOM
      ? []
      : [{ label: 'JOIN GLOBAL', press: () => go(GLOBAL_ROOM, me), warning: hooks.leaving }];
  return { title: 'SWITCH ROOM', rows: [roomField(hooks, me), { kind: 'buttons', buttons: [...global, leave] }] };
}

// The look the player wears, changed as its chat command changes it.
function skinSelect(hooks: MenuHooks, me: Me): Select {
  return {
    kind: 'select',
    label: 'SKIN',
    choices: skinChoices(true),
    value: () => skinChoice(me),
    pick: (value) => {
      const command = skinCommand(value);
      if (command) hooks.command(command);
    },
  };
}

// The name everyone sees over your head and in the room list. The room refuses a rename within
// RENAME_SECONDS of the last, so the box does too rather than send one it knows won't take.
function nameField(hooks: MenuHooks, me: Me): Field {
  let asked: { name: string; at: number } | null = null;
  let error: string | null = null;
  return {
    kind: 'field',
    label: 'NAME',
    placeholder: 'who are you',
    maxLength: MAX_NAME_LENGTH,
    action: 'SAVE',
    hint: 'shown over your head and in the room list',
    value: () => me.name,
    submit: (text) => {
      const name = cleanName(text);
      const now = performance.now();
      error = !name
        ? 'type a name first'
        : name === me.name
          ? `you're already ${name}`
          : asked && now - asked.at < RENAME_SECONDS * 1000
            ? `one rename every ${RENAME_SECONDS} seconds`
            : null;
      if (error) return;
      asked = { name, at: now };
      hooks.rename(name);
    },
    note: (): Note | null => {
      if (error) return { text: error, tone: 'bad' };
      if (!asked) return null;
      if (me.name === asked.name) return { text: `everyone sees ${asked.name} now`, tone: 'ok' };
      if (performance.now() - asked.at > RENAME_TIMEOUT_MS)
        return { text: "it didn't go through, try again", tone: 'bad' };
      return { text: 'renaming...', tone: 'busy' };
    },
  };
}

// Another running room by its code, under the name you have now. A new room is made on the home
// screen; a code no one is in sends you there with the lobby's error. Where leaving this room is to
// be warned of (`hooks.leaving`), the first GO for a code says so and the second goes.
function roomField(hooks: MenuHooks, me: Me): Field {
  let note: Note | null = null;
  let warned: string | null = null; // the code the warning was given for
  return {
    kind: 'field',
    label: 'ROOM CODE',
    placeholder: 'e.g. late-night',
    maxLength: MAX_ROOM_ID_LENGTH,
    action: 'GO',
    hint: 'a room someone is in; make a new one from home',
    submit: (text) => {
      const code = text.trim().toLowerCase();
      if (!isValidRoomId(code)) note = { text: 'room codes are 1-24 letters, digits or dashes', tone: 'bad' };
      else if (code === hooks.roomId) note = { text: `you're in ${code} already`, tone: 'bad' };
      else if (hooks.leaving() !== null && warned !== code) {
        warned = code;
        note = { text: `${hooks.leaving()} GO again to leave.`, tone: 'bad' };
      } else {
        note = { text: `joining ${code}...`, tone: 'busy' };
        go(code, me);
      }
    },
    note: () => note,
  };
}

// The page leaves for the other room behind the loading screen, as a join from the home screen does.
function go(code: string, me: Me): void {
  document.getElementById('loading')?.classList.remove('hidden');
  switchRoom(code, { name: me.name, ...skinOf(skinChoice(me)) });
}

function sound({ sfx, conductor, voice, listed }: MenuHooks): Section {
  const volume = (label: string, c: Channel): Row => ({
    kind: 'slider',
    label,
    value: () => sfx.level(c).of,
    muted: () => sfx.level(c).muted,
    set: (of, muted) => sfx.setLevel(c, { of, muted }),
  });
  const stereo: Row = {
    kind: 'select',
    label: 'STEREO',
    icon: NOTES,
    choices: [{ value: 'none', label: 'None', note: 'the music round you' }, ...TRACKS],
    value: () => conductor.stereo ?? 'none',
    pick: (value) => conductor.setStereo(isMusicId(value) ? value : null),
    hint: 'FOR YOU ONLY: play selected soundtrack in place of all other music',
  };
  const rows: Row[] = [volume('MUSIC', 'music'), volume('SOUND EFFECTS', 'effects')];
  if (voice)
    rows.push(
      {
        kind: 'slider',
        label: 'PLAYER VOICES',
        value: () => voice.level.of,
        muted: () => voice.level.muted,
        set: (of, muted) => voice.setLevel({ of, muted }),
      },
      {
        kind: 'toggle',
        label: 'MICROPHONE',
        value: () => voice.mic,
        press: () => void voice.toggleMic(),
        can: () => voice.ready,
      },
      { kind: 'words', text: () => voice.status },
      {
        kind: 'mutes',
        players: () => voice.players.filter((p) => !p.bot).map((p) => listed(p.id)),
        muted: (id) => voice.isMuted(id),
        toggle: (id) => voice.toggleMute(id),
      },
    );
  rows.push(stereo);
  return { title: 'SOUND', rows };
}

function seeing(view: View): Section {
  const rows: Row[] = [
    {
      kind: 'toggle',
      label: 'PERSPECTIVE',
      control: 'perspective',
      value: () => (view.mode === 'first' ? 'FIRST PERSON' : 'THIRD PERSON'),
      press: () => view.toggle(),
    },
  ];
  // A phone whose browser can't take a page fullscreen (an iPhone's) gets no row for it.
  if (document.fullscreenEnabled)
    rows.push({
      kind: 'toggle',
      label: 'FULLSCREEN',
      control: 'fullscreen',
      value: () => (document.fullscreenElement ? 'ON' : 'OFF'),
      press: toggleFullscreen,
    });
  return { title: 'VIEW', rows };
}

// How the frame is drawn: the size of its pixels (auto moves with what the machine keeps up with,
// or one chosen) and the frames a second.
function picture(picture: Picture): Section {
  const auto = () => picture.pixels === 'auto';
  return {
    title: 'PICTURE',
    rows: [
      {
        kind: 'stepper',
        label: 'PIXEL SIZE',
        value: () => `${picture.level}×`,
        step: (by) => picture.stepPixels(by),
        can: (by) => picture.canStepPixels(by),
        auto: {
          label: () => (auto() ? `AUTO (${picture.level}×)` : 'AUTO'),
          on: auto,
          press: () => picture.setPixels('auto'),
        },
        // Finer than the device is trusted with (it has died there, or says its memory is too little),
        // or than auto has seen this machine keep up with: the fill may be more than its tab survives.
        hint: () => {
          const limit = picture.limit;
          if (limit && picture.level < limit.size)
            return limit.reason === 'crashed'
              ? 'THE GAME HAS CRASHED AT THIS SIZE ON THIS DEVICE'
              : 'THIS DEVICE HAS TOO LITTLE MEMORY FOR THIS SIZE';
          return picture.level < picture.autoLevel ? 'AT THIS SIZE THE GAME MIGHT CRASH' : null;
        },
      },
      {
        kind: 'stepper',
        label: 'FRAME RATE',
        value: () => `${picture.frameRate} FPS`,
        step: (by) => picture.stepFrameRate(by),
        can: (by) => picture.canStepFrameRate(by),
      },
    ],
  };
}

// The guide and the source, as the home screen offers them.
function more(): Section {
  return {
    title: 'MORE',
    rows: [
      {
        kind: 'links',
        links: [
          { label: 'KATHIR WORLD GUIDE', href: GUIDE_URL, icon: BOOK, classes: { o: 'ink' } },
          { label: 'SOURCE CODE', href: REPO_URL, icon: GITHUB },
        ],
      },
    ],
  };
}
