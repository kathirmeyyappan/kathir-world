"""The ice an icy day lays (``packages/shared/src/sim/ice.ts``): when there's any, where it lies,
and what a kart's tires hold on it, by the sim's own rule, read from the numbers it's worked out
from (``packages/shared/src/sim/botMap/ice.ts``), so a bot knows the ice as the room does."""

from __future__ import annotations

import math
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from . import once, read

_WORD = 0xFFFFFFFF


@dataclass(frozen=True, slots=True)
class Ice:
    """The day's ice at a tick: how much of a full day's there is (``cover``, above 0 up to 1), the
    seconds into the breath its patches swell and shrink by (``time``), and where in the noise
    this day's lies (``shift``, in cells each way)."""

    cover: float
    time: float
    shift: tuple[int, int]


class Icing:
    """The rule an icy day lays its ice by."""

    def __init__(self, m: Mapping[str, Any]):
        self.icy = tuple(bool(day["icy"]) for day in m["days"])
        self.days = tuple(str(day["id"]) for day in m["days"])
        hours = m["hours"]
        self.night, self.dawn = float(hours["night"]), float(hours["dawn"])
        self.day, self.dusk = float(hours["day"]), float(hours["dusk"])
        self.cycle = self.night + self.dawn + self.day + self.dusk
        self.rate = float(m["rate"])
        ice = m["ice"]
        self.forms, self.whole = float(ice["forms"]), float(ice["whole"])
        self.breath, self.paces = float(ice["breath"]), float(ice["paces"])
        self.need, self.melt = float(ice["need"]), float(ice["melt"])
        road, land = ice["road"], ice["land"]
        self.road_scale, self.road_side, self.road_sway = float(road["scale"]), float(road["side"]), float(road["sway"])
        self.land_scale, self.land_lift, self.land_sway = float(land["scale"]), float(land["lift"]), float(land["sway"])
        self.cells, self.apart = int(m["lattice"]["cells"]), int(m["lattice"]["apart"])
        self.half = float(m["road"])  # metres from a road's middle to its side
        self.grip = float(m["grip"])  # m/s² a kart's tires hold on ice
        # The sim's own answers, which a test holds this reading to.
        self.times: list[tuple[Mapping[str, Any], int, Ice | None]] = [
            (t["scenery"], int(t["tick"]), _ice(t["ice"])) for t in m["times"]
        ]
        self.spots: list[tuple[Ice, float, float, float, bool]] = [
            (_ice(s["ice"]) or Ice(0, 0, (0, 0)), float(s["x"]), float(s["z"]), float(s["off"]), bool(s["iced"]))
            for s in m["spots"]
        ]

    def at(self, scenery: Mapping[str, Any], tick: int) -> Ice | None:
        """The day's ice for a room's ``scenery`` (as the game sends it) at ``tick``, or None with
        none: by night, at twilight and on any day that isn't icy."""
        time = scenery.get("time")
        turn = 0 if not isinstance(time, Mapping) else math.floor((tick - time["from"]) / (self.cycle * self.rate))
        day = scenery.get("day")
        if isinstance(time, Mapping) and turn > 0:
            day = self.days[math.floor(_mulberry(int(time["from"]) + turn) * len(self.days))]
        if day not in self.days or not self.icy[self.days.index(day)]:
            return None
        seed = int(scenery.get("seed", 0)) + turn
        cover = min(1.0, (self._light(time, tick) - self.forms) / (self.whole - self.forms))
        if cover <= 0:
            return None
        return Ice(
            cover, math.fmod(tick / self.rate, self.breath), (seed % self.cells, (seed // self.cells) % self.cells)
        )

    def iced(self, ice: Ice, x: float, z: float, off: float) -> bool:
        """Whether ground at (x, z) is iced: a road's, ``off`` its middle in metres, or with ``off``
        past half a road's width the floor's."""
        on = off <= self.half
        scale, sway = (self.road_scale, self.road_sway) if on else (self.land_scale, self.land_sway)
        lift = self.road_side * (off / self.half) ** 2 if on else self.land_lift
        u, v = x / scale, z / scale
        over = self._noise(u, v, ice.shift, False) + lift - self.need - (1 - ice.cover) * self.melt
        if abs(over) >= sway:
            return over > 0
        turn = ice.time / self.breath + self.paces * self._noise(u, v, ice.shift, True)
        return over > sway * (abs(math.fmod(turn, 1) * 2 - 1) * 2 - 1)

    def _light(self, time: Any, tick: int) -> float:
        """How light it is, from 0 at night to 1 by day (modes/scenery.ts ``daylightAt``)."""
        if time == "night":
            return 0.0
        if not isinstance(time, Mapping):
            return 1.0
        into = math.fmod((tick - time["from"]) / self.rate, self.cycle)
        sun = math.fmod(math.fmod(into - self.night, self.cycle) + self.cycle, self.cycle)
        up = self.dawn + self.day + self.dusk
        return min(1.0, sun / self.dawn, (up - sun) / self.dusk) if sun < up else 0.0

    def _noise(self, x: float, z: float, shift: tuple[int, int], second: bool) -> float:
        """The lattice's smooth noise at (x, z), from 0 to 1 (sim/lattice.ts ``latticeNoise``)."""
        i, j = math.floor(x), math.floor(z)
        fx, fz = _smooth(x - i), _smooth(z - j)
        near = self._cell(i, j, shift, second) * (1 - fx) + self._cell(i + 1, j, shift, second) * fx
        far = self._cell(i, j + 1, shift, second) * (1 - fx) + self._cell(i + 1, j + 1, shift, second) * fx
        return near * (1 - fz) + far * fz

    def _cell(self, i: int, j: int, shift: tuple[int, int], second: bool) -> float:
        c = self.cells
        n = (((i + shift[0]) % c) ** 3 % c + (j + shift[1]) % c) % c
        n = n**3 % c
        return ((n + self.apart) % c) ** 3 % c / c if second else n / c


def _ice(d: Mapping[str, Any] | None) -> Ice | None:
    if d is None:
        return None
    return Ice(float(d["cover"]), float(d["time"]), (int(d["shift"][0]), int(d["shift"][1])))


def _smooth(t: float) -> float:
    return t * t * (3 - 2 * t)


def _mulberry(seed: int) -> float:
    """The first number, 0 up to 1, of the sim's seeded dice (sim/rng.ts ``createRng``)."""
    t = (seed + 0x6D2B79F5) & _WORD
    t = _imul(t ^ (t >> 15), t | 1)
    t ^= (t + _imul(t ^ (t >> 7), t | 61)) & _WORD
    return (t ^ (t >> 14)) / 4294967296


def _imul(a: int, b: int) -> int:
    return (a * b) & _WORD


@once
def load_ice() -> Icing:
    return Icing(read("ice"))
