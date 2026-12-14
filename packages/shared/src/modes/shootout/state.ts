// Shootout's own part of a game's state (docs/game-modes.md): its settings, which its room master
// changes in the lobby, everyone's team, and each team's points.
import type { AvatarId } from '../../sim/avatars';
import { NAMED_COLORS } from '../../sim/constants';
import type { GameBot, Plays } from '../bots';
import type { GameState } from '../index';
import type { Side } from '../rules';

// The teams there can be: each one's colour, which its players go by in a game, and its name, which
// is the colour's, so a player knows theirs by sight. A room deals them in an order of its own
// (`ShootoutState.colours`), so its first two aren't the same two every time.
export const TEAMS: readonly Side[] = [
  { name: 'GREEN TEAM', colour: NAMED_COLORS.green },
  { name: 'BLUE TEAM', colour: NAMED_COLORS.blue },
  { name: 'RED TEAM', colour: NAMED_COLORS.red },
  { name: 'YELLOW TEAM', colour: NAMED_COLORS.yellow },
];
export const MIN_TEAMS = 2;
// What a kill of someone on another team is worth to the killer's, and what a death costs the dead
// player's own, which never has less than nothing: one at another's hands, a teammate's too, or
// a suicide, one with nobody else to it (a fall, out of bounds, their own blast or crash).
export const POINTS = { kill: 3, death: 1, suicide: 2 };
// How long a game runs, in seconds: what it's set to at first, how far a step moves it, and how short
// and how long it can be set.
export const CLOCK = { seconds: 300, step: 30, min: 30, max: 1200 };

// The bot that fights: the bots app's fighter (modal-bots/bots/fighter_bot.py), which reads how
// good to be off its level among the game's bots, and its side off the teams.
export const FIGHTER_BOT: Plays = { bot: 'fighter', worker: 'combat' };
// The looks its bots are never drawn in: Plankton, too small a mark for a fair fight.
export const UNFIT_LOOKS: readonly AvatarId[] = ['plankton'];

export interface ShootoutState extends GameState {
  mode: 'shootout';
  seconds: number; // how long its game runs, as set
  // Each team's members, in TEAMS' order: a person by their id, and one of the game's bots by its
  // key (`GameBot.key`), here or still to come. Everyone in the game is on one.
  teams: string[][];
  points: number[]; // each team's points in the game being played, or last played
  // Which of TEAMS each team is, by its place there, in the order teams are added: dealt as the
  // room is made, every one of them once.
  colours: number[];
}

export function isShootout(game: GameState): game is ShootoutState {
  return game.mode === 'shootout';
}

// The team at that place among a game's teams, as it's named and coloured.
export function teamAt(game: Pick<ShootoutState, 'colours'>, team: number): Side {
  return TEAMS[game.colours[team]];
}

// What a player goes by on a team: one of the game's bots its key, anyone else their id.
export function memberOf(bots: GameBot[], player: string): string {
  return bots.find((bot) => bot.id === player)?.key ?? player;
}

// A change its room master makes to its own settings.
export type ShootoutChange =
  | { clock: number } // how long its game runs, seconds
  | { teams: number } // how many teams there are
  | { move: string; to: number }; // a member of a team to the team at that place in TEAMS

export function isShootoutChange(v: unknown): v is ShootoutChange {
  if (typeof v !== 'object' || v === null) return false;
  const c = v as Record<string, unknown>;
  if ('clock' in c) return Number.isFinite(c.clock);
  if ('teams' in c) return Number.isInteger(c.teams);
  return typeof c.move === 'string' && Number.isInteger(c.to);
}
