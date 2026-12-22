import type { Audibility, Vec3 } from '@world/shared';
import type { RemotePlayer } from '../net/Interpolation';
import { DEFAULT_LEVEL, gainOf, type Level } from '../audio/level';
import type { call } from './audio';

const MIC = 'world.voice.mic';
const VOLUME = 'world.voice.volume';

function savedMic() {
  try {
    return localStorage.getItem(MIC) !== 'off';
  } catch {
    return true;
  }
}

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Storage blocked */
  }
}

function savedVolume() {
  try {
    const value = Number(localStorage.getItem(VOLUME));
    if (Number.isInteger(value) && value > 0 && value <= 100) return value;
  } catch {
    /* Storage blocked */
  }
  return DEFAULT_LEVEL;
}

const HEARD: Record<Audibility, string> = {
  proximity: 'Proximity voice',
  static: 'Static voice',
  team: 'Team voice',
};

export class Voice {
  private joined = false;
  private muted = new Set<string>();
  players: readonly RemotePlayer[] = [];
  audibility: Audibility = 'proximity';

  private wantsMic = savedMic();
  level: Level = { of: savedVolume(), muted: false };
  private listening = false;
  mic: 'ON' | 'OFF' | 'CANCEL' = 'OFF';
  private route = 'Voice unavailable';
  private micError = '';
  private start?: () => ReturnType<typeof call>;
  private active?: ReturnType<typeof call>;
  private request = 0;

  update(me: Vec3, yaw: number, players: readonly RemotePlayer[]) {
    this.players = players;
    this.active?.update(me, yaw, players, this.audibility);
  }

  isMuted(id: string) {
    return this.muted.has(id);
  }

  toggleMute(id: string) {
    if (!this.muted.delete(id)) this.muted.add(id);
    this.active?.updateMutes();
  }

  leave(id: string) {
    if (this.muted.delete(id)) this.active?.updateMutes();
  }

  get startWithMic() {
    return this.wantsMic;
  }

  set startWithMic(enabled: boolean) {
    this.wantsMic = enabled;
    remember(MIC, enabled ? 'on' : 'off');
  }

  readonly speaking = (id?: string) => this.active?.speaking(id) ?? false;

  join() {
    this.joined = true;
    if (!this.ready) return;
    this.applyLevel();
    if (this.wantsMic) void this.toggleMic();
  }

  get status() {
    if (this.mic === 'CANCEL') return 'Waiting for mic permission…';
    if (this.micError) return this.micError;
    if (!this.ready || (!this.active && this.route)) return this.route;
    return [HEARD[this.audibility], this.route].filter(Boolean).join(' · ');
  }

  get ready() {
    return !!this.start;
  }

  async authorize(game: WebSocket, ticket: string) {
    const { call } = await import('./audio');
    if (game.readyState !== WebSocket.OPEN) return;
    const url = new URL('/ws/voice', game.url);
    url.searchParams.set('room', new URL(game.url).searchParams.get('room') ?? '');
    this.start = () =>
      call(
        url,
        ticket,
        this.muted,
        (route) => {
          this.route = route;
        },
        (reason) => this.stop(reason),
        () => {
          if (!this.listening) return this.stop('Voice disconnected');
          if (this.mic !== 'OFF') this.muteMic();
        },
      );
    const leave = () => {
      window.removeEventListener('pagehide', leave);
      this.start = undefined;
      this.stop();
    };
    window.addEventListener('pagehide', leave);
    game.addEventListener('close', leave, { once: true });
    this.route = '';
    if (this.joined) this.join();
  }

  private stop(reason = '') {
    this.request++;
    this.micError = '';
    this.active?.close();
    this.active = undefined;
    this.listening = false;
    this.mic = 'OFF';
    if (reason) this.level = { ...this.level, muted: true };
    this.route = reason;
  }

  private connect() {
    if (!this.active && this.start) {
      this.route = 'Connecting…';
      try {
        this.active = this.start();
      } catch {
        this.stop('Audio unavailable');
      }
    }
    return this.active;
  }

  setLevel(level: Level) {
    this.level = level;
    if (level.of > 0) remember(VOLUME, String(level.of));
    if (this.joined && this.ready) this.applyLevel();
  }

  private applyLevel() {
    const gain = gainOf(this.level);
    if (!gain && this.mic === 'OFF') return this.stop();
    const active = this.connect();
    if (!active) return;
    this.listening = gain > 0;
    active.listen(gain);
  }

  private muteMic() {
    this.request++;
    this.active?.mute();
    this.mic = 'OFF';
  }

  async toggleMic() {
    if (this.mic !== 'OFF') {
      this.startWithMic = false;
      if (!this.listening) return this.stop();
      return this.muteMic();
    }
    const active = this.connect();
    if (!active) return;
    this.micError = '';
    const request = ++this.request;
    this.mic = 'CANCEL';
    try {
      await active.speak();
      if (request === this.request) {
        this.mic = 'ON';
        this.startWithMic = true;
      }
    } catch (err) {
      if (request !== this.request) return;
      if (!this.listening) this.stop();
      else active.mute();
      this.mic = 'OFF';
      this.micError =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Allow microphone access in site settings and try again.'
          : 'Mic unavailable';
    }
  }
}
