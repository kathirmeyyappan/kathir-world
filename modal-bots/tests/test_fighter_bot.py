from __future__ import annotations

import math
import random
from dataclasses import astuple

from bots.fighter_bot import Fighter, sides_of
from common import (
    Vec3,
    driving,
    flight,
    load_bodies,
    load_ground,
    load_karts,
    load_roads,
    load_solids,
    trip,
)
from common.fighting import ARMS, BEST, WORST, Aim, believed, skill, temper, vantage
from common.protocol import Player, player

from tests.helpers import player as player_json


def test_a_fighter_is_as_good_as_its_rating_and_its_own_kind_every_time() -> None:
    # Skill goes from the worst there is to the best with its rating, every part of it.
    assert skill(-1) == skill(0) == WORST and skill(1) == skill(2) == BEST
    ratings = [skill(r / 10) for r in range(11)]
    for i, (worst, best) in enumerate(zip(astuple(WORST), astuple(BEST), strict=True)):
        values = [astuple(s)[i] for s in ratings]
        assert values == sorted(values, reverse=worst > best), "each part of it moves one way with the rating"
    # A fighter's temper is its dice's, the same every time, and over enough of them every weapon
    # is someone's favourite and they aren't all as bold.
    assert temper(random.Random("room/bot 1")) == temper(random.Random("room/bot 1"))
    tempers = [temper(random.Random(f"room/bot {n}")) for n in range(60)]
    assert {t.arms[0] for t in tempers} == set(ARMS)
    assert all(arm in ARMS for t in tempers for arm in t.arms)
    assert all("sniper" in t.arms for t in tempers), "each with a rifle for someone out of reach"
    assert min(t.nerve for t in tempers) < 0.3 and max(t.nerve for t in tempers) > 0.8
    # Each weapon suits its own range and target: a bullet not from right on top of someone, a
    # rifle from further still, nothing past its reach, and ice only someone who isn't chilled.
    gun, rifle, flames, ice = (ARMS[arm] for arm in ("gun", "sniper", "flamethrower", "ice-blower"))
    assert gun.suits(10, False) and not gun.suits(2, False) and not gun.suits(25, False)
    assert rifle.suits(60, False) and not rifle.suits(10, False)
    assert flames.suits(2, False) and not flames.suits(25, False)
    assert ice.suits(8, False) and not ice.suits(8, True)
    assert gun.suits(15, False) and not gun.suits(15, False, 1.4), "nor with room to spare"


def test_its_aim_holds_someone_stood_still_and_loses_whoever_turns() -> None:
    eye, mark = Vec3(0, 1.7, 0), Vec3(0, 1.2, 12)

    def off_the_mark(of: float, seed: int) -> float:
        """How far off the mark an aim of that rating is, on average, once it has come round."""
        aim = Aim(skill(of), random.Random(seed), yaw=1.5)
        offs = []
        for tick in range(90):
            aim.swing(eye, mark)
            if tick >= 30:
                offs.append(aim.off(eye, mark))
        return sum(offs) / len(offs)

    best = sum(off_the_mark(1, seed) for seed in range(5)) / 5
    worst = sum(off_the_mark(0, seed) for seed in range(5)) / 5
    assert best < 0.02 and worst > 0.05, "on a body 12 m off for the best, and wide of it for the worst"

    # Someone walking steadily is believed where they are by whoever leads them all the way, and
    # a third of a second behind by whoever doesn't; someone who has just turned is believed
    # where they'd have been.
    steady = [{"p": Vec3(0.25 * t, 1.7, 10)} for t in range(16)]
    assert believed(steady, "p", lag=0.3, lead=1).x == steady[-1]["p"].x  # type: ignore[union-attr]
    assert believed(steady, "p", lag=0.3, lead=0).x == steady[-10]["p"].x  # type: ignore[union-attr]
    turned = [*steady[:-4], *({"p": Vec3(steady[-5]["p"].x - 0.25 * t, 1.7, 10)} for t in range(1, 5))]
    assert believed(turned, "p", lag=0.3, lead=1).x > turned[-1]["p"].x + 1  # type: ignore[union-attr]


