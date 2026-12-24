// Music: every piece the game plays as music (a look's theme, a building's, a game's soundtrack, a
// room's theme), each credited, streamed rather than held. A piece is cut into segments of a few
// seconds (scripts/music.py) served from the music volume, and a playing piece keeps only the next
// few decoded, scheduled end to end on the audio clock, each crossfaded into the next over the
// overlap it runs on with, so its lead-in joins its loop and its loop comes round without a seam; whatever has played is let go, and all of it once the piece has faded
// out. What the player hears of it, and when, is game/Conductor.ts.
import type { MusicId, Vec3 } from '@world/shared';
import { lobbyUrl, pageMeta } from '../net/lobbyUrl';
import { distance, falloff, place } from './space';

// A piece's recording as it's cut (cuts.json, written by scripts/music.py), fetched with the first
// piece wanted, apart from the page's code, so the catalogue costs nothing up front however long it gets.
interface Cut {
  cut: string; // its segments' folder on the music volume, named for their content
  rate: number; // its segments' sample rate
  overlap: number; // frames each segment runs on past its length into the next, crossfaded over
  intro: number[]; // frames in each segment of its lead-in, played once
  loop: number[]; // frames in each segment of its loop, which comes round after the lead-in
  loudness: number; // its recording's loudness, dB, as scripts/sound-levels.py measures it
}

let cuts: Promise<Record<MusicId, Cut>> | null = null;
function loadCuts(): Promise<Record<MusicId, Cut>> {
  cuts ??= import('./cuts.json').then((m) => {
    const all: Record<MusicId, Cut> = m.default;
    return all;
  });
  return cuts;
}

// How a piece plays where it's used: at `plays` dB up close (sound-levels.py's measure, so every
// piece used alike is as loud) or, without it, as loud as its recording, falling off from where it's
// placed, and its swell and fade.
export interface Playing {
  plays?: number;
  heard?: Falloff; // how it falls off from where it's placed; none: flat
  swell?: number; // seconds it rises from silence over as it starts; none: full from its first note
  fade: number; // seconds it takes to go out
}

export interface Falloff {
  half: number; // metres off that it's half as loud
  reach?: number; // metres past which it's silent
}

// A building's theme, flat over its grounds and gone a way past its walls.
export const THEME = { plays: -42.6, heard: { half: 15, reach: 45 }, swell: 2.5, fade: 2.5 } satisfies Playing;

// What plays from a game's results until its lobby is back, from its first note as the results come
// up: the loss to whoever played it and took no place on its podium, the victory to everyone else.
const RESULTS: Playing = { plays: -36, fade: 1.5 };
export const RESULTS_MUSIC: Record<'victory' | 'loss', { music: MusicId; how: Playing }> = {
  victory: { music: 'results-victory', how: RESULTS },
  loss: { music: 'results-loss', how: RESULTS },
};

// The music volume as this page reaches it: the room host's own (which puts the lobby's address in
// the page) and Vite in dev serve it under /music, and anywhere else (the guide on the launcher)
// the lobby does.
function musicBase(): string {
  return import.meta.env.DEV || pageMeta('world-lobby') ? '/music' : `${lobbyUrl() ?? ''}/music`;
}

// A piece as it's wanted this frame: who it's keyed by (a change of key crosses over), where it's
// placed (null: flat), how far into it it is when it starts, how it plays and at what share of that.
export interface Wanted {
  key: string;
  id: MusicId;
  at: Vec3 | null;
  elapsed: number;
  how: Playing;
  share: number;
}

const AHEAD = 4; // seconds of a piece decoded and scheduled ahead of the audio clock
const LINGER = 0.25; // seconds a piece goes unwanted before it goes out
const LEAD = 0.05; // seconds from a piece's first segment decoding to its being heard
const FEED_MS = 500; // how often streams are topped up, off the frame loop so a hidden tab keeps playing

