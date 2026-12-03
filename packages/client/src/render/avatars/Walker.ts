// Everything an avatar on foot does, posed onto whatever it is made of: standing, walking, aiming
// what it holds, falling, climbing a ladder (squared up to the rungs, stepping them with its legs
// and reaching up with its free hand, its weapon arm following the look, and swinging round the
// ladder on the hand holding it when its climber changes face), sat driving a kart (its hands on
// the grips, turning with the wheel), sat astride someone it rides and lying dead. An avatar is a Figure: a builder makes its
// parts under the base node and says which plays each role and the numbers its walk takes, so a
// new way of moving is written here once and a new avatar is parts and numbers. Each phase (walk,
// climb, sit, astride, lie, aim) is a protected method: an avatar that moves by a rule of its own in one of
// them (a sidestep, a slither, tentacles wrapping the rungs, running on the steering wheel) extends
// WalkerAvatar and overrides that phase, keeping the rest. The dragon is its own class (Dragon.ts).
import { Matrix, Mesh, Quaternion, StandardMaterial, TransformNode, Vector3, VertexBuffer } from '@babylonjs/core';
import {
  AVATARS,
  EYE_HEIGHT,
  GOING,
  GRAVITY,
  WORLD_STRUCTURES,
  saddleOf,
  walkSpeedOf,
  type AvatarId,
} from '@world/shared';
import type { RemotePlayer } from '../../net/Interpolation';
import type { Engine } from '../Engine';
import { Seat } from '../vehicles/Seat';
import { centreOf, createShadowBlob, Gait, placeShadow, seeThrough, type Avatar } from './common';
import { Egg } from './Egg';
import { HeldItems } from './HeldItems';
import { HitFlash } from './HitFlash';
import { Saddle } from './Saddle';
import { smooth } from './motion';

export const RUNG = 0.3; // metres between a ladder's rungs (render/Structures.ts)
const SWING_HALF_LIFE = 0.08; // seconds: the swing round a ladder is mostly over in a third of a second
export const HEAD_LIMIT = 1.2; // radians a head may turn from the way the body faces
// A head turns to the look while the look is within HEAD_GIVES_UP radians of the way the body
// faces, less and less over the last HEAD_FADE of that: running back toward the eye, it looks ahead.
const HEAD_GIVES_UP = 2.4;
const HEAD_FADE = 0.8;
const EASE_TURN = 0.12; // seconds a body takes to come round to face the way it's going
const EASE_AIM = 0.06; // and to face its look, with something in its hand to aim
// Metres that is moving: a player's own body drifts by less on every frame, as its prediction's
// correction dies away, and that isn't a step of the sim.
const MOVED = 1e-3;
const STILL = 0.1; // seconds without moving that is standing still, not waiting on the sim's next tick
const JUMPED = 3; // metres moved at once that can only be a respawn or a correction
const DEATH_LEAP = 2 / 3; // of its height: how high a body leaps as it dies, going over in the air
const ARM_TURN = Math.PI / 2; // radians the weapon arm may turn from the body there: as far as the look is held
// Climbing: radians the legs are bent at the hip, and swing from there for each rung a foot is from
// the middle of its step; and the elevation of a hand's reach up the rungs, and its swing a rung.
const CLIMB_KNEE = 0.5;
const CLIMB_STEP = 0.65;
const CLIMB_REACH = 0.93;
const CLIMB_PUMP = 0.55;
const REACHING = 0.3; // the share of its two rungs of climb a limb spends going up to its next rung
const FOOT_LAG = 0.3; // rungs of climb a foot goes up after the hand across from it
// Sat in a kart: the share of the height of its hips over its feet that a body's hips are over the
// seat (what it sits on below them); the metres it may sit back from the seat's middle to keep its
// trunk behind the steering wheel's; the radians it may lean back and forward to bring its hands to
// the grips, and seconds it takes to; and radians it leans into the sharpest turn.
const SIT_RISE = 0.12;
const SIT_SLIDE = 0.35;
const SIT_BACK = 0.5;
const SIT_FORWARD = 0.35;
const SIT_EASE = 0.15;
const SIT_ROLL = 0.12;
// A trick in a kart: the share of its height a body is thrown up out of the seat at the top of it,
// standing; and its hands up over its head there, this far out to their sides for each up.
const TRICK_LEAP = 0.25;
// Astride a saddle: radians the legs are out ahead of straight down at the least, and out to their
// sides at the least and the most; metres they clear the back under it by; and, from the middle of the saddle's
// top, where the hands rest: metres out to each side, up and ahead; and for a trunk that reaches
// out over that, where each is held from its shoulder.
const ASTRIDE_AHEAD = 0.45;
const ASTRIDE_SPLAY = [0.25, 1.1] as const;
const ASTRIDE_CLEAR = 0.06;
const POMMEL = new Vector3(0.14, 0.1, 0.3);
const HELD_OUT = new Vector3(0.5, 1, 0.7);
const HANDS_OUT = 0.35;
// The share of a saddle's height over its body's feet that a rider's feet may hang under it.
const SADDLE_DROP = 0.65;
// Standing idle: seconds a breath takes, breaths a weight shift onto one foot and back takes, and
// the first breath in every GLANCE_EVERY the head looks aside and back.
const BREATH = 3.6;
const SHIFT_BREATHS = 2.5;
const GLANCE_EVERY = 4;

export interface Leg {
  node: TransformNode; // swings at the hip
  side: 1 | -1; // with the stride, or against it
  // A lower half that swings `lag` radians of the stride behind the leg and `gain` times as far: a
  // tentacle bending as it goes, its foot flopping along after it.
  foot?: { node: TransformNode; lag: number; gain: number };
}

