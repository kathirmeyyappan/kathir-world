// What music the player hears, one piece at a time, by tier: nothing while their look's death plays;
// the piece on their stereo, if they've put one on; from a game's results until its lobby is back, its results';
// while a game is played, its soundtrack; their own look's theme; and otherwise the nearest of
// what's round them: a dragon's theme from its head, a building's from its walls (the only one
// heard inside them) and the room's theme as though a way off, so either of the others near enough
// takes over from it. One is kept until another is THEME_HYSTERESIS nearer. Every piece runs on
// from where it began for as long as it could be heard (a building's for the rest of the visit), so
// one taken up again is heard from where it has got to.
import { Vector3 } from '@babylonjs/core';
import {
  MUSIC,
  PODIUMS,
  begun,
  blockOf,
  placings,
  rulesOf,
  type AvatarId,
  type Credit,
  type GameState,
  type MusicId,
  type Vec3,
} from '@world/shared';
import { RESULTS_MUSIC, THEME, type Playing, type Wanted } from '../audio/music';
import { falloff } from '../audio/space';
import { PLACE_THEMES, type Sfx } from '../audio/Sfx';
import { VOICES } from '../audio/voices';
import { MODE_MUSIC } from '../modes/music';

// Metres nearer than the theme playing another has to be to take over, so two at a like distance
// don't trade it back and forth.
const THEME_HYSTERESIS = 15;
// How far off the room's theme is taken to be, against the themes round the player.
const ROOM_THEME_METRES = 45;
// The room's theme, a notch under a building's: it's what plays when nothing else is near.
const ROOM_THEME: Playing = { ...THEME, plays: THEME.plays - 3 };
const STEREO: Playing = { plays: THEME.plays, fade: THEME.fade };

// A living player as the music takes them: who, in what look, and where (the eye point). The
// player themselves and everyone else heard: no ghost but them.
export interface Living {
  id: string;
  avatar: AvatarId;
  at: Vec3;
}

// One of the pieces round a player with none above it: `metres` from the ear, `holder` who or what
// it comes from, and `inside` whether the player is within the building's walls.
interface Contender extends Wanted {
  metres: number;
  inside: boolean;
  holder: string;
}

// What `me` hears from the room's game's results until its lobby is back: the loss if they played
// it and took no place on its podium, and the victory otherwise, having won or only watched.
function resultsMusic(game: GameState, me: string): (typeof RESULTS_MUSIC)['victory'] | null {
  if (game.podium === null) return null;
  const standings = rulesOf(game).standings(game);
  const played = standings.some((side) => side.players.includes(me));
  const placed = blockOf(PODIUMS[game.podium], placings(standings).get(me)) !== null;
  return RESULTS_MUSIC[played && !placed ? 'loss' : 'victory'];
}

export class Conductor {
  private holder: string | null = null; // the holder of the contender playing
  private readonly clocks = new Map<string, number>(); // when each piece began (ms), by its clock's name
  private last = 0; // the last update's time (ms)
  private mourningUntil = 0; // when the look's death sound ends (performance.now)
  private wanted = new Set<MusicId>();
  playing: Credit | null = null; // what's sounding, for the now-playing line
  stereo: MusicId | null = null;

  constructor(
    private readonly sfx: Sfx,
    private readonly boomLength: (avatar: AvatarId) => number,
  ) {}

  // The look's death plays from now for `seconds`, with no music under it: what's playing goes out
  // over `fade`.
  mourn(fade: number, seconds: number): void {
    this.sfx.endMusic(fade);
    this.mourningUntil = performance.now() + seconds * 1000;
  }

  unmourn(): void {
    this.mourningUntil = 0;
  }

  setStereo(id: MusicId | null): void {
    this.stereo = id;
  }

  // The pieces to play this frame (none or one), with the room's `game`, the player `me`, the
  // living round them and the ear.
  update(game: GameState, me: string, living: Living[], ear: Vector3): Wanted[] {
    const now = performance.now();
    this.fetchAhead(game);
    const sounding = new Set<string>();
    const pick = this.pick(game, me, living, ear, now, sounding);
    for (const name of this.clocks.keys())
      if (!sounding.has(name) && !name.startsWith('place:')) this.clocks.delete(name);
    this.last = now;
    this.playing = pick && pick.share > 0 && this.sfx.musicReady(pick.id) ? MUSIC[pick.id] : null;
    return pick ? [pick] : [];
  }

