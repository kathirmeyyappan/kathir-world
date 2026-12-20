// Turns a room id into a live Connection.
//
// Three ways in, decided at runtime:
//   dev      VITE_ROOM_WS_URL is set: dial the room server directly (Vite proxies /ws).
//   hosted   the page was served by the room server itself (?direct=1): the WebSocket is
//            same-origin, so the proxy's session cookie applies and no token is needed.
//   launcher anywhere else (GitHub Pages): navigate to the lobby, which starts a session and
//            redirects the browser to the room host with the token. See docs/join-flow.png.
import {
  AVATARS,
  FREEPLAY,
  isAvatarId,
  isGameModeId,
  picked,
  sceneryIn,
  type Appearance,
  type AvatarId,
  type GameModeId,
  type RoomListing,
  type SceneryChange,
} from '@world/shared';
import { skinChoice, skinOf } from '../app/skins';
import { WsConnection, type Connection } from './Connection';
import { lobbyUrl, pageMeta } from './lobbyUrl';

const DIRECT_WS_URL = import.meta.env.VITE_ROOM_WS_URL as string | undefined;
// The home screen scrubs the query string after joining, so what it carried is kept in
// sessionStorage: a reload on the room host then rejoins the same room instead of showing the menu.
const startParams = new URLSearchParams(location.search);
if (startParams.has('direct')) sessionStorage.setItem('world.direct', '1');
if (startParams.get('lobby')) sessionStorage.setItem('world.lobby', startParams.get('lobby')!);
// Home is the launcher the player came from. Switching rooms goes through the lobby from this page,
// and the lobby names whatever sent it there, so this host itself is never taken for home.
const home = startParams.get('home');
if (home && home !== location.origin) sessionStorage.setItem('world.home', home);
export const SERVED_BY_ROOM_HOST = sessionStorage.getItem('world.direct') === '1';
// What the lobby says of the room it sent this page to, on the address it sent it to: the game
// mode the room was created in, whether it's public, what its scenery was set to, and whether this
// is the join that made it. The page hands each on to the room server as it joins, as given.
const LOBBY_SAYS = ['game', 'public', 'scenery', 'hour', 'made'];
// Home when it's another page: on the room host, the launcher (or dev page) the lobby named, else the
// launcher the room host puts in the page. Null on home itself.
export const HOME = sessionStorage.getItem('world.home') || pageMeta('world-home');

// localStorage: the name and the skin (a dropdown choice, app/skins.ts) the home screen offers first.
export const NAME_KEY = 'world.name';
export const SKIN_KEY = 'world.skin';

export function rememberRoom(roomId: string, you: Joiner): void {
  sessionStorage.setItem('world.room', roomId);
  sessionStorage.setItem('world.name', you.name);
  for (const [key, value] of [
    ['world.avatar', you.avatar],
    ['world.color', you.color],
  ] as const) {
    if (value) sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
  }
}

export function rememberedRoom(): ({ roomId: string } & Joiner) | null {
  const roomId = sessionStorage.getItem('world.room');
  if (!roomId) return null;
  const avatar = sessionStorage.getItem('world.avatar');
  return {
    roomId,
    name: sessionStorage.getItem('world.name') ?? '',
    avatar: isAvatarId(avatar) ? avatar : null,
    color: sessionStorage.getItem('world.color'),
  };
}

export function forgetRoom(): void {
  sessionStorage.removeItem('world.room');
  sessionStorage.removeItem('world.name');
  sessionStorage.removeItem('world.avatar');
  sessionStorage.removeItem('world.color');
}

// A new name, kept where the home screen looks for its default and where this tab's reload does.
export function rememberName(name: string): void {
  keep(NAME_KEY, name);
  if (sessionStorage.getItem('world.room')) sessionStorage.setItem('world.name', name);
}

// A new look, kept the same way, so a reload comes back in it. Only a look a person can join in
// counts (on foot, with a command): a dragon or a bot's look leaves the last.
export function rememberLook(who: Appearance): void {
  if (AVATARS[who.avatar].class !== 'walker' || AVATARS[who.avatar].command === null) return;
  const choice = skinChoice(who);
  keep(SKIN_KEY, choice);
  if (!sessionStorage.getItem('world.room')) return;
  const name = sessionStorage.getItem('world.name') ?? '';
  rememberRoom(sessionStorage.getItem('world.room')!, { name, ...skinOf(choice) });
}

function keep(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage blocked: the home screen won't offer it next time.
  }
}

// Home, opening on `query` when given (the home screen's own: a refused join's ?error=&tab=&code=),
// or this host's own menu when home isn't known.
export function homeUrl(query?: URLSearchParams): string {
  const url = new URL(HOME ?? location.pathname, location.href);
  if (query) url.search = query.toString();
  return url.href;
}

// Out of the room for good: the tab forgets it, so the home page doesn't rejoin it, and goes home.
export function leaveRoom(): void {
  forgetRoom();
  location.href = homeUrl();
}

// The room everyone shares. It is always there to join, and so never anyone's to create.
export const GLOBAL_ROOM = 'global';

// What a join asks of its code: `create` a room no one is in yet, or `join` one that's running. The
// lobby (or, in dev, the room server) refuses the other, and the refusal comes back to the home
// screen as its error.
export type JoinMode = 'create' | 'join';

