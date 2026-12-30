// Things on the YAML Mines' plan filed under every square of it they reach, so whatever asks about a
// spot goes through the few that could reach it.
const SQUARE = 6; // metres

interface Reach {
  u: number;
  v: number;
  reach: number;
}

// All that could reach a spot, and maybe some that don't, in the order they were given.
export function filed<T>(things: readonly T[], reachOf: (thing: T) => Reach): (u: number, v: number) => readonly T[] {
  const squares = new Map<number, T[]>();
  const square = (at: number) => Math.floor(at / SQUARE);
  const key = (i: number, j: number) => i * 4096 + j;
  for (const thing of things) {
    const { u, v, reach } = reachOf(thing);
    for (let i = square(u - reach); i <= square(u + reach); i++)
      for (let j = square(v - reach); j <= square(v + reach); j++) {
        const at = squares.get(key(i, j));
        if (at) at.push(thing);
        else squares.set(key(i, j), [thing]);
      }
  }
  return (u, v) => squares.get(key(square(u), square(v))) ?? [];
}
