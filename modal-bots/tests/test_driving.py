from __future__ import annotations

import copy
import dataclasses
import itertools
import math
import random

from bots.racer_bot import form_of
from common import Kart, Vec3
from common.controls import TICK_SECONDS
from common.driving import Driver, Keys, skill
from common.map.karts import load_karts
from common.map.roads import load_roads
from common.protocol import Drift
from common.racing_line import Line, racing_line

ROAD = 10  # metres from a road's middle to its edge (ROAD_WIDTH in packages/shared/src/sim/outline.ts)


def _kart(pos: Vec3, yaw: float, speed: float, rescued: bool = False, drift: Drift | None = None) -> Kart:
    vel = Vec3(math.sin(yaw) * speed, 0, math.cos(yaw) * speed)
    return Kart("k1", "standard", "p1", pos, vel, yaw, True, False, False, drift, None, 0, rescued, 5)


def test_a_line_keeps_to_its_road_and_a_driver_follows_it() -> None:
    roads, car = load_roads(), load_karts().of("standard")
    track = roads.tracks // 2
    middle = roads.track(track)
    for skilled in (skill(0), skill(1)):
        line = racing_line(middle, skilled.shape, car)
        # On the road all the way, between its points too, but where it cuts a corner two roads
        # meet at: there, off it for no more than a second and a half's driving, of the two a race
        # allows. And shorter than the road's middle.
        ways = list(zip(line.x, line.y, line.z, strict=True))
        halfway = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2) for a, b in itertools.pairwise(ways)]
        off = [
            min(_off(x, z, a, b) for a, b in itertools.pairwise(middle.points) if abs((a.y + b.y) / 2 - y) < 4)
            for x, y, z in itertools.chain.from_iterable(zip(ways, halfway, strict=False))
        ]
        # A point or a halfway every metre and a half of the line.
        longest = 1.5 * max(
            (len(list(run)) for out, run in itertools.groupby(off, lambda d: d > ROAD - 0.5) if out), default=0
        )
        assert longest <= (1.5 * car.speed if skilled.shape.cut else 0)
        assert line.s[-1] < sum(math.dist((a.x, a.z), (b.x, b.z)) for a, b in itertools.pairwise(middle.points))

        # On its line and along it: the gas, and the wheel all but straight (for a driver that
        # doesn't chain drifts down a straight, which would hop at once).
        at = len(line.x) // 3
        yaw = math.atan2(line.x[at + 1] - line.x[at], line.z[at + 1] - line.z[at])
        on = Vec3(line.x[at], line.y[at], line.z[at])
        driver = Driver(line, dataclasses.replace(skilled, chains=0.0), car, random.Random(1))
        keys = driver.keys(_kart(on, yaw, 15), 0)
        assert keys.gas == 1 and abs(keys.steer) < 0.5
        # Off to its right, it steers left for it; and in Lakitu's hands it holds nothing.
        right = Vec3(on.x + math.cos(yaw) * 4, on.y, on.z - math.sin(yaw) * 4)
        assert driver.keys(_kart(right, yaw, 15), 0).steer < keys.steer - 0.2
        assert driver.keys(_kart(right, yaw, 0, rescued=True), 0) == Keys()

    # Two racers of one rating in one lobby aren't the same driver, and each is itself every time.
    one, other = (form_of(f"lobby/{name}", track, 150, 0.5) for name in ("bot 1", "bot 2"))
    assert one.skill != other.skill
    assert one.skill == form_of("lobby/bot 1", track, 150, 0.5).skill
    # Chaining drifts goes by the rating asked for alone (a race's top level, and the one under
    # it): every racer rated to does as much of it, whatever its form, and none rated under does any.
    top, under = (
        {form_of(f"lobby/bot {n}", track, 150, rating).skill.chains for n in (1, 2, 3)} for rating in (0.88, 0.685)
    )
    assert len(top) == 1 and min(top) > 0 and under == {0}


def _straight(fall: float = 0, road: float = ROAD, crest: float = 0) -> Line:
    """A straight road with nothing on it, the line down its middle: level as far as ``crest`` and
    falling by ``fall`` for each metre past it, with ``road`` metres of it either side of the line."""
    n = 100
    along = tuple(3.0 * i for i in range(n))
    return Line(
        x=(0.0,) * n,
        y=tuple(-fall * max(0, a - crest) for a in along),
        z=along,
        s=along,
        k=(0.0,) * n,
        gap=(False,) * n,
        lift=(math.inf,) * n,
        left=(road,) * n,
        right=(road,) * n,
    )