// What a create makes: the room's game mode, whether it's public, listed on the home screen for
// anyone to join, or private, joined only by its code, and what its scenery is set to.
export interface Making {
  game: GameModeId;
  public: boolean;
  scenery: SceneryChange;
}
const NOTHING_MADE: Making = { game: FREEPLAY, public: false, scenery: picked('dynamic') };

export function madeQuery(query: URLSearchParams, making: Making): void {
  if (making.game !== FREEPLAY) query.set('game', making.game);
  if (making.public) query.set('public', '1');
  if (making.scenery.scenery === 'dynamic') return;
  query.set('scenery', making.scenery.scenery);
  query.set('hour', String(making.scenery.hour));
}

export function madeOf(query: URLSearchParams): Making {
  const game = query.get('game');
  return {
    game: isGameModeId(game) ? game : FREEPLAY,
    public: query.get('public') === '1',
    scenery: sceneryIn((key) => query.get(key)) ?? picked('dynamic'),
  };
}

// The link into a running room: a friend's invite, or with `you`, this player's own way to another
// room under their name and in their skin. On Pages or in dev the page itself takes ?room= (the
// home screen joins it); the room host's page only works with its session's cookie, so from there
// the link goes through the lobby, which finds the room's session.
export function roomLink(roomId: string, you?: Joiner): string {
  const lobby = lobbyUrl();
  if (lobby && SERVED_BY_ROOM_HOST) return lobbyJoin(lobby, roomId, you, 'join');
  const url = new URL(location.href);
  url.search = '';
  url.searchParams.set('room', roomId);
  for (const [key, value] of you ? joinQuery(you) : []) url.searchParams.set(key, value);
  return url.toString();
}

// To another room as `you`: the page goes where that room's link goes, and joins it there.
export function switchRoom(roomId: string, you: Joiner): void {
  location.href = roomLink(roomId, you);
}

// Who's joining: their name, their skin (null for the standard body), and its color by name: one
// of NAMED_COLORS for the standard body (null for one the room picks), or one of those the skin
// comes in (null for its own).
export interface Joiner {
  name: string;
  avatar: AvatarId | null;
  color: string | null;
}

function lobbyJoin(
  lobby: string,
  roomId: string,
  you: Joiner | undefined,
  mode: JoinMode,
  making = NOTHING_MADE,
): string {
  const query = you ? joinQuery(you) : new URLSearchParams();
  query.set('mode', mode);
  madeQuery(query, making);
  return `${lobby}/join/${encodeURIComponent(roomId)}?${query}`;
}

function joinQuery({ name, avatar, color }: Joiner): URLSearchParams {
  const query = new URLSearchParams({ name });
  if (avatar && avatar !== 'standard') query.set('avatar', avatar);
  if (color) query.set('color', color);
  return query;
}

export class LobbyUnavailableError extends Error {}

// Wake the lobby while the player is still typing a name, so Join doesn't pay its cold start.
// Opaque cross-origin fetch: we only need the request to land, not the response.
export function warmLobby(): void {
  const lobby = lobbyUrl();
  if (lobby) fetch(`${lobby}/healthz`, { mode: 'no-cors', cache: 'no-store' }).catch(() => {});
}

// The public rooms running now: the lobby's list, or in dev the room server's own. None where
// there's nothing to ask; null where it was asked and couldn't say (a lobby still starting).
export async function publicRooms(): Promise<RoomListing[] | null> {
  const from = DIRECT_WS_URL ? '' : lobbyUrl();
  if (from === null) return [];
  try {
    const res = await fetch(`${from}/rooms`, { cache: 'no-store' });
    return res.ok ? ((await res.json()) as RoomListing[]) : null;
  } catch {
    return null;
  }
}

// Into a room as `mode` asks, or with no mode, into the room host's own room (the one the lobby sent
// this page to, or this tab's on a reload), which the lobby has already admitted it to. `making` is
// what a create makes.
export async function joinRoom(
  roomId: string,
  you: Joiner,
  mode: JoinMode | null,
  making = NOTHING_MADE,
): Promise<Connection> {
  const ws = () => {
    const query = joinQuery(you);
    query.set('room', roomId);
    if (mode) query.set('mode', mode);
    madeQuery(query, making);
    return query;
  };
  const wsScheme = location.protocol === 'https:' ? 'wss' : 'ws';

  if (DIRECT_WS_URL) {
    const base = DIRECT_WS_URL.startsWith('/') ? `${wsScheme}://${location.host}${DIRECT_WS_URL}` : DIRECT_WS_URL;
    return WsConnection.connect(`${base}?${ws()}`);
  }

  // The room host serves one session's room; any other goes through the lobby.
  const lobby = lobbyUrl();
  if (SERVED_BY_ROOM_HOST && (!mode || !lobby)) {
    const query = ws();
    for (const key of LOBBY_SAYS) if (startParams.has(key)) query.set(key, startParams.get(key)!);
    return WsConnection.connect(`${wsScheme}://${location.host}/ws?${query}`);
  }

  if (!lobby) throw new LobbyUnavailableError('no lobby configured');
  location.href = lobbyJoin(lobby, roomId, you, mode ?? 'join', making);
  return new Promise(() => {});
}
