// Films a scene (docs/filming.md): `npm run film -- <scene> [--size 1600x900] [--scale 2]`, where
// the scene is a file in film/scenes/ (or its name) whose default export plays it on a Take. Starts
// Vite, opens the game offline in headless Chromium with its pixels pinned at 1x and its clock
// stopped, puts away everything drawn over the world, and leaves the scene's shots in
// film/out/<scene>/.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { DAY_IDS } from '@world/shared';
import { chromium } from 'playwright';
import { installClock } from './clock';
import { Take } from './take';

export type Scene = (take: Take) => Promise<void>;

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');

// Nothing over the world: the game's HUD and cards, the home screen, the start press; but the
// wall frames' pictures, which the page draws under the view (CrispPanels), a
// sniper's scope while the script looks down one (`Take.scope`), and black for a cut to it (`Take.black`).
const BARE = `
  body > *:not(#app), #app > *:not(#renderCanvas):not(#crisp-panels):not(#scope) { display: none !important; }
  body:not([data-scoped]) #app > #scope { display: none !important; }
  body[data-scoped] #app > #scope { display: block !important; }
  body[data-black] #renderCanvas { filter: brightness(0); }
`;

function vite(port: number): Promise<ChildProcess> {
  return new Promise((ready, fail) => {
    const proc = spawn(
      process.execPath,
      [join(root, 'node_modules/vite/bin/vite.js'), '--port', String(port), '--strictPort'],
      { cwd: join(here, '..'), stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const listen = (d: Buffer) => d.toString().includes('Local:') && ready(proc);
    proc.stdout.on('data', listen);
    proc.stderr.on('data', (d: Buffer) => process.stderr.write(`[vite] ${d}`));
    proc.on('exit', (code) => fail(new Error(`vite exited with ${code}`)));
  });
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      size: { type: 'string', default: '1600x900' },
      scale: { type: 'string', default: '2' },
      day: { type: 'string' },
      hour: { type: 'string', default: 'day' },
      port: { type: 'string', default: '5197' },
    },
  });
  const [named] = positionals;
  if (!named)
    throw new Error('usage: npm run film -- <scene> [--size 1600x900] [--scale 2] [--day tundra] [--hour night]');
  const file = named.endsWith('.ts') ? resolve(named) : join(here, 'scenes', `${named}.ts`);
  const scene = ((await import(pathToFileURL(file).href)) as { default: Scene }).default;
  // A scene filmed in a scenery it's told (`--day`, a kind of day, at `--hour`: night, day or seconds
  // into the clock's turn) is held in it from the start, its shots in a folder of that scenery's own.
  const day = DAY_IDS.find((id) => id === values.day);
  if (values.day && !day) throw new Error(`--day is one of ${DAY_IDS.join(', ')}`);
  const hour = values.hour === 'night' || values.hour === 'day' ? values.hour : Number(values.hour);
  const port = Number(values.port);
  const out = join(here, 'out', basename(file, '.ts') + (day ? `-${day}-${values.hour}` : ''));
  mkdirSync(out, { recursive: true });
  const [width, height] = values.size.split('x').map(Number);

  const server = await vite(port);
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  try {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: Number(values.scale),
    });
    await context.addInitScript(() => localStorage.setItem('world.pixels', '1'));
    // tsx names the functions it compiles with a helper of its own, which a function sent into the
    // page has to find there.
    await context.addInitScript({ content: 'globalThis.__name = (f) => f;' });
    await context.addInitScript(installClock);
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error('[page]', e.message));
    page.on('console', (m) => m.type() === 'error' && console.error('[console]', m.text()));
    const take = new Take(page, out, `http://localhost:${port}/?offline&film&name=camera`, BARE);
    await take.open();
    if (day) await take.scenery(day, hour);
    await scene(take);
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