export interface Arm {
  node: TransformNode; // turns at the shoulder
  reach: Vector3; // unit, shoulder to hand as the model holds the arm: what pointing it turns from
}

// How a figure stands idle, on its feet and still: the numbers its breathing, its weight shift and
// its glances take. Every figure stands as STANDING unless it gives its own; a 0 is a facet it
// doesn't have.
export interface Idle {
  breath: number; // the share of its height the body rises at the top of a breath
  arms: number; // radians the arms swing out from its sides at the top of a breath
  shift: number; // radians the body (its `rock`) rocks over onto one foot, then the other
  glance: number; // radians the head looks aside on a glance, over the look: only a figure with a `head`
}
const STANDING: Idle = { breath: 0.008, arms: 0.06, shift: 0.03, glance: 0.6 };
// SpongeBob's cast: cartoon bodies, which breathe and rock bigger.
export const LIVELY: Partial<Idle> = { breath: 0.016, arms: 0.1, shift: 0.05 };

// How a dead body lies.
export interface Lie {
  onto: 'back' | 'left' | 'right'; // which way it goes over
  height: number; // metres its base then sits above the ground: how deep the body is that way
  shift?: number; // metres the base moves along the body's x, so one tipped onto its side lies where it stood
  legs?: number; // radians the legs drop toward the ground
  arms?: number; // radians the arms turn to
  head?: number; // radians the head tips back
}

// What a walker avatar is made of and how it moves. The parts hang under the base node the
// builder is given; only the weapon arm is required, the rest an avatar has or hasn't.
export interface Figure {
  color?: string; // the player's colour it is painted in, when it is
  tilt?: { node: TransformNode; follow: number }; // what tips with the look's pitch, by that share of it: a head on a neck, or a trunk the face is on
  head?: TransformNode; // a head on a neck: turns to the look on a ladder
  headless?: boolean; // nothing above the body to turn to the look, so standing still the body turns to it
  legs?: Leg[];
  armL?: Arm; // swings against the legs, and reaches up the rungs on a ladder
  // Holds the item by its handle, aimed along the look: the handle's middle is at the grip, in the
  // middle of the hand, or `hold` from it in the grip's frame (x to the right, y back along the
  // barrel, z up) where the hand is too thick for the item's body to clear it from there. With
  // `roll` the arm is turned that many radians about its own length while it aims: a hand turned
  // thumb up, or a claw whose pincers close on a handle from its sides.
  armR: Arm & { grip: TransformNode; hold?: Vector3; roll?: number };
  rock?: TransformNode; // what rocks to each side with the stride: the base unless given
  back: { node: TransformNode; at: Vector3 }; // where a tank and the gear hang
  // For a look with a saddle (sim/avatars.ts `Saddle`): the point of the body it's carried on (`at`,
  // in `node`'s frame), which it stays level over however the body leans, and the metres across its
  // back there, which a rider's legs go down either side of.
  saddle?: { node: TransformNode; at: Vector3; width: number; neck: number };
  materials: StandardMaterial[]; // the skin, flashed by a hit
  shadow: number; // metres across
  itemScale?: { weapons: number; packs: number }; // items drawn this much of their size, on a body far from a person's
  legSwing: number; // radians each leg swings each way at a full-speed walk
  airLegs: number; // radians the legs are held apart in the air
  armSwing: number; // radians the arms swing each way at a full-speed walk
  armsDown?: number; // radians the arms hang in toward the body from where the model holds them
  bob: number; // metres the body rises mid-stride
  sway?: number; // radians the body rocks to each side with the stride
  bend?: number; // radians the weapon arm stays below the look holding an item: an elbow bent, the item still along the look
  lie: Lie;
  idle?: Partial<Idle>; // how it stands idle where it isn't as STANDING
  extra?: (p: RemotePlayer, pose: Pose) => void; // the avatar's own touches, after the rest of the frame's pose
  dispose?: () => void; // anything of its own to let go of with its nodes
}

export interface Pose {
  phase: number; // the stride's, radians (Gait)
  effort: number; // how big the steps are, 0 to 1 (Gait): 0 on a ladder or in a kart
  on: 'foot' | 'ladder' | 'kart' | 'saddle'; // what it's on: its feet (in the air too), a ladder, a kart's seat, or the saddle of someone it rides
}

// Where a figure's joints are as it's built, standing, in its root's frame: what sitting it down
// is worked out from.
interface Joints {
  hips: number; // metres its hips (the legs' pivots) are over its feet, as long as its legs; 0 with no legs: it sits on its bottom
  legs: number[]; // metres each leg's pivot is to the right of its middle, in the figure's order
  shoulders: [Vector3, Vector3] | null; // with two arms, each one's pivot, left then right
  arm: number; // metres from a shoulder to its hand
  front: number; // metres its trunk reaches ahead of its hips, with two arms: what a steering wheel has to clear
}

export type Build = (engine: Engine, id: string, base: TransformNode, color: string) => Figure;

