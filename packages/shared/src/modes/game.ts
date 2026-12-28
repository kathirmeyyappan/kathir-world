// What every mode with a game shares (docs/game-modes.md), which freeplay has none of: the flow its
// room master runs it through, the bots it brings and the music it's played to. A lobby, which is
// freeplay but for the game waiting to be started; the start, counted down; the game; and the lobby
// again, by way of its results and a ceremony for its winners.
import type { MusicId } from '../content/music';
import { PODIUMS, blockOf, podiumSpot, type PodiumKind } from '../content/podiums';
import { RESPAWN_AREAS, SPAWN_AREAS } from '../content/regions';
import { lookName, wornBy, type AvatarId, type Worn } from '../sim/avatars';
import { TICK_RATE } from '../sim/constants';
import type { PlayerState, Vec3 } from '../sim/types';
import {
  BOT_LEVELS,
  BOT_WAIT,
  DEFAULT_BOTS,
  MOST_BOTS,
  botLooks,
  botName,
  isBotsChange,
  type BotSkins,
  type BotsChange,
  type GameBot,
  type Plays,
} from './bots';
import type { GameAction, GameState } from './index';
import { GameMode, type Joiner, type Joining } from './mode';
import { kindOf, placings, type Allowed, type Dying, type Rules } from './rules';
import { isSceneryChange, settingOf } from './scenery';
import { deal, isMusicChange, type Soundtrack } from './soundtracks';

// Seconds counted down for everyone to the game, once whoever its start waits for is here.
export const START_SECONDS = 3;
// Seconds a game's results stand alone before its ceremony, and seconds that runs before everyone
// is back in the lobby.
export const RESULTS_SECONDS = 5;
export const CEREMONY_SECONDS = 15;
const CROWD = 64; // the spots of a podium's crowd that the dead come back among

// Where a game is: waiting in its lobby, started and waiting for its bots to come, counting down to
// its beginning, being played, or over: its results standing, and then its ceremony, everyone on a
// podium (content/podiums.ts) with its winners shown off.
export type Phase = 'lobby' | 'gathering' | 'starting' | 'playing' | 'results' | 'ceremony';

// Whether a game in `phase` has begun and its lobby isn't back: its points and its sides stand.
export function begun(phase: Phase | null): boolean {
  return phase === 'playing' || phase === 'results' || phase === 'ceremony';
}

// Whether a game in `phase` has been started and isn't over.
export function underWay(phase: Phase | null): boolean {
  return phase === 'gathering' || phase === 'starting' || phase === 'playing';
}

// What a mode says of its own game, where its answer is a value.
export interface Playing {
  // The commands it allows, from its start until its lobby is back. Its lobby is freeplay's, where
  // nothing is refused.
  allows: Allowed;
  // What no hearts means while it's played.
  dying: Dying;
}

// What no hearts means in a game's lobby, which is somewhere to wait: a body lies long enough for
// its player to see it, and they're back with nothing put over the view.
const LOBBY_DYING: Dying = { seconds: 3, screen: false };

// What a ceremony allows, whatever its game did: a free-for-all on foot, with nothing that leaves
// the podium, changes who's who on it or brings anyone to it.
const CEREMONY_ALLOWS: Allowed = {
  speedy: true,
  weapon: true,
  gear: true,
  unequip: true,
  look: true,
  dragon: false,
  colour: false,
  bot: false,
  'kill-bots': false,
  kart: false,
  teleport: false,
};

// A game's rules: its lobby's, the same for every game, and what its mode says of its `own` game.
export function gameRules(own: Playing): Rules {
  return {
    refuses(game, command) {
      if (game.phase === null || game.phase === 'lobby') return null;
      const kind = kindOf(command);
      const allows = game.phase === 'ceremony' ? CEREMONY_ALLOWS : own.allows;
      return kind !== null && !allows[kind] ? 'not during a game' : null;
    },
    dying: (game) => (game.phase === 'playing' ? own.dying : LOBBY_DYING),
    starts: () => null,
    side: () => null,
    standings: () => [],
    sees: () => 'plain',
    track: () => null,
    seated: () => false,
    held: () => false,
  };
}

