// What types a line out over itself while it's looked at (Game.updateHover): the frames on the walls
// and the YAML Mines' television, each by the name of the mesh a look lands on, `frame-<which>`.
import type { Vector3 } from '@babylonjs/core';

export interface Caption {
  line: string;
  above: Vector3; // where the line sits
  scroll?: (dy: number) => void; // something longer than its frame, moved by the wheel
}
export type Captions = Map<string, Caption>;

export const LINE_GAP = 0.3; // metres between the top of the thing and the bottom of its line