export class WalkerAvatar implements Avatar {
  protected readonly root: TransformNode; // at the feet, turned the way the body faces
  protected readonly base: TransformNode; // the body's frame: rises with the stride, lies over dead
  protected readonly figure: Figure;
  private readonly aimFrom: Vector3; // what the weapon arm turns from to aim: its reach, raised by the bend
  private readonly items: HeldItems;
  private readonly hitFlash: HitFlash;
  private readonly shadow: Mesh;
  protected readonly gait = new Gait();
  protected climbed = 0; // rungs up its ladder the feet are, along the rails
  protected rungsAhead = 0; // metres from the body to the middle of the ladder's rungs
  private held: RemotePlayer['climb'] = null; // the ladder face last seen held
  private swing = 0; // radians the body has still to turn round the ladder after a swap
  protected facing = 0; // the way the body faces, radians in the world: the root's yaw
  protected turn = 0; // radians the body came round by this frame, on foot
  protected velX = 0; // m/s across the floor, in the world, as it last moved
  protected velZ = 0;
  protected sinking = false; // whether it last moved down
  protected stood = 0; // seconds it has been drawn
  private drawn: number | null = null; // when it was last drawn, seconds
  private last: { x: number; y: number; z: number; at: number } | null = null; // where it last moved to, and when
  private dead = false;
  private ghost = false; // drawn as a ghost last frame
  protected gone = Infinity; // seconds since it was seen to die: forever for one first seen dead
  private readonly leap: number; // metres its dying leap rises
  private readonly height: number; // metres it stands
  private readonly joints: Joints;
  private readonly stands: Idle; // its idle, with its breath in metres
  protected lean = 0; // radians it leans back, sat in a kart
  private splayed = false; // its legs are out to its sides, astride a saddle
  private readonly egg: Egg; // what it's drawn in, eaten
  readonly color?: string;
  readonly saddle: Saddle | null = null;
  private readonly saddled = new Vector3(); // the middle of its saddle's top from the point that carries it, in the body's frame

  constructor(
    engine: Engine,
    readonly id: string,
    readonly kind: AvatarId,
    build: Build,
    color: string,
  ) {
    const scene = engine.scene;
    this.root = new TransformNode(`avatar-${id}`, scene);
    this.base = new TransformNode(`avatar-body-${id}`, scene);
    this.base.parent = this.root;
    this.figure = build(engine, id, this.base, color);
    const { armR, back, materials, shadow, itemScale, bend } = this.figure;
    this.color = this.figure.color;
    this.height = AVATARS[kind].hitbox.top;
    this.leap = this.height * DEATH_LEAP;
    this.aimFrom = bend ? raised(armR.reach, bend) : armR.reach;
    this.hitFlash = new HitFlash(materials);
    const hold = armR.hold ?? Vector3.Zero();
    this.items = new HeldItems(engine, `${kind}-${id}`, kind, armR.grip, hold, back.node, back.at, itemScale);
    this.shadow = createShadowBlob(engine, `avatar-shadow-${id}`, shadow);
    this.shadow.parent = this.root;
    this.shadow.position.y = 0.02;
    this.joints = jointsOf(this.root, this.figure);
    const saddle = saddleOf(kind);
    const on = this.figure.saddle;
    if (saddle && on) {
      this.saddle = new Saddle(on.width, on.neck);
      fresh(on.node, this.root);
      Vector3.TransformCoordinatesToRef(on.at, on.node.getWorldMatrix(), this.saddled);
      this.saddled.set(-this.saddled.x, saddle.up - this.saddled.y, -saddle.back - this.saddled.z);
    }
    this.egg = new Egg(engine, id);
    const idle = { ...STANDING, ...this.figure.idle };
    this.stands = { ...idle, breath: idle.breath * this.height };
  }

  update(p: RemotePlayer, step: number, seat: Seat | Saddle | null): void {
    const now = performance.now() / 1000;
    const dt = this.drawn === null ? 0 : Math.min(0.1, now - this.drawn);
    this.drawn = now;
    this.stood += dt;
    this.hitFlash.update(p.chilled);
    const feetY = p.y - EYE_HEIGHT;
    this.watch(p, feetY, now);
    if (this.splayed && !(seat instanceof Saddle)) {
      for (const leg of this.figure.legs ?? []) leg.node.rotation.z = 0;
      this.splayed = false;
    }
    const pose =
      p.climb && !p.dead
        ? this.climb(p, feetY, dt)
        : !seat || p.dead
          ? this.walk(p, feetY, step, dt)
          : seat instanceof Seat
            ? this.sit(seat, dt)
            : this.astride(seat, p);
    if (p.dead) {
      this.gone = this.dead ? this.gone + dt : this.stood > 0 ? 0 : Infinity;
      this.lie();
    }
    this.dead = p.dead;
    this.figure.extra?.(p, pose);
    this.items.update(p);
    this.saddleUp();
    this.shadow.setEnabled(pose.on === 'foot' || pose.on === 'ladder');
    placeShadow(this.shadow, p, feetY);
    // Every frame it's a ghost, since what it carries comes and goes; and once more as it stops.
    if (p.ghost || this.ghost) seeThrough(this.root, p.ghost);
    this.ghost = p.ghost;
    // Eaten, it's drawn in toward its middle, and not at all in the egg that's drawn for it.
    const size = this.egg.update(p, feetY, dt);
    this.root.scaling.setAll(size);
    this.root.position.y += ((1 - size) * this.height) / 2;
    this.root.setEnabled(size > 0);
  }

