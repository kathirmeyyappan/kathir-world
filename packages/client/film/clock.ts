// The page's clock, put in before anything of the page runs: time stands still between the film
// script's steps (`window.__clock.step`), so every frame is drawn whole however slowly the machine
// draws it, and the world, the Room in the page with it, runs exactly the time the script says.
// Self-contained: Playwright sends its source into the page.
export function installClock(): void {
  let t = performance.now();
  const epoch = Date.now() - t;
  let nextId = 1;
  type Timer = { at: number; fn: unknown; args: unknown[]; every: number };
  const timers = new Map<number, Timer>();
  const frames = new Map<number, FrameRequestCallback>();
  performance.now = () => t;
  Date.now = () => Math.floor(epoch + t);
  const add = (fn: unknown, ms: unknown, args: unknown[], repeats: boolean) => {
    const id = nextId++;
    const wait = Math.max(0, Number(ms) || 0);
    timers.set(id, { at: t + wait, fn, args, every: repeats ? Math.max(1, wait) : 0 });
    return id;
  };
  const clear = (id: number | undefined) => void (id !== undefined && timers.delete(id));
  Object.assign(window, {
    setTimeout: (fn: unknown, ms?: number, ...args: unknown[]) => add(fn, ms, args, false),
    setInterval: (fn: unknown, ms?: number, ...args: unknown[]) => add(fn, ms, args, true),
    clearTimeout: clear,
    clearInterval: clear,
    requestAnimationFrame: (fn: FrameRequestCallback) => {
      const id = nextId++;
      frames.set(id, fn);
      return id;
    },
    cancelAnimationFrame: (id: number) => void frames.delete(id),
  });
  // Runs `ms` on: every timer due in it, in order, at its time, then one frame drawn at the end.
  const step = (ms: number) => {
    const end = t + ms;
    for (;;) {
      let id = 0;
      let due: Timer | null = null;
      for (const [k, x] of timers) if (x.at <= end && (!due || x.at < due.at)) [id, due] = [k, x];
      if (!due) break;
      t = Math.max(t, due.at);
      if (due.every) due.at += due.every;
      else timers.delete(id);
      try {
        if (typeof due.fn === 'function') due.fn(...due.args);
      } catch (e) {
        console.error(e);
      }
    }
    t = end;
    const drawn = [...frames.values()];
    frames.clear();
    for (const frame of drawn) frame(t);
  };
  Object.assign(window, { __clock: { step } });
}