export abstract class Game extends GameMode {
  private phase: Phase = 'lobby';
  private until: number | null = null; // the tick the phase runs out at, where it's on a clock
  // The bots it brings (bots.ts), as set: the first is bot 1. And of those its last start asked
  // for, the ones that aren't here, each by the name it's to come as: still to come, or gone since.
  protected bots: GameBot[] = [];
  private botSkins: BotSkins = 'all'; // the skins its bots are drawn from
  private readonly awaited = new Map<string, GameBot>();
  private keys = 0; // how many bots it has ever had, for the next one's key
  private readonly soundtrack: Soundtrack = { pick: 'random', on: null };
  private readonly heard: MusicId[] = []; // every piece dealt, oldest first
  private podium: number | null = null; // the podium its ceremony is on, by its place among PODIUMS, picked as its results stand

  // Its mode's rules, the bot that plays its game, the looks its bots are never drawn in, and the
  // kind of podium its winners are shown off on.
  protected abstract readonly rules: Rules;
  protected abstract readonly plays: Plays;
  protected abstract readonly stands: PodiumKind;
  protected readonly unfit: readonly AvatarId[] = [];

  override get state(): GameState {
    return {
      ...super.state,
      phase: this.phase,
      until: this.until,
      bots: this.bots.map((bot) => ({ ...bot, look: { ...bot.look } })),
      botSkins: this.botSkins,
      soundtrack: { ...this.soundtrack },
      podium: this.podium,
      // Its lobby's theme is heard until the game is.
      theme: { ...this.theme, on: begun(this.phase) ? null : this.theme.on },
    };
  }

  // A game is those who were there as it began, and the bots it asked for itself, whenever each
  // comes until it's over: the lobby's bots die as it starts and no other is seated meanwhile, and
  // a person who comes once it has begun watches it as a ghost until the lobby is back. One of its
  // own bots that comes once it's over has missed the game it was asked for.
  override joining({ bot, name }: Joiner): Joining {
    const lobby = this.phase === 'lobby';
    if (!bot) return begun(this.phase) ? 'ghost' : 'player';
    const over = this.phase === 'results' || this.phase === 'ceremony';
    if (this.awaits(name)) return lobby || over ? { away: 'its game is over' } : 'player';
    return lobby ? 'player' : { away: 'a game is on' };
  }

  // A bot the game asked for has come: into the game, if that's begun without it. The room's maker
  // is its master, and with them in it the first lobby begins, with `DEFAULT_BOTS` bots.
  override joined(player: PlayerState, made: boolean): void {
    const bot = player.bot ? this.awaited.get(player.name) : undefined;
    if (bot) {
      this.awaited.delete(player.name);
      bot.id = player.id;
      if (this.playing) this.enter(player);
      this.room.publish();
      return;
    }
    const maker = made && this.master === null && !player.bot;
    super.joined(player, made);
    if (maker) this.fill();
  }

  // The bots a new room starts with, added as its master would, the first at the least level and
  // each after it one level up (`DEFAULT_BOTS` of them, one at each).
  private fill(): void {
    for (let i = 0; i < DEFAULT_BOTS; i++) {
      this.setBots({ bots: 'more' });
      this.setBots({ bot: i, level: BOT_LEVELS.least + i });
    }
  }

  // A bot of the game's that goes is still one of its bots: let back in for as long as the game
  // lasts, and to come again with the next.
  override left(player: PlayerState): void {
    const bot = this.botOf(player.id);
    if (bot) {
      bot.id = null;
      this.awaited.set(player.name, bot);
      this.room.publish();
    }
    super.left(player);
  }

  // A person always comes back from the dead, and so does a bot of the game's own from its start
  // until the lobby is back: it's in the game as anyone is.
  override revives(player: PlayerState): boolean {
    return super.revives(player) || (this.phase !== 'lobby' && this.botOf(player.id) !== undefined);
  }

  // The game is the master's to start, from its lobby once it's set up to, and to end, from
  // anywhere else.
  override asked(player: PlayerState, action: GameAction): void {
    if (player.id !== this.master) return;
    if (action === 'start' && this.phase === 'lobby' && this.rules.starts(this.state) === null) this.start();
    else if (action === 'end' && this.phase !== 'lobby') this.toLobby();
  }

  // Its other settings are the master's to change in the lobby: its scenery, its soundtrack and its
  // bots, as every game's are, and its mode's own.
  protected override settle(change: unknown): void {
    if (this.phase !== 'lobby') return;
    if (isSceneryChange(change)) this.scenery = this.staged(change);
    else if (isMusicChange(change)) {
      if (!('soundtrack' in change)) return;
      this.soundtrack.pick = change.soundtrack;
    } else if (!(isBotsChange(change) ? this.setBots(change) : this.set(change))) return;
    this.room.publish();
  }