  // On the ground or in the air: the legs swing with the stride and the arms against them, the
  // body rising and rocking with it, the weapon arm pointed along the look while holding an item.
  // The body comes round to the way the sim has it face (PlayerState.facing: the way it's going,
  // kept when it stops, or its look with something to aim, which gives the aim away), the head
  // turning to the look; a headless body standing still turns to the look whole.
  protected walk(p: RemotePlayer, feetY: number, step: number, dt: number): Pose {
    const f = this.figure;
    this.held = null;
    this.swing = 0;
    hang(this.root);
    this.root.position.set(p.x, feetY, p.z);
    const armed = p.item !== null;
    const going = Math.hypot(this.velX, this.velZ) > GOING;
    const want = p.dead ? this.facing : f.headless && !armed && !going ? p.yaw : p.facing;
    this.turn = wrap(want - this.facing) * (1 - Math.exp((-3 * dt) / (armed ? EASE_AIM : EASE_TURN)));
    this.facing = wrap(this.facing + this.turn);
    this.root.rotation.set(0, this.facing, 0);
    const airborne = !p.grounded;
    this.gait.update(p.walk / walkSpeedOf(this.kind), airborne, step);
    const { phase, effort } = this.gait;
    // How far a limb is swung, as a share of its full swing: along the stride (a lower half `lag`
    // radians behind it), and in the air where the legs are held.
    const swung = (lag = 0) =>
      airborne ? (f.legSwing > 0 ? f.airLegs / f.legSwing : 0) : Math.sin(phase - lag) * effort;
    for (const leg of f.legs ?? []) {
      leg.node.rotation.x = leg.side * swung() * f.legSwing;
      if (leg.foot)
        leg.foot.node.rotation.x = leg.side * swung(leg.foot.lag) * leg.foot.gain * f.legSwing - leg.node.rotation.x;
    }
    const arms = swung() * f.armSwing;
    const armsDown = f.armsDown ?? 0;
    if (f.armL) {
      hang(f.armL.node);
      f.armL.node.rotation.x = -arms;
      f.armL.node.rotation.z = armsDown;
    }
    const idle = airborne || p.dead ? NO_IDLE : this.idle(1 - effort);
    if (f.armL) f.armL.node.rotation.z -= idle.arms;
    this.base.rotation.set(0, 0, 0);
    this.base.position.set(0, airborne ? 0 : Math.abs(Math.sin(phase)) * f.bob * effort + idle.rise, 0);
    (f.rock ?? this.base).rotation.z = airborne ? 0 : Math.sin(phase) * (f.sway ?? 0) * effort + idle.rock;
    if (f.tilt) f.tilt.node.rotation.x = p.pitch * f.tilt.follow;
    const off = wrap(p.yaw - this.facing);
    if (f.head) f.head.rotation.y = p.dead ? 0 : clamp(off, HEAD_LIMIT) * headShare(off) + idle.glance;
    if (p.item && !p.dead) this.aim(p);
    else {
      hang(f.armR.node);
      f.armR.node.rotation.x = arms;
      f.armR.node.rotation.z = -armsDown + idle.arms;
    }
    return { phase, effort, on: 'foot' };
  }

  // Where its idle has got to, `still` of the way into it (0 striding, 1 stood still): breathing on
  // a slow sine, rocking from foot to foot over a few breaths, and on one breath in GLANCE_EVERY the
  // head looking aside and back, as a jointed body's idle does over the look.
  private idle(still: number): IdlePose {
    const idle = this.stands;
    const breaths = this.stood / BREATH;
    const breath = 0.5 - 0.5 * Math.cos(2 * Math.PI * breaths);
    const glancing = Math.floor(breaths) % GLANCE_EVERY === 0;
    IDLE.rise = idle.breath * breath * still;
    IDLE.arms = idle.arms * breath * still;
    IDLE.rock = idle.shift * Math.sin((2 * Math.PI * breaths) / SHIFT_BREATHS) * still;
    IDLE.glance = glancing ? idle.glance * Math.sin(2 * Math.PI * breaths) * still : 0;
    return IDLE;
  }

  // On a ladder: the body faces the rungs, the head turning with the look; the legs step rung to
  // rung at the climb's pace with the free hand reaching up against them, and the weapon arm
  // points where the look does, turning at the shoulder since the body can't. A change of face
  // swings the whole body half a turn round the ladder about the holding hand, easing to a stop
  // on the new side.
  protected climb(p: RemotePlayer, feetY: number, dt: number): Pose {
    const f = this.figure;
    const hold = p.climb!;
    const facing = WORLD_STRUCTURES.ladderFacing(hold.piece, hold.side);
    if (this.held && this.held.piece === hold.piece && this.held.side !== hold.side) this.swing -= hold.way * Math.PI;
    this.held = { ...hold };
    hang(this.root);
    this.swing *= Math.pow(0.5, dt / SWING_HALF_LIFE);
    if (Math.abs(this.swing) < 1e-3) this.swing = 0;
    // Mid-swing the body is the way round the ladder's centre line that its turn has got to; and
    // it leans with the rails, its head toward where the ladder's top is over.
    const line = WORLD_STRUCTURES.ladderLine(hold.piece, feetY);
    const lean = WORLD_STRUCTURES.ladderLean(hold.piece);
    const dx = p.x - line.x;
    const dz = p.z - line.z;
    const cos = Math.cos(this.swing);
    const sin = Math.sin(this.swing);
    this.root.position.set(line.x + dx * cos + dz * sin, feetY, line.z - dx * sin + dz * cos);
    this.root.rotation.y = facing + this.swing;
    this.facing = facing;
    this.root.rotation.x = -hold.side * lean;
    if (f.head) f.head.rotation.y = clamp(wrap(p.yaw - facing), HEAD_LIMIT);
    if (f.tilt) f.tilt.node.rotation.x = p.pitch * f.tilt.follow;
    this.base.rotation.set(0, 0, 0);
    this.base.position.set(0, 0, 0);
    if (f.rock) f.rock.rotation.z = 0;

    this.climbed = (feetY - WORLD_STRUCTURES.ladderSpan(hold.piece).base) / Math.cos(lean) / RUNG;
    this.rungsAhead = Math.hypot(dx, dz);
    for (const leg of f.legs ?? []) {
      leg.node.rotation.x = -CLIMB_KNEE - CLIMB_STEP * holding(this.climbed + limbLead(leg.side, true));
      if (leg.foot) leg.foot.node.rotation.x = 0;
    }
    if (f.armL) point(f.armL, CLIMB_REACH + CLIMB_PUMP * holding(this.climbed + limbLead(-1, false)));
    if (p.item) this.aim(p);
    else point(f.armR, CLIMB_REACH + CLIMB_PUMP * holding(this.climbed + limbLead(1, false)));
    return { phase: this.gait.phase, effort: 0, on: 'ladder' };
  }

