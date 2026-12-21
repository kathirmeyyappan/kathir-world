// A room's game mode as its Room knows it (docs/game-modes.md): what the Room tells it of and asks
// it, with freeplay's answers. Freeplay is this class as it stands, the game with no rules of its
// own, and every other mode is it with some of these answered its own way. The Room never asks
// which mode it's in: it tells its mode what happened and takes its answers. What the client has
// to agree with isn't asked here: that's the mode's rules (rules.ts), read off the state it gives.
import type { SpawnArea } from '../content/regions';
import type { Worn } from '../sim/avatars';
import type { PlayerState, Vec3 } from '../sim/types';
import type { Plays } from './bots';
import { GAME_MODES, type Audibility, type GameAction, type GameModeId, type GameState } from './index';
import type { MusicId } from '../content/music';
import { TICK_RATE } from '../sim/constants';
import { iceAt, type Ice } from '../sim/ice';
import { growthAt, type Growth } from '../sim/props';
import { dealScenery, isSceneryChange, type RoomScenery, type SceneryChange } from './scenery';
import { isMusicChange, SHUFFLE_SECONDS, lobbyShuffle, type Theme, type ThemeControl } from './soundtracks';

// What everyone is told as the room closes behind its master.
export const MASTER_LEFT = 'the room master ended the room';

// What a mode can do to the room it's the game of.
export interface ModeRoom {
  tick(): number; // the room's tick as it stands
  random(): number; // the room's own dice, from 0 up to 1: a seeded room plays out the same
  // Its dice for its music, its scenery and its teams' colours, from 0 up to 1, apart from the
  // room's own so that a deal of any of them changes nothing else that's thrown for.
  stagingRandom(): number;
  publish(): void; // tells everyone in the room the game's state as it stands
  close(reason: string): void; // ends the room for everyone in it, who are told why
  people(): PlayerState[]; // everyone seated who isn't a bot
  everyone(): PlayerState[]; // all but the bots dead for good: once a game has begun, those in it
  // Asks the host for one of the bots app's bots to join as `name`, wearing `avatar`: a bot of
  // the game's own, apart from the ones a player calls. False where the host can start none.
  call(bot: Plays, name: string, look: Worn): boolean;
  // A new body for `player` somewhere in `areas`, as whoever comes in is given: a full life, nothing
  // held or worn, in the look they had if it's one on foot. Returns them in it.
  embody(player: PlayerState, areas: SpawnArea[]): PlayerState;
  // A new body for `player` sat in a kart of their own that stands at `at` on the ground, its
  // nose along `yaw`. Returns them in it.
  seat(player: PlayerState, at: Vec3, yaw: number): PlayerState;
  // A new body for `player` on foot, their feet at `at`, facing `yaw`. Returns them in it.
  stand(player: PlayerState, at: Vec3, yaw: number): PlayerState;
  // A new body for `player` where they are, as a ghost (sim/types.ts): out of the game, and of
  // whatever they drove, which goes with them. Returns them in it.
  haunt(player: PlayerState): PlayerState;
  // Gives `player` `colour` to go by, which their body is in unless its look is worn in a colour
  // of its own. Returns the one they went by.
  recolour(player: PlayerState, colour: string): string;
  kartOf(player: PlayerState): { pos: Vec3 } | null; // the kart they drive, where it is; null on foot
  dropBots(): void; // every living bot drops dead where it stands, as /kill-bots does
  // The world as a room starts with it: no karts, no frost, no hearts left lying, and no bots
  // dead for good, whose seats go at once.
  clear(): void;
}

// What a join is made as the game stands: a player in it, a ghost (sim/types.ts `ghost`: in the
// room and not in the game), or nothing, turned away with why.
export type Joining = 'player' | 'ghost' | { away: string };

// Who's joining: whether it's a bot, and the name it comes as.
export interface Joiner {
  bot: boolean;
  name: string;
}

export class GameMode {
  // The room master's id: the player who made the room, whose it is for as long as it lasts. Null in
  // a room nobody made (global), and until its maker is in it: someone they told the code to can be
  // seated first, and isn't its master for that.
  protected master: string | null = null;
  audibility: Audibility = 'proximity';
  protected readonly theme: Theme = { pick: 'shuffle', on: null, paused: false }; // the room's theme (soundtracks.ts), its master's to set
  private order: MusicId[] = []; // the shuffle's pieces, dealt at the room's first step
  private turn = 0; // how many of them the shuffle has been on
  private nextTurn = 0; // the tick the shuffle moves on at
  private turnLeft = 0; // ticks of its piece the shuffle had left as it was paused
  protected scenery: RoomScenery; // the room's scenery (scenery.ts), its master's to set