  // Takes a change to the mode's own settings. False: it isn't one.
  protected set(_change: unknown): boolean {
    return false;
  }

  // One of its bots is added, at the level of the last there is and in a look of its own, or
  // taken away, or set to a level or to another look; or every one of them is drawn another look
  // as the skins they're drawn from are set. False: nothing came of it.
  private setBots(change: BotsChange): boolean {
    if ('skins' in change) {
      if (change.skins === this.botSkins) return false;
      this.botSkins = change.skins;
      for (const bot of this.bots) bot.look = this.look(bot);
    } else if ('bot' in change) {
      const bot = this.bots.at(change.bot);
      if (!bot || change.bot < 0) return false;
      if ('level' in change) bot.level = change.level;
      else bot.look = this.look(bot);
    } else if (change.bots === 'more') {
      if (this.bots.length >= MOST_BOTS) return false;
      const bot = {
        key: `bot:${this.keys++}`,
        level: this.bots.at(-1)?.level ?? BOT_LEVELS.first,
        look: this.look(),
        id: null,
      };
      this.bots.push(bot);
      this.added(bot);
    } else {
      const bot = this.goes();
      if (!bot) return false;
      this.bots = this.bots.filter((other) => other !== bot);
      this.dropped(bot);
    }
    return true;
  }

  // A look for a bot, by the room's dice, of those its bots come in, each as likely as its weight:
  // one that none of the others wears and nobody here does, while there's one, and for a bot drawn
  // again never the one it has.
  private look(again?: GameBot): Worn {
    const name = ({ avatar, colour }: Worn) => lookName(avatar, colour);
    const others = this.bots.filter((bot) => bot !== again).map((bot) => bot.look);
    const worn = new Set([...this.room.people().map(wornBy), ...others].map(name));
    const looks = botLooks(this.botSkins, this.unfit).filter(({ look }) => !again || name(look) !== name(again.look));
    const free = looks.filter(({ look }) => !worn.has(name(look)));
    const from = free.length > 0 ? free : looks;
    let left = this.room.random() * from.reduce((sum, { weight }) => sum + weight, 0);
    return (from.find(({ weight }) => (left -= weight) < 0) ?? from[from.length - 1]).look;
  }

  // A bot was added to those the game brings, or taken from them: its mode's to follow, where it
  // lists its bots among its players.
  protected added(_bot: GameBot): void {}
  protected dropped(_bot: GameBot): void {}

  // The bot that goes as one is taken away: the last added, unless its mode says another.
  protected goes(): GameBot | undefined {
    return this.bots.at(-1);
  }

  // The game's bot that the player `id` is, if they're one.
  protected botOf(id: string): GameBot | undefined {
    return this.bots.find((bot) => bot.id === id);
  }

  // Its bots are asked for as it's started, each by the name it's to come as and in its look; one
  // still here from somewhere else isn't asked for again.
  private gather(): void {
    this.awaited.clear();
    this.bots.forEach((bot, i) => {
      bot.id = null;
      if (this.room.call(this.plays, botName(i), bot.look)) this.awaited.set(botName(i), bot);
    });
  }

  // Whether a bot called `name` is one the game asked for that isn't here.
  private awaits(name: string): boolean {
    return this.awaited.has(name);
  }

  // Every bot the game asked for has come, or the clock a phase is on runs out: the wait for them
  // into the countdown; that into the game; the game, where its mode gives it one, into its
  // results; those into its ceremony; and that back into the lobby.
  override step(): void {
    super.step();
    if (this.phase === 'gathering' && this.awaited.size === 0) return this.countDown();
    if (this.until === null || this.room.tick() < this.until) return;
    if (this.phase === 'gathering') this.countDown();
    else if (this.phase === 'starting') this.begin();
    else if (this.phase === 'playing') this.finish();
    else if (this.phase === 'results') this.celebrate();
    else if (this.phase === 'ceremony') this.toLobby();
  }

  // The game is over, by its clock or by its mode's own rule: its results stand, then its ceremony.
  protected finish(): void {
    const ofKind = PODIUMS.flatMap((podium, i) => (podium.kind === this.stands ? [i] : []));
    this.podium = ofKind[Math.floor(this.room.stagingRandom() * ofKind.length)];
    this.to('results', this.room.tick() + RESULTS_SECONDS * TICK_RATE);
  }