  // Sat in a kart: its hips on the seat (back from its middle as far as keeps its trunk behind the
  // steering wheel's), its legs out ahead and, with two arms, a hand on each grip, turning the
  // wheel, the body leaning back or forward as far as brings them there and into the turn; the head
  // faces ahead whatever the look, which with nothing in hand to aim is the camera's alone, free
  // to come round and see the driver's face. A trick throws it up out of the seat, standing with
  // its hands up, as the kart twirls under it or, in a trick with no way, stays as it is, and back down.
  protected sit(seat: Seat, dt: number): Pose {
    const f = this.figure;
    const { hips, shoulders, front } = this.joints;
    this.place(seat);
    const back = Math.min(SIT_SLIDE, Math.max(0, front - seat.hub.z));
    this.lean += (this.leanFor(seat.grips, back) - this.lean) * (1 - Math.exp((-3 * dt) / SIT_EASE));
    const rise = hips * SIT_RISE;
    this.base.rotation.set(-this.lean, 0, -seat.wheel * SIT_ROLL);
    Quaternion.RotationYawPitchRollToRef(0, -this.lean, -seat.wheel * SIT_ROLL, NODE);
    AHEAD.set(0, hips, 0).rotateByQuaternionToRef(NODE, AHEAD);
    this.base.position.set(-AHEAD.x, rise - AHEAD.y + this.thrown(seat), -back - AHEAD.z);
    if (f.rock && f.rock !== this.base) f.rock.rotation.z = 0;
    // The legs out from the hips, straight, to the pedals; or, longer than that, as far as lays
    // their ends on the floor. A two-part leg (a tentacle) lies straight along.
    const down = rise - seat.feet.y;
    const out = seat.feet.z + back;
    const ahead = Math.hypot(down, out) < hips ? Math.acos(Math.min(1, down / hips)) : Math.atan2(out, down);
    for (const leg of f.legs ?? []) {
      leg.node.rotation.x = this.lean - ahead;
      if (leg.foot) leg.foot.node.rotation.x = 0;
    }
    if (f.tilt) f.tilt.node.rotation.x = 0;
    if (f.head) f.head.rotation.y = 0;
    if (shoulders && f.armL) {
      this.handTo(f.armL, seat.grips[0]);
      this.handTo(f.armR, seat.grips[1]);
    } else {
      hang(f.armR.node);
      f.armR.node.rotation.set(0, 0, 0);
    }
    const up = seat.leap;
    if (up > 0) {
      for (const leg of f.legs ?? []) leg.node.rotation.x *= 1 - up;
      if (shoulders && f.armL) {
        this.handsUp(f.armL, -1, up);
        this.handsUp(f.armR, 1, up);
      }
    }
    return { phase: this.gait.phase, effort: 0, on: 'kart' };
  }

  // Astride the saddle of someone it rides: its hips on it (back from its middle as far as keeps
  // its trunk short of the neck ahead), upright and facing their way, a leg
  // down each side of the back under it, out as far as clears it and ahead as far as keeps its
  // foot no lower than the saddle lets one hang, and with two arms its hands rested ahead of it,
  // or held out from its shoulders where its trunk is in the way; its head turns to the look, as
  // it does on foot.
  protected astride(saddle: Saddle, p: RemotePlayer): Pose {
    const f = this.figure;
    const { hips, legs, shoulders, front } = this.joints;
    this.mount(saddle);
    const back = Math.min(SIT_SLIDE, Math.max(0, front - saddle.neck));
    this.base.position.set(0, hips * (SIT_RISE - 1), -back);
    if (f.rock && f.rock !== this.base) f.rock.rotation.z = 0;
    const down = hips * SIT_RISE + saddle.drop;
    (f.legs ?? []).forEach((leg, i) => {
      const out = (saddle.width / 2 + ASTRIDE_CLEAR - Math.abs(legs[i])) / Math.max(hips, 1e-3);
      const splay = Math.min(ASTRIDE_SPLAY[1], Math.max(ASTRIDE_SPLAY[0], Math.asin(Math.min(1, Math.max(0, out)))));
      const ahead = Math.acos(Math.min(1, Math.max(0, down) / Math.max(hips * Math.cos(splay), 1e-3)));
      leg.node.rotation.x = -Math.max(ASTRIDE_AHEAD, ahead);
      leg.node.rotation.z = Math.sign(legs[i]) * splay;
      if (leg.foot) leg.foot.node.rotation.x = 0;
    });
    this.splayed = true;
    if (f.tilt) f.tilt.node.rotation.x = p.pitch * f.tilt.follow;
    const off = wrap(p.yaw - this.facing);
    if (f.head) f.head.rotation.y = clamp(off, HEAD_LIMIT) * headShare(off);
    if (shoulders && f.armL) {
      const held = front - back > POMMEL.z;
      [f.armL, f.armR].forEach((arm, i) => {
        const side = i ? 1 : -1;
        if (held)
          AHEAD.copyFrom(HELD_OUT).multiplyByFloats(side, 1, 1).addInPlace(shoulders[i]).addInPlace(this.base.position);
        else AHEAD.copyFrom(POMMEL).multiplyByFloats(side, 1, 1);
        this.handTo(arm, AHEAD);
      });
    } else {
      hang(f.armR.node);
      f.armR.node.rotation.set(0, 0, 0);
    }
    return { phase: this.gait.phase, effort: 0, on: 'saddle' };
  }

