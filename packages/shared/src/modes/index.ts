// The game modes a room can be created in (docs/game-modes.md). Freeplay is the game with no
// rules of its own: what a room is unless it's created as another, and what the room everyone
// shares always is. The rest are games, each with its own rules over the same world.
import type { BotSkins, GameBot } from './bots';
import type { Phase } from './game';
import { GameMode, type ModeRoom } from './mode';
import type { Command } from '../commands';
import { FREEPLAY_RULES, GHOST_ALLOWS, kindOf, type Rules } from './rules';
import { Racing } from './racing/referee';
import { RACING_RULES } from './racing/rules';
import { Shootout } from './shootout/referee';
import { SHOOTOUT_RULES } from './shootout/rules';
import type { RoomScenery, SceneryChange } from './scenery';
import type { Soundtrack, Theme } from './soundtracks';
import { VOICE_RANGE } from '../sim/constants';

export * from './bots';
export { CEREMONY_SECONDS, RESULTS_SECONDS, START_SECONDS, begun, type Phase } from './game';
export { MASTER_LEFT, type GameMode, type Joining, type ModeRoom } from './mode';
export { FREEPLAY_DYING, placeOf, placings } from './rules';
export type { Dying, Rules, Side, Sight, Standing } from './rules';
export * from './racing/state';
export * from './shootout/state';
export * from './scenery';
export * from './soundtracks';

export const GAME_MODE_IDS = ['freeplay', 'racing', 'shootout'] as const;
export type GameModeId = (typeof GAME_MODE_IDS)[number];
// How voices are heard in a room, its master's to set: by how near the speaker is, from anywhere,
// or from anywhere on one's own side of the game alone.
export const AUDIBILITIES = ['proximity', 'static', 'team'] as const;
export type Audibility = (typeof AUDIBILITIES)[number];
export const FREEPLAY: GameModeId = 'freeplay';

// What a room's creator can set as they make it, each a field of the create form.
export type RoomSetup = 'scenery';

export interface GameModeSpec {
  id: GameModeId;
  name: string; // what it's called wherever a mode is picked or named
  blurb: string; // the line under it where it's picked
  setup: readonly RoomSetup[]; // what its create form asks: a mode with a lobby sets its room up there
  voices: readonly Audibility[]; // how its master can have voices heard: `team` only where it has teams
}

export const GAME_MODES: Record<GameModeId, GameModeSpec> = {
  freeplay: {
    id: 'freeplay',
    name: 'Freeplay',
    blurb: 'No rules.',
    setup: ['scenery'],
    voices: ['proximity', 'static'],
  },
  racing: {
    id: 'racing',
    name: 'Racing',
    blurb: 'Race against other players (and bots) across hundreds of unique paths on the map.',
    setup: [],
    voices: ['proximity', 'static'],
  },
  shootout: {
    id: 'shootout',
    name: 'Shootout',
    blurb: 'Go head to head against players and AI bots in a krunker-style timed battle.',
    setup: [],
    voices: ['proximity', 'static', 'team'],
  },
};

// A running public room as the home screen lists it: the code it was made under, its game mode, and
// who's in it. The room server answers with its own (GET /rooms) and the lobby with every server's.
export interface RoomListing {
  room: string;
  game: GameModeId;
  people: number;
  bots: number;
}

export function isGameModeId(v: unknown): v is GameModeId {
  return typeof v === 'string' && (GAME_MODE_IDS as readonly string[]).includes(v);
}

// What makes each mode's game, and its rules.
const GAMES: Record<GameModeId, new (id: GameModeId, scenery: SceneryChange, room: ModeRoom) => GameMode> = {
  freeplay: GameMode,
  racing: Racing,
  shootout: Shootout,
};
const RULES: Record<GameModeId, Rules> = {
  freeplay: FREEPLAY_RULES,
  racing: RACING_RULES,
  shootout: SHOOTOUT_RULES,
};

// A room's game in mode `id`, its scenery set to `scenery`.
export function makeMode(id: GameModeId, scenery: SceneryChange, room: ModeRoom): GameMode {
  return new GAMES[id](id, scenery, room);
}

// The rules of the mode a game is in, which the Room enforces and the client shows: each is asked
// of the game as it stands, `rulesOf(game).dying(game)`.
export function rulesOf(game: GameState): Rules {
  return RULES[game.mode];
}

// How voices are heard as `game` stands: by proximity in a lobby, whatever the master has set for
// the game.
export function heardAs(game: GameState): Audibility {
  return game.phase === 'lobby' ? 'proximity' : game.audibility;
}

// How far apart two players (by id) can be and still hear each other's voices as `game` stands: 0
// where `team` keeps them apart, sides told apart by name and no side being one of its own.
export function voiceReach(game: GameState, a: string, b: string): number {
  const heard = heardAs(game);
  if (heard === 'proximity') return VOICE_RANGE;
  if (heard === 'static') return Infinity;
  const side = (id: string) => rulesOf(game).side(game, id)?.name;
  return side(a) === side(b) ? Infinity : 0;
}

// Why `command` is refused of `player` as `game` stands, or null: a ghost's by its own limits, which
// stand in for the game's since it isn't playing, and anyone else's by the game's rules. What the
// Room enforces and the client greys by.
export function refusal(game: GameState, player: { ghost: boolean }, command: Command): string | null {
  if (!player.ghost) return rulesOf(game).refuses(game, command);
  const kind = kindOf(command);
  return kind !== null && !GHOST_ALLOWS[kind] ? 'not as a ghost' : null;
}

// A room's game as everyone in it is told of it.
export interface GameState {
  mode: GameModeId; // set as the room is created, for good
  // The room master's id (mode.ts): whoever made the room. Null in global, which nobody made, and
  // in a room whose maker isn't in it yet.
  master: string | null;
  phase: Phase | null; // where the game is (game.ts); null in freeplay, which has no game to be anywhere in
  until: number | null; // the tick the phase's clock runs out at, where it has one: the start's countdown
  bots: GameBot[]; // the bots its game brings (bots.ts), as set: the first is bot 1. None in freeplay
  botSkins: BotSkins; // the skins they're drawn from (bots.ts)
  soundtrack: Soundtrack | null; // the music its game is played to (soundtracks.ts); null in freeplay
  // The podium its ceremony is on (game.ts), by its place among PODIUMS, from its results on; null
  // with no game over
  podium: number | null;
  audibility: Audibility;
  theme: Theme; // the room's theme (soundtracks.ts), heard among the world's others
  scenery: RoomScenery; // what the world is seen in (scenery.ts)
}

// What a player asks of the game (a `game` message): its master's to ask, starting it and ending it.
export const GAME_ACTIONS = ['start', 'end'] as const;
export type GameAction = (typeof GAME_ACTIONS)[number];

export function isGameAction(v: unknown): v is GameAction {
  return typeof v === 'string' && (GAME_ACTIONS as readonly string[]).includes(v);
}
