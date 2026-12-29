"""What's solid, anywhere in the world: the floor's parts and every structure, the same lists the
server collides with (``packages/shared/src/sim/botMap/solids.ts``), for a bot that needs to see
past walls or know where there's ground to stand on.

``clear`` mirrors the sim's line of sight (``Structures.clear``; doors only ``behind`` a room's) and ``ground_at`` its ground
(``Structures.groundAt``); the map carries the sim's own answers to a few of each, which the tests
hold these to.
"""

from __future__ import annotations

import copy
import math
from collections.abc import Callable, Iterator, Mapping
from dataclasses import dataclass
from typing import Any

from ..protocol import Vec3
from . import once, read

CELL = 8.0  # metres per side of the grid that pieces and the floor's parts are looked up in
RAY_STEP = 0.05  # metres between samples where a sight line crosses a sloped top (collision.ts)
OUTSIDE_HEIGHT = -10.0  # metres the ground past every floor's edge stands above the world's own floor (ground.ts)


@dataclass(frozen=True, slots=True)
class Piece:
    """One structure placed in the world: a w x d footprint turned by yaw, from ``base`` up to
    ``top(lx, lz)`` above it at each local point, and where it's ``rock``, a terrain, from its
    underside there."""

    x: float
    z: float
    cos: float
    sin: float
    hw: float
    hd: float
    base: float
    height: float
    top: Callable[[float, float], float]
    rock: Rock | None = None

    def local(self, x: float, z: float) -> tuple[float, float]:
        dx = x - self.x
        dz = z - self.z
        return dx * self.cos - dz * self.sin, dx * self.sin + dz * self.cos

    def hit(self, o: Vec3, d: tuple[float, float, float], max_t: float) -> bool:
        """Whether the ray from ``o`` along unit ``d`` enters the piece within ``max_t`` (the sim's
        ``Structures.raycast``)."""
        ox, oz = self.local(o.x, o.z)
        dx = d[0] * self.cos - d[2] * self.sin
        dz = d[0] * self.sin + d[2] * self.cos
        t0, t1 = 0.0, max_t
        spans = (
            (ox, dx, -self.hw, self.hw),
            (oz, dz, -self.hd, self.hd),
            (o.y, d[1], self.base, self.base + self.height),
        )
        for v, dv, lo, hi in spans:
            if abs(dv) < 1e-12:
                if v < lo or v > hi:
                    return False
                continue
            a = (lo - v) / dv
            b = (hi - v) / dv
            t0 = max(t0, min(a, b))
            t1 = min(t1, max(a, b))
        if self.rock:
            return self.rock.entered((ox, o.y - self.base, oz), (dx, d[1], dz), t0, t1)
        t = t0
        while t <= t1:
            lx = max(-self.hw, min(self.hw, ox + dx * t))
            lz = max(-self.hd, min(self.hd, oz + dz * t))
            if o.y + d[1] * t <= self.base + self.top(lx, lz) + 1e-9:
                return True
            t += RAY_STEP
        return False


@dataclass(frozen=True, slots=True)
class Rock:
    """A terrain: its top at samples over a w x d footprint and, for a cave's roof, its underside
    at the same ones (0 all over without), with none of it wherever that's no lower than its top."""

    w: float
    d: float
    heights: list[list[float]]
    undersides: list[list[float]] | None

    def top(self, lx: float, lz: float) -> float:
        return _height_at(self.heights, self.w, self.d, lx, lz)

    def under(self, lx: float, lz: float) -> float:
        return _height_at(self.undersides, self.w, self.d, lx, lz) if self.undersides else 0.0

    def entered(self, o: tuple[float, float, float], d: tuple[float, float, float], start: float, end: float) -> bool:
        """Whether a ray in its frame is in it anywhere from ``start`` to ``end`` along it
        (``entersTerrain`` in structures.ts): both surfaces are flat between the samples' lines and
        the diagonals across their cells, so it's worked out a stretch between those at a time."""
        if start > end:
            return False
        cols, rows = len(self.heights[0]) - 1, len(self.heights) - 1
        gx, vx = (o[0] / self.w + 0.5) * cols, d[0] / self.w * cols
        gz, vz = (o[2] / self.d + 0.5) * rows, d[2] / self.d * rows
        stops = sorted({*_crossings(gx, vx, start, end), *_crossings(gz, vz, start, end)})
        stops = sorted({*stops, *_crossings(gx + gz, vx + vz, start, end), end})

        def gaps(t: float) -> tuple[float, float]:
            """Metres the ray is under the top at ``t``, and over the underside."""
            lx, y, lz = o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t
            return self.top(lx, lz) - y, y - self.under(lx, lz)

        a = gaps(start)
        for t in stops:
            b = gaps(t)
            lo, hi = 0.0, 1.0
            for near, far in zip(a, b, strict=True):
                if near < 0 and far < 0:
                    hi = -1.0
                elif near < 0:
                    lo = max(lo, near / (near - far))
                elif far < 0:
                    hi = min(hi, near / (near - far))
            if lo <= hi:
                return True
            a = b
        return False


