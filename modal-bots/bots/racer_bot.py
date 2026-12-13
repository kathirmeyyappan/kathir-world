"""Race: whenever the room's game is a race and this bot is sat in a kart on its grid, drive it
down the track to the line, as well as the game rates it (``common.driving``): from keeping to the
middle of the road, short of flat out, and braking behind whoever it comes up on, to the whole road
for its line, a drift through every bend, drift after drift down the straights, a trick off every
flight and every drop, and a way round whoever is in front of it, seen coming from far back.

No two racers of one rating race alike. Each has a talent of its own, the same all through a
lobby, that sets it a little above or below its rating, so one of them is the one to beat; a nerve,
the same all through a lobby too, for leaning on whoever is beside it; a day it's having, from one
race to the next; a mood that warms and cools through a race, and with it its pace and how many of
its chances it takes; and a line a little its own. On a day that lays ice on the roads, the
better read where it lies and keep off it in the bends, as ``common.driving`` says. All of it comes from dice seeded by where it is and what it's called, so a race could be
run again as it was.

The room seats its racers and holds them on the grid, lets them go, sets a kart that leaves the
track back on it, and takes them out of their karts once they're over the line, so the bot only
drives: a frame for every snapshot, which keeps its keys a tick behind what it sees. A track's line
is worked out off the event loop, once for every bot in the process that takes the same one.
"""

from __future__ import annotations

import asyncio
import math
import random
import threading
import time
from collections.abc import Mapping
from dataclasses import dataclass, replace
from functools import lru_cache
from typing import Any

from common import (
    Controls,
    RoomConnectionError,
    Snapshot,
    Vec3,
    WorldState,
    connect,
    load_ice,
    load_karts,
    load_roads,
    log_message,
)
from common.controls import TICK_RATE
from common.deployment import validate_duration
from common.driving import Driver, Keys, skill
from common.racing_line import Line, Shape, racing_line

MOST_LATE = 10  # ticks: the most a driver allows for between what it sees and its keys being taken
# How good a racer its game's least level asks for and its most, of all a driver can be: short of
# both ends, since each racer has form of its own either side of what it's asked for.
RATINGS = (0.1, 0.88)
UNRATED = 0.5  # the rating of a racer no game brought
# Of the whole range of skill: how far a racer's talent sets it from its rating, and how far the
# day it's having sets it from that.
TALENT = 0.1
DAY = 0.05
NERVE = (0, 2)  # times its skill's share of chances to lean on a kart beside it, the least and most
NARROWER = (0, 0.5, 1)  # metres its line may keep nearer the middle than its skill's
# The metres from the middle a line keeps within along the road and round a corner, through a race
# that the day's ice lies on (sim/ice.ts): the ice keeps to the road's sides, and a kart that slides
# off its line there is over the edge before it has its grip back.
ICY = (6.5, 7.0)
ICY_SECONDS = 180  # how far into a race it looks for the day's ice: longer than one runs
# A mood is two waves, a long one and a short one over it: the seconds each takes, least and most.
LONG = (14, 26)
SHORT = (5, 9)

_building = threading.Lock()


@lru_cache(maxsize=64)
def _line(track: int, shape: Shape, kart: str) -> Line:
    return racing_line(load_roads().track(track), shape, load_karts().of(kart))


def line_of(track: int, shape: Shape, kart: str) -> Line:
    """The line of ``shape`` along race track ``track`` for a kart of that kind, worked out once
    however many ask for it at once: the bots of a race all want theirs as it's set up."""
    with _building:
        return _line(track, shape, kart)


@dataclass(frozen=True, slots=True)
class Race:
    """A race as one racer drives it: its driver, the tick the grid is let go, and its mood's two
    waves, each the seconds it takes and where in it the race begins."""

    driver: Driver
    go: int
    waves: tuple[tuple[float, float], tuple[float, float]]

    def mood(self, tick: int) -> float:
        """Its mood at ``tick``, from -1 (cold) to 1 (hot)."""
        t = (tick - self.go) / TICK_RATE
        (long, a), (short, b) = self.waves
        return 0.6 * math.sin(2 * math.pi * (t / long + a)) + 0.4 * math.sin(2 * math.pi * (t / short + b))


