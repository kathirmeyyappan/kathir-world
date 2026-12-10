import { showHome } from './app/home';
import type { Director } from './film/Director';
import type { Game } from './game/Game';
import { LocalConnection } from './net/Connection';
import { leaveRoom } from './net/lobby';
import { reloadOnStaleChunks } from './staleBuild';
import { showTips } from './ui/tips';

declare global {
  interface Window {
    __world?: { debug: () => unknown; setLook: (yaw: number, pitch?: number) => void };
    __game?: Game; // dev builds only: the whole thing, for headless checks
    __film?: Director; // dev builds, offline: a film script's handle (docs/filming.md)
  }
}

async function main(): Promise<void> {
  showTips(document.querySelector('#loading .tip .text')!);
  const stopReloading = reloadOnStaleChunks();
  // The game (Babylon and all) is most of the download, so it comes in its own chunk, fetched while
  // the home screen or a join is under way.
  const gameModule = import('./game/Game');
  const canvas = document.getElementById('renderCanvas') as HTMLCanvasElement;
  const { connection, roomId } = await showHome();
  const { Game } = await gameModule;

  const loading = document.getElementById('loading')!;
  loading.classList.remove('hidden');

  const game = new Game(canvas, connection, roomId, (reason) => {
    document.getElementById('disconnected-reason')!.textContent = reason;
    document.getElementById('disconnected')!.classList.remove('hidden');
  });
  window.__world = { debug: () => game.debug(), setLook: (yaw, pitch) => game.setLook(yaw, pitch) };
  if (import.meta.env.DEV) {
    window.__game = game;
    if (connection instanceof LocalConnection) {
      const { Director } = await import('./film/Director');
      window.__film = new Director(connection, game);
    }
  }
  document.getElementById('disconnected-home')!.addEventListener('click', leaveRoom);
  game.start();
  stopReloading();
  requestAnimationFrame(() => loading.classList.add('hidden'));
}

main().catch((err) => {
  console.error(err);
  document.getElementById('disconnected-reason')!.textContent = String(err);
  document.getElementById('disconnected')!.classList.remove('hidden');
});