  // Puts the body at `saddle`, upright and facing the way the body under it does.
  protected mount(saddle: Saddle): void {
    this.held = null;
    this.swing = 0;
    this.turn = 0;
    this.facing = saddle.yaw;
    hang(this.root);
    this.root.position.copyFrom(saddle.at);
    this.root.rotation.set(0, saddle.yaw, 0);
    this.base.rotation.set(0, 0, 0);
    this.base.position.set(0, 0, 0);
  }

  // Its own saddle, where its body has it this frame.
  private saddleUp(): void {
    const on = this.figure.saddle;
    if (!this.saddle || !on) return;
    fresh(on.node, this.root);
    const { x, y, z } = this.saddled;
    const sin = Math.sin(this.facing);
    const cos = Math.cos(this.facing);
    Vector3.TransformCoordinatesToRef(on.at, on.node.getWorldMatrix(), this.saddle.at);
    this.saddle.at.addInPlaceFromFloats(x * cos + z * sin, y, z * cos - x * sin);
    this.saddle.yaw = this.facing;
    this.saddle.drop = SADDLE_DROP * (this.saddle.at.y - this.root.position.y);
  }

  // Metres a trick throws the body up out of `seat`, as far through it as the trick is.
  protected thrown(seat: Seat): number {
    return this.height * TRICK_LEAP * seat.leap;
  }

  // Turns `arm`, on the body's `side`, `weight` of the way from where it is to up over the head.
  private handsUp(arm: Arm, side: 1 | -1, weight: number): void {
    const turn = (arm.node.rotationQuaternion ??= new Quaternion());
    Quaternion.FromUnitVectorsToRef(arm.reach, AHEAD.set(side * HANDS_OUT, 1, 0).normalize(), NODE);
    Quaternion.SlerpToRef(turn, NODE, weight, turn);
  }

  // Puts the body on `seat`, turned and tipped with its kart and facing its way.
  protected place(seat: Seat): void {
    this.held = null;
    this.swing = 0;
    this.turn = 0;
    this.facing = seat.yaw;
    this.root.position.copyFrom(seat.at);
    (this.root.rotationQuaternion ??= new Quaternion()).copyFrom(seat.turn);
  }

  // Radians a seated body leans back (forward, negative) to bring its hands to `grips` (in the
  // seat's frame) as near as it can, sat `back` from the seat's middle: its shoulders, turned with
  // it about its hips, on the whole as far from them as its arms are long. They're further off the
  // further back it leans, so the lean is found by halving.
  private leanFor(grips: Seat['grips'], back: number): number {
    const { hips, shoulders, arm } = this.joints;
    if (!shoulders) return 0;
    const rise = hips * SIT_RISE;
    const apart = (lean: number) => {
      const cos = Math.cos(lean);
      const sin = Math.sin(lean);
      let sum = 0;
      for (let i = 0; i < 2; i++) {
        const s = shoulders[i];
        const up = s.y - hips;
        const g = grips[i];
        sum += Math.hypot(g.x - s.x, g.y - (up * cos + s.z * sin + rise), g.z - (s.z * cos - up * sin - back));
      }
      return sum / 2;
    };
    let low = -SIT_FORWARD;
    let high = SIT_BACK;
    if (apart(low) >= arm) return low;
    if (apart(high) <= arm) return high;
    for (let i = 0; i < 12; i++) {
      const middle = (low + high) / 2;
      if (apart(middle) < arm) low = middle;
      else high = middle;
    }
    return (low + high) / 2;
  }

  // Turns `arm` at its shoulder to point its hand at `to`, a point in the seat's frame (the
  // root's), as the body is posed this frame. It's worked out in the frame the arm turns in, its
  // parent's, where the shoulder is the arm's pivot whatever its turn.
  private handTo(arm: Arm, to: Vector3): void {
    const parent = arm.node.parent as TransformNode;
    fresh(parent, this.root);
    parent.getWorldMatrix().invertToRef(AXES);
    Vector3.TransformCoordinatesToRef(to, this.root.getWorldMatrix(), RIGHT);
    Vector3.TransformCoordinatesToRef(RIGHT, AXES, RIGHT);
    arm.node.getPivotPointToRef(TOP);
    RIGHT.subtractInPlace(arm.node.position).subtractInPlace(TOP);
    Quaternion.FromUnitVectorsToRef(arm.reach, RIGHT.normalize(), (arm.node.rotationQuaternion ??= new Quaternion()));
  }

