// What hangs off a jointed body and moves by itself (Jointed.ts `OwnBone`): a skirt, which keeps
// itself over the legs under it, and a tail of hair, which hangs and swings. Neither is in a clip:
// each is worked out after the frame's pose, from where that pose has put the body.
import { Quaternion, Vector3, type TransformNode } from '@babylonjs/core';
import type { Saddle } from './Saddle';

// A skirt's hem as its model has it, in metres: how far it reaches from the skirt's middle to each
// side, ahead and behind, and how far below the top of the skirt it is.
export interface Hem {
  readonly across: number;
  readonly ahead: number;
  readonly behind: number;
  readonly drop: number;
}

// A skirt's bell as its model has it, in metres: how far out the cloth reaches to a side, ahead and
// behind at each `cell` down from the top of the skirt.
export interface Bell {
  readonly cell: number;
  readonly across: Float32Array;
  readonly ahead: Float32Array;
  readonly behind: Float32Array;
}

// Measures a bell off a skirt's vertices, each as [x, y, z] from the top of the skirt in the
// model's frame (y up, z ahead). A level with no vertex on it is taken from the ones over and
// under it.
export function bellOf(cloth: readonly (readonly [number, number, number])[], drop: number): Bell {
  const cell = BELL_CELL;
  const cells = Math.round(drop / cell) + 1;
  const sides = [new Float32Array(cells), new Float32Array(cells), new Float32Array(cells)];
  const seen = new Uint8Array(cells);
  for (const [x, y, z] of cloth) {
    const i = Math.max(0, Math.min(cells - 1, Math.round(-y / cell)));
    seen[i] = 1;
    sides[0][i] = Math.max(sides[0][i], Math.abs(x));
    sides[1][i] = Math.max(sides[1][i], z);
    sides[2][i] = Math.max(sides[2][i], -z);
  }
  const known = [...seen.keys()].filter((i) => seen[i]);
  for (let i = 0; i < cells && known.length > 0; i++) {
    if (seen[i]) continue;
    const over = known.reduce((last, k) => (k < i ? k : last), known[0]);
    const under = known.find((k) => k > i) ?? known[known.length - 1];
    const share = under === over ? 0 : Math.max(0, Math.min(1, (i - over) / (under - over)));
    for (const side of sides) side[i] = side[over] + (side[under] - side[over]) * share;
  }
  return { cell, across: sides[0], ahead: sides[1], behind: sides[2] };
}

const BELL_CELL = 0.06; // metres between the levels a bell is measured at
const HAND_CLEAR = 0.07; // metres a palm's middle is held off the cloth: half a hand's thickness and a little
const KNEE_ROOM = 0.2; // radians of skirt kept clear round a knee, which is thicker than its joint
const FOOT_SHOWS = 0.12; // radians past the hem a joint down at the hem may be: a foot shows under a skirt at the end of a step
const HEM_NEAR = 0.9; // the share of the skirt's length down from which that begins
const MAX_SHIFT = 0.5; // radians from straight down a skirt's hem is carried ahead or behind to stay over the legs
const TOP_LEANS = 0.6; // the share of that the top of the skirt leans, the hem carried the rest and kept level
const MAX_TIP = 1.4; // radians the whole skirt tips after that, over legs held out further still: sat with them up in front, or tucked
const MAX_LEAN = 0.35; // and to a side
const MAX_SPREAD = 1.3; // times its own width a hem is pushed out by legs wider apart than it
const LIES_FLAT = 0.15; // the share of its length a skirt tipped level still reaches down
const SHORTEST = 0.4; // the share of its length a skirt is gathered to at the least, over hips nearly on the floor
// Radians the hips are from upright where a skirt starts to go with them, and where it has gone all the way.
const GOES_OVER = 0.9;
const GONE_OVER = 1.6;
const SKIRT_EASE = 0.09; // seconds a skirt takes to follow the legs: stiff cloth, a moment behind them
// Draped over a saddle: how many times its own width and depth it's drawn in to, the share of
// the way down to where a rider's feet hang that its hem does, and the metres over the saddle its
// wearer's hips ride, which puts what's under it below the narrow top of the bell.
const DRAPE_WIDE = 1.2;
const DRAPE_DEEP = 0.9;
const DRAPE_HANGS = 0.6;
export const DRAPE_RISE = 0.13;
// Under a skirt draped over a saddle: metres a knee is held out from the back under it, the most a
// thigh is out to its side for that (the sine of it), metres an ankle is kept over the hem, and
// radians a thigh is ahead of straight down and a knee bends at the most.
const KNEE_CLEAR = 0.1;
const MAX_SPLAY = 0.8;
const ANKLE_OVER = 0.15;
const THIGH_AHEAD = 0.85;
const KNEE_FOLDS = 2.4;