def _crossings(v: float, rate: float, start: float, end: float) -> Iterator[float]:
    """Where from ``start`` to ``end`` a value that is ``v`` at 0 and changes by ``rate`` is a whole
    number."""
    if abs(rate) < 1e-12:
        return
    a, b = sorted((v + rate * start, v + rate * end))
    for k in range(math.ceil(a), math.floor(b) + 1):
        yield (k - v) / rate


class Solids:
    def __init__(self, solids: Mapping[str, Any]):
        self.pieces = tuple(piece_of(s) for s in solids["structures"])
        self.sight_checks = tuple(tuple(float(v) for v in check) for check in solids["sightChecks"])
        self.ground_checks = tuple(tuple(float(v) for v in check) for check in solids["groundChecks"])
        self._cells: dict[tuple[int, int], list[int]] = {}
        for i, p in enumerate(self.pieces):
            r = math.hypot(p.hw, p.hd)
            for key in cells_over(p.x - r, p.z - r, p.x + r, p.z + r):
                self._cells.setdefault(key, []).append(i)
        # Each part of the floor as whether a spot is on it and the height its floor stands at, by
        # the cells its box covers.
        self._floor: dict[tuple[int, int], list[tuple[Callable[[float, float], bool], float]]] = {}
        for part in solids["floor"]:
            box, inside = _part(part)
            for key in cells_over(*box):
                self._floor.setdefault(key, []).append((inside, float(part.get("y", 0.0))))
        self._hollows = tuple(
            (tuple((float(x), float(z)) for x, z in hollow["corners"]), float(hollow["floor"]))
            for hollow in solids["hollows"]
        )
        self._doors: tuple[tuple[str, Piece], ...] = ()
        self._open: Mapping[str, bool] = {}

    def behind(self, doors: tuple[tuple[str, Piece], ...], is_open: Mapping[str, bool]) -> Solids:
        """These solids in a room with ``doors`` (``Ground.doors``), seen as ``is_open``
        (``WorldState.doors``) has them at each look."""
        room = copy.copy(self)
        room._doors, room._open = doors, is_open
        return room

    def clear(self, a: Vec3, b: Vec3) -> bool:
        """Whether nothing stands between ``a`` and ``b``: a shot from one reaches the other."""
        length = math.dist((a.x, a.y, a.z), (b.x, b.y, b.z))
        if length < 1e-9:
            return True
        d = ((b.x - a.x) / length, (b.y - a.y) / length, (b.z - a.z) / length)
        if any(not self._open.get(door, True) and slab.hit(a, d, length) for door, slab in self._doors):
            return False
        return all(not self.pieces[i].hit(a, d, length) for i in self._along(a, b))

    def on_floor(self, x: float, z: float) -> bool:
        """Whether (x, z) is over a floor: inside an edge, and not dug away (``Ground.inside``)."""
        return self._hollow_at(x, z) is None and any(inside(x, z) for inside, _ in self._floor.get(_cell(x, z), ()))

    def floor_at(self, x: float, z: float) -> float:
        """The height of the ground at (x, z): the floor's inside an edge, the bottom of a hollow
        where it's dug away, and past them all the ground's, down at OUTSIDE_HEIGHT
        (``Ground.height``)."""
        dug = self._hollow_at(x, z)
        if dug is not None:
            return dug
        return max((top for inside, top in self._floor.get(_cell(x, z), ()) if inside(x, z)), default=OUTSIDE_HEIGHT)

    def _hollow_at(self, x: float, z: float) -> float | None:
        """The bottom of the hollow (x, z) is in, or None (``Ground.hollowAt``)."""
        for corners, floor in self._hollows:
            sides = zip(corners, corners[1:] + corners[:1], strict=True)
            if all((x - ax) * (bz - az) <= (z - az) * (bx - ax) for (ax, az), (bx, bz) in sides):
                return floor
        return None

    def ground_at(self, x: float, z: float, reach: float) -> float:
        """The height of the highest surface under (x, z) that is no higher than ``reach``, as far
        up as feet there step: a structure's top, the floor, or past every floor's edge the ground
        down at OUTSIDE_HEIGHT."""
        best = self.floor_at(x, z)
        for i in self._cells.get(_cell(x, z), ()):
            p = self.pieces[i]
            lx, lz = p.local(x, z)
            if abs(lx) > p.hw or abs(lz) > p.hd:
                continue
            top = p.base + p.top(lx, lz)
            if best < top <= reach and (p.rock is None or p.rock.top(lx, lz) > p.rock.under(lx, lz)):
                best = top
        return best

    def _along(self, a: Vec3, b: Vec3) -> Iterator[int]:
        """Each piece whose grid cells the segment's ground track crosses, once."""
        seen: set[int] = set()
        for key in _cells_on_segment(a.x, a.z, b.x, b.z):
            for i in self._cells.get(key, ()):
                if i not in seen:
                    seen.add(i)
                    yield i