  private pick(
    game: GameState,
    me: string,
    living: Living[],
    ear: Vector3,
    now: number,
    sounding: Set<string>,
  ): Wanted | null {
    const clock = (name: string, id: MusicId): number => {
      sounding.add(name);
      return this.running(name, id, now);
    };
    const worn = living.flatMap((body) => {
      const theme = VOICES[body.avatar].theme;
      return theme && (body.id === me || theme.heardBy === 'everyone') ? [{ ...body, theme }] : [];
    });
    const elapsed = new Map(worn.map((w) => [w.theme.music, clock(`worn:${w.theme.music}`, w.theme.music)]));
    const music = MODE_MUSIC[game.mode];
    const soundtrack = game.phase === 'playing' && music ? (game.soundtrack?.on ?? null) : null;
    const track = soundtrack && clock(`soundtrack:${soundtrack}`, soundtrack);
    const theme = game.theme.paused ? null : game.theme.on;
    const room = theme && clock(`room:${theme}`, theme);
    if (game.theme.paused && game.theme.on) this.freeze(`room:${game.theme.on}`, now, sounding);

    if (now < this.mourningUntil) return this.hold(null);
    if (this.stereo) {
      const id = this.stereo;
      return this.hold({ key: 'stereo', id, at: null, elapsed: clock(`stereo:${id}`, id), how: STEREO, share: 1 });
    }
    const results = resultsMusic(game, me);
    if (results) {
      const { music: id, how } = results;
      return this.hold({ key: 'results', id, at: null, elapsed: clock(`results:${id}`, id), how, share: 1 });
    }
    if (soundtrack && music) {
      const how: Playing = { plays: music.plays, fade: THEME.fade };
      return this.hold({ key: 'soundtrack', id: soundtrack, at: null, elapsed: track || 0, how, share: 1 });
    }
    const mine = worn.find((w) => w.id === me);
    if (mine) {
      const { music, heardBy, how } = mine.theme;
      // A theme everyone hears comes from the wearer's body, so they hear their own as from the
      // boom's length off, and the camera closing in on the head (at a wall) doesn't swell it.
      const share = heardBy === 'everyone' && how.heard ? falloff(this.boomLength(mine.avatar), how.heard) : 1;
      return this.hold({ key: 'own', id: music, at: null, elapsed: elapsed.get(music)!, how, share });
    }

    const feet = living.find((body) => body.id === me)?.at;
    const contenders: Contender[] = [
      ...worn.map((w) => ({
        key: 'worn',
        id: w.theme.music,
        at: w.at,
        elapsed: elapsed.get(w.theme.music)!,
        how: w.theme.how,
        share: 1,
        metres: Vector3.Distance(ear, new Vector3(w.at.x, w.at.y, w.at.z)),
        inside: false,
        holder: w.id,
      })),
      ...PLACE_THEMES.flatMap((p) => {
        const metres = p.walls(ear);
        const share = falloff(metres, THEME.heard);
        if (share <= 0) return [];
        const elapsed = clock(`place:${p.theme}`, p.theme);
        const inside = feet !== undefined && p.walls(feet) === 0;
        const holder = `place:${p.theme}`;
        return [{ key: 'place', id: p.theme, at: null, elapsed, how: THEME, share, metres, inside, holder }];
      }),
      ...(theme
        ? [
            {
              key: 'room',
              id: theme,
              at: null,
              elapsed: room || 0,
              how: ROOM_THEME,
              share: 1,
              metres: ROOM_THEME_METRES,
              inside: false,
              holder: 'room',
            },
          ]
        : []),
    ];
    const nearest = contenders.sort((a, b) => a.metres - b.metres)[0];
    const kept = contenders.find((c) => c.holder === this.holder);
    const playing =
      contenders.find((c) => c.inside) ??
      (kept && nearest && kept.metres < nearest.metres + THEME_HYSTERESIS ? kept : nearest);
    this.holder = playing?.holder ?? null;
    return playing ?? null;
  }

  // A piece above the contenders playing: none of them is held on to under it.
  private hold(piece: Wanted | null): Wanted | null {
    this.holder = null;
    return piece;
  }

  // Sends for the stereo's piece as it's put on, the soundtrack and the room's theme as soon as
  // they're dealt, and both of a game's results' pieces as it's played, so whichever the player
  // hears is here as the results come up.
  private fetchAhead(game: GameState): void {
    const results = begun(game.phase) ? Object.values(RESULTS_MUSIC).map((piece) => piece.music) : [];
    for (const id of [this.stereo, game.soundtrack?.on, game.theme.on, ...results]) {
      if (!id || this.wanted.has(id)) continue;
      this.wanted.add(id);
      this.sfx.wantMusic(id);
    }
  }

  // Keeps a paused piece's clock where it stopped, so it plays on from there.
  private freeze(name: string, now: number, sounding: Set<string>): void {
    const began = this.clocks.get(name);
    if (began === undefined) return;
    sounding.add(name);
    this.clocks.set(name, began + now - this.last);
  }

  // Seconds piece `id` has been running by its clock `name`, which starts on the first frame its
  // opening is here, so it begins from the top however long it took to arrive; 0 until then.
  private running(name: string, id: MusicId, now: number): number {
    if (!this.clocks.has(name) && this.sfx.musicReady(id)) this.clocks.set(name, now);
    const began = this.clocks.get(name);
    return began === undefined ? 0 : (now - began) / 1000;
  }
}