export function bytesOf(buffer: AudioBuffer): number {
  return buffer.length * buffer.numberOfChannels * 4;
}

// A piece's place in its run, by the segment: the lead-in's, then the loop's over and over.
function segment(spec: Cut, n: number): { file: number; frames: number } {
  if (n < spec.intro.length) return { file: n, frames: spec.intro[n] };
  const i = (n - spec.intro.length) % spec.loop.length;
  return { file: spec.intro.length + i, frames: spec.loop[i] };
}

// The segment `seconds` into a piece's run, and how far into it that is.
function locate(spec: Cut, seconds: number): { n: number; offset: number } {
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

// One piece sounding: its gain (its loudness, its swell and its fade), how near it is (falloff, times
// its share), and where it's placed; the segments scheduled and the next to be.
interface Stream {
  id: MusicId;
  cut: Cut;
  how: Playing;
  gain: GainNode;
  near: GainNode;
  panner: PannerNode | null;
  sources: Set<AudioBufferSourceNode>;
  next: number; // the next segment to schedule, counted along the run
  at: number; // when on the audio clock it begins; -1 until the first is decoded
  decoding: boolean;
  wanted: number; // when it was last asked for, on the audio clock
  gone: boolean;
}

// Every piece playing on the music channel of `ctx`, and the segments fetched for them.
export class Streams {
  private readonly playing = new Map<string, Stream>();
  private readonly fetched = new Map<string, Promise<ArrayBuffer | null>>(); // by url, compressed
  private readonly arrived = new Set<string>(); // the urls whose files are here
  private cuts: Record<MusicId, Cut> | null = null;
  private heard: Vec3 = { x: 0, y: 0, z: 0 };
  decoded = 0; // bytes of decoded audio held by the segments scheduled

  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode,
  ) {
    setInterval(() => {
      for (const stream of this.playing.values()) this.feed(stream);
    }, FEED_MS);
  }

  // The listener, which a placed piece falls off from.
  listen(at: Vec3): void {
    this.heard = at;
  }

  // Sends for a piece's opening ahead of its being wanted.
  want(id: MusicId): void {
    void this.load().then(() => {
      for (let n = 0; n < 2; n++) void this.bytes(id, n);
    });
  }

  // Whether a piece's opening has arrived: asked for from its top now, it would start at once.
  ready(id: MusicId): boolean {
    return this.cuts !== null && this.arrived.has(this.url(id, 0));
  }

  // The pieces that should be sounding this frame, each followed from frame to frame; one that
  // hasn't been listed for LINGER goes out over its fade. Nothing starts until the cuts are here.
  set(wanted: Wanted[]): void {
    if (!this.cuts) return void this.load();
    const t = this.ctx.currentTime;
    for (const w of wanted) {
      const key = `${w.key}:${w.id}`;
      let stream = this.playing.get(key);
      if (!stream) {
        stream = this.start(w, this.cuts[w.id]);
        this.playing.set(key, stream);
      }
      stream.wanted = t;
      if (stream.panner && w.at) place(stream.panner, w.at, t);
      stream.near.gain.setTargetAtTime(this.near(w), t, 0.05);
    }
    for (const [key, stream] of this.playing) {
      if (t - stream.wanted < LINGER) continue;
      this.release(stream, stream.how.fade);
      this.playing.delete(key);
    }
  }

  // Every piece out over `seconds`, sooner than its own fade: for a sound heard alone (a death).
  end(seconds: number): void {
    for (const stream of this.playing.values()) this.release(stream, seconds);
    this.playing.clear();
  }

  private load(): Promise<void> {
    return loadCuts().then((all) => void (this.cuts = all));
  }

  private near(w: Wanted): number {
    return (w.at && w.how.heard ? falloff(distance(w.at, this.heard), w.how.heard) : 1) * w.share;
  }

  private start(w: Wanted, cut: Cut): Stream {
    const ctx = this.ctx;
    const gain = new GainNode(ctx, { gain: 0 });
    const near = new GainNode(ctx, { gain: this.near(w) });
    gain.connect(near);
    let panner: PannerNode | null = null;
    if (w.at) {
      panner = new PannerNode(ctx, { panningModel: 'equalpower', rolloffFactor: 0 });
      place(panner, w.at, ctx.currentTime);
      near.connect(panner).connect(this.out);
    } else near.connect(this.out);
    const stream: Stream = {
      id: w.id,
      cut,
      how: w.how,
      gain,
      near,
      panner,
      sources: new Set(),
      next: 0,
      at: -1,
      decoding: true,
      wanted: ctx.currentTime,
      gone: false,
    };
    // Its first segment, from where it's got to by the time that's decoded.
    const asked = ctx.currentTime;
    const first = locate(cut, w.elapsed);
    const volume = w.how.plays === undefined ? 1 : 10 ** ((w.how.plays - cut.loudness) / 20);
    void this.decode(w.id, first.n).then((buffer) => {
      stream.decoding = false;
      if (!buffer || stream.gone) return;
      const when = ctx.currentTime + LEAD;
      const length = segment(cut, first.n).frames / cut.rate;
      const offset = Math.min(first.offset + (when - asked), length - 0.01);
      this.schedule(stream, buffer, when, offset, length, false);
      stream.next = first.n + 1;
      stream.at = when - offset + length;
      gain.gain.setValueAtTime(0, when);
      if (w.how.swell) gain.gain.linearRampToValueAtTime(volume, when + w.how.swell);
      else gain.gain.setValueAtTime(volume, when);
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
      const length = segment(stream.cut, n).frames / stream.cut.rate;
      const late = Math.max(0, this.ctx.currentTime + LEAD - stream.at);
      if (late < length) this.schedule(stream, buffer, stream.at + late, late, length, late === 0);
      stream.at += length;
      stream.next = n + 1;
    });
  }

  // Plays `buffer` from `offset` at `when`, out over its overlap once its `length` is through, and in
  // over the overlap the last runs on with if it `follows` one.
  private schedule(
    stream: Stream,
    buffer: AudioBuffer,
    when: number,
    offset: number,
    length: number,
    follows: boolean,
  ): void {
    const overlap = Math.max(0, Math.min(stream.cut.overlap / stream.cut.rate, buffer.duration - length));
    const src = new AudioBufferSourceNode(this.ctx, { buffer });
    const fadesIn = follows && overlap > 0;
    const fade = new GainNode(this.ctx, { gain: fadesIn ? 0 : 1 });
    src.connect(fade).connect(stream.gain);
    const ends = when - offset + length;
    if (fadesIn) {
      fade.gain.setValueAtTime(0, when);
      fade.gain.linearRampToValueAtTime(1, when + overlap);
    }
    if (overlap > 0) {
      fade.gain.setValueAtTime(1, ends);
      fade.gain.linearRampToValueAtTime(0, ends + overlap);
    }
    src.start(when, offset);
    src.stop(ends + overlap);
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
        this.forget(stream);
      },
      (seconds + 0.1) * 1000,
    );
  }

  // A piece no longer playing keeps nothing but its opening, for the next time it's wanted.
  private forget({ id, cut }: Stream): void {
    if ([...this.playing.values()].some((s) => s.id === id)) return;
    for (let file = 2; file < cut.intro.length + cut.loop.length; file++) {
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

  // The file of segment `n` along a piece's run, once the cuts are here.
  private url(id: MusicId, n: number): string {
    const cut = this.cuts![id];
    return `${musicBase()}/${cut.cut}/${segment(cut, n).file}.mp3`;
  }

  // A segment's file, fetched once and kept while its piece plays; a fetch that fails is tried
  // again the next time it's wanted.
  private bytes(id: MusicId, n: number): Promise<ArrayBuffer | null> {
    const url = this.url(id, n);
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
