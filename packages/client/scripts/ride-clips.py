"""Builds render/avatars/yoshiRideClips.ts: how Yoshi moves under a rider and how the rider sits him,
as Super Mario Galaxy 2 has the two of them.

    pip install numpy
    python packages/client/scripts/ride-clips.py path/to/ObjectData

The source is three of the game's files (ObjectData/, which j3d.py reads): Yoshi.arc, his model and
his animations; Mario.arc, Mario's model; and MarioAnime.arc, Mario's animations, those named
Yoshi... being how he rides. Character mods carry them, the riding animations as the game has
them: Wario Galaxy 2 (GameBanana 746231) has all three, and Mario's are the same bytes in Super
Lillie Galaxy 2 (544411). Each skeleton is bound in a T-pose; a mod's model may bind its joints
elsewhere, so each joint is taken where the animations put it, turned as the model binds it.

The two play as a pair, 60 frames a second: an animation of Yoshi's and Mario's of the same name
are as long, frame for frame. The game stands Mario on a joint of Yoshi's, MarioPos, which Yoshi's
animation moves and turns; here the rider is stood on the saddle of the body that carries him
(Jointed.ts), so each of his frames is turned as MarioPos is on Yoshi's and his hips are measured
from where they are sat at rest, the first frame of his idle. Both are carried onto a jointed body
as clips.py says, Yoshi's stood on the ground and the rider's not. A stride is turned round to
start as Yoshi's right foot comes down, the rider's with it.
"""

from __future__ import annotations

import sys
from dataclasses import dataclass, replace
from pathlib import Path

import j3d
import numpy as np
from clips import BONES, CLIENT, Carrier, Frame, quaternion, turn, written

FPS = 60
# The source's joint each of the jointed body's bones takes, Yoshi's and Mario's, and for the ones
# a T-pose turns, the joints its own runs between: a hand has none past the wrist, so it runs the
# way its forearm does.
LIMBS = {
    "armL": "ArmL1",
    "forearmL": "ArmL2",
    "handL": "HandL",
    "armR": "ArmR1",
    "forearmR": "ArmR2",
    "handR": "HandR",
    "legL": "LegL1",
    "shinL": "LegL2",
    "footL": "FootL",
    "legR": "LegR1",
    "shinR": "LegR2",
    "footR": "FootR",
}
YOSHI = {"hips": "Hip", "spine": "Spine", "chest": "Spine", "head": "Head", **LIMBS}
MARIO = {"hips": "Hip", "spine": "Spine1", "chest": "Spine2", "head": "Head", **LIMBS}
ENDS = {
    "armL": ("ArmL1", "ArmL2"),
    "forearmL": ("ArmL2", "HandL"),
    "handL": ("ArmL2", "HandL"),
    "armR": ("ArmR1", "ArmR2"),
    "forearmR": ("ArmR2", "HandR"),
    "handR": ("ArmR2", "HandR"),
    "legL": ("LegL1", "LegL2"),
    "shinL": ("LegL2", "FootL"),
    "legR": ("LegR1", "LegR2"),
    "shinR": ("LegR2", "FootR"),
}
ROOTS = (
    "AllRoot",
    "All_Root",
    "Root",
    "Center",
    "JointRoot",
    "PartsControl",
    "MarioPos",
)  # joints an animation moves about
DOWN = 0.03  # metres over its lowest a foot is still on the floor


@dataclass(frozen=True)
class Clip:
    source: str  # the animation's name, Yoshi's and Mario's
    first: int  # its frames, first to last
    last: int
    every: int = 2  # every how many of them are kept
    stride: bool = False  # a walk's cycle: turned round to start as Yoshi's right foot comes down
    waist: bool = False  # played from the waist up, over hips doing something else: their lean is the spine's
    rider: bool = True  # whether the rider has it too


CLIPS = {
    # Stood under his rider, sunk on his knees and leant forward, looking about; the rider sat up
    # straight, his hands at the saddle, swaying with him. A cycle's last frame is its first again.
    "idle": Clip("YoshiWait", 0, 179, 6),
    # His walk and his run, the rider bounced in the saddle by each step.
    "walk": Clip("YoshiWalk", 0, 59, stride=True),
    "run": Clip("YoshiRun", 0, 35, stride=True),
    # Up out of his crouch to his full height; coming down, as the game holds the two, the rider
    # lifted off the saddle; and up out of a landing's crouch, the rider thumped down into it.
    "jump": Clip("YoshiJump", 6, 23),
    "fall": Clip("YoshiFall", 28, 28),
    "land": Clip("YoshiLand", 2, 25),
    # His flutter: a cycle of its kicks, the rider hung on behind.
    "float": Clip("YoshiJumpHold", 0, 14, 1),
    # Sticking his tongue out: from drawn back to thrown right over it. His rider only sits.
    "tongue": Clip("YoshiEatStart", 5, 15, 1, waist=True, rider=False),
}