  // The ceremony: on a world with nothing left on it from the game, everyone still here is stood
  // on one of the podiums of the game's kind, in a new body: whoever took a place it has a block
  // for on that block, and the rest, those who watched the game among them, in the crowd before
  // the blocks.
  private celebrate(): void {
    if (this.podium === null) return this.toLobby();
    const podium = PODIUMS[this.podium];
    const placed = placings(this.rules.standings(this.state));
    this.room.clear();
    const taking = this.room.everyone().map((player) => ({ player, place: blockOf(podium, placed.get(player.id)) }));
    const stood = new Map<number | null, number>();
    for (const { player, place } of taking) {
      const n = stood.get(place) ?? 0;
      stood.set(place, n + 1);
      const spot = podiumSpot(podium, place, n, taking.filter((taker) => taker.place === place).length);
      this.room.stand(player, spot, spot.yaw);
    }
    this.to('ceremony', this.room.tick() + CEREMONY_SECONDS * TICK_RATE);
  }

  // Whoever dies at the ceremony comes back in its crowd.
  override returns(player: PlayerState): (Vec3 & { yaw: number }) | null {
    if (this.phase !== 'ceremony' || this.podium === null) return super.returns(player);
    return podiumSpot(PODIUMS[this.podium], null, Math.floor(this.room.random() * CROWD), CROWD);
  }

  // Whether the game is being played: what comes of a death counts only while it is.
  protected get playing(): boolean {
    return this.phase === 'playing';
  }

  // Takes `player` into the game: in a new body where it starts them, their kills and deaths
  // counted from nothing. Returns them in it.
  protected enter(player: PlayerState): PlayerState {
    const body = this.place(player);
    body.kills = body.deaths = 0;
    return body;
  }

  // Puts `player` where they start the game, in a new body: where anyone comes in, unless the mode
  // has somewhere of its own. Returns them in it.
  protected place(player: PlayerState): PlayerState {
    return this.room.embody(player, SPAWN_AREAS);
  }

  // How many seconds the game runs before it's over, or null: until its room master ends it.
  protected runs(): number | null {
    return null;
  }

  // What it's played in and to from here, as it begins and in a game of rounds as each does: its
  // scenery dealt afresh (a `dynamic` one's day and time are each round's own) and its soundtrack.
  protected stage(): void {
    this.scenery = this.staged(settingOf(this.scenery));
    this.soundtrack.on = this.hear(deal(this.soundtrack.pick, this.id, this.heard, () => this.room.stagingRandom()));
  }

  private hear(id: MusicId | null): MusicId | null {
    if (id) this.heard.push(id);
    return id;
  }

  private start(): void {
    this.room.dropBots();
    this.gather();
    if (this.awaited.size === 0) this.countDown();
    else this.to('gathering', this.room.tick() + BOT_WAIT * TICK_RATE);
  }

  private countDown(): void {
    this.to('starting', this.room.tick() + START_SECONDS * TICK_RATE);
  }

  // The game begins: on a world with nothing left on it from the lobby, with everyone here taken
  // into it. A bot of its own still to come is taken in as it does.
  protected begin(): void {
    this.room.clear();
    this.stage();
    for (const player of this.room.everyone()) this.enter(player);
    const seconds = this.runs();
    this.to('playing', seconds === null ? null : this.room.tick() + seconds * TICK_RATE);
  }

  // Back to the lobby, as everyone comes back from the dead: a new body each, on a world with
  // nothing left on it from the game, its own bots gone with it. Those of them that never came
  // stay awaited, and are turned away if they come once it's over. The game's state is put away
  // last, all at once: a bot's leaving and the theme's turn each tell the room of the game as it
  // stands, which has to be the game whole, its results as they were.
  private toLobby(): void {
    for (const bot of this.bots) bot.id = null;
    this.room.dropBots();
    this.room.clear();
    for (const player of this.room.people()) this.room.embody(player, RESPAWN_AREAS);
    this.shuffle();
    this.soundtrack.on = null;
    this.podium = null;
    this.regroup();
    this.to('lobby');
  }

  // The lobby is back, everyone in it in a new body: who's to play the next game, and as what.
  protected regroup(): void {}

  private to(phase: Phase, until: number | null = null): void {
    this.phase = phase;
    this.until = until;
    this.room.publish();
  }
}
