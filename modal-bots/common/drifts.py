"""Drifts tried before they're begun: each drift a driver could begin now is run on a model of its
kart along its line (the hop, the drift steered as the driver steers one, let go on a spark, and a
moment of driving on after it), and the one it takes holds to the most sparks that still keep the
kart on the road and bring it out pointing the way its line goes. So a drift is begun as soon as
one would come out right, a bend's ahead of the bend and one down a straight as soon as the last
has been let go, and held for as long as the road it's on has room for.

The model is the kart's own step (packages/shared/src/sim/vehicles/kart.ts) on the flat, at the
speed it's going: the wheel following the keys, the nose turned by the wheel or by the drift
(biting as it lands and then settling), a share of that in the air, and the tires taking back
what it slides sideways, as little as the ice holds wherever the driver reads it (``Grip``).
"""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass

from .controls import TICK_SECONDS
from .map.karts import Driven
from .racing_line import Line, along, wrap

STEP = 2 * TICK_SECONDS  # seconds a step of the model
REACHED = 0.05  # seconds past a spark's that a drift is held, so the spark is surely its own
AIM = 0.3  # radians, the most its nose may be off the way its line runs as it lets go
SPARE = 0.2  # metres of road it keeps between its side and the road's edge
AFTER = 0.6  # seconds the model drives on for after letting go, to see it keeps to the road
# Of the wheel, against the drift's way: how far over it may be held through the hop after the
# press, turning the nose against the way so the drift brings it back onto its line.
LEANS = (0.0, 0.25, 0.5, 0.75, 1.0)

# What the ground holds a kart's tires to, m/s², at a point of its line and metres to its right:
# less than they hold where there's ice, and anything more where there isn't.
Grip = Callable[[int, float], float]


def sure(a: int, side: float) -> float:
    return math.inf


@dataclass(frozen=True, slots=True)
class Drift:
    """A drift to begin: its way (1 right, -1 left), the wheel held against that way through the
    hop (``lean``), how many sparks it's held for, the share of the kart's full turn its line takes
    its way through it on average (``bend``), and the metres along the line from where it's begun
    to where it's let go (``run``)."""

    way: int
    lean: float
    sparks: int
    bend: float
    run: float


@dataclass(slots=True)
class Kart:
    """A kart as the model runs it: where it is and which way its nose points, its velocity across
    the ground, its wheel, the seconds left of its hop, and its drift's seconds on the ground and
    the turn it began with (``t`` None for no drift)."""

    x: float
    z: float
    yaw: float
    vx: float
    vz: float
    wheel: float
    air: float
    t: float | None = None
    began: float = 0.0


def aim(
    line: Line, i: int, s: float, x: float, z: float, yaw: float, speed: float, turn: float, side: float = 0.0
) -> float:
    """The turn, as a share of its tightest (``turn``, metres), that takes a kart at (x, z) with
    its nose at ``yaw``, ``s`` metres along its line (on its stretch from point ``i``), to a point
    of the line a little way ahead, further the faster it goes, or ``side`` metres to its right."""
    total = line.s[-1]
    ahead = min(total, s + max(6.0, min(15.0, 3 + speed * 0.4)))
    tx, tz = along(line.s, line.x, i, ahead), along(line.s, line.z, i, ahead)
    if side != 0:
        ux = along(line.s, line.x, i, min(total, ahead + 1)) - along(line.s, line.x, i, ahead - 1)
        uz = along(line.s, line.z, i, min(total, ahead + 1)) - along(line.s, line.z, i, ahead - 1)
        run = math.hypot(ux, uz) or 1.0
        tx, tz = tx + uz / run * side, tz - ux / run * side
    off = wrap(math.atan2(tx - x, tz - z) - yaw)
    return 2 * math.sin(off) * turn / max(math.hypot(tx - x, tz - z), 1.0)