// A skirt: a stiff bell hung from the hips, its top ring's bone with a ring halfway down and the
// hem's under it. It hangs straight down the body's frame however the hips lean, until they go
// right over; it leans, and its hem is
// carried, level, only as far as keeps both knees and both ankles under it, the middle ring half
// as far, and pushed wider where they are further apart than it is; over legs held out further
// than the hem can be carried the whole skirt tips after them; and it is gathered up short of the
// floor when the hips come down. What it can't cover it holds in: a knee or an ankle out past the
// cloth as it has come to hang (a leg quicker than the skirt, or two further apart than it
// spreads) is turned back in under it, which nobody sees but for the foot at the hem. Sat astride
// a saddle it's draped over it (`draped`), the legs astride under it (`straddle`).
export class Skirt {
  private readonly ahead: number; // radians from straight down its hem reaches, ahead, behind and to a side
  private readonly behind: number;
  private readonly across: number;
  private readonly rings: readonly { node: TransformNode; hangs: Vector3; share: number }[]; // the rings under the top one, and the share of the hem's shift each adds
  private fore = 0; // radians from straight down the hem's middle is carried ahead
  private aside = 0; // and to the body's right
  private deep = 1; // how many times its own depth the hem is pushed out to, fore and aft
  private wide = 1; // and its width
  private length = 1; // the share of its length it hangs to
  private drawn: number | null = null;

  // `rings` are the skirt's bones from the top down, and `legs` each leg's from the hip joint
  // down: thigh, shin, foot.
  constructor(
    private readonly base: TransformNode,
    private readonly hips: TransformNode,
    rings: readonly TransformNode[],
    private readonly legs: readonly (readonly [TransformNode, TransformNode, TransformNode])[],
    private readonly hem: Hem,
    private readonly bell: Bell,
  ) {
    this.ahead = Math.atan2(hem.ahead, hem.drop);
    this.behind = Math.atan2(hem.behind, hem.drop);
    this.across = Math.atan2(hem.across, hem.drop);
    this.top = rings[0];
    const under = rings.slice(1);
    this.rings = under.map((node) => ({ node, hangs: node.position.clone(), share: 1 / under.length }));
  }

  private readonly top: TransformNode;