  // Dead: the base over onto its back or side, the limbs dropped. Dying, it gets there in a leap:
  // up `leap` and down again as gravity has it, going over and letting its limbs go on the way, so
  // it lands lying. The stride's pose, which `walk` has just struck, is what it goes over from.
  protected lie(): void {
    const f = this.figure;
    const { onto, height, shift = 0, legs = 0, arms = 0, head = 0 } = f.lie;
    const through = Math.min(1, this.gone / (2 * Math.sqrt((2 * this.leap) / GRAVITY)));
    const over = smooth(through);
    const up = 4 * this.leap * through * (1 - through);
    if (f.tilt) f.tilt.node.rotation.x *= 1 - over;
    if (f.head) f.head.rotation.set(head * over, 0, 0);
    if (f.rock) f.rock.rotation.z *= 1 - over;
    for (const leg of f.legs ?? []) {
      leg.node.rotation.x += (legs - leg.node.rotation.x) * over;
      if (leg.foot) leg.foot.node.rotation.x *= 1 - over;
    }
    for (const arm of [f.armL, f.armR]) {
      if (!arm) continue;
      hang(arm.node);
      arm.node.rotation.x += (arms - arm.node.rotation.x) * over;
    }
    const quarter = (Math.PI / 2) * over;
    this.base.rotation.set(
      onto === 'back' ? -quarter : 0,
      0,
      onto === 'left' ? quarter : onto === 'right' ? -quarter : 0,
    );
    this.base.position.set(shift * over, height * over + up, 0);
  }

  // Points the weapon arm along the look, however the body stands (turned no further than
  // ARM_TURN from its front: mid-swing round a ladder the body hasn't come round to the look yet),
  // and turns the grip at its hand so the item's barrel (its -y) runs that way with its top (its
  // +z) up, whatever the model's hand is doing. The arm turns in its parent's frame, which may be
  // tipped with the look or rolling with the stride, so the look is taken into that frame first.
  // Nothing is allocated: this runs for every armed body every frame.
  protected aim(p: RemotePlayer): void {
    const { node, grip, roll } = this.figure.armR;
    const turn = clamp(wrap(p.yaw - this.root.rotation.y), ARM_TURN);
    AHEAD.set(Math.sin(turn) * Math.cos(p.pitch), -Math.sin(p.pitch), Math.cos(turn) * Math.cos(p.pitch));
    UP.set(0, 1, 0);
    turnsBetween(node.parent as TransformNode, this.root, CHAIN).conjugateToRef(UNDO);
    AHEAD.applyRotationQuaternionInPlace(UNDO);
    UP.applyRotationQuaternionInPlace(UNDO);
    const swung = (node.rotationQuaternion ??= new Quaternion());
    Quaternion.FromUnitVectorsToRef(this.aimFrom, AHEAD, swung);
    if (roll) swung.multiplyInPlace(Quaternion.RotationAxisToRef(this.aimFrom, roll, NODE));
    // The grip's frame: x to the right, -y along the barrel, +z up its top; less the arm's own turn
    // (a quaternion product applies its right factor first).
    Vector3.CrossToRef(UP, AHEAD, RIGHT);
    RIGHT.normalize();
    Vector3.CrossToRef(AHEAD, RIGHT, TOP);
    Quaternion.FromRotationMatrixToRef(Matrix.FromXYZAxesToRef(RIGHT, AHEAD.negateToRef(DOWN_BARREL), TOP, AXES), HAND);
    swung.conjugateToRef(UNDO);
    UNDO.multiplyToRef(HAND, (grip.rotationQuaternion ??= new Quaternion()));
  }

  // How the body has moved since it last did: its speed across the floor, and whether it went up
  // or down. A body isn't moved every frame (a player's own is moved a sim tick at a time, on
  // whichever frames the ticks fall, and between them only drifts a hair as its correction dies
  // away), so its speed across is taken over the time since it last moved by MOVED, which gives its
  // heading true and its size roughly, and nothing here is read from how fast it rises or falls,
  // only which. It's standing still only after STILL without moving.
  private watch(p: RemotePlayer, feetY: number, now: number): void {
    const last = this.last;
    if (!last) {
      this.last = { x: p.x, y: feetY, z: p.z, at: now };
      this.facing = p.facing;
      return;
    }
    const dx = p.x - last.x;
    const dy = feetY - last.y;
    const dz = p.z - last.z;
    const since = now - last.at;
    if (Math.hypot(dx, dy, dz) < MOVED && since < STILL) return;
    last.x = p.x;
    last.y = feetY;
    last.z = p.z;
    last.at = now;
    if (since <= 0 || Math.hypot(dx, dy, dz) > JUMPED) return;
    this.velX = dx / since;
    this.velZ = dz / since;
    if (Math.abs(dy) > MOVED) this.sinking = dy < 0;
  }

  flash(): void {
    this.hitFlash.trigger();
  }

  fire(): void {
    this.items.fire();
  }

  scaleWeapons(factor: number): void {
    this.items.scaleWeapons(factor);
  }

  hide(): void {
    this.root.setEnabled(false);
    this.egg.hide();
  }

  dispose(): void {
    this.egg.dispose();
    this.root.dispose(false, true);
    this.figure.dispose?.();
  }

  corpse(): Vector3 | null {
    return this.dead && this.root.isEnabled() ? centreOf(this.base) : null;
  }
}

// The share of its turn toward the look a head takes, with the look `off` radians from the way the
// body faces.
export function headShare(off: number): number {
  return smooth((HEAD_GIVES_UP - Math.abs(off)) / HEAD_FADE);
}

// Where an idle has the body this frame: metres risen, radians the arms are out and the body
// rocked, and radians the head is turned aside.
interface IdlePose {
  rise: number;
  arms: number;
  rock: number;
  glance: number;
}
const NO_IDLE: IdlePose = { rise: 0, arms: 0, rock: 0, glance: 0 };
const IDLE: IdlePose = { ...NO_IDLE }; // scratch: what `idle` returns, good until the next call

