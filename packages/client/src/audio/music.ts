// Music: every piece the game plays as music (a look's theme, a building's, a game's soundtrack, a
// room's theme), each credited, streamed rather than held. A piece is cut into segments of a few
// seconds (scripts/music.py) served from the music volume, and a playing piece keeps only the next
// few decoded, scheduled end to end on the audio clock so its lead-in joins its loop and its loop
// comes round without a gap; whatever has played is let go, and all of it once the piece has faded
// out. What the player hears of it, and when, is Game.ts `music`.
import type { SoundtrackId, Vec3 } from '@world/shared';
import { lobbyUrl, pageMeta } from '../net/lobbyUrl';
import { distance, falloff, place } from './space';

export interface Credit {
  title: string;
  from: string;
}

export type MusicId = SoundtrackId | 'the-light-dragon' | 'tower-theme' | 'katsuras-theme';

interface MusicSpec {
  credit: Credit;
  cut: string; // its segments' folder on the music volume, named for their content (scripts/music.py)
  rate: number; // its segments' sample rate
  intro: number[]; // frames in each segment of its lead-in, played once
  loop: number[]; // frames in each segment of its loop, which comes round after the lead-in
  loudness: number; // its recording's loudness, dB, as scripts/sound-levels.py measures it
  volume: number; // what it plays at up close, where the world places it
  half: number; // metres from where it's placed that it's half as loud (falloff)
  reach?: number; // metres past which it's silent
  swell?: number; // seconds it rises from silence over as it starts; none: at its volume from its first note
  fade: number; // seconds it takes to go out
}

// A dragon's theme plays from its head, soft a way off and gone before the far side; a building's,
// quieter, flat over its grounds by the metres from its walls; a look's own to its wearer alone,
// flat, as loud as a building's from inside it.
export const MUSIC: Record<MusicId, MusicSpec> = {
  'the-light-dragon': {
    credit: { title: 'The Light Dragon', from: 'The Legend of Zelda: Tears of the Kingdom' },
    cut: 'the-light-dragon-8a3d3e16',
    rate: 22050,
    intro: [],
    loop: [...Array<number>(14).fill(220500), 52584],
    loudness: -25.7,
    volume: 0.22,
    half: 25,
    reach: 300,
    swell: 2.5,
    fade: 2.5,
  },
  // The battle theme's last movement, cut to loop on itself after its lead-in.
  'battle-with-colgera': {
    credit: { title: 'Battle with Colgera', from: 'The Legend of Zelda: Tears of the Kingdom' },
    cut: 'battle-with-colgera-cc9bf750',
    rate: 44100,
    intro: [74970],
    loop: [...Array<number>(10).fill(441000), 312823],
    loudness: -14.5,
    volume: 0.26,
    half: 25,
    reach: 300,
    swell: 2.5,
    fade: 2.5,
  },
  // The Krusty Krab's and SpongeBob's house's are whole cues, each ending with a breath of silence
  // before it comes round again; the tower's is one pass of the game's own loop.
  'rake-hornpipe': {
    credit: { title: 'The Rake Hornpipe', from: 'SpongeBob SquarePants' },
    cut: 'rake-hornpipe-9b363080',
    rate: 44100,
    intro: [],
    loop: [...Array<number>(6).fill(441000), 375291],
    loudness: -18.4,
    volume: 0.065,
    half: 15,
    reach: 45,
    swell: 2.5,
    fade: 2.5,
  },
  'twelfth-street-rag': {
    credit: { title: '12th Street Rag', from: 'SpongeBob SquarePants' },
    cut: 'twelfth-street-rag-dbd87ae5',
    rate: 22050,
    intro: [],
    loop: [...Array<number>(12).fill(220500), 159831],
    loudness: -18.1,
    volume: 0.05,
    half: 15,
    reach: 45,
    swell: 2.5,
    fade: 2.5,
  },
  'tower-theme': {
    credit: { title: 'Tower Theme', from: 'New Super Mario Bros. U' },
    cut: 'tower-theme-34b7f9ff',
    rate: 24000,
    intro: [],
    loop: [...Array<number>(5).fill(240000), 5546],
    loudness: -19.9,
    volume: 0.065,
    half: 15,
    reach: 45,
    swell: 2.5,
    fade: 2.5,
  },
  // Its lead-in and then the song's first half, cut to loop back into itself; it starts from the
  // top as the look is put on, the lead-in's opening hit with nothing swelling over it.
  'katsuras-theme': {
    credit: { title: "Katsura's Theme", from: 'Gintama' },
    cut: 'katsuras-theme-b8f696ad',
    rate: 24000,
    intro: [99840],
    loop: [...Array<number>(4).fill(240000), 139391],
    loudness: -18.3,
    volume: 0.065,
    half: 15,
    fade: 2.5,
  },
};

export function isMusic(id: string): id is MusicId {
  return id in MUSIC;
}

// What plays over a game's results: none yet, so the world's own music plays there.
export const RESULTS_MUSIC: MusicId | null = null;