  // `saddle`: what the body sits astride this frame, if anything.
  update(saddle: Saddle | null): void {
    const now = performance.now() / 1000;
    const dt = this.drawn === null ? Infinity : Math.min(0.1, now - this.drawn);
    this.drawn = now;
    // The skirt's own frame is the body's while the hips are anywhere near upright, and comes round
    // to the hips' as they go over (a somersault takes the skirt with it). In that frame, from the
    // top of the skirt: each knee and ankle as an angle from straight down, ahead and to the right.
    const hips = this.hips.rotationQuaternion ?? Quaternion.Identity();
    STEP.set(0, 1, 0).rotateByQuaternionToRef(hips, STEP);
    const over = Math.acos(Math.max(-1, Math.min(1, STEP.y)));
    const turned = Math.max(0, Math.min(1, (over - GOES_OVER) / (GONE_OVER - GOES_OVER)));
    Quaternion.SlerpToRef(UPRIGHT, hips, turned * turned * (3 - 2 * turned), FRAME);
    FRAME.conjugateToRef(BACK);
    this.top.position.rotateByQuaternionToRef(hips, TOP).addInPlace(this.hips.position);
    let front = -Infinity;
    let back = Infinity;
    let right = -Infinity;
    let left = Infinity;
    for (const [thigh, shin, foot] of this.legs) {
      thigh.position.rotateByQuaternionToRef(hips, JOINT).addInPlace(this.hips.position);
      hips.multiplyToRef(thigh.rotationQuaternion ?? Quaternion.Identity(), TURN);
      for (const bone of [shin, foot]) {
        JOINT.addInPlace(bone.position.rotateByQuaternionToRef(TURN, STEP));
        TURN.multiplyInPlace(bone.rotationQuaternion ?? Quaternion.Identity());
        JOINT.subtractToRef(TOP, STEP).rotateByQuaternionToRef(BACK, STEP);
        const down = Math.max(1e-3, -STEP.y);
        const room = this.room(down);
        // Ahead or behind, a joint may be held above the top of the skirt: past level.
        const fore = Math.atan2(STEP.z, -STEP.y);
        const side = Math.atan2(STEP.x, down);
        front = Math.max(front, fore + room);
        back = Math.min(back, fore - room);
        right = Math.max(right, side + room);
        left = Math.min(left, side - room);
      }
    }
    const { fore, side, floor } = saddle
      ? this.draped(saddle)
      : {
          fore: fitted(back, front, this.behind, this.ahead, MAX_SHIFT + MAX_TIP),
          side: fitted(left, right, this.across, this.across, MAX_LEAN),
          floor: 0,
        };
    const k = 1 - Math.exp((-3 * dt) / SKIRT_EASE);
    this.fore += (fore.turn - this.fore) * k;
    this.aside += (side.turn - this.aside) * k;
    this.deep += (fore.spread - this.deep) * k;
    this.wide += (side.spread - this.wide) * k;
    // How far down it reaches as it lies: tipped right over, it lies along the legs and needs no gathering.
    const reach = this.hem.drop * Math.max(LIES_FLAT, Math.cos(Math.abs(this.fore)));
    const length =
      Math.max(SHORTEST, Math.min(1, (TOP.y + this.base.position.y - floor) / reach)) * (1 - turned) + turned;
    this.length += (length - this.length) * k;
    // Hung in its frame, whatever the hips are doing. The top ring, which most of the bell is on,
    // leans a share of the way after the legs and takes the spread, so the cloth over the knees
    // goes with them; the rings under it carry the hem the rest of the way and bring it back level.
    const carried = Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, this.fore));
    const leant = carried * TOP_LEANS;
    const leantAside = this.aside * TOP_LEANS;
    Quaternion.RotationYawPitchRollToRef(0, leant - this.fore, leantAside, TURN);
    hips
      .conjugateToRef((this.top.rotationQuaternion ??= new Quaternion()))
      .multiplyInPlace(FRAME)
      .multiplyInPlace(TURN);
    this.top.scaling.set(this.wide, this.length, this.deep);
    const x = (Math.tan(this.aside) - Math.tan(leantAside)) * this.hem.drop * this.length;
    const z = (Math.tan(carried) - Math.tan(leant)) * this.hem.drop * this.length;
    const last = this.rings.length - 1;
    this.rings.forEach(({ node, hangs, share }, i) => {
      node.position.set(hangs.x + (x * share) / this.wide, hangs.y, hangs.z + (z * share) / this.deep);
      Quaternion.RotationYawPitchRollToRef(
        0,
        i === last ? leant : 0,
        i === last ? -leantAside : 0,
        (node.rotationQuaternion ??= new Quaternion()),
      );
    });
    if (!saddle || !this.straddle(saddle, hips)) this.tuck(hips);
  }

  // How it hangs over `saddle`, whose top the body stands on the middle of: its hem as far under
  // the saddle as `floor`, drawn in, and carried back as far as rests its front short of the neck
  // that rises ahead, so it lies over the back and down the flanks of what's ridden. TOP is the
  // skirt's, as `update` has it.
  private draped(saddle: Saddle): { fore: Fit; side: Fit; floor: number } {
    const floor = -DRAPE_HANGS * saddle.drop;
    const down =
      this.hem.drop * Math.max(SHORTEST, Math.min(1, (TOP.y + this.base.position.y - floor) / this.hem.drop));
    const turn = Math.atan2(saddle.neck - TOP.z - this.hem.ahead * DRAPE_DEEP, down);
    return {
      fore: { turn: Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, turn)), spread: DRAPE_DEEP },
      side: { turn: 0, spread: DRAPE_WIDE },
      floor,
    };
  }

  // Where a palm's middle at `palm` (the frame the hips stand in) has to be to lie on the cloth
  // and not in it, into `to`: the same height, straight out from the skirt's middle, on `side` of
  // it where it is at the middle. False where the palm is clear of the skirt already. The bell is
  // taken as it hangs standing, upright under the hips and spread as it is this frame.
  clear(palm: Vector3, side: 1 | -1, to: Vector3): boolean {
    const hips = this.hips.rotationQuaternion ?? Quaternion.Identity();
    this.top.position.rotateByQuaternionToRef(hips, STEP).addInPlace(this.hips.position);
    palm.subtractToRef(STEP, to);
    const { cell, across, ahead, behind } = this.bell;
    const level = -to.y / cell;
    if (level < 0 || level > across.length - 1) return false;
    const i = Math.min(across.length - 2, Math.floor(level));
    const at = (reach: Float32Array) => reach[i] + (reach[i + 1] - reach[i]) * (level - i);
    const wide = at(across) * this.wide + HAND_CLEAR;
    const deep = at(to.z < 0 ? behind : ahead) * this.deep + HAND_CLEAR;
    const inside = Math.hypot(to.x / wide, to.z / deep);
    if (inside >= 1) return false;
    if (inside < 1e-3) to.set(side * wide, to.y, 0);
    else to.set(to.x / inside, to.y, to.z / inside);
    to.addInPlace(STEP);
    return true;
  }

  // The legs under a skirt draped over `saddle`, astride it and out of sight: each thigh ahead, down
  // and out as far as takes its knee clear of the back under it, and its shin folded back from
  // there as far as keeps the ankle inside the hem; the foot level. The higher the hips are held
  // off the saddle the less of that it takes, and false where it takes none: the legs hang.
  private straddle(saddle: Saddle, hips: Quaternion): boolean {
    const hem = -DRAPE_HANGS * saddle.drop + ANKLE_OVER;
    let folded = false;
    for (const [thigh, shin, foot] of this.legs) {
      thigh.position.rotateByQuaternionToRef(hips, JOINT).addInPlace(this.hips.position);
      const side = Math.sign(thigh.position.x);
      const out = (saddle.width / 2 + KNEE_CLEAR - Math.abs(JOINT.x)) / shin.position.length();
      const splay = Math.asin(Math.max(0, Math.min(MAX_SPLAY, out)));
      const reach = shin.position.length() * Math.cos(splay);
      // How much of the shin's length the knee is over the hem, the thigh `ahead`.
      const over = (ahead: number) =>
        (JOINT.y + this.base.position.y - reach * Math.cos(ahead) - hem) / foot.position.length();
      const fold = 1 - Math.max(0, Math.min(1, over(THIGH_AHEAD)));
      if (fold <= 0) continue;
      folded = true;
      const ahead = THIGH_AHEAD * fold;
      const hang = Math.max(Math.cos(KNEE_FOLDS - ahead), Math.min(1, over(ahead)));
      Quaternion.RotationYawPitchRollToRef(0, -ahead, side * splay, TURN);
      hips.conjugateToRef((thigh.rotationQuaternion ??= new Quaternion())).multiplyInPlace(TURN);
      Quaternion.RotationYawPitchRollToRef(0, Math.acos(hang), 0, BENT);
      TURN.conjugateToRef((shin.rotationQuaternion ??= new Quaternion())).multiplyInPlace(BENT);
      BENT.conjugateToRef((foot.rotationQuaternion ??= new Quaternion()));
    }
    return folded;
  }

  // Radians of cloth kept clear round a joint `down` metres under the top of the skirt: one down at
  // the hem may show under it (less than none), one higher up is kept well inside.
  private room(down: number): number {
    const low = Math.max(0, Math.min(1, (down / (this.hem.drop * this.length) - HEM_NEAR) / (1 - HEM_NEAR)));
    return KNEE_ROOM - (KNEE_ROOM + FOOT_SHOWS) * low;
  }

  // Turns each thigh, then its shin, as little as brings the knee and the ankle inside the skirt
  // as it hangs this frame. TOP, FRAME and BACK are the skirt's, as `update` leaves them.
  private tuck(hips: Quaternion): void {
    const front = this.fore + Math.atan(Math.tan(this.ahead) * this.deep);
    const back = this.fore - Math.atan(Math.tan(this.behind) * this.deep);
    const reach = Math.atan(Math.tan(this.across) * this.wide);
    for (const [thigh, shin, foot] of this.legs) {
      thigh.position.rotateByQuaternionToRef(hips, JOINT).addInPlace(this.hips.position);
      PARENT.copyFrom(hips);
      for (const [bone, child] of [
        [thigh, shin],
        [shin, foot],
      ] as const) {
        const local = (bone.rotationQuaternion ??= new Quaternion());
        PARENT.multiplyToRef(local, TURN);
        child.position.rotateByQuaternionToRef(TURN, RUN);
        JOINT.addToRef(RUN, STEP).subtractInPlace(TOP).rotateByQuaternionToRef(BACK, STEP);
        const room = this.room(Math.max(1e-3, -STEP.y));
        const fore = Math.atan2(STEP.z, -STEP.y);
        const held = within(fore, back + room, front - room);
        const far = Math.hypot(STEP.y, STEP.z);
        const y = -far * Math.cos(held);
        const side = Math.atan2(STEP.x, Math.max(1e-3, -y));
        const kept = within(side, this.aside - reach + room, this.aside + reach - room);
        if (held !== fore || kept !== side) {
          STEP.set(Math.tan(kept) * Math.max(1e-3, -y), y, far * Math.sin(held));
          STEP.rotateByQuaternionToRef(FRAME, STEP).addInPlace(TOP).subtractInPlace(JOINT);
          const length = RUN.length();
          Quaternion.FromUnitVectorsToRef(RUN.scaleInPlace(1 / length), STEP.normalize(), BENT);
          BENT.multiplyToRef(TURN, TURN);
          PARENT.conjugateToRef(local).multiplyInPlace(TURN);
          STEP.scaleToRef(length, RUN);
        }
        JOINT.addInPlace(RUN);
        PARENT.copyFrom(TURN);
      }
    }
  }
}

