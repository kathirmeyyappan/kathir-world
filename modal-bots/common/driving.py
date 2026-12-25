"""Driving a kart along a racing line: the keys to hold each tick, from the kart as the room last
told of it.

A driver steers for a point of its line a little way ahead, or beside it where other karts are in
the way (``common.traffic``), holds the pace its line can be taken at (slower into a bend a boost
would slide it wide of, and over a crest that would throw it where the line turns, and lifting
behind a kart it can't go by), keeps off the ice in a bend where it reads it (``common.slips``)
and comes onto a patch it can't keep off slowly enough to hold, drifts through the bends a drift
would last to a spark in, the hop into each come down just before the bend, and lets go on a
spark for the boost, tricks off whatever puts it in the air, hops off where the road falls away
for a flight to trick in, and gets itself going again: backed off what it's wedged against, and
from wherever Lakitu sets it down.

The best drift all the way round, down the straights as into the bends, so they're on a boost
all but all the time: a drift begun as soon as the last is let go and the boost it gave is up to
its full, wherever no other kart is in the way, and held past a spark only while the boost it's on
lasts to the next one's, since drifting on unboosted for a longer boost is slower than letting go
for this one and beginning again. A drift is a turn however little of one, so the hop into each is
leaned against its way, by as much as the drift will bring the nose back, so it comes out where
its line is. Every drift is tried on a model of the kart first (``common.drifts``), which knows
the ice the driver reads, so none is begun or held where the ice would slide it off the road.

What a bot sees is a few ticks old by the time its keys are taken, so a driver goes by where its
kart will be by then, and keeps for itself what it has pressed: a drift is a hop and then the
drift it lands in, begun and let go on its own count rather than on a snapshot that hasn't caught
up with its last key.

How well it does all that is its ``Skill``, anywhere from the least there is to the most
(``skill``), and no two drivers of one skill drive alike: each has dice of its own, which say
which of the bends it could drift it does, which flights it tricks in and when its attention
lapses, and a mood it's told each tick (-1 cold to 1 hot) that lifts or lowers all of those and
its pace, so a driver has good stretches of a race and bad ones.
"""

from __future__ import annotations

import math
import random
from collections.abc import Sequence
from dataclasses import dataclass, replace

from .controls import TICK_SECONDS
from .drifts import LEANS, REACHED, Drift, Grip, aim, drift_wheel, holds, plan, sure
from .drifts import Kart as Model
from .map.ice import Ice, Icing
from .map.karts import Driven
from .protocol import Kart
from .racing_line import Line, Shape, along, wrap
from .slips import Slips
from .traffic import EDGE, Manners, Rival, Traffic, rivals

