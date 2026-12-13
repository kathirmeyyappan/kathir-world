"""The ice on the road ahead of a driver, and what it would do to its kart.

On ice a kart's tires hold a fraction of what they hold on the road (``Icing.grip``), along it as
much as across: on a straight that costs nothing but the gas and the brake, and in a bend every
m/s² the bend asks over what the ice holds slides the kart wide, for as long as it's on the ice.
So what a patch costs is the slide it would leave the kart with, m/s across its line: how hard the
line bends over it, for how long, at the speed it's taken at. A driver who reads the ice ahead
takes the side of its line that slides it least (``Traffic``, with the karts), and where every
side would slide it more than it can take back, comes onto the patch slowly enough not to.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass

from .map.ice import Ice, Icing
from .racing_line import Line

RISEN = 0.5  # metres up off the floor from which a road is a bank or a deck, ice only within its sides
TAKES = 2.0  # m/s of slide a driver takes on and comes back from, and slows for anything more
FRESH = 0.5  # seconds a reading of a spot is good for: patches swell and shrink over a minute


@dataclass(frozen=True, slots=True)
class _Ahead:
    """A point of the line ahead: metres on from the driver (``d``), metres to the next
    (``step``), how hard the line bends there (``k``, 1/m) and the speed it's taken at, m/s."""

    d: float
    step: float
    k: float
    speed: float


class Slips:
    """A driver's reading of the ice ahead, kept from one tick to the next so each spot is worked
    out once while it's fresh."""

    def __init__(self, line: Line, icing: Icing):
        self.line = line
        self.icing = icing
        # Whether a spot is iced: a point of the line, and metres to its right.
        self._read: dict[tuple[int, int], bool] = {}
        self._when = -1  # the reading's age, in FRESH seconds of the ice's breath
        self._ahead: list[tuple[int, _Ahead]] = []
        self._slides: dict[int, float] = {}  # this tick's slide, by the metre to its line's right
        self._ice: Ice | None = None

    def look(self, ice: Ice | None, at: int, s: float, reach: float, speed: float, pace: Sequence[float]) -> None:
        """Reads the line from ``s`` metres along it (its stretch from point ``at``) for ``reach``
        metres on, taken at ``speed`` or the slower ``pace`` it keeps there, under the day's
        ``ice`` (None: there's none)."""
        self._ice = ice
        self._ahead = []
        self._slides = {}
        if ice is None or reach <= 0:
            return
        when = math.floor(ice.time / FRESH)
        if when != self._when:
            self._read.clear()
            self._when = when
        line = self.line
        a = at + 1
        while a < len(line.s) - 1 and line.s[a] - s < reach:
            step = line.s[a + 1] - line.s[a]
            self._ahead.append((a, _Ahead(line.s[a] - s, step, abs(line.k[a]), max(1.0, min(speed, pace[a])))))
            a += 1

    def slide(self, side: float) -> float:
        """How fast the ice ahead would slide the kart across its line, m/s, taken ``side`` metres
        to the right of it (and a metre either way, for what it can't hold to the metre)."""
        low = math.floor(side)
        slide = self._slides.get(low)
        if slide is None:
            slide = self._slides[low] = sum(self._over(p) for a, p in self._ahead if self._iced(a, side))
        return slide

    def most(self, side: float, braking: float) -> float:
        """The fastest the kart may be going now, m/s, to slide no more than it takes on any patch
        of ice ``side`` metres to the right of its line ahead, braking on the road before it at
        ``braking`` m/s²."""
        grip, most = self.icing.grip, math.inf
        bends = length = 0.0  # the patch it's looking at: how much it bends, over how long
        start = 0.0
        for a, p in self._ahead:
            if self._iced(a, side):
                if length == 0:
                    start = p.d
                bends += p.k * p.step
                length += p.step
                continue
            most = min(most, _most(bends, length, start, grip, braking))
            bends = length = 0.0
        return min(most, _most(bends, length, start, grip, braking))

    def grip(self, a: int, side: float) -> float:
        """What the ground holds a kart's tires to, m/s², at point ``a`` of the line and ``side``
        metres to its right (and a metre either way): what the ice holds where it's read, and
        anything more where it isn't."""
        return self.icing.grip if self._ice is not None and self._iced(a, side) else math.inf

    def _over(self, p: _Ahead) -> float:
        """The slide a point of iced line leaves: what it asks of the tires over what ice holds, for
        as long as it takes to cross."""
        return max(0.0, p.speed * p.speed * p.k - self.icing.grip) * p.step / p.speed

    def _iced(self, a: int, side: float) -> bool:
        low = math.floor(side)
        return any(self._spot(a, m) for m in (low - 1, low, low + 1, low + 2))

    def _spot(self, a: int, m: int) -> bool:
        known = self._read.get((a, m))
        if known is not None:
            return known
        line, ice = self.line, self._ice
        assert ice is not None
        ux, uz = line.x[a + 1] - line.x[a], line.z[a + 1] - line.z[a]
        run = math.hypot(ux, uz) or 1.0
        # Metres to the right of the road's middle, and how far off it the ice reckons that.
        right = (line.left[a] - line.right[a]) / 2 + m
        off = abs(right)
        if line.y[a] > RISEN:
            off = min(off, self.icing.half)
        iced = self.icing.iced(ice, line.x[a] + uz / run * m, line.z[a] - ux / run * m, off)
        self._read[(a, m)] = iced
        return iced


def _most(bends: float, length: float, start: float, grip: float, braking: float) -> float:
    """The fastest a patch of ice ``start`` metres ahead, ``length`` long and bending by
    ``bends`` (radians) over it, may be come up to: taken at v it slides the kart by v·bends -
    grip·length/v, which is TAKES at v, braking for it on the road before at ``braking``."""
    if length == 0 or bends <= 0:
        return math.inf
    v = (TAKES + math.sqrt(TAKES * TAKES + 4 * bends * grip * length)) / (2 * bends)
    return math.sqrt(v * v + 2 * braking * start)