// `value` held between `low` and `high`, or midway between them where they have crossed.
function within(value: number, low: number, high: number): number {
  return low > high ? (low + high) / 2 : Math.max(low, Math.min(high, value));
}

// How far a skirt's hem is carried one way (radians from straight down), and how many times its own
// reach it spreads that way.
interface Fit {
  turn: number;
  spread: number;
}

// How far a skirt's hem is carried, and how many times its own reach it spreads, to hold everything
// between the angles `low` and `high` (from straight down) when it reaches `under` below and `over`
// above: nowhere while they fit as it hangs, the least that fits them, and where nothing does,
// centred on them and spread to cover.
function fitted(low: number, high: number, under: number, over: number, most: number): Fit {
  const least = high - over;
  const greatest = low + under;
  if (least <= greatest)
    return { turn: Math.max(-most, Math.min(most, Math.max(least, Math.min(greatest, 0)))), spread: 1 };
  const turn = Math.max(-most, Math.min(most, (least + greatest) / 2));
  const reach = Math.min(1.2, (high - low) / 2);
  return { turn, spread: Math.min(MAX_SPREAD, Math.tan(reach) / Math.tan((under + over) / 2)) };
}

// A tail's hang: m/s² it falls at, how hard it is pulled back to the way it is dressed (1/s²,
// lighter down its length, so its end swings freest) and how soon it stops swinging (1/s).
const TAIL_GRAVITY = 14;
const TAIL_SPRING = 120;
const TAIL_SPRING_FADE = 0.45; // each link's pull, as a share of the link's above it
const TAIL_DRAG = 8;
const TAIL_WAKE = 0.9; // the share of the body's own speed the air round the tail has: it trails a run only a little
// The share of the ball its root sits on that the tail is kept off: the rest of the way in, the
// back of a head is hair, which the tail lies in when the head tips forward.
const BALL_SHARE = 0.5;
const TAIL_GIRTH = 0.06; // metres of hair round the tail's middle, kept off the head and the floor
const TAIL_STEP = 1 / 90; // seconds its swing is worked out a step of
const BODY_SMOOTH = 0.12; // seconds the body's speed is taken over
const MAX_PUSH = 30; // m/s² of the body's speeding up or slowing that the tail feels at the most
const SNAPPED = 1.5; // metres the body moves in a frame that can only be a respawn: it has no speed from that

