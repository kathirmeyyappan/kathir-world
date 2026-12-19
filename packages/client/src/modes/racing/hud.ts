// What a race has on the HUD while it's run (docs/game-modes.md): over the view, the grid's
// words and its count, then what a racer has to know (the clock on them once someone has
// finished, the place they finished in, that they're out); in the top right, their place; and
// once the race is run, its leaderboard.
import {
  RACE,
  TICK_RATE,
  isRacing,
  onTrack,
  placesOf,
  pointsFor,
  racing,
  spotAt,
  trackOf,
  type GameState,
  type Kart,
  type RacingState,
  type Round,
} from '@world/shared';
import { secondsUntil } from '../../ui/clock';
import type { Start } from '../../render/lakitu/Starter';
import { nameColour } from '../../render/liveries';
import type { BannerLine } from '../../ui/GameBanner';
import type { Leaderboard } from '../../ui/Results';
import type { Moment, Showing } from '../index';

const GO_SECONDS = 1; // how long GO! stands once the grid is let go
// Lakitu at the start: metres ahead of the start line and over the road that the top of his lights
// hangs, and the seconds he takes to come as the grid forms, stays once it's let go, and takes to go.
const STARTER = { ahead: 12, over: 4.6, come: 1.2, stay: 0.5, go: 1.2 };
const NONE: Showing = { line: null, scores: null, board: null, preview: null, starter: null };

export function racingHud(game: GameState, at: Moment): Showing {
  if (!isRacing(game) || !game.round) return NONE;
  const round = game.round;
  if (round.over !== null) return { ...NONE, board: boardOf(game, round, at.me, at.tick) };
  const places = placesOf(round, game.racers, alongOf(round, at.karts));
  // The place of someone racing or over the line; null for anyone else (out, or watching).
  const placed = !round.out.includes(at.me) && places.includes(at.me) ? places.indexOf(at.me) + 1 : null;
  const left = round.closes === null ? null : secondsUntil(round.closes, at.tick);
  const race = `race ${round.number + 1}/${game.races}`;
  const toGo = (round.go - at.tick) / TICK_RATE; // seconds until the grid is let go
  return {
    line: lineOf(game, round, at.me, toGo, placed, left),
    board: null,
    // The new track's map, for as long as the grid's words stand: until the count begins.
    preview: toGo > RACE.countdown ? `RACE ${round.number + 1}/${game.races} · ${lengthOf(round)} KM` : null,
    starter: starterOf(round, toGo),
    scores: {
      headline: placed === null ? null : ordinal(placed),
      caption: placed === null ? race : `of ${game.racers.length} · ${race}`,
      standings: [],
      mine: null,
      seconds: left,
      urgent: left !== null && left <= RACE.hurry,
    },
  };
}

// How long the round's track is from its start line to its finish, in kilometres to a tenth.
function lengthOf(round: Round): string {
  const track = trackOf(round.track);
  return ((track.finish - track.start) / 1000).toFixed(1);
}

// Lakitu with the starting lights, from the grid's forming until he's gone after it's let go: a
// lamp lit red for each second of the count that's begun, and all three green from GO.
function starterOf(round: Round, toGo: number): Start | null {
  if (toGo > RACE.grid || toGo < -(STARTER.stay + STARTER.go)) return null;
  const track = trackOf(round.track);
  const spot = spotAt(track, track.start + STARTER.ahead);
  return {
    at: { x: spot.x, y: spot.y + STARTER.over, z: spot.z },
    yaw: spot.yaw + Math.PI,
    here: toGo > 0 ? (RACE.grid - toGo) / STARTER.come : 1 - (-toGo - STARTER.stay) / STARTER.go,
    red: toGo > 0 && toGo <= RACE.countdown ? RACE.countdown + 1 - Math.ceil(toGo) : 0,
    green: toGo <= 0,
  };
}

// How far along the round's track each racer's kart is: null for one in no kart.
function alongOf(round: Round, karts: Kart[]): (id: string) => number | null {
  const track = trackOf(round.track);
  return (id) => {
    const kart = karts.find((k) => k.driver === id);
    return kart ? onTrack(track, kart.pos).at : null;
  };
}

// What the race says to a racer right now; nothing to someone only watching it.
function lineOf(
  game: RacingState,
  round: Round,
  me: string,
  toGo: number,
  placed: number | null,
  left: number | null,
): BannerLine | null {
  if (!game.racers.some((r) => r.id === me)) return null;
  if (placed === null) return { text: 'ELIMINATED\nwait for the race to end', tone: 'big' };
  if (toGo > RACE.countdown) return { text: 'Follow the green to the end as fast as you can!' };
  if (toGo > 0) return { text: String(Math.ceil(toGo)), tone: 'big' };
  if (toGo > -GO_SECONDS) return { text: 'GO!', tone: 'big' };
  if (round.finished.includes(me)) {
    const waiting = racing(round, game.racers).length > 0 && left !== null;
    return { text: `You finished ${ordinal(placed)}!${waiting ? `\nthe rest have ${left} seconds` : ''}` };
  }
  if (left === null) return null;
  const first = game.racers.find((r) => r.id === round.finished[0]);
  return {
    text: `${first?.name ?? 'someone'} finished! ${left} seconds left`,
    tone: left <= RACE.hurry ? 'urgent' : undefined,
  };
}

// A run race's leaderboard: every racer by their points in the game so far, with what this race
// gave them, until the next begins. Nobody on it has won: that's the game's results to say.
function boardOf(game: RacingState, round: Round, me: string, tick: number): Leaderboard {
  const last = round.number + 1 >= game.races;
  return {
    title: `RACE ${round.number + 1} OF ${game.races}`,
    colour: null,
    lines: game.racers
      .map((racer, i) => {
        const place = round.finished.indexOf(racer.id) + 1;
        const who = { avatar: racer.avatar, color: racer.colour };
        return {
          place: 1 + game.points.filter((points) => points > game.points[i]).length,
          name: racer.name,
          colour: nameColour(who),
          emblem: who,
          note: place > 0 ? `+${pointsFor(place, game.racers.length)}` : 'OUT',
          points: game.points[i],
          won: false,
          mine: racer.id === me,
        };
      })
      .sort((a, b) => b.points - a.points),
    footer: `${last ? 'results' : 'next race'} in ${secondsUntil(round.over ?? tick, tick)}`,
  };
}

// "1st", "2nd", "3rd", "4th", "11th", "22nd".
function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
}