def race_of(seed: str, track: int, go: int, kart: str, rating: float, iced: bool = False) -> Race:
    """The race the racer seeded ``seed`` (where it is and what it's called) drives on race track
    ``track``, let go at tick ``go``, rated ``rating`` (0 the least there is to 1 the most), with
    the day's ice on the roads through it or not."""
    dice = random.Random(f"{seed}/{track}/{go}")
    # Its line and whether it chains drifts are its rating's, the same for every racer rated so
    # (but for how much of the road's width it leaves): its talent and its day move how well it
    # drives, not what it has learned to do, and a grid of one level works out a few lines between
    # them, not one each.
    rated = skill(rating)
    shape = replace(rated.shape, width=rated.shape.width - dice.choice(NARROWER))
    if iced:
        shape = replace(shape, width=min(shape.width, ICY[0]), most=min(shape.most, ICY[1]))
    character = random.Random(seed)
    rating += character.uniform(-TALENT, TALENT) + dice.uniform(-DAY, DAY)
    skilled = replace(skill(rating), shape=shape, chains=rated.chains)
    manners = skilled.manners
    skilled = replace(skilled, manners=replace(manners, shoves=manners.shoves * character.uniform(*NERVE)))
    waves = ((dice.uniform(*LONG), dice.random()), (dice.uniform(*SHORT), dice.random()))
    driver = Driver(line_of(track, skilled.shape, kart), skilled, load_karts().of(kart), dice, load_ice())
    return Race(driver, go, waves)


def icy(game: Mapping[str, Any], go: int) -> bool:
    """Whether the day's ice lies on the roads at any time through the race the game lets go at
    tick ``go``."""
    scenery = game.get("scenery")
    return isinstance(scenery, Mapping) and any(
        load_ice().at(scenery, go + t * TICK_RATE) for t in range(0, ICY_SECONDS, 10)
    )


class Racer:
    """What this bot holds each tick of the room's game: nothing unless it's sat in a kart in a
    race, and then what its driver says."""

    def __init__(self, seed: str):
        self.races = 0  # how many it has driven in
        self._seed = seed
        self._racing: tuple[int, int] | None = None  # the race it's set up for: its track, and the tick it's let go at
        self._race: asyncio.Task[Race] | None = None

    def keys(self, state: WorldState, sent: int) -> Keys:
        """The keys for the frame after number ``sent``."""
        me, kart, race = state.me, state.kart, state.game.get("round")
        if me is None or kart is None or not isinstance(race, Mapping) or race["over"] is not None:
            return Keys()
        if me.id in race["finished"] or me.id in race["out"]:
            return Keys()
        if self._racing != (race["track"], race["go"]) or self._race is None:
            self._racing = (race["track"], race["go"])
            self.races += 1
            rating = state.rating(RATINGS, UNRATED)
            self._race = asyncio.create_task(
                asyncio.to_thread(
                    race_of, self._seed, race["track"], race["go"], kart.kart, rating, icy(state.game, race["go"])
                )
            )
        late = max(0, min(MOST_LATE, sent - me.last_seq))
        if state.tick + late < race["go"]:
            # On the gas through the count, as a person is: the room lets every kart with it down
            # go on the same tick, however late its keys.
            return Keys(gas=1)
        if not self._race.done():
            return Keys()
        mine = self._race.result()
        others = tuple(other for other in state.karts.values() if other is not kart)
        scenery = state.game.get("scenery")
        ice = load_ice().at(scenery, state.tick + late) if isinstance(scenery, Mapping) else None
        return mine.driver.keys(kart, late, mine.mood(state.tick), others, ice)


async def run_racer_bot(
    room: str,
    name: str = "racer-bot",
    seconds: float = 300,
    *,
    lobby_url: str | None = None,
    direct_ws_url: str | None = None,
    spawn: Vec3 | None = None,
    avatar: str | None = None,
) -> dict[str, Any]:
    validate_duration(seconds)
    connect_started = time.monotonic()
    connection = await connect(lobby_url, room, name, direct_url=direct_ws_url, spawn=spawn, avatar=avatar)
    connected_at = time.monotonic()
    state = WorldState(connection.welcome, connection.room)
    controls = Controls(connection)
    racer = Racer(f"{room}/{name}")
    completed = False
    log_message(name, "joined room", player_id=connection.id, room=connection.room)

    try:
        async with asyncio.timeout(seconds):
            while True:
                message = await connection.receive()
                state.apply(message)
                if not isinstance(message, Snapshot):
                    continue
                keys = racer.keys(state, controls.seq)
                controls.drive(gas=keys.gas, steer=keys.steer, drift=keys.drift)
                await controls.send_input()
    except TimeoutError:
        completed = True
    except RoomConnectionError:
        pass  # the room let it go: its game is over
    finally:
        if connection.close_code is None:
            await connection.close(reason=f"{name} complete")

    observed_seconds = time.monotonic() - connected_at
    log_message(name, "finished", completed=completed, races=racer.races, observed_seconds=round(observed_seconds, 3))
    return {
        "bot": name,
        "completed": completed,
        "races": racer.races,
        "observed_seconds": round(observed_seconds, 6),
        "connection_seconds": round(connected_at - connect_started, 6),
        "last_tick": state.tick,
        "final_state": state.to_dict(),
    }