// A tail of hair: a chain of bones from the head, each hung from the last. Each link's end is a
// point that falls, is pulled toward where the tail's dressing would have it (`dressed`: the way
// each link runs from the head, top to tip, in the frame of the way the head faces across the
// floor), drags, and is kept its link's length from the
// one above it, off the head (a ball the root sits on), behind it, and off the floor; the bones are then turned
// to run point to point. The points are kept from where the body stands, turned as the world is,
// so the tail swings behind a turn and a nod; of the body's own travel it feels only the speed,
// taken over a moment (a body is moved a sim tick at a time, not every frame): the air of a run or
// a fall, and the push of a start or a stop across the floor (a fall's would float it weightless).
export class Tail {
  private readonly chain: TransformNode[]; // the head and everything it hangs from, top down
  private readonly at: Vector3[]; // each link's end, from where the body stands
  private readonly speed: Vector3[];
  private readonly bound: Vector3[]; // the way each link runs as the model was bound, in its parent's frame
  private readonly lengths: number[];
  private readonly ball: Vector3; // the head's ball, from the head's pivot, and its radius
  private readonly radius: number;
  private readonly root = new Vector3(); // where its root last was, from where the body stood
  private readonly stood = new Vector3(); // where the body last stood, in the world
  private readonly going = new Vector3(); // the body's speed, m/s
  private drawn: number | null = null;