BRAKING = 10.0  # m/s² a driver counts on slowing at, a way short of what the brake gives
THROWN = 1.5  # metres off its line a flight may bring it down and still be taken, whatever the road
LANDING_ROOM = 1.0  # metres of road a flight is to come down inside its edge by
CREST_SHARE = 0.8  # of the speed a crest would throw it at that it's taken at, where a flight isn't
LOST = 25.0  # metres off its line from which a driver looks for where it is afresh
FALLEN = 4.0  # metres under the world's floor that a kart on the ground has fallen off it
STUCK_TICKS = 40  # ticks all but still before it backs off
BACK_TICKS = 30  # ticks it backs off for
# Wedged on floor below its road (an island's, beside a climb), it backs up along it to where the
# road is no more than FOOT_RISE metres over it FOOT_RUN metres on, room to steer onto it: for
# FOOT_TICKS at the most before it tries going on again.
FOOT_RISE = 0.5
FOOT_RUN = 12.0
FOOT_TICKS = 400
# A drift is a bend's where its line turns its way through it by this share of the kart's full
# turn on average, and any other is one down a straight, which only a driver that chains drifts
# begins.
BEND = 0.2
AT_SPEED = 11.0  # m/s the least a drift is begun at
FADE = 0.5  # of a boost's fall, what a drift may be held unboosted into before its next spark
PLANS = 3  # ticks from one look for a drift to begin, or at whether the one it's in holds, to the next
EVEN = 0.25  # of the wheel, the most it's held over as a trick is pressed: under what gives a drift a way
HELD = 0.5  # m/s over the pace it makes for that it keeps the gas down at, so it's held at its kart's top speed
MOOD_PACE = 0.04  # of its pace that a driver's mood adds or takes at its most
MOOD_SHARE = 0.25  # and of the drifts and tricks it could do
LAPSE = (0.3, 0.9)  # seconds a lapse lasts, the least and the most: off the gas
# The better cut corners: from this rating up a line may leave the road where two roads meet, for
# from the first of these metres to the second at the most, the best, about a second and a half
# off the track of the two a race allows past ``STRAY`` before Lakitu comes, slowed there
# (``OFF_COURSE`` in kart.ts) as any kart is and still the quicker way round.
CUTS = 0.6
CUT = (16.0, 24.0)
# From this rating up a driver hops off where the road falls away, for a flight to trick in.
DROPS = 0.45
SHOVES = 0.35  # the share of its chances to lean on a kart beside it that the boldest takes
# No chained drift is begun with another kart abreast of it or within TRAFFIC metres ahead: it
# would swing out into the one, or boost into the back of the other.
TRAFFIC = 15.0
ABREAST = 3.0  # metres behind its own middle that another kart's is still abreast of it
# A hop off a drop: the most seconds of flight looked ahead for; metres higher over the road than
# a trick asks that it has to be; the least seconds from there until it comes down, for the press;
# frames each press of the key is held for; the most share of its full turn its line takes under
# the flight; and seconds of road past where it comes down that has to run as straight.
DROP_MOST = 2.0
DROP_SPARE = 0.15
DROP_WINDOW = 0.2
DROP_PRESS = 2
AIR_BEND = 0.15
DROP_AFTER = 0.3
DROP_AIM = 0.1  # radians, the most its nose may be off the way its line runs as it hops
ROOM_AHEAD = 1.0  # seconds of the road ahead whose least room either side of its line a driver keeps within
# Seconds ahead of anything that would put it in the air that a driver keeps as near the middle as
# its line does there, wherever the karts round it would have it: thrown from off its line, a kart
# comes down off the road.
FLIGHT_AHEAD = 1.5
# From this rating up a driver reads the ice on the road ahead, the first of these seconds of it,
# and the best the second.
READS = 0.25
READ = (1.5, 2.5)


@dataclass(frozen=True, slots=True)
class Skill:
    """How well a driver drives: the line it takes (``shape``), how much of the speed its kart has,
    on a boost or not, it uses (``pace``, a share), how much of what its tires hold it takes a
    bend at (``grip``, a share), the
    share of the bends a drift would spark in that it drifts through (``drifts``), how many sparks
    it holds a drift for before it lets go (``sparks``: 1 the first, blue, which gives the
    shortest boost), the share of its flights that it tricks in (``tricks``), the share of the
    places the road falls away from under it that it hops off for a flight to trick in
    (``drops``), the seconds from one lapse of its attention to the next, on average
    (``lapses``), the share of the drifts it could chain down a straight that it does
    (``chains``), how it races among other karts (``manners``), and the seconds of the road
    ahead it reads the ice on (``reads``; none, it doesn't know where the ice is)."""

    shape: Shape
    pace: float
    grip: float
    drifts: float
    sparks: int
    tricks: float
    drops: float
    lapses: float
    chains: float
    manners: Manners
    reads: float


def skill(rating: float) -> Skill:
    """The skill at ``rating``, from 0 (the least there is: the middle of the road, short of flat
    out, no drifts, no tricks, and another kart seen only once it's all but on it) to 1 (the most:
    the whole road for its line, every boost there is, all but never a lapse, and a kart ahead
    gone round from far back), and everything between."""
    r = _unit01(rating)
    return Skill(
        # To the half metre, so drivers near each other in skill share a line.
        shape=Shape(
            width=round(2 * (3 + 5.5 * r)) / 2,
            jump=3 + r,
            pad=3 + 3 * r,
            radius=24 - 6 * r,
            most=8,
            cut=CUT[0] + (CUT[1] - CUT[0]) * _unit01((r - CUTS) / (1 - CUTS)) if r >= CUTS else 0,
        ),
        pace=min(1.0, 0.875 + 0.15 * r),
        grip=0.5 + 0.35 * r,
        drifts=_unit01((r - 0.2) / 0.5),
        sparks=1 + (r > 0.5) + (r > 0.75),
        tricks=_unit01((r - 0.15) / 0.6),
        drops=_unit01((r - DROPS) / 0.4),
        lapses=12 + 78 * r,
        chains=_unit01((r - 0.7) / 0.15),
        manners=Manners(
            sight=0.6 + 1.6 * r,
            off=1.6 - r,
            space=3.2 - 0.6 * r,
            across=2.5 + 3.5 * r,
            shoves=_unit01((r - 0.4) / 0.6) * SHOVES,
        ),
        reads=READ[0] + (READ[1] - READ[0]) * (r - READS) / (1 - READS) if r >= READS else 0,
    )


