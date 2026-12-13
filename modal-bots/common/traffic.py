"""Racing among other karts: where each one is against a driver's line, and which side of its
line the driver takes for them.

A driver keeps to its line where nobody is in the way, and moves off it, as little as does, for a
kart it's catching or one beside it: out of its wake before it's on its tail, wide enough to go by
it, and a kart's width or more from one abreast. Off its line costs it time, and more the more its
line turns there, so it gives way on a straight and holds its line turning in. Where there's no way
by, it lifts behind the kart ahead rather than running into its back.

How far ahead it looks, how much it minds going off its line and how much room it leaves a kart
beside it are its ``Manners``: the least skilled see a kart only once they're all but on it and
brake behind it, the best see one coming from far back and go round it, and a driver with the
nerve for it now and then leans on one beside it.

A side is weighed for the road too, where the driver reads the ice on it (``common.slips``): one
that would slide it wide costs it as much as being well off its line, so it keeps off a patch in a
bend where it can and makes nothing of one on a straight.
"""

from __future__ import annotations

import math
import random
from collections.abc import Callable, Sequence
from dataclasses import dataclass

from .map.karts import Driven
from .protocol import Kart
from .racing_line import Line

SEEN = 45.0  # metres off, in a straight line, past which another kart is no matter
LEVEL = 3.0  # metres up or down past which it's on another road (a deck over this one, or under it)
BACK = 6  # points of the line behind a driver's own that another kart is looked for on
ON = 20  # and ahead of it
EDGE = 0.6  # metres of road a driver keeps between its kart's side and the road's edge
STEP = 0.25  # metres between the sides of its line a driver weighs
# What a side costs, in metres of it off the line: each metre off on a straight, and that much
# more for each share of its full turn the line takes there; each metre from the side it's already
# making for; and each metre a rival is nearer than it would have it, at its most pressing.
OFF = 0.15
TURNING = 3.0
STICK = 0.35
CROWD = 4.0
SLIP = 1.5  # and each m/s of slide the ice ahead would leave it with there
WAKE = 10.0  # metres behind a kart that isn't drawing away that a driver would rather not be in line
WAKE_SHARE = 0.4  # of a rival's press that sitting in its wake is
SLIDE = 6.0  # m/s across a rival is taken as going at the most, for where it will be
LIFT_UNDER = 0.6  # seconds from the back of a kart it can't go by that a driver lifts
SHOVE_FOR = 0.6  # seconds a lean on a kart beside it lasts
SHOVE_EVERY = 6.0  # seconds, the least between one lean and the next
SHOVE_BEND = 0.2  # of its full turn, the most its line takes for a driver to lean on anyone


@dataclass(frozen=True, slots=True)
class Manners:
    """How a driver races among others: the seconds ahead it sees a kart it's catching
    (``sight``), how much each metre off its line costs it (``off``, of ``OFF``), the room it would
    leave between its kart and one beside it (``space``, metres side to side between them), how fast
    it moves across to another side (``across``, m/s), and the share of its chances to lean on a
    kart beside it that it takes (``shoves``)."""

    sight: float
    off: float
    space: float
    across: float
    shoves: float


@dataclass(frozen=True, slots=True)
class Rival:
    """Another kart as a driver sees it against its line: metres along the line ahead of the
    driver (behind it, less than none), metres to the right of the line, and how fast it's going
    along the line and across it (m/s, to the right)."""

    ahead: float
    side: float
    along: float
    across: float


def rivals(
    line: Line, at: int, s: float, others: Sequence[Kart], x: float, y: float, z: float, lag: float
) -> list[Rival]:
    """The karts of ``others`` near a driver at ``(x, y, z)``, ``s`` metres along its line on the
    stretch from its point ``at``, each where it will be ``lag`` seconds on, going as it was."""
    n = len(line.x)
    found = []
    for kart in others:
        ox, oy, oz = kart.pos.x + kart.vel.x * lag, kart.pos.y, kart.pos.z + kart.vel.z * lag
        if math.hypot(ox - x, oz - z) > SEEN or abs(oy - y) > LEVEL:
            continue
        best, place = math.inf, (0, 0.0)
        for a in range(max(0, at - BACK), min(n - 2, at + ON) + 1):
            ux, uz = line.x[a + 1] - line.x[a], line.z[a + 1] - line.z[a]
            t = max(0.0, min(1.0, ((ox - line.x[a]) * ux + (oz - line.z[a]) * uz) / ((ux * ux + uz * uz) or 1.0)))
            d = math.hypot(ox - line.x[a] - ux * t, oz - line.z[a] - uz * t)
            if d < best:
                best, place = d, (a, t)
        a, t = place
        ux, uz = line.x[a + 1] - line.x[a], line.z[a + 1] - line.z[a]
        run = math.hypot(ux, uz) or 1.0
        ux, uz = ux / run, uz / run
        found.append(
            Rival(
                ahead=line.s[a] + (line.s[a + 1] - line.s[a]) * t - s,
                side=(ox - line.x[a]) * uz - (oz - line.z[a]) * ux,
                along=kart.vel.x * ux + kart.vel.z * uz,
                across=kart.vel.x * uz - kart.vel.z * ux,
            )
        )
    return found


