// What's scribbled on the YAML Mines' walls: code, most of it for Modal and much of that this game's
// own (infra/, modal-bots/, pr-bot/), sums, and the odd creature. Each is drawn in one colour in a
// cell of the atlas (art.ts), and where it is in the cave is dealt as the rock is laid (scatter.ts),
// so a new one is a row in SCRIBBLES.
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
const curve = (many: number, at: (share: number) => Point): Point[] =>
  Array.from({ length: many + 1 }, (_, k) => at(k / many));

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

// Two tables of a database, one to many.
const tables = (one: string[], many: string[]): Scribble =>
  drawn('chalk', 240, 66, (pen) => {
    [one, many].forEach(([name, ...columns], k) => {
      const x = 150 * k;
      pen.box(x, 0, 90, 66);
      pen.stroke([
        [x, 17],
        [x + 90, 17],
      ]);
      pen.text(name, x + 45, 4, 9.5, true);
      columns.forEach((column, n) => pen.text(column, x + 8, 22 + 14 * n, 9));
    });
    pen.stroke(path('90 27, 120 27, 120 55, 150 55'));
    for (const foot of ['140 55, 150 50', '140 55, 150 60']) pen.stroke(path(foot));
  });

// Rounds joined by lines: a tree, a graph, a net.
const joined = (pigment: Pigment, w: number, h: number, r: number, spots: Point[], joins: [number, number][]) =>
  drawn(pigment, w, h, (pen) => {
    for (const [a, b] of joins) {
      const [[ax, ay], [bx, by]] = [spots[a], spots[b]];
      const off = r / Math.hypot(bx - ax, by - ay);
      const between = (t: number): Point => [ax + (bx - ax) * t, ay + (by - ay) * t];
      pen.stroke([between(off), between(1 - off)], 1.3);
    }
    for (const [x, y] of spots)
      pen.stroke(
        curve(8, (t) => [x + r * Math.cos(2 * Math.PI * t), y + r * Math.sin(2 * Math.PI * t)]),
        1.6,
      );
  });
const tree = (levels: number): Scribble => {
  const spots = Array.from({ length: 2 ** levels - 1 }, (_, k): Point => {
    const level = Math.floor(Math.log2(k + 1));
    return [(170 * (k + 1.5 - 2 ** level)) / 2 ** level, 8 + 21 * level];
  });
  return joined('chalk', 170, 16 + 21 * (levels - 1), 5, spots, spots.slice(1).map((_, k) => [k >> 1, k + 1])); // prettier-ignore
};
const net = (...layers: number[]): Scribble => {
  const spots = layers.flatMap((many, x) =>
    Array.from({ length: many }, (_, k): Point => [6 + 42 * x, 40 + 18 * (k - (many - 1) / 2)]),
  );
  const from = layers.map((_, x) => layers.slice(0, x).reduce((sum, many) => sum + many, 0));
  const joins = layers
    .slice(1)
    .flatMap((many, x) =>
      Array.from({ length: layers[x] * many }, (_, k): [number, number] => [
        from[x] + Math.floor(k / many),
        from[x + 1] + (k % many),
      ]),
    );
  return joined('mineral', 12 + 42 * (layers.length - 1), 80, 5, spots, joins);
};

