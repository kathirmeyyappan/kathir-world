import type { Camera, Event, Heard } from '../src/film/Director';

export type Move = (progress: number) => Camera;
type Motion = { move: Move; duration: number; ease?: (u: number) => number };
export type FilmCue = ({ at: number } | { on: (event: Event) => boolean }) & ({ run: () => Promise<void> } | Motion);

export function timeline(cues: readonly FilmCue[], camera: (shot: Camera) => Promise<void>) {
  const pending = new Set(cues);
  let active: (Motion & { start: number }) | undefined;
  for (const cue of cues) {
    if ('move' in cue && !(cue.duration > 0)) throw new Error('A camera move needs a positive duration');
  }
  return async (t: number, events: readonly Heard[]) => {
    const due = [];
    for (const cue of pending) {
      const start = 'at' in cue ? cue.at : events.find(({ event }) => cue.on(event))?.at;
      if (start === undefined || start > t + 1e-9) continue;
      pending.delete(cue);
      due.push({ start, cue });
    }
    for (const { start, cue } of due.sort((a, b) => a.start - b.start)) {
      if ('run' in cue) await cue.run();
      else active = { start, ...cue };
    }
    if (!active) return;
    const { start, duration, move, ease } = active;
    const u = Math.max(0, Math.min(1, (t - start) / duration));
    await camera(move(ease ? ease(u) : u));
    if (u === 1) active = undefined;
  };
}
