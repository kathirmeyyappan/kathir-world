// The signposts to the way down (the shared package's MINES_SIGNPOSTS): a post with a board nailed across
// it, cut to a point the way it points and painted with a word.
import { MINES_SIGNPOSTS, SIGNPOST, daylightIn, inDaylight, postOf } from '@world/shared';
import { Facets, OF, type Spot } from './facets';
import { lettered } from './letters';

const PIXEL = 0.054; // metres to one of the word's
const PROUD = 0.006; // metres the paint is off the board
const POINT = 0.38; // metres of the board that its point takes up
const ROLL = 0.06; // radians it hangs askew, its point down

// A spot of a board's own frame, from the middle of its back: right and up as it's read, and out
// toward whoever reads it.
type Local = readonly [right: number, up: number, out: number];

// Those out in the daylight or those further in, as the rock they stand on is drawn.
export function signposts(facets: Facets, outside: boolean): void {
  const { post, board } = SIGNPOST;
  for (const sign of MINES_SIGNPOSTS) {
    const { u, v, y, turn, points } = sign;
    if (inDaylight(u, v) !== outside) continue;
    const sky = daylightIn(u, v);
    facets.box(postOf(sign), OF.wood, sky, (axis, way) => axis === 1 && way < 0);

    const way = ([right, up, out]: Local): Spot => {
      const across = right * Math.cos(ROLL) + points * up * Math.sin(ROLL);
      return [
        across * Math.cos(turn) - out * Math.sin(turn),
        up * Math.cos(ROLL) - points * right * Math.sin(ROLL),
        -across * Math.sin(turn) - out * Math.cos(turn),
      ];
    };
    const add = (of: number, corners: Local[], out: Local): void => {
      const spots = corners.map(([right, up, off]): Spot => {
        const [du, dy, dv] = way([right, up, post.w / 2 + off]);
        return [u + du, y + board.y + dy, v + dv];
      });
      facets.add({ corners: spots, out: way(out), of, sky: () => sky });
    };
    const [w, h] = [board.w / 2, board.h / 2];
    const outline = [
      [-w, -h],
      [w - POINT, -h],
      [w, 0],
      [w - POINT, h],
      [-w, h],
    ].map(([right, up]) => [points * right, up] as const);
    const face = (off: number) => outline.map(([right, up]): Local => [right, up, off]);
    const [back, front] = [face(0), face(board.d)];
    add(OF.wood, front, [0, 0, 1]);
    add(OF.wood, back, [0, 0, -1]);
    outline.forEach(([right, up], k) => {
      const next = (k + 1) % outline.length;
      const [across, over] = [outline[next][0] - right, outline[next][1] - up];
      const long = points * Math.hypot(across, over);
      add(OF.wood, [back[k], back[next], front[next], front[k]], [over / long, -across / long, 0]);
    });
    const middle = (-points * POINT) / 2;
    for (const { right, up } of lettered('DOWN')) {
      const [[left, to], [low, top]] = [right, up].map((span) => span.map((at) => at * PIXEL));
      const corners = [
        [left, low],
        [to, low],
        [to, top],
        [left, top],
      ].map(([r, t]): Local => [middle + r, t, board.d + PROUD]);
      add(OF.shell, corners, [0, 0, 1]);
    }
  }
}