def test_a_game_gives_it_its_side() -> None:
    # A team lists a person by their id and one of the game's bots by its key, come or not.
    bots = [{"key": "bot:0", "level": 1, "id": "p2"}, {"key": "bot:1", "level": 5, "id": None}]
    lobby = {"mode": "shootout", "phase": "lobby", "teams": [["p1", "bot:1"], ["bot:0", "p3"]], "bots": bots}
    assert sides_of(lobby) == {} == sides_of({"mode": "freeplay", "phase": None, "bots": []})
    assert sides_of({**lobby, "phase": "results"}) == {}, "its sides are the game's while it's played"
    assert sides_of({**lobby, "phase": "playing"}) == {"p1": 0, "p2": 1, "p3": 1}


def test_it_changes_its_mind_as_things_happen_to_it_and_one_of_a_side_lurks() -> None:
    maps = (load_ground(), load_solids(), load_bodies(), load_roads(), load_karts())
    # By a keep, where there's somewhere out of the sight of whoever it's against.
    me = player({**player_json("p5"), "bot": True, "pos": {"x": -60, "y": 1.7, "z": 50}})
    mate = player({**player_json("p2"), "bot": True})
    rifled = player({**player_json("p3"), "item": {"id": "sniper", "locked": False, "fuel": None}})
    foe = player({**player_json("p9"), "pos": {"x": 60, "y": 1.7, "z": 0}})

    def plans(seed: str, allies: list[Player], fear: float = 0.0, against: Player = foe) -> list[str]:
        """What a fighter takes up, each of many times it's given pause, feeling so afraid."""
        fighter, drawn = Fighter(*maps, seed, level=3), list[str]()
        for tick in range(0, 40 * 600, 600):
            fighter.fear, fighter.boredom = fear, 0.0
            fighter._choose(me, allies, [against], "a new life", tick)
            drawn.append(fighter.plan)
        return drawn

    for n in range(8):
        seed = f"room/bot {n}"
        sided, alone, covered = plans(seed, [mate]), plans(seed, []), plans(seed, [rifled])
        # It takes up more than one thing, bands only with a side to band with, flanks only while
        # they're in a fight, and never lurks or roosts while one of its own has a rifle out.
        assert len(set(sided)) >= 3
        assert "band" not in alone and "band" in sided
        assert "flank" not in sided
        assert "lurk" not in covered and "roost" not in covered
        # Frightened, it hunts less and goes to its own side or out of sight more.
        scared = plans(seed, [mate], fear=1.5)
        assert scared.count("hunt") < sided.count("hunt")
        assert scared.count("band") + scared.count("skulk") > sided.count("band") + sided.count("skulk")
    assert any("lurk" in plans(f"room/bot {n}", [mate]) for n in range(8))
    fighting = player({**player_json("p2"), "bot": True, "pos": {"x": -20, "y": 1.7, "z": 30}})
    held = player({**player_json("p9"), "pos": {"x": -10, "y": 1.7, "z": 20}})
    assert any("flank" in plans(f"room/bot {n}", [fighting], against=held) for n in range(8))

    # A roost is out on the roads, a drive from where it stands near a road out, and sees them;
    # from the middle of the floor, a long walk from any road out, there's none.
    fighter, them = (
        Fighter(*maps, "room/bot 0", level=5),
        player({**player_json("p9"), "pos": {"x": 20, "y": 1.7, "z": -10}}),
    )
    roost = fighter._roost_for(me, [them])
    assert roost is not None and maps[0].node_at(roost) is None
    assert math.hypot(roost.x - me.pos.x, roost.z - me.pos.z) >= trip.FAR
    assert maps[1].clear(Vec3(roost.x, roost.y + 1.7, roost.z), Vec3(20, 1.2, -10))
    assert fighter._roost_for(player({**player_json("p5"), "pos": {"x": 0, "y": 1.7, "z": 0}}), [them]) is None

    # It keeps to what it's about until something gives it pause, and nothing short of a fright
    # does while it's only just taken it up.
    fighter = Fighter(*maps, "room/bot 0", level=3)
    fighter._choose(me, [mate], [foe], "a new life", 0)
    plan = fighter.plan
    fighter._fought = True
    fighter._reconsider(me, [mate], [foe], None, 30)  # a fight over, a second in
    assert fighter.plan == plan and fighter._plan_since == 0
    fighter.fear = 5.0
    fighter._reconsider(me, [mate], [foe], None, 60)
    assert fighter.why == "a fright"


