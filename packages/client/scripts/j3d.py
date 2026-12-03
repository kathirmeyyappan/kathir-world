"""Reads what ride-clips.py needs of a Wii game's files (Super Mario Galaxy 2's): a RARC archive
(.arc, Yaz0-packed or not) into its files, a J3D model's skeleton (.bdl, .bmd: the joints of JNT1
in the tree INF1 gives them) and a J3D joint animation (.bck: ANK1, each joint's scale, turn and
place as keys with Hermite slopes). Everything is big-endian, y up, a turn about x then y then z.
"""

from __future__ import annotations

import struct
from dataclasses import dataclass

import numpy as np


def unpacked(data: bytes) -> bytes:
    """A file's bytes, out of Yaz0 if it's packed."""
    if data[:4] != b"Yaz0":
        return data
    size = struct.unpack_from(">I", data, 4)[0]
    out = bytearray()
    at = 16
    while len(out) < size:
        flags = data[at]
        at += 1
        for bit in range(8):
            if len(out) >= size:
                break
            if flags & (0x80 >> bit):
                out.append(data[at])
                at += 1
                continue
            a, b = data[at], data[at + 1]
            at += 2
            back = ((a & 0xF) << 8 | b) + 1
            count = a >> 4
            if count == 0:
                count = data[at] + 0x12
                at += 1
            else:
                count += 2
            for _ in range(count):
                out.append(out[-back])
    return bytes(out)


def archive(data: bytes) -> dict[str, bytes]:
    """A RARC archive's files by path."""
    data = unpacked(data)
    assert data[:4] == b"RARC", data[:4]
    _, base, files_at = struct.unpack_from(">III", data, 4)
    _, nodes_at, _, entries_at, _, names_at = struct.unpack_from(">IIIIII", data, base)

    def name(at: int) -> str:
        start = base + names_at + at
        return data[start : data.index(b"\0", start)].decode("ascii", "replace")

    out: dict[str, bytes] = {}

    def walk(node: int, path: str) -> None:
        _, _, _, count, first = struct.unpack_from(">4sIHHI", data, base + nodes_at + node * 16)
        for k in range(first, first + count):
            _, _, kind, at, size = struct.unpack_from(">HHIII", data, base + entries_at + k * 20)
            called = name(kind & 0xFFFFFF)
            if kind >> 24 & 2:
                if called not in (".", ".."):
                    walk(at, f"{path}{called}/")
            else:
                start = base + files_at + at
                out[path + called] = data[start : start + size]

    walk(0, "")
    return out


def sections(data: bytes) -> dict[bytes, int]:
    """Where each section of a J3D file starts, by its tag."""
    count = struct.unpack_from(">I", data, 12)[0]
    out, at = {}, 0x20
    for _ in range(count):
        out[data[at : at + 4]] = at
        at += struct.unpack_from(">I", data, at + 4)[0]
    return out


def names(data: bytes, at: int) -> list[str]:
    """A table of names."""
    count = struct.unpack_from(">H", data, at)[0]
    out = []
    for k in range(count):
        start = at + struct.unpack_from(">H", data, at + 4 + k * 4 + 2)[0]
        out.append(data[start : data.index(b"\0", start)].decode("ascii", "replace"))
    return out


@dataclass
class Joint:
    name: str
    parent: int  # index of its parent, -1 for the root
    turn: tuple[float, float, float]  # radians about x, y, z, applied in that order
    at: tuple[float, float, float]


def skeleton(data: bytes) -> list[Joint]:
    """A model's joints, parents before children."""
    part = sections(data)
    jnt = part[b"JNT1"]
    count, _, joints_at, _, names_at = struct.unpack_from(">HHIII", data, jnt + 8)
    called = names(data, jnt + names_at)
    parents = [-1] * count
    inf = part[b"INF1"]
    at = inf + struct.unpack_from(">I", data, inf + 0x14)[0]
    stack: list[int] = []
    last = -1
    while True:
        kind, index = struct.unpack_from(">HH", data, at)
        at += 4
        if kind == 0:
            break
        if kind == 1:
            stack.append(last)
        elif kind == 2:
            last = stack.pop()
        elif kind == 0x10:
            parents[index] = stack[-1] if stack else -1
            last = index
    out = []
    for k in range(count):
        v = struct.unpack_from(">HBB3f3hH3f", data, jnt + joints_at + k * 0x40)
        out.append(Joint(called[k], parents[k], tuple(a * np.pi / 32768 for a in v[6:9]), v[10:13]))
    return out