// The `level` that plays `id` at `plays` dB (sound-levels.py's measure), whatever its volume: a
// piece taken up for another job than the one its volume is set for (a soundtrack, a room's theme).
export function musicLevel(id: MusicId, plays: number): number {
  const spec = MUSIC[id];
  return 10 ** ((plays - spec.loudness) / 20) / spec.volume;
}

// The share of `id`'s volume left `metres` from it.
export function musicHeard(id: MusicId, metres: number): number {
  return falloff(metres, MUSIC[id]);
}

// The music volume as this page reaches it: the room host's own (which puts the lobby's address in
// the page) and Vite in dev serve it under /music, and anywhere else (the guide on the launcher)
// the lobby does.
function musicBase(): string {
  return import.meta.env.DEV || pageMeta('world-lobby') ? '/music' : `${lobbyUrl() ?? ''}/music`;
}

// A piece as it's wanted this frame: who it's keyed by (a change of key crosses over), where it's
// placed (null: flat), how far into it it is when it starts, and at what share of its volume.
export interface Wanted {
  key: string;
  id: MusicId;
  at: Vec3 | null;
  elapsed: number;
  level: number;
}

const AHEAD = 4; // seconds of a piece decoded and scheduled ahead of the audio clock
const LINGER = 0.25; // seconds a piece goes unwanted before it goes out
const LEAD = 0.05; // seconds from a piece's first segment decoding to its being heard

export function bytesOf(buffer: AudioBuffer): number {
  return buffer.length * buffer.numberOfChannels * 4;
}

// A piece's place in its run, by the segment: the lead-in's, then the loop's over and over.
function segment(spec: MusicSpec, n: number): { file: number; frames: number } {
  if (n < spec.intro.length) return { file: n, frames: spec.intro[n] };
  const i = (n - spec.intro.length) % spec.loop.length;
  return { file: spec.intro.length + i, frames: spec.loop[i] };
}

// The segment `seconds` into a piece's run, and how far into it that is.
function locate(spec: MusicSpec, seconds: number): { n: number; offset: number } {
  const lead = spec.intro.reduce((a, b) => a + b, 0) / spec.rate;
  const round = spec.loop.reduce((a, b) => a + b, 0) / spec.rate;
  let n = seconds < lead ? 0 : spec.intro.length;
  let left = seconds < lead ? seconds : (seconds - lead) % round;
  for (;;) {
    const length = segment(spec, n).frames / spec.rate;
    if (left < length) return { n, offset: left };
    left -= length;
    n++;
  }
}

// One piece sounding: its gain (its volume, its swell and its fade), how near it is (falloff, times
// its level), and where it's placed; the segments scheduled and the next to be.
interface Stream {
  id: MusicId;
  gain: GainNode;
  near: GainNode;
  panner: PannerNode | null;
  sources: Set<AudioBufferSourceNode>;
  next: number; // the next segment to schedule, counted along the run
  at: number; // when on the audio clock it begins; null-like (-1) until the first is decoded
  decoding: boolean;
  wanted: number; // when it was last asked for, on the audio clock
  level: number;
  gone: boolean;
}

