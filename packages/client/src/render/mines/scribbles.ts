// What's scribbled on the YAML Mines' walls: lines of this game's own code, most of them its Modal
// apps' and the rest its rules' sums, and the odd creature. Each is drawn in one colour in a cell of
// the atlas (art.ts), and where it is in the cave is dealt as the rock is laid (scatter.ts), so a new
// one is a row in SCRIBBLES.
import { SESSIONS } from './sessions';
import { wide, type Pen, type Point } from './pen';

export const CELL = { w: 256, h: 92 } as const; // pixels, the most a scribble takes up
export const PIGMENTS = ['chalk', 'ochre', 'mineral'] as const;
type Pigment = (typeof PIGMENTS)[number];

export interface Scribble {
  pigment: Pigment;
  w: number; // pixels
  h: number;
  paint: (pen: Pen) => void;
}
const [PAINT, BARE] = ['#fff', '#000'];
const EDGE = 5; // pixels clear round what's in a cell
const LETTERS = 11.5; // pixels high, for lines that have the room
const LEADING = 1.5; // of a letter's height, from one line to the next

const drawn = (pigment: Pigment, w: number, h: number, paint: (pen: Pen) => void): Scribble => ({
  pigment,
  w: w + 2 * EDGE,
  h: h + 2 * EDGE,
  paint: (pen) => {
    pen.ctx.translate(EDGE, EDGE);
    pen.colour = PAINT;
    paint(pen);
  },
});

// Lines of writing, as big as they fit.
const written =
  (pigment: Pigment) =>
  (...lines: string[]): Scribble => {
    const longest = Math.max(...lines.map((line) => wide(line, 1)));
    const down = LEADING * (lines.length - 1) + 1;
    const high = Math.min(LETTERS, (CELL.w - 2 * EDGE) / longest, (CELL.h - 2 * EDGE) / down);
    return drawn(pigment, longest * high, down * high, (pen) =>
      lines.forEach((line, k) => pen.text(line, 0, k * LEADING * high, high)),
    );
  };
const [chalk, ochre, mineral] = PIGMENTS.map(written);

// --- Drawings ------------------------------------------------------------------------------------

// A line through some points, written 'x y, x y'.
const path = (points: string): Point[] =>
  points.split(', ').map((point) => {
    const [x, y] = point.split(' ').map(Number);
    return [x, y];
  });
const sized = (points: readonly Point[], size: number, [x0, y0]: Point = [0, 0], flip = 1): Point[] =>
  points.map(([x, y]) => [x0 + flip * x * size, y0 + y * size]);

// A creature on a grid about 11 across and 7 down, facing left: its body, filled, the lines that
// stick out of it, and those left bare in it.
interface Creature {
  body: Point[];
  out: Point[][];
  bare: Point[][];
}
const BISON: Creature = {
  body: path(
    '1.1 4.2, 1.6 3, 2.3 2.4, 3.9 0.7, 6.2 1.5, 8.9 1.9, 9.8 2.8, 9.7 4.4, 9.8 5.4, 9.5 6.9, 9 6.8, 8.6 5.1, 6.7 4.7, 5.2 5, 4.9 5.8, 4.7 6.9, 4.1 6.9, 3.8 5.5, 3 5.2, 2.4 6, 1.9 5',
  ),
  out: ['2.4 2.3, 1.7 1.7, 1.9 0.9', '2.9 2, 2.5 1.4, 2.8 0.7', '9.8 2.8, 10.5 3.6, 10.4 4.7'].map(path),
  bare: ['2.2 3.4, 2.4 3.5', '3.7 1.4, 4.3 2.6, 4 4'].map(path),
};
const MAMMOTH: Creature = {
  body: path(
    '1.4 6.8, 1.1 5.2, 1.6 3.2, 2.4 1.2, 3.4 0.7, 4.2 1.5, 5.7 0.5, 7.9 1.4, 9.6 3, 10 5, 9.8 7.2, 8.8 7.2, 8.5 5.8, 6.9 5.6, 5.5 5.7, 5.2 7.2, 4.1 7.2, 3.8 5.3, 2.9 4.5, 2.3 4.4, 1.9 5.4, 1.9 6.9',
  ),
  out: [
    '2.4 4.2, 1.7 5.7, 0.5 5.9, 0 5',
    '2.8 4.4, 2.4 5.9, 1.3 6.4, 0.6 5.9',
    '5.7 5.6, 5.9 6.3',
    '6.7 5.6, 6.8 6.4',
    '7.7 5.7, 7.8 6.4',
  ].map(path),
  bare: ['3 2.4, 3.2 2.5', '3.8 1.9, 4.4 3, 3.8 3.8'].map(path),
};
const creature = ({ body, out, bare }: Creature, size: number): Scribble =>
  drawn('ochre', 10.6 * size, 7.3 * size, (pen) => {
    pen.shape(sized(body, size));
    for (const line of out) pen.stroke(sized(line, size), 2);
    pen.colour = BARE;
    for (const line of bare) pen.stroke(sized(line, size), 1.6);
  });