def settled(joints: list[j3d.Joint], moving: j3d.Animation) -> list[j3d.Joint]:
    """A model's joints, each but the ones an animation moves about where `moving` has it."""
    return [
        joint if joint.name in ROOTS else replace(joint, at=tuple(t.at(0) for t in tracks[6:9]))
        for joint, tracks in zip(joints, moving.joints)
    ]


class Body:
    """One of the pair: its skeleton, its animations, and what carries its poses over."""

    def __init__(self, model: bytes, animations: dict[str, bytes], names: dict[str, str], onto: str) -> None:
        self.animations = animations
        self.names = names
        self.joints = settled(j3d.skeleton(model), j3d.animation(animations[CLIPS["idle"].source + ".bck"]))
        bound = j3d.pose(self.joints, None, 0)
        along = {}
        for bone, (start, end) in ENDS.items():
            way = bound[end][:3, 3] - bound[start][:3, 3]
            along[bone] = way / np.linalg.norm(way)
        self.carrier = Carrier(onto, self.named(bound), along)

    def named(self, world: dict[str, np.ndarray]) -> dict[str, np.ndarray]:
        return {bone: world[joint] for bone, joint in self.names.items()}

    def poses(self, clip: Clip) -> list[dict[str, np.ndarray]]:
        """Each of a clip's frames: every joint in the world."""
        moving = j3d.animation(self.animations[clip.source + ".bck"])
        return [j3d.pose(self.joints, moving, k) for k in range(clip.first, clip.last + 1)]


def main(folder: str) -> None:
    def files(name: str) -> dict[str, bytes]:
        return j3d.archive((Path(folder) / name).read_bytes())

    yoshi_files = files("Yoshi.arc")
    yoshi = Body(yoshi_files["Yoshi.bdl"], yoshi_files, YOSHI, "yoshi")
    mario = Body(files("Mario.arc")["Mario.bdl"], files("MarioAnime.arc"), MARIO, "mario")
    bound = j3d.pose(yoshi.joints, None, 0)
    stands = (bound["MarioPos"][:3, 3] - bound["Hip"][:3, 3]) * yoshi.carrier.scale
    print(f"his rider stands on his hips at [0, {stands[1]:.3f}, {stands[2]:.3f}] (Yoshi.ts SADDLE_ON)")

    steed: dict[str, list[Frame]] = {}
    rider: dict[str, list[Frame]] = {}
    for name, clip in CLIPS.items():
        carried = yoshi.poses(clip)
        frames = [yoshi.carrier.frame(yoshi.named(pose)) for pose in carried]
        sat: list[Frame] = []
        if clip.rider:
            for under, pose in zip(carried, mario.poses(clip)):
                stands = np.eye(4)
                stands[:3, :3] = under["MarioPos"][:3, :3]
                sat.append(mario.carrier.frame({bone: stands @ m for bone, m in mario.named(pose).items()}, False))
        if clip.stride:
            right = np.array([f[2][1] for f in frames])
            down = right < right.min() + DOWN
            start = next(k for k in range(len(frames)) if down[k] and not down[k - 1])
            frames = frames[start:] + frames[:start]
            sat = sat[start:] + sat[:start]
            left = np.array([f[2][0] for f in frames])
            left = left < left.min() + DOWN
            other = next(k for k in range(1, len(frames)) if left[k] and not left[k - 1])
            print(
                f"{name}: right foot down on frame {clip.first + start}, left {other / len(frames):.2f} of the way on"
            )
        if clip.waist:
            for _, turns, _ in frames:
                turns[1] = quaternion(turn(turns[0]) @ turn(turns[1]))
                turns[0] = (0, 0, 0, 1)
        steed[name] = frames[:: clip.every]
        if sat:
            rider[name] = sat[:: clip.every]
    rest = rider["idle"][0][0].copy()
    for frames in rider.values():
        for hips, _, _ in frames:
            hips -= rest

    lines = [
        "// Generated by packages/client/scripts/ride-clips.py from Yoshi's and Mario's files in Super Mario Galaxy 2;",
        "// don't edit. The game's own animations of Yoshi carrying Mario and of Mario riding him, each carried onto",
        "// a jointed body's skeleton (Jointed.ts), in the layout sm64Clips.ts has. A clip of the one and the clip of",
        "// the other by the same name are as long and play together. A stride starts as Yoshi's right foot comes",
        "// down. The rider's hips are from where they are sat at rest, in the frame of the body that carries him.",
    ]
    for called, clips in (("YOSHI_CARRYING_CLIPS", steed), ("YOSHI_RIDER_CLIPS", rider)):
        lines += [f"export const {called} = {{", f"  bones: [{', '.join(repr(b) for b, _ in BONES)}],"]
        for name, frames in clips.items():
            lines += written(name, frames, FPS / CLIPS[name].every)
        lines += ["} as const;", ""]
    out = CLIENT / "src/render/avatars/yoshiRideClips.ts"
    out.write_text("\n".join(lines))
    print(f"wrote {out} ({out.stat().st_size} bytes)")


if __name__ == "__main__":
    main(sys.argv[1])