@once
def load_solids() -> Solids:
    return Solids(read("solids"))


def piece_of(s: Mapping[str, Any]) -> Piece:
    """A structure from a map, with its kind's top (surfaceOf in packages/shared/src/sim/structures.ts)."""
    yaw = float(s.get("yaw", 0))
    w, d = float(s["w"]), float(s["d"])
    top: Callable[[float, float], float]
    rock: Rock | None = None
    if s["kind"] in ("box", "ladder"):
        h = float(s["h"])
        height = h

        def top(_lx: float, _lz: float) -> float:
            return h
    elif s["kind"] == "ramp":
        h = float(s["h"])
        height = h

        def top(_lx: float, lz: float) -> float:
            return h * (lz / d + 0.5)
    elif s["kind"] == "terrain":
        heights, undersides = (
            [[float(v) for v in row] for row in rows] if rows else None for rows in (s["heights"], s.get("undersides"))
        )
        assert heights is not None
        height = max(0.0, *(v for row in heights for v in row))
        rock = Rock(w, d, heights, undersides)
        top = rock.top
    else:
        raise ValueError(f"unknown structure kind {s['kind']!r}; rebuild the maps and teach solids.py about it")
    return Piece(
        x=float(s["x"]),
        z=float(s["z"]),
        cos=math.cos(yaw),
        sin=math.sin(yaw),
        hw=w / 2,
        hd=d / 2,
        base=float(s.get("y", 0)),
        height=height,
        top=top,
        rock=rock,
    )


def _height_at(heights: list[list[float]], w: float, d: float, lx: float, lz: float) -> float:
    """A terrain's surface: two flat triangles to a cell of its samples (heightAt in structures.ts)."""
    rows, cols = len(heights), len(heights[0])
    fx = max(0.0, min(cols - 1.0, (lx / w + 0.5) * (cols - 1)))
    fz = max(0.0, min(rows - 1.0, (lz / d + 0.5) * (rows - 1)))
    i = min(cols - 2, math.floor(fx))
    j = min(rows - 2, math.floor(fz))
    tx, tz = fx - i, fz - j
    near, far = heights[j], heights[j + 1]
    if tx + tz <= 1:
        return near[i] + (near[i + 1] - near[i]) * tx + (far[i] - near[i]) * tz
    return far[i + 1] + (far[i] - far[i + 1]) * (1 - tx) + (near[i + 1] - far[i + 1]) * (1 - tz)


Box = tuple[float, float, float, float]  # the least x and z, then the most


