import type { call } from './audio';

function preference(key: string) {
  try {
    return localStorage.getItem(key) !== 'off';
  } catch {
    return true;
  }
}

function remember(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? 'on' : 'off');
  } catch {
    /* Storage blocked */
  }
}

const MIC = 'world.voice.mic';
const LISTEN = 'world.voice.listen';

export class Voice {
  private joined = false;
  private wantsMic = preference(MIC);
  private wantsListening = preference(LISTEN);
  listening = false;
  mic: 'ON' | 'OFF' | 'CANCEL' = 'OFF';
  private route = 'Voice unavailable';
  private micError = '';
  private start?: () => ReturnType<typeof call>;
  private active?: ReturnType<typeof call>;
  private request = 0;

  get startWithMic() {
    return this.wantsMic;
  }

  set startWithMic(enabled: boolean) {
    this.wantsMic = enabled;
    remember(MIC, enabled);
  }

  readonly speaking = (id?: string) => this.active?.speaking(id) ?? false;

  join() {
    this.joined = true;
    if (!this.ready) return;
    if (this.wantsListening) this.toggleListening();
    if (this.wantsMic) void this.toggleMic();
  }

  get status() {
    if (this.mic === 'CANCEL') return 'Waiting for mic permission…';
    if (this.micError) return this.micError;
    if (!this.ready || (!this.active && this.route)) return this.route;
    return ['Room-wide voice', this.route].filter(Boolean).join(' · ');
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
        (route) => {
          this.route = route;
        },
        (reason) => this.stop(reason),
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

  toggleListening() {
    this.wantsListening = !this.listening;
    remember(LISTEN, this.wantsListening);
    if (this.listening && this.mic === 'OFF') return this.stop();
    const active = this.connect();
    if (!active) return;
    this.listening = !this.listening;
    active.listen(this.listening);
  }

  async toggleMic() {
    if (this.mic !== 'OFF') {
      this.startWithMic = false;
      if (!this.listening) return this.stop();
      this.request++;
      this.active?.mute();
      this.mic = 'OFF';
      return;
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
