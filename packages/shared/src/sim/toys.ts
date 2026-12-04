// Toys: things standing in the world that a click sets off for everyone near to see and hear, and
// that are nothing to the game: no state, and no collision of their own (whatever stands there is
// the structures'). A player looking at one from within its reach uses it with a click
// (InputFrame.use), as a door is used; the Room tells the room (`toy`), and what a toy does when
// it's set off is the client's to draw and sound (game/toys.ts there).
import { Structures } from './collision';
import { FLOOR } from './frost';
import type { Box } from './structures';
import type { Vec3 } from './types';

export type ToyId = 'foghorn';

export interface Toy {
  id: ToyId;
  box: Box & { y: number }; // what a look has to land on
  reach: number; // metres along the look from the eye to it
  rest: number; // seconds from being set off until it can be again
}

// Metres short of a toy the look may be stopped and still land on it: the structures that stand a
// drawn thing for the sim are cut a little round it.
const SLACK = 0.3;

export function middleOf(toy: Toy): Vec3 {
  return { x: toy.box.x, y: toy.box.y + toy.box.h / 2, z: toy.box.z };
}

export class Toys {
  // The toys' boxes alone, each piece its toy by index, for a look to be cast at.
  private readonly boxes: Structures;
  private readonly reach: number;

  constructor(private readonly list: readonly Toy[]) {
    this.boxes = new Structures(list.map((toy) => toy.box));
    this.reach = Math.max(0, ...list.map((toy) => toy.reach));
  }

  get(id: string): Toy | null {
    return this.list.find((toy) => toy.id === id) ?? null;
  }

  // The toy the look (o, d) lands on within its reach, with nothing of `world` in the way, or null.
  at(world: Structures, o: Vec3, d: Vec3): Toy | null {
    const hit = this.boxes.touch(o, d, this.reach);
    if (!hit || hit.piece === FLOOR) return null;
    const toy = this.list[hit.piece];
    return hit.t <= toy.reach && world.raycast(o, d, hit.t) >= hit.t - SLACK ? toy : null;
  }
}