def drift_wheel(car: Driven, way: int, lock: float, t: float) -> float:
    """The wheel that gives a drift ``way``, ``t`` seconds in, the turn ``lock`` (a share of the
    kart's tightest), or as near it as a drift turns."""
    want = lock * way / car.bites(t)
    spread = car.drift_tight - car.drift_neutral if want >= car.drift_neutral else car.drift_neutral - car.drift_wide
    return way * max(-1.0, min(1.0, (want - car.drift_neutral) / spread))


def plan(
    line: Line,
    i: int,
    kart: Kart,
    speed: float,
    car: Driven,
    sparks: int,
    leans: Sequence[float],
    hop: float,
    grip: Grip = sure,
) -> Drift | None:
    """The drift to begin now with ``kart``, seen at point ``i`` of its line, going at ``speed``,
    its hop ``hop`` seconds in the air (none up a climb as fast as a hop): of every way and lean,
    the one holding to the most of ``sparks`` that keeps it on the road and lets go pointing along
    its line, the straighter of two; or None where none does."""
    best: tuple[int, float] | None = None
    chosen: Drift | None = None
    for way in (1, -1):
        for lean in leans:
            run = _run(line, i, _copy(kart), speed, car, way, lean, sparks, hop, grip)
            if run is None:
                continue
            held, astray, bend, length = run
            if best is None or (held, -astray) > best:
                best, chosen = (held, -astray), Drift(way, lean, held, bend, length)
            if held == sparks and astray < AIM / 3:
                return chosen
    return chosen


def holds(line: Line, i: int, kart: Kart, speed: float, car: Driven, way: int, sparks: int, grip: Grip = sure) -> bool:
    """Whether the drift ``kart`` is in, its way ``way``, holds to spark ``sparks`` and comes out
    right."""
    run = _run(line, i, _copy(kart), speed, car, way, 0.0, sparks, 0.0, grip)
    return run is not None and run[0] >= sparks


def _copy(k: Kart) -> Kart:
    return Kart(k.x, k.z, k.yaw, k.vx, k.vz, k.wheel, k.air, k.t, k.began)


def _run(
    line: Line, i: int, k: Kart, speed: float, car: Driven, way: int, lean: float, sparks: int, hop: float, grip: Grip
) -> tuple[int, float, float, float] | None:
    """Runs a drift ``way`` on the model from ``k``, begun with a press now unless ``k`` is in one
    already (a hop ``hop`` seconds long, or none: the drift at once): the most sparks up to
    ``sparks`` it holds to and comes out right from, how far off its line's way its nose is as it
    lets go on the last of them, the share of its full turn its line takes its way through it on
    average, and the metres along the line to there; None where it holds to none."""
    a, s, side = _project(line, i, k.x, k.z)
    s0 = s
    # Sparks a drift already in has got past count as held: it's let go on none of them.
    held = 0 if k.t is None else sum(1 for spark in car.sparks[: sparks - 1] if k.t >= spark + REACHED)
    astray, length = 0.0, 0.0
    bends, n = 0.0, 0
    pressed = k.t is None
    if pressed and hop > 0:
        k.air = hop
    elif pressed:
        k.t, k.began = 0.0, k.wheel
    while True:
        if k.t is None and k.air > 0:
            # The press gives the hop its way; then the wheel is held against it, by its lean.
            steer = float(way) if pressed else -way * lean
            pressed = False
        else:
            lock = aim(line, a, s, k.x, k.z, k.yaw, speed, car.radius(speed))
            steer = drift_wheel(car, way, lock, k.t or 0.0)
        _step(k, steer, speed, car, way, grip(a, side))
        a, s, side = _project(line, a, k.x, k.z)
        if not _on(line, a, side, car) or line.gap[a] or line.lift[a] < car.boosted + 2:
            break
        if k.t is None:
            continue
        bends += line.k[a] * car.turn * way
        n += 1
        if held < sparks and k.t >= car.sparks[held] + REACHED:
            off = abs(wrap(k.yaw - _bearing(line, a)))
            if off > AIM or not _after(line, a, _copy(k), speed, car, grip):
                break
            held, astray, length = held + 1, off, s - s0
            if held == sparks:
                break
    if held == 0:
        return None
    return held, astray, bends / max(n, 1), length