const axes = (pen: Pen, x: number, y: number, w: number, h: number): void => {
  pen.arrow([[x, y], [x + w, y]], 5); // prettier-ignore
  pen.arrow([[x, y], [x, y - h]], 5); // prettier-ignore
};
const wave = drawn('mineral', 220, 60, (pen) => {
  pen.stroke(curve(18, (t) => [28 + 24 * Math.cos(2 * Math.PI * t), 30 + 24 * Math.sin(2 * Math.PI * t)]));
  pen.stroke(path('28 30, 45 13'));
  pen.stroke(path('64 30, 218 30'), 1.2);
  pen.stroke(curve(40, (t) => [64 + 150 * t, 30 - 24 * Math.sin(4 * Math.PI * t)]));
  pen.stroke(path('45 13, 73 13'), 1);
});
const growth = drawn('chalk', 150, 78, (pen) => {
  axes(pen, 6, 74, 104, 72);
  pen.stroke(path('6 66, 104 66'));
  pen.stroke(path('6 74, 98 30'));
  pen.stroke(curve(14, (t) => [6 + 46 * t, 74 - 68 * t * t]));
  pen.text('O(n²)', 56, 2, 9);
  pen.text('O(n)', 102, 24, 9);
  pen.text('O(1)', 108, 58, 9);
});
const bell = drawn('ochre', 130, 66, (pen) => {
  axes(pen, 4, 62, 122, 52);
  pen.stroke(curve(30, (t) => [8 + 108 * t, 60 - 46 * Math.exp(-(((t - 0.5) / 0.17) ** 2) / 2)]));
  pen.stroke(path('62 60, 62 14'), 1);
  pen.text('μ', 70, 2, 9);
});
const golden = drawn('ochre', 132, 80, (pen) => {
  const turn = Math.log((1 + Math.sqrt(5)) / 2) / (Math.PI / 2);
  pen.stroke(curve(60, (t) => {
    const at = 5.5 * Math.PI * t;
    const r = 1.6 * Math.exp(turn * at);
    return [40 + r * Math.cos(at + Math.PI), 46 + r * Math.sin(at + Math.PI)];
  }), 1.8); // prettier-ignore
  pen.text('φ', 112, 2, 14);
});
const pythagoras = drawn('chalk', 190, 60, (pen) => {
  pen.stroke(path('4 56, 70 56, 70 6, 4 56'));
  pen.stroke(path('62 56, 62 48, 70 48'), 1.3);
  pen.text('a² + b² = c²', 88, 26, 11);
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
  // This game on Modal, as it's deployed.
  mineral('app = modal.App(', "  'kathir-world')"),
  mineral('@app.server(port=8000)', '@modal.sessioned()', 'class Room: ...'),
  chalk('@modal.enter()', 'def start(self):', '  self.proc = Popen(', "    ['node', 'server.cjs'])"),
  chalk('@modal.exit()', 'def stop(self):', '  self.proc.terminate()'),
  chalk('nonpreemptible=True', '# preempted rooms causing', '# disconnects is hella annoying'),
  ochre('min_containers=0,', 'max_containers=10,', 'scaledown_window=300,'),
  chalk('session = await room_server()', '  .sessions.start.aio(', '    idle_timeout=60)'),
  chalk('rooms = modal.Dict.from_name(', "  'kathir-world-rooms',", '  create_if_missing=True)'),
  mineral('await rooms.put.aio(', '  room_id, session)'),
  chalk('modal.Image', "  .debian_slim('3.12')", "  .uv_pip_install('httpx')", "  .workdir('/app')"),
  chalk('image.run_commands(', "  'npm ci',", "  'npm run build')"),
  ochre('volumes={', "  '/music': music,", "  '/events': events}"),
  chalk('@app.function(image=image)', '@modal.asgi_app()', 'def lobby():', '  return build_api()'),
  mineral('@modal.concurrent(', '  max_inputs=16,', '  target_inputs=8)', 'async def run_combat_bot(): ...'),
  chalk('fn = modal.Function.from_name(', "  'kathir-world-bots',", "  'run_dumb_bot')", 'fn.spawn(bot, room)'),
  chalk('schedule=modal.Cron(', "  '0 19 * * 1-5')"),
  ochre('await drain.spawn.aio()'),
  chalk('for pr in pr_queue.keys():', '  approve(pr)', '  pr_queue.pop(pr)'),
  mineral('modal deploy -m infra.app'),
  chalk('modal run app.py', '  --bot circle --room global'),
  chalk('@app.local_entrypoint()', 'def main(bot, room):', '  run_bot.remote(bot, room)'),

  // Modal.
  mineral("@app.function(gpu='H100')", 'def think(rock): ...'),
  chalk('xs = square.map(range(1000))'),
  mineral('f.remote()', 'f.spawn()', 'f.map(xs)'),
  chalk('sb = modal.Sandbox.create(', '  app=app)', "sb.exec('echo', 'ugh')", 'sb.terminate()'),
  chalk('@modal.batched(', '  max_batch_size=64,', '  wait_ms=100)'),
  ochre('retries=modal.Retries(', '  max_retries=3,', '  backoff_coefficient=2)'),
  chalk('with modal.Queue.ephemeral()', '    as q:', "  q.put('fire')", '  q.get()'),
  mineral('@app.cls(gpu="A100:8")', 'class Cave:', '  @modal.enter(snap=True)', '  def wake(self): ...'),
  chalk('call = hunt.spawn(herd)', 'call.get(timeout=60)'),
  chalk('for token in think.remote_gen():', "  print(token, end='')"),
  chalk('vol.commit()', 'vol.reload()'),
  ochre('schedule=modal.Period(days=1)'),
  chalk('with image.imports():', '  import torch'),
  mineral('modal shell'),
  chalk('modal app logs', '  yaml-mines'),
  mineral('pip install modal'),
  chalk('await asyncio.gather(*[', '  hunt.remote.aio(m)', '  for m in mammoths])'),
  chalk('class Cave:', '  depth: int = modal.parameter(', '    default=24)'),
  chalk('sb.snapshot_filesystem()'),
  mineral('@app.server()', '@modal.sessioned()', 'class Cave:', '  fire = True'),
  chalk('me = cave.sessions.start(', '  idle_timeout=600)', 'cave.sessions.terminate(me.token)'),
  ochre('@modal.experimental', '  .clustered(size=4)'),

  // Any code.
  chalk('SELECT * FROM mammoths', 'WHERE tusks > 1;'),
  chalk('cave:', '  depth: 24', '  fire: true', '  yaml: no # false'),
  ochre('hello world'),
  chalk('git push --force'),
  ochre(':wq'),
  chalk('p.vy -= GRAVITY * dt;'),
  chalk('setInterval(() => this.step(),', '  1000 / TICK_RATE);'),
  chalk('t = Math.imul(t ^ (t >>> 15),', '  t | 1);'),
  chalk('def fib(n):', '  return n if n < 2 else', '    fib(n - 1) + fib(n - 2)'),
  ochre('while True: hunt()'),
  mineral('0110 0110 1001'),

  // Sums.
  mineral('e^(iπ) + 1 = 0'),
  chalk('Σ 1/n² = π²/6'),
  chalk('∫ e^(-x²) dx = √π'),
  mineral('softmax(QKᵀ / √d) V'),
  chalk('P(A|B) =', '  P(B|A) P(A) / P(B)'),
  chalk('T(n) = 2T(n/2) + n', '     = O(n log n)'),
  mineral('L = λW', 'containers = λW / 16'),
  chalk('x = (-b ± √(b² - 4ac)) / 2a'),
  ochre('θ = θ - α∇L(θ)'),
  chalk('[ cos θ  -sin θ ]', '[ sin θ   cos θ ]'),
  chalk('∇ · B = 0', '∇ × E = -∂B/∂t'),
  ochre('0.1 + 0.2 ≠ 0.3'),
  chalk('lim (1 + 1/n)^n = e'),
  chalk('H = -Σ p log p'),
  ochre('P = NP ?'),
  mineral('det(A - λI) = 0'),
  ...[pythagoras, wave, growth, bell, golden, tree(4), net(3, 4, 4, 2)],

  creature(MAMMOTH, 11),
  creature(BISON, 9),
  creature(BISON, 6.5),
  hunters(58, 48, 54),
  hands(3, 36),
  tables(['mammoths', '* id', 'tusks', 'cave_id'], ['caves', '* id', 'name', 'depth']),
  retold,
];