  constructor(
    readonly id: GameModeId,
    scenery: SceneryChange,
    protected readonly room: ModeRoom,
  ) {
    this.scenery = this.staged(scenery);
  }

  // The room's scenery set as `change` says and dealt afresh: a new day and a new time for `dynamic`.
  protected staged(change: SceneryChange): RoomScenery {
    return { pick: change.scenery, ...dealScenery(change, this.room.tick(), () => this.room.stagingRandom()) };
  }

  // The ice the room's day has laid over the ground at `tick` (sim/ice.ts), or null with none.
  ice(tick: number): Ice | null {
    return iceAt(this.scenery, tick);
  }

  // The props the room's day has standing at `tick` (sim/props.ts), or null with none.
  growth(tick: number): Growth | null {
    return growthAt(this.scenery, tick);
  }

  // The game as everyone in the room is told of it.
  get state(): GameState {
    return {
      mode: this.id,
      master: this.master,
      phase: null,
      until: null,
      bots: [],
      botSkins: 'all',
      soundtrack: null,
      podium: null,
      audibility: this.audibility,
      theme: { ...this.theme },
      scenery: { ...this.scenery },
    };
  }

  // What someone joining right now is.
  joining(_who: Joiner): Joining {
    return 'player';
  }

  // Someone took a seat. `made`: theirs is the join that made the room, whose master they are.
  joined(player: PlayerState, made: boolean): void {
    if (!made || this.master !== null || player.bot) return;
    this.master = player.id;
    this.room.publish();
  }

  // Someone's seat went. The room is its master's: it goes when they do, however they went.
  left(player: PlayerState): void {
    if (player.id === this.master) this.room.close(MASTER_LEFT);
  }

  // Whether someone dead is brought back in a new body: a person, always. A bot that isn't lies a
  // while and its seat is dropped, which ends its run.
  revives(player: PlayerState): boolean {
    return !player.bot;
  }

  // Where someone back from the dead is stood, their feet and the way they face, or null:
  // somewhere in RESPAWN_AREAS, as anyone is.
  returns(_player: PlayerState): (Vec3 & { yaw: number }) | null {
    return null;
  }

  // A player asked something of the game (a `game` message).
  asked(_player: PlayerState, _action: GameAction): void {}

  // A person or a bot died: by `killer`'s doing, or with null by their own or nobody's (a fall, the
  // ground past the edge, a crash).
  died(_victim: PlayerState, _killer: PlayerState | null): void {}

  // The room's settings are its master's to change: how voices are heard at any time, and the rest
  // as the mode allows.
  changed(player: PlayerState, change: unknown): void {
    if (player.id !== this.master) return;
    if (change && typeof change === 'object' && 'audibility' in change) {
      const way = GAME_MODES[this.id].voices.find((offered) => offered === change.audibility);
      if (!way || way === this.audibility) return;
      this.audibility = way;
      return this.room.publish();
    }
    this.settle(change);
  }

  // A change to any other setting, freeplay's at any time: its scenery and its theme.
  protected settle(change: unknown): void {
    if (isSceneryChange(change)) {
      this.scenery = this.staged(change);
      return this.room.publish();
    }
    if (!isMusicChange(change) || 'soundtrack' in change) return;
    if ('control' in change) return this.control(change.control);
    this.theme.pick = change.theme;
    this.theme.paused = false;
    if (change.theme === 'shuffle') return this.shuffle();
    this.theme.on = change.theme === 'none' ? null : change.theme;
    this.room.publish();
  }

  // A step of the room is beginning.
  step(): void {
    if (this.theme.pick === 'shuffle' && !this.theme.paused && this.room.tick() >= this.nextTurn) this.shuffle();
  }

  private control(control: ThemeControl): void {
    const { pick, on, paused } = this.theme;
    if (control === 'pause' && on && !paused) {
      this.theme.paused = true;
      this.turnLeft = this.nextTurn - this.room.tick();
    } else if (control === 'play' && paused) {
      this.theme.paused = false;
      this.nextTurn = this.room.tick() + this.turnLeft;
    } else if ((control === 'back' || control === 'next') && pick === 'shuffle') {
      if (control === 'back') this.turn = (this.turn + this.order.length - 2) % this.order.length;
      this.theme.paused = false;
      return this.shuffle();
    } else return;
    this.room.publish();
  }

  // The shuffle moves on to its next piece.
  protected shuffle(): void {
    if (this.order.length === 0) this.order = lobbyShuffle(() => this.room.stagingRandom());
    this.theme.on = this.order[this.turn++ % this.order.length];
    this.nextTurn = this.room.tick() + SHUFFLE_SECONDS * TICK_RATE;
    this.room.publish();
  }
}