def _part(p: Mapping[str, Any]) -> tuple[Box, Callable[[float, float], bool]]:
    """A part of the floor (WorldPart in packages/shared/src/sim/ground.ts) as a box round it and
    whether a spot is on it (its ``partDistance`` under 0)."""
    kind = p["kind"]
    if kind == "bridge":
        ax, az, bx, bz, half = float(p["ax"]), float(p["az"]), float(p["bx"]), float(p["bz"]), float(p["halfWidth"])
        length = math.hypot(bx - ax, bz - az)
        ux, uz = (bx - ax) / length, (bz - az) / length
        square = bool(p.get("square", False))

        def on_bridge(x: float, z: float) -> bool:
            along = (x - ax) * ux + (z - az) * uz
            across = (z - az) * ux - (x - ax) * uz
            if square:
                return 0 < along < length and abs(across) < half
            # Its ends are round: within its half width of the nearest point of its middle.
            near = max(0.0, min(length, along))
            return math.hypot(x - ax - ux * near, z - az - uz * near) < half

        box = (min(ax, bx) - half, min(az, bz) - half, max(ax, bx) + half, max(az, bz) + half)
        return box, on_bridge
    x0, z0, r = float(p["x"]), float(p["z"]), float(p["r"])
    if kind == "disc":
        return (x0 - r, z0 - r, x0 + r, z0 + r), lambda x, z: math.hypot(x - x0, z - z0) < r
    if kind == "hexagon":
        # Inside the line of each of its six sides, the middle of the first a twelfth of a turn
        # round from its first corner.
        apothem = r * math.cos(math.pi / 6)
        ways = [float(p["turn"]) + (k + 0.5) * math.pi / 3 for k in range(6)]
        sides = [(math.cos(a), math.sin(a)) for a in ways]

        def on_hexagon(x: float, z: float) -> bool:
            return all((x - x0) * ux + (z - z0) * uz < apothem for ux, uz in sides)

        return (x0 - r, z0 - r, x0 + r, z0 + r), on_hexagon
    # A pie slice, or a corridor round a bend: between two bearings from (x0, z0), a slice from
    # there out to r and a bend within its half width of r.
    start, span = float(p["from"]), float(p["to"]) - float(p["from"])
    if kind == "sector":
        inner, outer = 0.0, r
    elif kind == "bend":
        inner, outer = r - float(p["halfWidth"]), r + float(p["halfWidth"])
    else:
        raise ValueError(f"unknown part of the floor {kind!r}; rebuild the maps and teach solids.py about it")

    def on_arc(x: float, z: float) -> bool:
        turn = (math.atan2(z - z0, x - x0) - start) % (2 * math.pi)
        return 0 < turn < span and inner < math.hypot(x - x0, z - z0) < outer

    return (x0 - outer, z0 - outer, x0 + outer, z0 + outer), on_arc


def _cell(x: float, z: float) -> tuple[int, int]:
    return math.floor(x / CELL), math.floor(z / CELL)


def cells_over(min_x: float, min_z: float, max_x: float, max_z: float) -> Iterator[tuple[int, int]]:
    """The grid cells a box covers."""
    for cx in range(math.floor(min_x / CELL), math.floor(max_x / CELL) + 1):
        for cz in range(math.floor(min_z / CELL), math.floor(max_z / CELL) + 1):
            yield cx, cz


def _cells_on_segment(ax: float, az: float, bx: float, bz: float) -> Iterator[tuple[int, int]]:
    """The grid cells a segment on the ground passes through, in order (Amanatides and Woo)."""
    cx, cz = math.floor(ax / CELL), math.floor(az / CELL)
    end = (math.floor(bx / CELL), math.floor(bz / CELL))
    dx, dz = bx - ax, bz - az
    step_x = 1 if dx > 0 else -1
    step_z = 1 if dz > 0 else -1
    # Fraction of the segment to the next cell edge along each axis, and per whole cell.
    next_x = ((cx + (step_x > 0)) * CELL - ax) / dx if dx else math.inf
    next_z = ((cz + (step_z > 0)) * CELL - az) / dz if dz else math.inf
    per_x = CELL / abs(dx) if dx else math.inf
    per_z = CELL / abs(dz) if dz else math.inf
    yield cx, cz
    while (cx, cz) != end and min(next_x, next_z) <= 1:
        if next_x < next_z:
            cx += step_x
            next_x += per_x
        else:
            cz += step_z
            next_z += per_z
        yield cx, cz