// People after something, their spears up, each as high as the size they're given.
const HUNTER = ['0 0.12, -0.03 0.55', '-0.03 0.55, 0.16 0.74, 0.12 1', '-0.03 0.55, -0.14 0.78, -0.33 0.9'];
const ARMS = ['0 0.22, 0.2 0.32, 0.32 0.18', '0 0.22, -0.2 0.2, -0.26 0.02'];
const hunters = (...high: number[]): Scribble =>
  drawn('ochre', 52 * high.length, Math.max(...high) + 6, (pen) => {
    high.forEach((size, k) => {
      const at: Point = [28 + 52 * k, 4 + 5 * (k % 2)];
      pen.shape(sized(path('-0.07 0.07, 0 0, 0.07 0.07, 0 0.15'), size, at, -1));
      for (const line of [...HUNTER, ...ARMS]) pen.stroke(sized(path(line), size, at, -1), 0.06 * size);
      pen.arrow(sized(path('-0.5 0.06, 0.5 -0.04'), size, at, -1), 0.12 * size);
    });
  });

// Hands held to the rock with paint blown round them, numbered from none.
const FINGERS = ['-1.15 0.52', '-0.42 0.66', '-0.12 0.74', '0.16 0.7', '0.44 0.58'].flatMap(path);
const hands = (many: number, size: number): Scribble =>
  drawn('ochre', 1.7 * size * many + 0.3 * size, 2 * size, (pen) => {
    const { ctx } = pen;
    for (let k = 0; k < many; k++) {
      const [x, y] = [(1 + 1.7 * k) * size, size];
      const blown = ctx.createRadialGradient(x, y, 0.3 * size, x, y, 0.95 * size);
      blown.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
      blown.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = blown;
      ctx.beginPath();
      ctx.arc(x, y, 0.95 * size, 0, 7);
      ctx.fill();
      pen.colour = PAINT;
      pen.spray(x, y, 0.95 * size, 70);
      pen.colour = BARE;
      pen.shape(sized(path('-0.24 0.14, 0 -0.12, 0.24 0.14, 0 0.42'), size, [x, y]));
      for (const [turn, long] of FINGERS) {
        const tip: Point = [x + long * size * Math.sin(turn), y + (0.1 - long * Math.cos(turn)) * size];
        pen.stroke([[x + 0.14 * size * Math.sin(turn), y + 0.05 * size], tip], 0.13 * size);
      }
      pen.colour = PAINT;
      pen.text(`${k}`, x, y + 0.1 * size, 0.24 * size, true);
    }
  });

// How a sticky session finds its container, by someone who had it described to them.
const retold = drawn('chalk', 160, 82, (pen) => {
  const by = 0.23;
  for (const [, x, y, w, h] of SESSIONS.planes) pen.box(x * by, y * by, w * by, h * by);
  for (const [, x, y, w, h] of SESSIONS.boxes) pen.box(x * by, y * by, w * by, h * by);
  for (const [, ...points] of SESSIONS.wires) pen.stroke(sized(points, by), 1.2);
});

// --- What's written ------------------------------------------------------------------------------