// Scratch for the frame's arithmetic, shared by every walker: none of it survives a call.
const AHEAD = new Vector3();
const UP = new Vector3();
const RIGHT = new Vector3();
const TOP = new Vector3();
const DOWN_BARREL = new Vector3();
const CHAIN = new Quaternion();
const NODE = new Quaternion();
const UNDO = new Quaternion();
const HAND = new Quaternion();
const AXES = new Matrix();

// Points an arm straight out of the body's front at `elevation` radians above level.
// Where `figure`'s joints are, standing as it's built at `root`, which nothing has moved yet.
function jointsOf(root: TransformNode, figure: Figure): Joints {
  const at = (node: TransformNode) => {
    fresh(node, root);
    return node.getAbsolutePivotPoint().clone();
  };
  const pivots = (figure.legs ?? []).map((leg) => at(leg.node));
  const hips = pivots.length ? pivots.reduce((sum, leg) => sum + leg.y, 0) / pivots.length : 0;
  const legs = pivots.map((leg) => leg.x);
  const { armL, armR } = figure;
  if (!armL) return { hips, legs, shoulders: null, arm: 0, front: 0 };
  const shoulders: Joints['shoulders'] = [at(armL.node), at(armR.node)];
  // The trunk's front: the furthest ahead of the vertices of everything but the limbs, between the
  // hips' height and the shoulders'.
  const limbs = [armL.node, armR.node, ...(figure.legs ?? []).map((leg) => leg.node)];
  let front = 0;
  for (const mesh of root.getChildMeshes()) {
    const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
    if (!positions || limbs.some((limb) => mesh === limb || mesh.isDescendantOf(limb))) continue;
    fresh(mesh, root);
    for (let i = 0; i < positions.length; i += 3) {
      Vector3.TransformCoordinatesFromFloatsToRef(
        positions[i],
        positions[i + 1],
        positions[i + 2],
        mesh.getWorldMatrix(),
        TOP,
      );
      if (TOP.y > hips && TOP.y < shoulders[1].y) front = Math.max(front, TOP.z);
    }
  }
  return { hips, legs, shoulders, arm: Vector3.Distance(shoulders[1], at(armR.grip)), front };
}

// Works out the world matrices from `root` down to `node`, each from its parent's as it's posed
// now: the renderer hasn't yet this frame.
export function fresh(node: TransformNode, root: TransformNode): void {
  const chain: TransformNode[] = [];
  for (let n: TransformNode | null = node; n; n = n === root ? null : (n.parent as TransformNode | null)) chain.push(n);
  for (let i = chain.length - 1; i >= 0; i--) chain[i].computeWorldMatrix(true);
}

// A climber's limbs go up a ladder in turn, two rungs each, a hand and then the foot across from
// it: how many rungs of climb ahead of the left hand a limb is.
export function limbLead(side: 1 | -1, foot: boolean): number {
  return foot ? (side < 0 ? 1 : 0) - FOOT_LAG : side < 0 ? 0 : 1;
}

// How far above the middle of its reach a limb holding a ladder is, in rungs, with the body
// `climbed` rungs up it: on its rung, so sinking as the body climbs past it, then up to the rung
// two above. Going down runs it backward, and a body stopped on the ladder holds still.
export function holding(climbed: number): number {
  const through = (((climbed / 2) % 1) + 1) % 1;
  const held = 1 - REACHING;
  return through < held ? held - 2 * through : held * (2 * smooth((through - held) / REACHING) - 1);
}

// Metres above a climber's feet a limb holds the ladder at, its reach centred as near `about`
// metres up as leaves it on the ladder's own rungs: a hand or a foot put there is on one, but for
// while it goes up to its next.
export function rungHeld(climbed: number, lead: number, about: number): number {
  const held = 1 - REACHING;
  const middle = Math.round(about / RUNG - lead + held) + lead - held;
  return (middle + holding(climbed + lead)) * RUNG;
}

export function point(arm: Arm, elevation: number): void {
  const turn = (arm.node.rotationQuaternion ??= new Quaternion());
  AHEAD.set(0, Math.sin(elevation), Math.cos(elevation));
  Quaternion.FromUnitVectorsToRef(arm.reach, AHEAD, turn);
}

// The turn that takes `node`'s frame into `root`'s, into `result`: every rotation on the way up
// the tree, the node's own first and each parent's after it, as the nodes are turned this frame
// (none of them scales). Cheaper than the world matrices, which the renderer hasn't built yet
// when a pose is set.
function turnsBetween(node: TransformNode, root: TransformNode, result: Quaternion): Quaternion {
  result.set(0, 0, 0, 1);
  for (let n: TransformNode | null = node; n && n !== root; n = n.parent as TransformNode | null) {
    if (n.rotationQuaternion) NODE.copyFrom(n.rotationQuaternion);
    else Quaternion.FromEulerAnglesToRef(n.rotation.x, n.rotation.y, n.rotation.z, NODE);
    NODE.multiplyToRef(result, result);
  }
  return result;
}

// Back to turning by the Euler angles in `rotation`, which a quaternion overrides.
export function hang(node: TransformNode): void {
  node.rotationQuaternion = null;
}

// `reach` turned up by `bend` radians in its own vertical plane.
function raised(reach: Vector3, bend: number): Vector3 {
  const elevation = Math.asin(reach.y) + bend;
  const azimuth = Math.atan2(reach.x, reach.z);
  return new Vector3(
    Math.cos(elevation) * Math.sin(azimuth),
    Math.sin(elevation),
    Math.cos(elevation) * Math.cos(azimuth),
  );
}

function clamp(a: number, limit: number): number {
  return Math.max(-limit, Math.min(limit, a));
}

function wrap(angle: number): number {
  return ((angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
}