def test_a_long_way_along_the_roads_is_one_to_drive() -> None:
    maps, driver = (load_roads(), load_ground(), load_karts()), driving.skill(0.5)
    middle, keep, west, crossroads = Vec3(0, 0, 0), Vec3(-57, 0, -70), Vec3(-700, 0, 5), Vec3(-372, 0, 10)
    # From the buildings' floor to an island: boarded past the walked floor, where its road is
    # clear of the building it ends under, and driven to the island.
    out = trip.plan(*maps, middle, west, driver)
    assert out is not None and maps[1].node_at(out.board) is None
    assert out.end.x < -690 and 500 < out.line.s[-1] < 800
    assert abs(out.heading + 1.5708) < 0.2, "facing down the road it boards on"
    # Back from one, it boards where it stands; between two spots on the walked floor, or to
    # somewhere near, it walks.
    back = trip.plan(*maps, crossroads, keep, driver)
    assert back is not None and abs(back.board.x - crossroads.x) < 10
    assert trip.plan(*maps, Vec3(100, 0, 0), keep, driver) is None
    assert trip.plan(*maps, crossroads, Vec3(-300, 0, 0), driver) is None


def test_a_hop_goes_up_over_and_down_where_nothing_is_in_its_way() -> None:
    solids = load_solids()
    roof = Vec3(-69, 20, 72)  # on a keep's roof, by its rail
    # From outside the keep: up past the roof, across and down onto it, a step from the rail.
    hop = flight.plan(solids, Vec3(-79, 0, 66), roof)
    assert hop is not None and 22 < hop.top < 30
    assert hop.goal.y == roof.y and abs(hop.goal.x - roof.x) + abs(hop.goal.z - roof.z) <= flight.BESIDE
    # From under the roof there's none, nor into a building, nor to anywhere a tank won't reach.
    assert flight.plan(solids, Vec3(-52, 0, 76), roof) is None
    assert flight.plan(solids, Vec3(-79, 0, 66), Vec3(-52, 0, 76)) is None
    assert flight.plan(solids, Vec3(40, 0, 0), roof) is None


def test_a_vantage_is_the_nearest_spot_that_sees_them() -> None:
    ground, solids = load_ground(), load_solids()
    spots = random.Random(7).sample(ground.lookouts, 400)
    middle, me = Vec3(0, 1.1, 0), Vec3(60, 21.7, 60)

    def eye(spot: int) -> Vec3:
        return Vec3(ground.nodes[spot].x, ground.nodes[spot].y + 1.7, ground.nodes[spot].z)

    def off(spot: int) -> float:
        return sum(
            (a - b) ** 2 for a, b in zip((eye(spot).x, eye(spot).y, eye(spot).z), (me.x, me.y, me.z), strict=True)
        )

    seeing = [spot for spot in spots if solids.clear(eye(spot), middle)]
    assert seeing and len(seeing) < len(spots), "some of them see the middle of the floor, and most don't"
    assert vantage(ground, solids, spots, me, [middle]) == min(seeing, key=off)
    blind = [spot for spot in spots if spot not in seeing]
    assert vantage(ground, solids, blind, me, [middle]) is None