def test_a_driver_beside_a_climb_backs_up_to_its_foot_and_waits_for_lakitu_only_off_the_world() -> None:
    # On an island's floor beside its road, which climbs from 60 m along: he may never come there.
    driver = Driver(_straight(fall=-0.3, crest=60), skill(0.6), load_karts().of("standard"), random.Random(1))
    wedged = [driver.keys(_kart(Vec3(12, 0, 90), 0, 0), 0).gas for _ in range(120)]
    assert wedged[0] == 1 and wedged[-1] == -1
    back = [driver.keys(_kart(Vec3(12, 0, z), 0, -7), 0).gas for z in range(90, 20, -5)]
    assert back[0] == -1 and back[-1] == 1
    assert driver.keys(_kart(Vec3(12, -10, 30), 0, 0), 0) == Keys()


def test_the_best_chain_drifts_down_a_straight() -> None:
    car = load_karts().of("standard")
    line = _straight()
    at = Vec3(0, 0, 60)
    # A driver short of the best leaves the drift key be down it.
    assert Driver(line, skill(0.7), car, random.Random(1)).keys(_kart(at, 0, 15), 0) == Keys(gas=1)

    # Nor does the best with a kart close ahead of it, though one behind is no matter.
    best = Driver(line, skill(1), car, random.Random(1))
    assert not best.keys(_kart(at, 0, 15), 0, 0, (_kart(Vec3(1, 0, 70), 0, 15),)).drift
    best = Driver(line, skill(1), car, random.Random(1))
    # It hops at once, the press giving the hop its way, and holds the wheel against that way
    # through the hop, so the drift it lands in brings it back onto its line.
    keys = [best.keys(_kart(at, 0, 15), 0) for _ in range(3)]
    way = int(keys[0].steer)
    assert all(k.drift for k in keys) and abs(way) == 1 and keys[-1].steer * way < 0
    best = Driver(line, skill(1), car, random.Random(1))
    best.keys(_kart(at, 0, 15), 0)
    assert best.keys(_kart(at, 0, 15, drift=Drift(way, 0.5)), 0) == Keys(gas=1, steer=-way, drift=True)
    assert not copy.deepcopy(best).keys(_kart(at, 0, 15, drift=Drift(-way, 0.6)), 0).drift
    assert not best.keys(_kart(at, 0, 15, drift=Drift(way, car.sparks[0] + 0.1)), 0).drift


def test_a_driver_goes_round_a_kart_it_catches_and_lifts_behind_one_it_cant() -> None:
    car = load_karts().of("standard")
    me, slow = _kart(Vec3(0, 0, 60), 0, 16), (_kart(Vec3(0, 0, 73), 0, 8),)
    # A kart ahead on its line, a second and more off at the rate it's catching it: the best go
    # round it, out of its way well before they're on it, where the least haven't seen it yet.
    sides = []
    for rating in (0, 1):
        driver = Driver(_straight(), skill(rating), car, random.Random(1))
        keys = [driver.keys(me, 0, 0, slow) for _ in range(10)]
        assert all(k.gas == 1 for k in keys)
        sides.append(abs(driver.traffic.side))
    assert sides[0] == 0 and sides[1] > car.width
    # With no road to go round it on, it lifts, and brakes as it closes.
    hemmed = Driver(_straight(road=car.width), skill(1), car, random.Random(1))
    assert hemmed.keys(me, 0, 0, (_kart(Vec3(0, 0, 66), 0, 8),)).gas == -1


def test_the_better_hop_off_a_drop_and_trick() -> None:
    car = load_karts().of("standard")
    # Down an even fall a hop alone gets no higher than a trick asks for, so one that chains no
    # drifts leaves the key be. Where the road drops away from level, the best hop off it, the
    # wheel all but straight, and press again for the trick once they're clear of the road; the
    # least drive on down it.
    even = _kart(Vec3(0, -2.4, 12), 0, 20)
    down = dataclasses.replace(even, vel=Vec3(0, -4, 20))
    assert not Driver(_straight(fall=0.2), skill(0.6), car, random.Random(1)).keys(down, 0).drift
    line = _straight(fall=0.3, crest=63)
    at = Vec3(0, 0, 60)
    assert not Driver(line, skill(0.3), car, random.Random(1)).keys(_kart(at, 0, 20), 0).drift
    best = Driver(line, skill(1), car, random.Random(1))
    keys = [best.keys(_kart(at, 0, 20), 0)]
    up = Kart("k1", "standard", "p1", at, Vec3(0, 4, 20), 0, False, True, False, None, None, 0, False, 5)
    keys += [best.keys(up, 0) for _ in range(30)]
    presses = [i for i, k in enumerate(keys) if k.drift and (i == 0 or not keys[i - 1].drift)]
    assert len(presses) == 2 and presses[1] * TICK_SECONDS < car.hop
    assert all(abs(k.steer) < 0.3 for k in keys)


def _off(x: float, z: float, a: Vec3, b: Vec3) -> float:
    ux, uz = b.x - a.x, b.z - a.z
    along = max(0.0, min(1.0, ((x - a.x) * ux + (z - a.z) * uz) / (ux * ux + uz * uz)))
    return math.hypot(x - a.x - ux * along, z - a.z - uz * along)