def _after(line: Line, a: int, k: Kart, speed: float, car: Driven, grip: Grip) -> bool:
    """Whether a kart let go of its drift as ``k`` is keeps to the road, steered as a driver steers,
    for the next AFTER seconds."""
    k.t = None
    t = 0.0
    a, s, side = _project(line, a, k.x, k.z)
    while t < AFTER:
        steer = max(-1.0, min(1.0, aim(line, a, s, k.x, k.z, k.yaw, speed, car.radius(speed))))
        _step(k, steer, speed, car, 0, grip(a, side))
        a, s, side = _project(line, a, k.x, k.z)
        if not _on(line, a, side, car):
            return False
        t += STEP
    return True


def _step(k: Kart, steer: float, speed: float, car: Driven, way: int, ground: float) -> None:
    """A step of the model: the wheel after the keys, the nose turned by it or the drift, the
    tires taking back what slides sideways, no faster than the ``ground`` holds them, and the hop
    and the drift counted on."""
    k.wheel += max(-car.wheel * STEP, min(car.wheel * STEP, steer - k.wheel))
    if k.t is not None:
        into = way * k.wheel
        through = min(1.0, k.t / car.bite_rise)
        tight = (
            car.drift_neutral
            + (car.drift_neutral - car.drift_wide if into < 0 else car.drift_tight - car.drift_neutral) * into
        )
        lock = k.began + (way * tight * car.bites(k.t) - k.began) * through * through * (3 - 2 * through)
    else:
        lock = k.wheel
    if k.air > 0:
        lock *= car.air_turn
    forward = k.vx * math.sin(k.yaw) + k.vz * math.cos(k.yaw)
    k.yaw += lock * min(forward, car.speed) / car.turn * STEP
    if k.air <= 0:
        # On the ground: on at its speed along its nose, and what it slides across taken back.
        across = k.vx * math.cos(k.yaw) - k.vz * math.sin(k.yaw)
        across -= math.copysign(min(abs(across), min(car.grip, ground) * STEP), across)
        k.vx = speed * math.sin(k.yaw) + across * math.cos(k.yaw)
        k.vz = speed * math.cos(k.yaw) - across * math.sin(k.yaw)
    k.x += k.vx * STEP
    k.z += k.vz * STEP
    if k.air > 0:
        k.air -= STEP
        if k.air <= 0 and way != 0:
            k.t, k.began = 0.0, lock
    elif k.t is not None:
        k.t += STEP


def _project(line: Line, i: int, x: float, z: float) -> tuple[int, float, float]:
    """The stretch of the line, from point ``i`` on, that (x, z) is beside: the point it begins at,
    the metres along the line, and the metres to its right."""
    n = len(line.s)
    best, at, share = math.inf, i, 0.0
    for a in range(max(0, i - 1), min(n - 2, i + 6) + 1):
        ux, uz = line.x[a + 1] - line.x[a], line.z[a + 1] - line.z[a]
        t = max(0.0, min(1.0, ((x - line.x[a]) * ux + (z - line.z[a]) * uz) / ((ux * ux + uz * uz) or 1.0)))
        d = math.hypot(x - line.x[a] - ux * t, z - line.z[a] - uz * t)
        if d < best - 1e-9:
            best, at, share = d, a, t
    ux, uz = line.x[at + 1] - line.x[at], line.z[at + 1] - line.z[at]
    side = math.copysign(best, (x - line.x[at]) * uz - (z - line.z[at]) * ux)
    return at, line.s[at] + (line.s[at + 1] - line.s[at]) * share, side


def _bearing(line: Line, a: int) -> float:
    return math.atan2(line.x[a + 1] - line.x[a], line.z[a + 1] - line.z[a])


def _on(line: Line, a: int, side: float, car: Driven) -> bool:
    """Whether a kart ``side`` metres to the right of its line at point ``a`` is on the road there,
    with SPARE to spare, or where the line cuts a corner off the road, within a kart's width of it."""
    keep = car.width / 2 + SPARE
    return min(keep - line.left[a], -car.width) < side < max(line.right[a] - keep, car.width)