@dataclass(frozen=True, slots=True)
class Way:
    """Which side of its line a driver makes for (metres to the right of it), and the speed, m/s,
    it's held to behind a kart it can't go by (infinite where it's held to none)."""

    side: float
    behind: float


class Traffic:
    """A driver's way among the others, kept from one tick to the next so it doesn't swerve from
    one side to the other and back."""

    def __init__(self, manners: Manners, kart: Driven, dice: random.Random):
        self.manners = manners
        self.kart = kart
        self.dice = dice
        self.side = 0.0  # the side of its line it's at or on its way to
        self._shove = 0.0  # seconds left of a lean on a kart beside it
        self._shoved = SHOVE_EVERY  # seconds since the last

    def way(
        self,
        rivals: Sequence[Rival],
        speed: float,
        room: tuple[float, float],
        turn: float,
        mood: float,
        dt: float,
        slide: Callable[[float], float] | None = None,
    ) -> Way:
        """The way to take ``dt`` seconds on, for a driver going ``speed`` along its line, with
        ``room`` metres to its line's left and right ahead that it may drive on, its line turning by
        ``turn`` of its full turn there, in ``mood`` (-1 cold to 1 hot), and the ice ahead sliding
        it by ``slide(side)`` m/s at each side of its line."""
        m, car = self.manners, self.kart
        half = car.width / 2
        lo, hi = -(room[0] - half - EDGE), room[1] - half - EDGE
        if lo > hi:
            lo = hi = (lo + hi) / 2
        lo, hi = min(lo, 0.0), max(hi, 0.0)
        self._shoved += dt
        self._shove = max(0.0, self._shove - dt)
        # A rival beside it, to lean on: one at a time, on a straight, by a driver with the nerve,
        # which it makes up its mind about once each time one comes beside it.
        beside = [r for r in rivals if abs(r.ahead) < car.length and abs(r.side - self.side) < m.space + 0.5]
        if beside and self._shove == 0 and self._shoved >= SHOVE_EVERY and turn < SHOVE_BEND and m.shoves > 0:
            self._shoved = 0.0
            if self.dice.random() < m.shoves * (1 + mood) / 2:
                self._shove = SHOVE_FOR
        leaning = min(beside, key=lambda r: abs(r.side - self.side)) if self._shove > 0 and beside else None
        pressing = [(r, *_press(r, speed, m, car)) for r in rivals]
        best, cost = self.side, math.inf
        for k in range(math.ceil(lo / STEP - 1e-9), math.floor(hi / STEP + 1e-9) + 1):
            side = k * STEP
            c = m.off * OFF * (1 + TURNING * turn) * abs(side) + STICK * abs(side - self.side)
            if slide is not None:
                c += SLIP * slide(side)
            for r, press, at in pressing:
                if r is leaning:
                    c += abs(side - at)
                elif press > 0:
                    c += press * CROWD * max(0.0, m.space - abs(side - at))
            if c < cost:
                best, cost = side, c
        # Across to it no faster than the driver moves across.
        self.side += max(-m.across * dt, min(m.across * dt, best - self.side))
        # Lifting behind a kart it's on the tail of and can't go by.
        behind = math.inf
        for r, press, at in pressing:
            closing = speed - r.along
            if r is leaning or r.ahead <= car.length / 2 or closing <= 0 or abs(self.side - at) >= car.width + 0.2:
                continue
            if (r.ahead - car.length) / closing < LIFT_UNDER:
                behind = min(behind, r.along)
        return Way(self.side, behind)


def _press(r: Rival, speed: float, m: Manners, car: Driven) -> tuple[float, float]:
    """How much a rival presses on a driver going ``speed`` (0 none, 1 the most), and the side of
    the line it will be at by the time it does."""
    if r.ahead < -car.length:
        return 0.0, r.side  # behind: it's for the one behind to mind the one ahead
    if r.ahead <= car.length:
        return 1.0, r.side + max(-SLIDE, min(SLIDE, r.across)) * 0.3
    closing = speed - r.along
    if closing <= 0.5:
        # Not being caught: no matter, but for not sitting in its wake.
        return (WAKE_SHARE * (1 - r.ahead / WAKE), r.side) if r.ahead < WAKE else (0.0, r.side)
    t = (r.ahead - car.length) / closing
    if t >= m.sight:
        return 0.0, r.side
    return 1 - t / m.sight, r.side + max(-SLIDE, min(SLIDE, r.across)) * min(t, 1.0)