@dataclass(frozen=True, slots=True)
class Keys:
    """A kart's keys (``Controls.drive``)."""

    gas: float = 0
    steer: float = 0
    drift: bool = False


@dataclass(frozen=True, slots=True)
class _Now:
    """What a driver goes by for a tick's keys: its kart as last seen, and where that puts it by
    the time the keys take hold, on as it was going and turning as it was turning."""

    kart: Kart
    late: int  # ticks from what was seen to the keys taking hold
    x: float
    z: float
    yaw: float
    spin: float  # rad/s its nose was turning at
    s: float  # metres along its line
    side: float  # metres to the right of its line
    bearing: float  # the way its line runs there
    pacing: float  # m/s along its nose, taken for no less than 12
    lock: float  # the turn that takes it to its line, as a share of its tightest
    pace: float  # m/s it's making for
    mood: float
    rivals: Sequence[Rival]  # the other karts near it, against its line

    @property
    def lag(self) -> float:
        return self.late * TICK_SECONDS

    @property
    def swift(self) -> float:
        """m/s it will be going once a hop begun now lands: a boost just begun has it there."""
        return max(self.pacing, self.pace)

    @property
    def flying(self) -> bool:
        """In the air other than by the hop a drift begins with."""
        return not self.kart.grounded and not self.kart.hopping


