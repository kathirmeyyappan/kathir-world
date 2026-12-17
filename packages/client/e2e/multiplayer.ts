// Two players join the local global room, walk and chat. Leaves screenshots in e2e/out/.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from 'playwright';

// What the client exposes for scripting (packages/client/src/main.ts), as seen inside page.evaluate.
declare global {
  interface Window {
    __world?: {
      debug: () => {
        id: string;
        pos: { x: number; y: number; z: number };
        remotes: { id: string; name: string; x: number; y: number; z: number }[];
      };
      setLook: (yaw: number, pitch?: number) => void;
    };
  }
}

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const out = join(here, 'out');
const SERVER_PORT = 8790;
const CLIENT_PORT = 5190;

function start(
  cmd: string,
  args: string[],
  cwd: string,
  ready: string,
  env: Record<string, string> = {},
): Promise<ChildProcess> {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    const onData = (d: Buffer) => {
      if (d.toString().includes(ready)) resolve(proc);
    };
    proc.stdout.on('data', onData);
    proc.stderr.on('data', onData);
    proc.stderr.on('data', (d: Buffer) => process.stderr.write(`[${args[args.length - 1] ?? cmd}] ${d}`));
    proc.on('exit', (code) => reject(new Error(`${cmd} ${args.join(' ')} exited with ${code}`)));
  });
}

async function debug(page: Page) {
  return page.evaluate(() => window.__world!.debug());
}

async function main() {
  mkdirSync(out, { recursive: true });
  const server = await start(process.execPath, ['--import', 'tsx', 'packages/server/src/index.ts'], root, 'listening', {
    PORT: String(SERVER_PORT),
  });
  const client = await start(
    process.execPath,
    [join(root, 'node_modules/vite/bin/vite.js'), '--port', String(CLIENT_PORT), '--strictPort'],
    join(root, 'packages/client'),
    'Local:',
    {
      VITE_ROOM_WS_URL: `ws://localhost:${SERVER_PORT}/ws`,
    },
  );
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  try {
    const open = async (name: string, other: string) => {
      const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
      // Keep both worlds light enough for software rendering.
      await page.addInitScript(() => localStorage.setItem('world.pixels', '3'));
      page.on('pageerror', (e) => console.error(`[${name} pageerror]`, e.message));
      await page.goto(`http://localhost:${CLIENT_PORT}/?room=global&name=${name}`);
      const start = page.locator('#start');
      await start.click();
      await start.waitFor({ state: 'hidden' });
      await page.locator('#player-me li', { hasText: name }).waitFor();
      await page.locator('#player-list li', { hasText: other }).waitFor();
      return page;
    };
    const [alice, bob] = await Promise.all([open('alice', 'bob'), open('bob', 'alice')]);
    console.log('both players seated');

    await alice.bringToFront();
    const before = (await debug(alice)).pos;
    await alice.keyboard.down('KeyW');
    await alice.waitForFunction((from) => {
      const { pos } = window.__world!.debug();
      return Math.hypot(pos.x - from.x, pos.z - from.z) >= 2;
    }, before);
    await alice.keyboard.up('KeyW');
    const { id, pos } = await debug(alice);
    await bob.waitForFunction(
      ({ id, pos }) => {
        const player = window.__world!.debug().remotes.find((p) => p.id === id);
        return player && Math.hypot(player.x - pos.x, player.y - pos.y, player.z - pos.z) <= 1;
      },
      { id, pos },
    );
    console.log('bob sees alice move');

    // Turn bob to face alice so she is on screen, then chat.
    const bobState = await debug(bob);
    const yaw = Math.atan2(pos.x - bobState.pos.x, pos.z - bobState.pos.z);
    await bob.evaluate((y) => window.__world!.setLook(y), yaw);
    await alice.keyboard.press('Enter');
    await alice.keyboard.type('hi bob');
    await alice.keyboard.press('Enter');
    await bob.locator('#chat-log li', { hasText: 'hi bob' }).waitFor();
    console.log('chat delivered');

    await alice.screenshot({ path: join(out, 'alice.png') });
    await bob.screenshot({ path: join(out, 'bob.png') });
    console.log(`screenshots in ${out}`);
  } finally {
    await browser.close();
    client.kill();
    server.kill();
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