export const SCRIBBLES: Scribble[] = [
  // How the game is deployed: infra/.
  mineral('app = modal.App(APP_NAME)'),
  mineral('@app.server(', '    image=room_image,', '    port=ROOM_PORT,'),
  mineral('@modal.sessioned()', 'class Room:'),
  chalk('@modal.enter()', 'def start(self) -> None:'),
  chalk('self.proc = subprocess.Popen(', '  ["node",', '   "packages/server/dist/server.cjs"],', '  cwd="/app",'),
  chalk('@modal.exit()', 'def stop(self) -> None:', '    self.sidecar.shutdown()', '    self.proc.terminate()'),
  chalk('nonpreemptible=True,', '# preempted rooms causing', '# disconnects is hella annoying'),
  ochre('min_containers=0,', 'max_containers=10,', 'scaledown_window=ROOM_SCALEDOWN_WINDOW,'),
  chalk('.workdir("/app")', '.run_commands(', '    "npm ci", "npm run build")'),
  chalk('rooms = modal.Dict.from_name(', '    f"{APP_NAME}-rooms",', '    create_if_missing=True)'),
  chalk('music = modal.Volume.from_name(', '    MUSIC_VOLUME,', '    create_if_missing=True)'),
  ochre('.with_mount_options(', '    read_only=True)'),
  chalk('lobby_image = modal.Image', '    .debian_slim(python_version="3.12")', '    .uv_pip_install('),
  mineral('server = modal.Server.from_name(', '    APP_NAME, "Room")'),
  mineral('session = await room_server()', '    .sessions.start.aio(', '        idle_timeout=SESSION_IDLE_TIMEOUT)'),
  chalk('await rooms.get.aio(room_id)'),
  ochre('await rooms.put.aio(', '    room_id, entry_info)'),
  chalk('await rooms.pop.aio(room_id, None)'),
  chalk(
    'answers = await asyncio.gather(',
    '    *(hosted_rooms(room_url, entry["token"])',
    '      for _, entry in public))',
  ),
  mineral('room_url = cast(str, await', '    room_server().get_url.aio()).rstrip("/")'),
  chalk('@modal.asgi_app()', 'def lobby() -> "FastAPI":', '    return build_api()'),
  ochre('modal deploy -m infra.app'),
  chalk('fn = modal.Function.from_name(', '    BOTS_APP_NAME, name)', 'fn.hydrate()', 'return fn'),
  mineral('return str(_function(function)', '    .spawn(**kwargs).object_id)'),
  chalk('days = sorted(', '    self.root.glob("*.jsonl"),', '    reverse=True)'),

  // The bots, modal-bots/, and what approves its pull requests, pr-bot/.
  chalk('worker = app.function(', '    image=bot_image,', '    secrets=[bot_config],', '    cpu=BOT_CPU,'),
  mineral('@worker', '@modal.concurrent(', '    max_inputs=MAX_DUMB_BOTS_PER_CONTAINER)', 'async def run_dumb_bot('),
  chalk('return await get_dumb_bot(bot)(', '    room=room,', '    name=name or f"{bot}-bot",'),
  chalk('@app.local_entrypoint()', 'def main(bot: str, room: str,'),
  mineral('report = run_combat_bot.remote(', '    bot=bot, room=room,'),
  chalk(
    'modal.Image.debian_slim(',
    '    python_version="3.12")',
    '.workdir("/app")',
    '.uv_pip_install("httpx", "websockets")',
  ),
  ochre('app = modal.App("kathir-world-bots")'),
  ochre('MAX_BOT_CONTAINERS = 40'),
  chalk('return math.atan2(dx, dz),', '    -math.atan2(dy, math.hypot(dx, dz))'),
  chalk('return (angle + math.pi)', '    % (2 * math.pi) - math.pi'),
  mineral('schedule=modal.Cron(', '    "0 19 * * 1-5",', '    timezone="America/New_York"),'),
  chalk('for number in list(pr_queue.keys()):'),
  mineral('await drain.spawn.aio()'),
  chalk('# any time except weekdays 9-7', 'return local.weekday() >= 5', '    or not 9 <= local.hour < 19'),
  chalk('@modal.fastapi_endpoint(method="POST")', 'async def webhook(', '    request: Request) -> None:'),

  // Its rules: packages/shared/src/sim/.
  chalk('export const TICK_RATE = 30;', 'export const TICK_DT = 1 / TICK_RATE;'),
  ochre('export const GRAVITY = 20;'),
  chalk('JUMP_VELOCITY = Math.sqrt(', '    2 * GRAVITY * JUMP_RISE);'),
  mineral('t = Math.imul(t ^ (t >>> 15), t | 1);', 't ^= t + Math.imul(t ^ (t >>> 7), t | 61);'),
  chalk(
    'let h = 0x811c9dc5;',
    'for (let i = 0; i < s.length; i++)',
    '  h = Math.imul(h ^ s.charCodeAt(i),',
    '    0x01000193);',
  ),
  chalk('const j = Math.floor(', '    random() * (i + 1));', '[order[i], order[j]] =', '    [order[j], order[i]];'),
  mineral('const smooth = (t: number): number =>', '    t * t * (3 - 2 * t);'),
  chalk('return near * (1 - fz) + far * fz;'),
  chalk('return over > kind.sway *', '    (Math.abs((turn % 1) * 2 - 1) * 2 - 1);'),
  chalk(
    'x: a.pos.x + (b.pos.x - a.pos.x) * t,',
    'y: a.pos.y + (b.pos.y - a.pos.y) * t,',
    'z: a.pos.z + (b.pos.z - a.pos.z) * t,',
  ),
  mineral('return Math.min(now, Math.max(', '    now - MAX_REWIND_TICKS, view));'),
  chalk('const g = GRAVITY * TICK_DT;', 'return (-g + Math.sqrt(', '    g * g + 8 * GRAVITY * metres)) / 2;'),
  ochre('{ times: 2, share: 0.65 },', '{ times: 2.5, share: 0.3 },', '{ times: 3, share: 0.05 },'),
  chalk('p.hearts = Math.max(0, p.hearts - damage);', 'p.dead = p.hearts === 0;'),
  mineral('return { x: Math.sin(yaw) * c,', '    y: -Math.sin(pitch),', '    z: Math.cos(yaw) * c };'),
  chalk('const into = Math.min(0,', '    p.vx * nx + p.vz * nz);', 'p.vx -= nx * into;', 'p.vz -= nz * into;'),
  ochre('p.vy -= GRAVITY * dt;'),
  chalk(
    'let vx = p.vx -',
    '  ((GRAVITY * slope.x) / steep) * dt;',
    'let vz = p.vz -',
    '  ((GRAVITY * slope.z) / steep) * dt;',
  ),
  chalk('const tca = lx * d.x + ly * d.y + lz * d.z;', 'if (tca < 0) return null;'),
  mineral('const thc = Math.sqrt(r * r - d2);', 'return Math.max(0, tca - thc);'),
  chalk(
    'const a = Math.sin(angle - max)',
    '    / Math.sin(angle);',
    'const b = Math.sin(max)',
    '    / Math.sin(angle);',
  ),
  chalk('across -= Math.sign(across) *', '    Math.min(Math.abs(across), grip * dt);'),
  mineral('return side * Math.sin(k.roll)', '    - along * Math.sin(k.pitch);'),
  chalk('return k.wheel * Math.exp(', '    -Math.hypot(k.vel.x, k.vel.z)', '    / PIVOT.ease);'),
  chalk('const lx = dx * Math.cos(ry) - dz * Math.sin(ry);', 'const lz = dx * Math.sin(ry) + dz * Math.cos(ry);'),
  ochre('return { x: Math.sin(yaw),', '    z: Math.cos(yaw) };'),

  // And its yaml, .github/workflows/deploy.yml.
  mineral('name: CI and deploy', 'on:', '  push:', '    branches: [main]'),
  chalk('concurrency:', '  group: ci-${{ github.ref }}', '  cancel-in-progress: true'),

  creature(MAMMOTH, 11),
  creature(BISON, 9),
  creature(BISON, 6.5),
  hunters(58, 48, 54),
  hands(3, 36),
  retold,
];