class Driver:
    def __init__(self, line: Line, skill: Skill, kart: Driven, dice: random.Random, icing: Icing | None = None):
        self.line = line
        self.skill = skill
        self.kart = kart
        self.dice = dice
        self.pace = _pace(line, skill, kart)
        self.traffic = Traffic(skill.manners, kart, dice)
        # The ice ahead, read by a driver who reads it on a day that lays it (``icing``, its rule).
        self.slips = Slips(line, icing) if icing is not None and skill.reads > 0 else None
        # What the ground ahead holds its tires to, as it reads the ice this tick, for its drifts.
        self._grip: Grip = sure
        self._lapse_in = dice.expovariate(1 / skill.lapses)  # seconds to its next lapse
        self._lapsing = 0.0  # seconds left of the one it's in
        # How far along the line no drift is begun before: the end of one it chose not to drift.
        self._passed = -1.0
        self._at = 0  # the stretch of the line it's on, from that point of it to the next
        self._lost = True  # set down somewhere, or far off its line: where it is has to be found
        self._yaw: float | None = None  # its nose as last seen, for how fast it's turning
        self._still = 0  # ticks it has stood all but still
        self._back = 0  # ticks left of backing off what it's wedged against
        self._foot = False  # whether it backs up to the foot of a climb of its road it is beside
        # The way of the drift it holds the key down for (1 right, -1 left), a hop and then the
        # drift it lands in; 0 with the key up. And the ticks since it went down, or came up.
        self._key = 0
        self._since = 99
        # The drift it holds the key down for, and the ticks until it next looks for one to begin
        # or at whether this one holds.
        self._drift: Drift | None = None
        self._look = 0
        self._steer = 0.0  # the wheel it last held
        self._air = 0  # ticks it has been seen in a flight
        self._tricks = False  # whether it tricks in the flight it's in
        # A hop off where the road falls away, for a flight to trick in: the frames since its key
        # went down for it (-1 for none) and the frame the trick's press is sent on. And how far
        # along the line no other is begun before: the end of a drop it chose not to hop off.
        self._drop = -1
        self._trick_at = 0
        self._dropped = -1.0

    def keys(self, kart: Kart, late: int, mood: float = 0, others: Sequence[Kart] = (), ice: Ice | None = None) -> Keys:
        """The keys to hold now for ``kart``, seen ``late`` ticks before they'll be taken, by a
        driver in ``mood`` (-1 cold to 1 hot), with the other karts in the race at ``others``, on
        the day's ``ice`` (None: there's none)."""
        if kart.rescued:
            self._lost = True
            self._key = 0
            self._drop = -1
            return Keys()
        line, car = self.line, self.kart
        lag = late * TICK_SECONDS
        # Where it will be by the time its keys take hold: on as it's going, turning as it's turning.
        spin = 0.0 if self._yaw is None else wrap(kart.yaw - self._yaw) / TICK_SECONDS
        self._yaw = kart.yaw
        yaw = kart.yaw + spin * lag
        x, z = kart.pos.x + kart.vel.x * lag, kart.pos.z + kart.vel.z * lag
        speed = math.hypot(kart.vel.x, kart.vel.z)
        forward = kart.vel.x * math.sin(kart.yaw) + kart.vel.z * math.cos(kart.yaw)
        s, side, bearing = self._place(x, kart.pos.y, z)
        i = self._at
        # Down on the ground past the world's edge there's no driving back up: Lakitu's to wait for.
        # On floor below its road (an island's, beside a climb) he may never come, and it drives on.
        if kart.grounded and kart.pos.y < -FALLEN:
            self._key = 0
            return Keys()
        total = line.s[-1]
        # The side of its line it takes for the karts round it, and the speed it's held to behind
        # one it can't go by.
        near = rivals(line, i, s, others, x, kart.pos.y, z, lag)
        soon = min(total, s + speed * ROOM_AHEAD)
        left, right = _least(line.s, line.left, i, s, soon), _least(line.s, line.right, i, s, soon)
        # Held, as its line is, to its shape's width either side of the road's middle, and short of
        # whatever would put it in the air to its width there.
        aside = (along(line.s, line.left, i, s) - along(line.s, line.right, i, s)) / 2
        shape = self.skill.shape
        wide = shape.jump if self._flight(s, speed * FLIGHT_AHEAD) else shape.width
        room = (min(left, wide + aside + car.width / 2 + EDGE), min(right, wide - aside + car.width / 2 + EDGE))
        turning = max(abs(self._turns(s, d)) for d in (0.0, speed * 0.4, speed * 0.8))
        slips = self.slips if ice is not None else None
        if slips is not None:
            slips.look(ice, i, s, speed * self.skill.reads, speed, self.pace)
        slide = slips.slide if slips is not None else None
        self._grip = slips.grip if slips is not None else sure
        lane = self.traffic.way(near, forward, room, turning, mood, TICK_SECONDS, slide)
        # The turn that takes it to a point of its line a little way ahead, on that side of it.
        lock = aim(line, i, s, x, z, yaw, speed, car.radius(speed), lane.side)
        # The most its line is taken at here, and the most it goes at itself: over the one it
        # brakes, and over the other it only lets the gas off, which a boost let go of falls from
        # slower than the gas would bring it down.
        most = along(line.s, self.pace, i, min(total, s + speed * (lag + 0.1)))
        if slips is not None:
            # Slow enough for the ice both where it's making for and where it is.
            most = min(most, slips.most(lane.side, BRAKING), slips.most(side, BRAKING))
        has = car.boosted if kart.boosted else car.speed
        pace = min(most, has * self.skill.pace * (1 + MOOD_PACE * mood))
        gas = -1.0 if speed > most + 1.5 else 1.0 if speed < pace + HELD else 0.0
        behind = max(lane.behind, AT_SPEED)
        if forward > behind:
            # Off the gas behind a kart it can't go by, and on the brake if it's closing fast; but
            # never down to a crawl behind one all but stopped, which it's for its line to go round.
            gas = -1.0 if forward > behind + 3 else min(gas, 0.0)
        # A lapse: off the gas a moment, sooner the colder its mood.
        self._lapse_in -= TICK_SECONDS * (1 - 0.5 * mood)
        if self._lapse_in <= 0:
            self._lapse_in = self.dice.expovariate(1 / self.skill.lapses)
            self._lapsing = self.dice.uniform(*LAPSE)
        if self._lapsing > 0:
            self._lapsing -= TICK_SECONDS
            # Never down to a crawl: off the course, where a kart goes slowest, it would stop.
            if forward > AT_SPEED:
                gas = min(gas, 0.0)
        # Wedged against something, or pointing back the way it came: back off and round.
        self._still = self._still + 1 if abs(forward) < 1.5 and kart.grounded else 0
        low = kart.pos.y < along(line.s, line.y, i, min(total, s + FOOT_RUN)) - FOOT_RISE
        if self._still > STUCK_TICKS:
            self._foot = low and kart.pos.y < line.y[i] - FOOT_RISE
            self._back = FOOT_TICKS if self._foot else BACK_TICKS
        elif self._foot and not low:
            self._back = 0
        if abs(wrap(bearing - yaw)) > 2 and speed < 8:
            self._back = max(self._back, BACK_TICKS // 2)
        if self._back > 0:
            self._back -= 1
            self._still = 0
            self._key = 0
            # Nose along the road to go back down it, or else toward its line.
            return Keys(gas=-1, steer=_unit(-3 * (wrap(bearing - yaw) if self._foot else lock)))
        self._foot = False
        now = _Now(kart, late, x, z, yaw, spin, s, side, bearing, max(forward, 12.0), lock, pace, mood, near)
        steer, drift = _unit(lock), False
        self._since += 1
        if self._key != 0:
            # The drift key is down: a hop its way, then the drift it lands in.
            if kart.drift is None:
                steer, drift = self._hopping(now)
            elif kart.drift.way != self._key:
                # A drift the other way is none it began: its own died, too slow, and the key,
                # still down, began this one by where the wheel was. Let go of it.
                drift = False
            else:
                steer, drift = self._drifting(now, kart.drift.t + lag)
            if not drift:
                self._key, self._since, self._drift = 0, 0, None
        if self._drop >= 0:
            steer, drift = self._dropping(now, steer)
        elif self._key == 0:
            # It's up: down again for a hop off where the road falls away, which a drift begun there
            # would be cut short by, or for a drift that would come out right.
            on = kart.grounded and not kart.hopping and kart.reel == 0 and forward > AT_SPEED
            # The key up for a frame at the least since it last went down, so the next press is one;
            # a drift seen after it was let go is one let go.
            free = on and not kart.landed and kart.drift is None and not self._rising(now)
            trick = self._drop_off(now) if free and self.skill.drops > 0 else None
            begun = self._begun(now) if free and trick is None else None
            if trick is not None:
                self._drop, self._trick_at = 0, trick
                steer, drift = _even(steer), True
            elif begun is not None:
                self._key, self._since, self._drift = begun.way, 0, begun
                steer, drift = float(begun.way), True
        # In a flight (off a ramp, a crest, a ledge): a tap of the key is a trick, and a boost as it lands.
        self._air = self._air + 1 if now.flying else 0
        if self._air == 2:
            self._tricks = self._takes(self.skill.tricks, mood)
        if self._tricks and self._key == 0 and self._drop < 0 and self._air in (2, 3):
            # The wheel all but straight, so the key, still down as it lands, begins no drift.
            drift, steer = True, _even(steer)
        if drift:
            # The brake would sharpen a drift, not slow it.
            gas = max(gas, 0.0)
        self._steer = steer
        return Keys(gas=gas, steer=steer, drift=drift)

    def _takes(self, share: float, mood: float) -> bool:
        """Whether it takes this one of the chances it takes ``share`` of: more of them hot, fewer
        cold, and none where it takes none."""
        return share > 0 and self.dice.random() < share + MOOD_SHARE * mood

    def _place(self, x: float, y: float, z: float) -> tuple[float, float, float]:
        """Finds the stretch of the line the kart is on, onward from the last, or afresh once it
        has been set down or is far off; returns how far along the line it is, how far to the
        right of it, and the way the line runs there."""
        line = self.line
        n = len(line.x)
        if self._lost:
            self._at = min(
                n - 2,
                min(range(n), key=lambda a: (line.x[a] - x) ** 2 + (line.z[a] - z) ** 2 + 4 * (line.y[a] - y) ** 2),
            )
        best, share = math.inf, 0.0
        for a in range(max(0, self._at - 4), min(n - 2, self._at + 16) + 1):
            ux, uz = line.x[a + 1] - line.x[a], line.z[a + 1] - line.z[a]
            t = _unit01(((x - line.x[a]) * ux + (z - line.z[a]) * uz) / ((ux * ux + uz * uz) or 1.0))
            d = math.hypot(x - line.x[a] - ux * t, z - line.z[a] - uz * t)
            if d < best - 1e-9:
                best, share, self._at = d, t, a
        self._lost = best > LOST
        a = self._at
        ux, uz = line.x[a + 1] - line.x[a], line.z[a + 1] - line.z[a]
        side = math.copysign(best, (x - line.x[a]) * uz - (z - line.z[a]) * ux)
        return line.s[a] + (line.s[a + 1] - line.s[a]) * share, side, math.atan2(ux, uz)

    def _off(self, x: float, z: float) -> tuple[float, float]:
        """Where (x, z) is against the line ahead: metres along it, and metres to its right."""
        line = self.line
        best, at, right = math.inf, line.s[self._at], 0.0
        for a in range(self._at, len(line.s) - 1):
            ux, uz = line.x[a + 1] - line.x[a], line.z[a + 1] - line.z[a]
            run = math.hypot(ux, uz) or 1.0
            t = _unit01(((x - line.x[a]) * ux + (z - line.z[a]) * uz) / (run * run))
            d = math.hypot(x - line.x[a] - ux * t, z - line.z[a] - uz * t)
            if d < best:
                best, at = d, line.s[a] + (line.s[a + 1] - line.s[a]) * t
                right = ((x - line.x[a]) * uz - (z - line.z[a]) * ux) / run
            elif line.s[a] - at > 2 * best + 10:
                break
        return at, right

    def _turns(self, s: float, d: float) -> float:
        """The turn the line itself takes ``d`` metres on from ``s`` metres along it, as a share
        of the kart's tightest."""
        line = self.line
        return along(line.s, line.k, self._at, min(line.s[-1], s + d)) * self.kart.turn

    def _flight(self, s: float, d: float) -> bool:
        """Whether anything within ``d`` metres on from ``s`` metres along the line would put the
        kart in the air."""
        line = self.line
        a = self._at
        while a < len(line.s) and line.s[a] - s < d:
            if line.gap[a] or line.lift[a] < self.kart.boosted + 2:
                return True
            a += 1
        return False

    def _hopping(self, now: _Now) -> tuple[float, bool]:
        """The wheel through the hop a drift begins with, and whether the key stays down: over the
        drift's way as it goes up, which gives the hop that way, then held against it by the
        drift's lean, as the drift was tried with."""
        way, car = self._key, self.kart
        lean = self._drift.lean if self._drift is not None else 0.0
        steer = float(way) if self._since <= 1 else -way * lean
        # Never seen to land in a drift: it didn't take (too slow, knocked off its line).
        return steer, now.kart.hopping or self._since <= car.hop / TICK_SECONDS + now.late + 5

    def _drifting(self, now: _Now, t: float) -> tuple[float, bool]:
        """The wheel ``t`` seconds into the drift it's in, and whether the key stays down: steered
        for its line as the drift turns, and let go on the spark it was begun for, or on the next
        where it still comes out right from that one."""
        car, drift = self.kart, self._drift
        steer = drift_wheel(car, self._key, now.lock, t)
        if drift is None or now.flying:
            return steer, False
        sparks = drift.sparks
        self._look -= 1
        if self.skill.chains > 0:
            # A driver that chains drifts holds one past a spark only while the boost carrying it
            # lasts to the next, all but its fall: drifting on unboosted for a later spark's longer
            # boost is slower than letting go for this one's and beginning the next drift. Every
            # spark short of the one a drift was tried for comes out right too.
            reached = sum(1 for spark in car.sparks if t >= spark + REACHED)
            if reached > 0:
                if reached >= self.skill.sparks or self._lasts(now) + car.fall * FADE < car.sparks[reached] - t:
                    return steer, False
                if reached >= sparks:
                    if not self._holds(now, reached + 1):
                        return steer, False
                    self._drift = replace(drift, sparks=reached + 1)
        elif t >= car.sparks[sparks - 1] + REACHED:
            if sparks < self.skill.sparks and self._holds(now, sparks + 1):
                self._drift = replace(drift, sparks=sparks + 1)
                return steer, True
            return steer, False
        if self._look <= 0:
            # Knocked off what it was tried with (by another kart, or its keys coming late): let go
            # on the spark it has, if it can't come out right from the one it's held for.
            self._look = PLANS
            if not self._holds(now, sparks):
                held = sum(1 for spark in car.sparks if t >= spark)
                return steer, held == 0 and self._holds(now, 1)
        return steer, True

    def _rising(self, now: _Now) -> bool:
        """Whether a boost just begun is still coming up to its full as its keys take hold: a hop
        begun then flies at the speed it had, which the boost would have raised on the ground."""
        boost = now.kart.boost
        return self.skill.chains > 0 and boost is not None and boost.t + now.lag < self.kart.rise

    def _lasts(self, now: _Now) -> float:
        """Seconds from when its keys take hold that the boost it's on stays at its full: less than
        none once it's falling, and none at all with no boost."""
        boost = now.kart.boost
        if boost is None:
            return -math.inf
        return self.kart.rise + boost.hold - boost.t - now.lag

    def _begun(self, now: _Now) -> Drift | None:
        """A drift to begin now, as tried on the model: a bend's, by the share of them it drifts,
        or one down a straight, by the share of them it chains, clear of the karts round it."""
        self._look -= 1
        if self._look > 0 or now.s < self._passed:
            return None
        self._look = PLANS
        skill, car = self.skill, self.kart
        chains = skill.chains > 0
        if skill.drifts <= 0 and not chains:
            return None
        drift = plan(
            self.line,
            self._at,
            self._model(now, None),
            now.swift,
            car,
            skill.sparks,
            LEANS if chains else (0.0,),
            self._hop(now, now.swift),
            self._grip,
        )
        if drift is None:
            return None
        bend = drift.bend >= BEND
        if not bend and (not chains or self._crowded(now)):
            return None
        if not self._takes(skill.drifts if bend else skill.chains, now.mood):
            self._passed = now.s + drift.run
            return None
        return drift

    def _holds(self, now: _Now, sparks: int) -> bool:
        """Whether the drift it's in, tried on the model from here, holds to spark ``sparks`` and
        comes out right."""
        drift = now.kart.drift
        return drift is not None and holds(
            self.line,
            self._at,
            self._model(now, drift.t + now.lag),
            now.swift,
            self.kart,
            self._key,
            sparks,
            self._grip,
        )

    def _model(self, now: _Now, t: float | None) -> Model:
        """The kart as the model runs it, where it will be by the time its keys take hold, in a
        drift ``t`` seconds old (None: none) that began with the turn its hop was leaned to."""
        k, drift = now.kart, self._drift
        began = -self._key * drift.lean * self.kart.air_turn if drift is not None else 0.0
        return Model(now.x, now.z, now.yaw, k.vel.x, k.vel.z, self._steer, 0.0, t, began)

    def _crowded(self, now: _Now) -> bool:
        """Whether another kart is abreast of it or close ahead, where a drift down a straight
        would swing out into the one or boost into the back of the other."""
        return any(r.ahead > -ABREAST and math.hypot(r.ahead, r.side - now.side) < TRAFFIC for r in now.rivals)

    def _drop_off(self, now: _Now) -> int | None:
        """Whether to hop now off where the road falls away from under it, for a flight it can
        trick in: the frame from the hop's to send the trick's press on, or None. A hop is
        worth it where the road falls away steeper than the kart is going down it, so far that it
        gets high enough over it to trick, for long enough for the press to be sure of it, with
        its line all but straight under the flight (in the air it hardly
        turns), nothing to fly off already, and no other kart in its way."""
        car, line, s = self.kart, self.line, now.s
        if s < self._dropped:
            return None
        up, g, speed = self._leap(now), car.gravity, now.pacing
        if up is None:
            return None
        y = now.kart.pos.y
        level = y - along(line.s, line.y, self._at, s)
        clear: float | None = None  # seconds into the flight it's high enough to trick
        t = 0.0
        while t < DROP_MOST:
            t += TICK_SECONDS
            road = along(line.s, line.y, self._at, min(line.s[-1], s + speed * t)) + level
            over = y + up * t - g * t * t / 2 - road
            if over <= 0:
                break
            if clear is None and over >= car.trick_hopped + DROP_SPARE:
                clear = t
        if clear is None or t - clear < DROP_WINDOW:
            return None
        run = speed * t
        if self._flight(s, run) or any(
            abs(self._turns(s, d)) > AIR_BEND for d in _steps(0.0, run + speed * DROP_AFTER, 3.0)
        ):
            return None
        # Pointing along its line, and coming down on the road, flying on the way it's going while
        # the road bends under it.
        on, lands = self._off(now.x + now.kart.vel.x * t, now.z + now.kart.vel.z * t)
        keep = car.width / 2 + EDGE
        if abs(wrap(now.yaw - now.bearing)) > DROP_AIM or not (
            keep - along(line.s, line.left, self._at, on) < lands < along(line.s, line.right, self._at, on) - keep
        ):
            return None
        if any(-ABREAST < r.ahead < run and abs(r.side - now.side) < car.width + 1 for r in now.rivals):
            return None
        if not self._takes(self.skill.drops, now.mood):
            self._dropped = s + run
            return None
        return max(DROP_PRESS + 1, round((clear - car.trick_early / 2) / TICK_SECONDS))

    def _dropping(self, now: _Now, steer: float) -> tuple[float, bool]:
        """The wheel and the key through a hop off a drop: the key down a moment for the hop and
        again for the trick, the wheel all but straight throughout, so neither the hop nor the
        landing begins a drift."""
        self._drop += 1
        f, at = self._drop, self._trick_at
        if f > at + DROP_PRESS and now.kart.grounded and not now.kart.hopping:
            self._drop = -1
            self._dropped = now.s + now.pacing * DROP_AFTER
        return _even(steer), f < DROP_PRESS or at <= f < at + DROP_PRESS

    def _leap(self, now: _Now) -> float | None:
        """m/s a hop begun now has it going up: the hop's on top of what the road's slope does, with
        some of the fall down one taken out, and none (None) up a climb as fast as the hop."""
        car, rising = self.kart, now.kart.vel.y
        hop = car.hop * car.gravity / 2
        return None if rising >= hop else rising + hop + min(car.hop_fall, max(0.0, -rising))

    def _hop(self, now: _Now, speed: float) -> float:
        """Seconds a hop begun now, at ``speed``, is in the air: longer where the road falls away
        under it, shorter where it steepens, and none where it climbs as fast as the hop."""
        car, line = self.kart, self.line
        up = self._leap(now)
        if up is None:
            return 0.0
        y = now.kart.pos.y
        level = y - along(line.s, line.y, self._at, now.s)
        t = 0.0
        while t < 2 * car.hop:
            t += TICK_SECONDS
            road = along(line.s, line.y, self._at, min(line.s[-1], now.s + speed * t))
            if y + up * t - car.gravity * t * t / 2 <= road + level:
                return t - TICK_SECONDS
        return t


def _pace(line: Line, skill: Skill, kart: Driven) -> list[float]:
    """How fast ``skill`` takes each point of a line: no faster than it holds the bend there, than
    keeps it on the ground over a crest it would be thrown wide of its line from, or than it could
    brake from for what's ahead."""
    n = len(line.x)
    grip = skill.grip * kart.grip
    fastest = kart.boosted * min(1.0, skill.pace * (1 + MOOD_PACE))
    pace = []
    for a in range(n):
        most = math.sqrt(grip / max(abs(line.k[a]), 1e-4))
        if line.lift[a] < fastest and _thrown(line, a, fastest, kart):
            most = min(most, line.lift[a] * CREST_SHARE)
        pace.append(most)
    for a in range(n - 2, -1, -1):
        pace[a] = min(pace[a], math.sqrt(pace[a + 1] ** 2 + 2 * BRAKING * (line.s[a + 1] - line.s[a])))
    return pace


def _thrown(line: Line, a: int, speed: float, kart: Driven) -> bool:
    """Whether a kart thrown into the air at point ``a`` of its line, at ``speed``, comes down off
    the road, or more than THROWN off its line where the road has no more room: it flies on the way
    it was going, rising or falling as the road was, while the line turns under it."""
    if a == 0:
        return False
    run = (line.s[a] - line.s[a - 1]) or 1.0
    ahead_x, ahead_z = (line.x[a] - line.x[a - 1]) / run, (line.z[a] - line.z[a - 1]) / run
    rising = (line.y[a] - line.y[a - 1]) / run * speed
    b = a + 1
    while b < len(line.x) - 1:
        t = (line.s[b] - line.s[a]) / speed
        if line.y[a] + rising * t - kart.gravity * t * t / 2 <= line.y[b]:
            break
        b += 1
    b = min(b, len(line.x) - 1)
    # Metres to the right of the line where it comes down: the line there is as far the other way
    # of the way it flies.
    side = (line.z[b] - line.z[a]) * ahead_x - (line.x[b] - line.x[a]) * ahead_z
    room = (line.right[b] if side > 0 else line.left[b]) - kart.width / 2 - LANDING_ROOM
    return abs(side) > max(THROWN, room)


def _even(steer: float) -> float:
    """The wheel held no further over than gives a hop, a drift or a trick a way."""
    return max(-EVEN, min(EVEN, steer))


def _steps(start: float, end: float, step: float) -> list[float]:
    return [start + step * k for k in range(int((end - start) / step) + 1)]


def _least(s: Sequence[float], values: Sequence[float], i: int, start: float, end: float) -> float:
    """The least of a value kept per point of a line from ``start`` metres along it to ``end``,
    looked for from point ``i`` on."""
    least = min(along(s, values, i, start), along(s, values, i, end))
    while i + 1 < len(s) and s[i + 1] < end:
        i += 1
        if s[i] > start:
            least = min(least, values[i])
    return least


def _unit(v: float) -> float:
    return max(-1.0, min(1.0, v))


def _unit01(v: float) -> float:
    return max(0.0, min(1.0, v))