  constructor(
    private readonly head: TransformNode,
    private readonly links: readonly TransformNode[],
    private readonly ground: TransformNode, // stands on the floor under the body
    private readonly dressed: readonly Vector3[],
  ) {
    this.chain = [];
    for (let node: TransformNode | null = head; node; node = node.parent as TransformNode | null)
      this.chain.unshift(node);
    this.at = links.map(() => new Vector3());
    this.speed = links.map(() => new Vector3());
    const runs = links.map((_, i) => links[Math.min(i + 1, links.length - 1)].position);
    this.lengths = runs.map((run) => run.length());
    this.bound = runs.map((run) => run.normalizeToNew());
    const root = links[0].position;
    this.ball = new Vector3(0, root.y * 0.6, 0);
    this.radius = Vector3.Distance(this.ball, root) * BALL_SHARE;
  }

  update(): void {
    const now = performance.now() / 1000;
    const fresh = this.drawn === null;
    const dt = fresh ? 0 : Math.min(0.05, now - this.drawn!);
    this.drawn = now;
    for (const node of this.chain) node.computeWorldMatrix(true);
    const world = this.head.getWorldMatrix();
    world.decompose(SCALE, HEAD, undefined);
    const size = SCALE.y;
    // The way the head faces across the floor: the hair is dressed to hang, whichever way the head tips.
    STEP.set(0, 0, 1).rotateByQuaternionToRef(HEAD, STEP);
    Quaternion.RotationYawPitchRollToRef(Math.atan2(STEP.x, STEP.z), 0, 0, FACING);
    AHEAD.set(0, 0, 1).rotateByQuaternionToRef(FACING, AHEAD);
    // The body's speed, and how it is changing.
    const stands = this.ground.getAbsolutePosition();
    stands.subtractToRef(this.stood, STEP);
    this.stood.copyFrom(stands);
    PUSH.copyFrom(this.going);
    if (dt <= 0 || STEP.length() > SNAPPED * size) this.going.setAll(0);
    else
      this.going.addInPlace(
        STEP.scaleInPlace(1 / dt)
          .subtractInPlace(this.going)
          .scaleInPlace(1 - Math.exp(-dt / BODY_SMOOTH)),
      );
    if (dt > 0) this.going.subtractToRef(PUSH, PUSH).scaleInPlace(1 / dt);
    PUSH.y = 0;
    const push = PUSH.length();
    if (!(dt > 0)) PUSH.setAll(0);
    else if (push > MAX_PUSH * size) PUSH.scaleInPlace((MAX_PUSH * size) / push);
    this.going.scaleToRef(TAIL_WAKE - 1, WIND);
    Vector3.TransformCoordinatesToRef(this.links[0].position, world, ROOT).subtractInPlace(stands);
    Vector3.TransformCoordinatesToRef(this.ball, world, BALL).subtractInPlace(stands);
    const floor = TAIL_GIRTH * size;
    // The root is carried from where it was to where it is over the steps.
    ROOT.subtractToRef(this.root, CARRIED);
    const steps = dt > 0 ? Math.ceil(dt / TAIL_STEP) : 1;
    const h = dt / steps;
    for (let step = 1; step <= steps; step++) {
      const short = dt > 0 ? 1 - step / steps : 0; // the share of this frame's move the head has still to make
      ROOT.subtractToRef(CARRIED.scaleToRef(short, STEP), HANG);
      BALL.subtractToRef(STEP, HEADBALL);
      let above = HANG;
      let spring = TAIL_SPRING;
      for (let i = 0; i < this.at.length; i++) {
        const at = this.at[i];
        const speed = this.speed[i];
        const length = this.lengths[i] * size;
        this.dressed[i].rotateByQuaternionToRef(FACING, STEP).scaleInPlace(length).addInPlace(above);
        if (!(dt > 0)) {
          if (fresh) at.copyFrom(STEP);
        } else {
          WAS.copyFrom(at);
          STEP.subtractInPlace(at).scaleInPlace(spring * h);
          speed.addInPlace(STEP).subtractInPlace(PUSH.scaleToRef(h, STEP));
          speed.y -= TAIL_GRAVITY * size * h;
          speed
            .subtractInPlace(WIND)
            .scaleInPlace(Math.exp(-TAIL_DRAG * h))
            .addInPlace(WIND);
          at.addInPlace(speed.scaleToRef(h, STEP));
          // Off the head, off the floor, and its link's length from the point above.
          at.subtractToRef(HEADBALL, STEP);
          const out = STEP.length();
          const clear = (this.radius + TAIL_GIRTH) * size;
          if (out < clear) at.addInPlace(STEP.scaleInPlace((clear - out) / Math.max(out, 1e-6)));
          // And behind the head: a tail thrown over the top would lie there.
          const ahead = Vector3.Dot(at.subtractToRef(HEADBALL, STEP), AHEAD);
          if (ahead > 0) at.subtractInPlace(AHEAD.scaleToRef(ahead, STEP));
          at.y = Math.max(at.y, floor);
          at.subtractToRef(above, STEP).normalize().scaleInPlace(length);
          above.addToRef(STEP, at);
          at.subtractToRef(WAS, speed).scaleInPlace(1 / h);
        }
        above = at;
        spring *= TAIL_SPRING_FADE;
      }
    }
    this.root.copyFrom(ROOT);
    // Each bone turned, in its parent, from the way it was bound to the way to its point.
    let above = ROOT;
    TURN.copyFrom(HEAD);
    for (let i = 0; i < this.links.length; i++) {
      this.at[i].subtractToRef(above, STEP).normalize();
      TURN.conjugateToRef(BACK);
      STEP.rotateByQuaternionToRef(BACK, STEP);
      const turn = (this.links[i].rotationQuaternion ??= new Quaternion());
      Quaternion.FromUnitVectorsToRef(this.bound[i], STEP, turn);
      TURN.multiplyInPlace(turn);
      above = this.at[i];
    }
  }
}

const TOP = new Vector3();
const JOINT = new Vector3();
const RUN = new Vector3();
const STEP = new Vector3();
const WAS = new Vector3();
const ROOT = new Vector3();
const HANG = new Vector3();
const CARRIED = new Vector3();
const WIND = new Vector3();
const AHEAD = new Vector3();
const PUSH = new Vector3();
const HEADBALL = new Vector3();
const BALL = new Vector3();
const SCALE = new Vector3();
const TURN = new Quaternion();
const PARENT = new Quaternion();
const BENT = new Quaternion();
const FRAME = new Quaternion();
const FACING = new Quaternion();
const UPRIGHT = Quaternion.Identity();
const BACK = new Quaternion();
const HEAD = new Quaternion();
