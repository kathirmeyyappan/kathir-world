import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { connect } from 'node:net';
import type { Duplex } from 'node:stream';
import type { WebSocket } from 'ws';
import type { Room } from '@world/shared';
import { VoiceRouter } from './VoiceRouter';

interface Seat {
  room: Room;
  id: string;
  socket?: Duplex;
}

// Only the live game socket gets the ticket. It never appears in a URL or room snapshot.
export class Voice {
  private routers = new Map<Room, VoiceRouter>();
  private seats = new Map<string, Seat>();

  constructor(private port: number) {}

  seat(game: WebSocket, room: Room, id: string): void {
    const ticket = randomUUID();
    const seat: Seat = { room, id };
    this.seats.set(ticket, seat);
    game.once('close', () => {
      this.seats.delete(ticket);
      seat.socket?.destroy();
    });
    game.send(JSON.stringify({ t: 'voice', ticket }));
  }

  upgrade(req: IncomingMessage, socket: Duplex, head: Buffer, room: string): void {
    const [protocol, ticket] = req.headers['sec-websocket-protocol']?.split(/, */) ?? [];
    const seat = this.seats.get(ticket);
    const key = req.headers['sec-websocket-key'];
    if (protocol !== 'voice' || !seat || seat.room.id !== room || !key || !/^[\w+/]{22}==$/.test(key)) {
      socket.destroy();
      return;
    }
    seat.socket?.destroy();
    seat.socket = socket;
    // Only the game server supplies player and room IDs to the sidecar.
    const upstream = connect(this.port, '127.0.0.1');
    socket.on('error', () => socket.destroy());
    socket.on('close', () => {
      upstream.destroy();
      if (seat.socket === socket) delete seat.socket;
    });
    upstream.on('error', () => upstream.destroy());
    upstream.on('close', () => socket.destroy());
    let router = this.routers.get(seat.room);
    if (!router) {
      router = new VoiceRouter(this.port, seat.room, () => this.routers.delete(seat.room));
      this.routers.set(seat.room, router);
    }
    router.attach(socket);
    const path = new URLSearchParams({ room: router.key, id: seat.id });
    upstream.write(
      `GET /?${path} HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n` +
        `Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Protocol: voice\r\n\r\n`,
    );
    if (head.length) upstream.write(head);
    socket.pipe(upstream).pipe(socket);
  }
}
