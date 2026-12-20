import { randomUUID } from 'node:crypto';
import type { Duplex } from 'node:stream';
import WebSocket from 'ws';
import { VOICE_RANGE, type Audibility, type PlayerState, type Room } from '@world/shared';

type Roles = Record<string, { mic: boolean; listen: boolean }>;
type Routes = Record<string, Set<string>>;

export function voiceRoutes(
  players: Pick<PlayerState, 'id' | 'pos' | 'bot'>[],
  roles: Roles,
  previous: Routes,
  audibility: Audibility,
): Routes {
  const people = players.filter((p) => !p.bot && roles[p.id]);
  const listeners = people.filter((p) => roles[p.id].listen);
  const routes: Routes = {};
  for (const { id, pos } of people) {
    if (!roles[id].mic) continue;
    const heardBy = new Set<string>();
    for (const other of listeners) {
      if (id === other.id) continue;
      // A metre of hysteresis keeps the link stable at the edge.
      const range = previous[id]?.has(other.id) ? VOICE_RANGE : VOICE_RANGE - 1;
      if (
        audibility === 'static' ||
        (pos.x - other.pos.x) ** 2 + (pos.y - other.pos.y) ** 2 + (pos.z - other.pos.z) ** 2 < range ** 2
      )
        heardBy.add(other.id);
    }
    if (heardBy.size) routes[id] = heardBy;
  }
  return routes;
}

export class VoiceRouter {
  readonly key = randomUUID();
  private sockets = new Set<Duplex>();
  private control: WebSocket;

  constructor(
    port: number,
    room: Room,
    private onEmpty: () => void,
  ) {
    const control = new WebSocket(`ws://127.0.0.1:${port}/routes?room=${this.key}`);
    this.control = control;
    let previous: Routes = {};
    control.on('message', (data) => {
      let roles: Roles;
      try {
        roles = JSON.parse(data.toString());
      } catch {
        return control.terminate();
      }
      const routes = voiceRoutes(room.players, roles, previous, room.audibility);
      const changes: Record<string, string[]> = {};
      for (const [id, ids] of Object.entries(routes)) {
        const last = previous[id];
        if (last?.size !== ids.size || [...ids].some((other) => !last.has(other))) changes[id] = [...ids];
      }
      for (const id of Object.keys(previous)) if (!routes[id]) changes[id] = [];
      control.send(JSON.stringify(changes));
      previous = routes;
    });
    control.on('error', () => control.terminate());
    control.on('close', () => {
      for (const socket of this.sockets) socket.destroy();
    });
  }

  attach(socket: Duplex) {
    this.sockets.add(socket);
    socket.once('close', () => {
      this.sockets.delete(socket);
      if (!this.sockets.size) {
        this.onEmpty();
        this.control.close();
      }
    });
  }
}
