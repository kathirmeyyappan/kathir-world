// A Connection is the client's one channel to a room host. Two implementations:
// WsConnection for a real server, LocalConnection for the offline mode that hosts a Room in-page.
import {
  Room,
  type AvatarId,
  type BotPlacement,
  type ClientMessage,
  type PlayerState,
  type Kart,
  type Vec3,
  type RoomOptions,
  type ServerMessage,
} from '@world/shared';
import { Voice } from '../voice/Voice';

export interface Connection {
  readonly kind: 'ws' | 'local';
  readonly voice?: Voice;
  send(msg: ClientMessage): void;
  onMessage(cb: (msg: ServerMessage) => void): void;
  onClose(cb: (reason: string) => void): void;
  close(): void;
}

export interface Seat {
  id: string;
  send(msg: ClientMessage): void;
  leave(): void;
  drive(at: Vec3, yaw: number): Kart;
  body(): PlayerState | null; // the room's own state of it, live
}

export class WsConnection implements Connection {
  readonly kind = 'ws';
  voice?: Voice;
  private messageCb: ((msg: ServerMessage) => void) | null = null;
  private closeCb: ((reason: string) => void) | null = null;
  // What arrives before anything listens (the join can finish while the game is still downloading),
  // kept in order for the first listener: the welcome and every event, but only the newest snapshot,
  // since each is the whole room. And why it closed, if it closed in that time.
  private backlog: ServerMessage[] = [];
  private closedWith: string | null = null;

  private constructor(private readonly ws: WebSocket) {
    ws.onmessage = (e) => this.take(e);
    ws.onclose = (e) => {
      const reason = e.reason || `connection closed (${e.code})`;
      if (this.closeCb) this.closeCb(reason);
      else this.closedWith = reason;
    };
  }

  private take(e: MessageEvent): void {
    let parsed: ServerMessage & { voiceTicket?: string };
    try {
      parsed = JSON.parse(e.data);
    } catch {
      return;
    }
    if (parsed.t === 'welcome' && parsed.voiceTicket) {
      this.voice = new Voice();
      void this.voice.authorize(this.ws, parsed.voiceTicket).catch(console.error);
      delete parsed.voiceTicket;
    }
    if (this.messageCb) this.messageCb(parsed);
    else this.backlog = [...this.backlog.filter((m) => parsed.t !== 'snap' || m.t !== 'snap'), parsed];
  }

  // Connected once the room says anything (its welcome, or why it won't seat you); a close before
  // that is the server turning the join away, with its reason.
  static connect(url: string, timeoutMs = 8000): Promise<WsConnection> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error('connection timed out'));
      }, timeoutMs);
      ws.onmessage = (e) => {
        clearTimeout(timer);
        const connection = new WsConnection(ws);
        connection.take(e);
        resolve(connection);
      };
      ws.onerror = () => {
        clearTimeout(timer);
        reject(new Error(`could not reach the room server at ${url}`));
      };
      ws.onclose = (e) => {
        clearTimeout(timer);
        reject(new Error(e.reason || `connection refused (${e.code})`));
      };
    });
  }

  send(msg: ClientMessage): void {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }
  onMessage(cb: (msg: ServerMessage) => void): void {
    this.messageCb = cb;
    for (const m of this.backlog.splice(0)) cb(m);
  }
  onClose(cb: (reason: string) => void): void {
    this.closeCb = cb;
    if (this.closedWith !== null) cb(this.closedWith);
  }
  close(): void {
    this.ws.close();
  }
}

export class LocalConnection implements Connection {
  readonly kind = 'local';
  private readonly room: Room;
  private readonly id: string;
  private messageCb: ((msg: ServerMessage) => void) | null = null;
  private backlog: ServerMessage[] = [];

  constructor(name: string, avatar: AvatarId | null = null, color: string | null = null, options: RoomOptions = {}) {
    this.room = new Room('offline', options);
    this.room.start();
    this.id = this.room.join(
      name,
      { send: (m) => this.deliver(m) },
      { avatar: avatar ?? undefined, color: color ?? undefined },
    )!;
  }

  // Seats someone else in the page's room, as a bot (so `placement` is honoured), played by whoever
  // holds the seat: the film's actors (film/Director.ts). Null if the room turned them away.
  seat(name: string, placement: BotPlacement, hear: (msg: ServerMessage) => void): Seat | null {
    const id = this.room.join(name, { send: hear }, { ...placement, bot: true });
    if (id === null) return null;
    const body = () => this.room.players.find((p) => p.id === id) ?? null;
    const drive = (at: Vec3, yaw: number) => this.room.garage.park(body()!, 'standard', at, yaw);
    return { id, drive, send: (msg) => this.room.receive(id, msg), leave: () => this.room.leave(id), body };
  }

  private deliver(msg: ServerMessage): void {
    if (this.messageCb) this.messageCb(msg);
    else this.backlog.push(msg);
  }

  send(msg: ClientMessage): void {
    this.room.receive(this.id, msg);
  }
  onMessage(cb: (msg: ServerMessage) => void): void {
    this.messageCb = cb;
    for (const m of this.backlog.splice(0)) cb(m);
  }
  onClose(): void {}
  close(): void {
    this.room.leave(this.id);
    this.room.stop();
  }
}