@dataclass
class Track:
    keys: np.ndarray  # rows of (frame, value, slope in, slope out)

    def at(self, frame: float) -> float:
        """Its value on a frame, held before its first key and after its last."""
        keys = self.keys
        if len(keys) == 1 or frame <= keys[0, 0]:
            return float(keys[0, 1])
        if frame >= keys[-1, 0]:
            return float(keys[-1, 1])
        k = int(np.searchsorted(keys[:, 0], frame, side="right")) - 1
        a, b = keys[k], keys[k + 1]
        span = b[0] - a[0]
        t = (frame - a[0]) / span
        return float(
            (2 * t**3 - 3 * t**2 + 1) * a[1]
            + (t**3 - 2 * t**2 + t) * span * a[3]
            + (-2 * t**3 + 3 * t**2) * b[1]
            + (t**3 - t**2) * span * b[2]
        )


@dataclass
class Animation:
    frames: int
    loops: bool
    joints: list[list[Track]]  # per joint: scale x y z, turn x y z (radians), place x y z


def animation(data: bytes) -> Animation:
    """A joint animation (.bck)."""
    ank = sections(data)[b"ANK1"]
    loop, shift, frames, count, _, _, _, joints_at, scales_at, turns_at, places_at = struct.unpack_from(
        ">BBHHHHHIIII", data, ank + 8
    )
    angle = (1 << shift) * np.pi / 32768
    tables = (
        (scales_at, ">f", 4, 1.0),
        (turns_at, ">h", 2, angle),
        (places_at, ">f", 4, 1.0),
    )

    def track(kind: int, count: int, index: int, tangents: int) -> Track:
        table, form, size, unit = tables[kind]
        width = 1 if count == 1 else 4 if tangents else 3
        raw = np.array(
            [struct.unpack_from(form, data, ank + table + (index + k) * size)[0] for k in range(count * width)], float
        ).reshape(count, width)
        if count == 1:
            return Track(np.array([[0, raw[0, 0] * unit, 0, 0]]))
        if width == 3:
            raw = np.column_stack([raw, raw[:, 2]])
        raw[:, 1:] *= unit
        return Track(raw)

    joints = []
    for j in range(count):
        v = struct.unpack_from(">27H", data, ank + joints_at + j * 54)
        tracks: list[Track | None] = [None] * 9
        for axis in range(3):
            for kind in range(3):
                n, index, tangents = v[(axis * 3 + kind) * 3 : (axis * 3 + kind) * 3 + 3]
                tracks[kind * 3 + axis] = track(kind, n, index, tangents)
        joints.append([t for t in tracks if t is not None])
    return Animation(frames, loop in (2, 3), joints)


def local(turn: tuple[float, ...], at: tuple[float, ...]) -> np.ndarray:
    """A joint in its parent, 4x4."""
    (cx, cy, cz), (sx, sy, sz) = np.cos(turn), np.sin(turn)
    rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    m = np.eye(4)
    m[:3, :3] = rz @ ry @ rx
    m[:3, 3] = at
    return m


def pose(joints: list[Joint], moving: Animation | None, frame: float) -> dict[str, np.ndarray]:
    """Each joint in the world (4x4, scale left out) as the model is bound, or on a frame of an animation."""
    world: list[np.ndarray] = []
    for k, joint in enumerate(joints):
        if moving and k < len(moving.joints):
            v = [t.at(frame) for t in moving.joints[k]]
            m = local(v[3:6], v[6:9])
        else:
            m = local(joint.turn, joint.at)
        world.append(world[joint.parent] @ m if joint.parent >= 0 else m)
    return {joint.name: world[k] for k, joint in enumerate(joints)}