// Every piece playing on the music channel of `ctx`, and the segments fetched for them.
export class Streams {
  private readonly playing = new Map<string, Stream>();
  private readonly fetched = new Map<string, Promise<ArrayBuffer | null>>(); // by url, compressed
  private readonly arrived = new Set<string>(); // the urls whose files are here
  private heard: Vec3 = { x: 0, y: 0, z: 0 };
  decoded = 0; // bytes of decoded audio held by the segments scheduled

  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode,
  ) {}

  // The listener, which a placed piece falls off from.
  listen(at: Vec3): void {
    this.heard = at;
  }

  // Sends for a piece's opening ahead of its being wanted.
  want(id: MusicId): void {
    for (let n = 0; n < 2; n++) void this.bytes(id, n);
  }

  // Whether a piece's opening has arrived: asked for from its top now, it would start at once.
  ready(id: MusicId): boolean {
    return this.has(id, 0);
  }

  // The pieces that should be sounding this frame, each followed from frame to frame; one that
  // hasn't been listed for LINGER goes out over its fade.
  set(wanted: Wanted[]): void {
    const t = this.ctx.currentTime;
    for (const w of wanted) {
      const key = `${w.key}:${w.id}`;
      let stream = this.playing.get(key);
      if (!stream) {
        stream = this.start(w);
        this.playing.set(key, stream);
      }
      stream.wanted = t;
      stream.level = w.level;
      if (stream.panner && w.at) place(stream.panner, w.at, t);
      const near = stream.panner && w.at ? musicHeard(w.id, distance(w.at, this.heard)) : 1;
      stream.near.gain.setTargetAtTime(near * w.level, t, 0.05);
    }
    for (const [key, stream] of this.playing) {
      if (t - stream.wanted >= LINGER) {
        this.release(stream, MUSIC[stream.id].fade);
        this.playing.delete(key);
      } else this.feed(stream);
    }
  }

  // Every piece out over `seconds`, sooner than its own fade: for a sound heard alone (a death).
  end(seconds: number): void {
    for (const stream of this.playing.values()) this.release(stream, seconds);
    this.playing.clear();
  }

  private start(w: Wanted): Stream {
    const ctx = this.ctx;
    const spec = MUSIC[w.id];
    const gain = new GainNode(ctx, { gain: 0 });
    const near = new GainNode(ctx, { gain: w.at ? musicHeard(w.id, distance(w.at, this.heard)) * w.level : w.level });
    gain.connect(near);
    let panner: PannerNode | null = null;
    if (w.at) {
      panner = new PannerNode(ctx, { panningModel: 'equalpower', rolloffFactor: 0 });
      place(panner, w.at, ctx.currentTime);
      near.connect(panner).connect(this.out);
    } else near.connect(this.out);
    const stream: Stream = {
      id: w.id,
      gain,
      near,
      panner,
      sources: new Set(),
      next: 0,
      at: -1,
      decoding: true,
      wanted: ctx.currentTime,
      level: w.level,
      gone: false,
    };
    // Its first segment, from where it's got to by the time that's decoded.
    const asked = ctx.currentTime;
    const first = locate(spec, w.elapsed);
    void this.decode(w.id, first.n).then((buffer) => {
      stream.decoding = false;
      if (!buffer || stream.gone) return;
      const when = ctx.currentTime + LEAD;
      const offset = Math.min(first.offset + (when - asked), buffer.duration - 0.01);
      this.schedule(stream, buffer, when, offset);
      stream.next = first.n + 1;
      stream.at = when - offset + buffer.duration;
      gain.gain.setValueAtTime(0, when);
      if (spec.swell) gain.gain.linearRampToValueAtTime(spec.volume, when + spec.swell);
      else gain.gain.setValueAtTime(spec.volume, when);
    });
    return stream;
  }

  // Keeps AHEAD seconds of a stream scheduled: the next segment decoded and set to start the moment
  // the last ends. One that comes too late starts where the run has got to.
  private feed(stream: Stream): void {
    if (stream.decoding || stream.at < 0 || stream.at - this.ctx.currentTime > AHEAD) return;
    stream.decoding = true;
    const n = stream.next;
    for (let k = 1; k <= 2; k++) void this.bytes(stream.id, n + k);
    void this.decode(stream.id, n).then((buffer) => {
      stream.decoding = false;
      if (stream.gone) return;
      if (!buffer) return void (stream.at = -1);
      const late = Math.max(0, this.ctx.currentTime + LEAD - stream.at);
      if (late < buffer.duration) this.schedule(stream, buffer, stream.at + late, late);
      stream.at += buffer.duration;
      stream.next = n + 1;
    });
  }

  private schedule(stream: Stream, buffer: AudioBuffer, when: number, offset: number): void {
    const src = new AudioBufferSourceNode(this.ctx, { buffer });
    src.connect(stream.gain);
    src.start(when, offset);
    stream.sources.add(src);
    this.decoded += bytesOf(buffer);
    src.addEventListener('ended', () => {
      stream.sources.delete(src);
      this.decoded -= bytesOf(buffer);
    });
  }

  private release(stream: Stream, seconds: number): void {
    stream.gone = true;
    const t = this.ctx.currentTime;
    const g = stream.gain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0, t + seconds);
    for (const src of stream.sources) src.stop(t + seconds + 0.05);
    setTimeout(
      () => {
        stream.near.disconnect();
        this.forget(stream.id);
      },
      (seconds + 0.1) * 1000,
    );
  }

  // A piece no longer playing keeps nothing but its opening, for the next time it's wanted.
  private forget(id: MusicId): void {
    if ([...this.playing.values()].some((s) => s.id === id)) return;
    const spec = MUSIC[id];
    const runs = spec.intro.length + spec.loop.length;
    for (let file = 2; file < runs; file++) {
      this.fetched.delete(this.url(id, file));
      this.arrived.delete(this.url(id, file));
    }
  }

  private async decode(id: MusicId, n: number): Promise<AudioBuffer | null> {
    const bytes = await this.bytes(id, n);
    if (!bytes) return null;
    try {
      return await this.ctx.decodeAudioData(bytes.slice(0));
    } catch {
      return null;
    }
  }

  private url(id: MusicId, file: number): string {
    return `${musicBase()}/${MUSIC[id].cut}/${file}.mp3`;
  }

  private has(id: MusicId, n: number): boolean {
    return this.arrived.has(this.url(id, segment(MUSIC[id], n).file));
  }

  // A segment's file, fetched once and kept while its piece plays; a fetch that fails is tried
  // again the next time it's wanted.
  private bytes(id: MusicId, n: number): Promise<ArrayBuffer | null> {
    const url = this.url(id, segment(MUSIC[id], n).file);
    let got = this.fetched.get(url);
    if (!got) {
      got = fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null)
        .then((bytes) => {
          if (bytes) this.arrived.add(url);
          else this.fetched.delete(url);
          return bytes;
        });
      this.fetched.set(url, got);
    }
    return got;
  }
}
