from __future__ import annotations

import asyncio
import copy
import itertools
import json
import math
import os
import queue
import selectors
import shutil
import socket
import subprocess
import threading
import time
from collections.abc import Iterator
from contextlib import suppress
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import pytest
import websockets
from bots import sniper_bot
from bots.circle_bot import run_circle_bot
from bots.fighter_bot import run_fighter_bot
from bots.observer_bot import run_observer_bot
from bots.racer_bot import run_racer_bot
from bots.sniper_bot import run_sniper_bot
from bots.stalker_bot import run_stalker_bot
from common import Connection, Controls, Event, RoomConnectionError, Snapshot, Vec3, WorldState, connect, run_input_loop
from common.fighting import ARMS
from common.map.ground import Region, load_ground
from common.map.roads import load_roads
from common.map.solids import load_solids
from common.navigation import Route

ROOT = Path(__file__).resolve().parents[2]
# Seconds a test waits for the next message from the server, which sends 30 a second: long enough
# for a shared CI runner that stalls a few seconds under load, so only a hung server fails.
RECEIVE_TIMEOUT = 10


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


@pytest.fixture
def room_server() -> Iterator[str]:
    yield from _serve({})


class Calls(ThreadingHTTPServer):
    """The bots' sidecar, stood in for: every bot the room server asks it to start is kept."""

    asked: queue.Queue[dict[str, Any]]


class _Call(BaseHTTPRequestHandler):
    def do_POST(self) -> None:
        assert isinstance(self.server, Calls)
        self.server.asked.put(json.loads(self.rfile.read(int(self.headers["content-length"]))))
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"queued")

    def log_message(self, format: str, *args: Any) -> None:
        pass


@pytest.fixture
def calling_server() -> Iterator[tuple[str, queue.Queue[dict[str, Any]]]]:
    """A room server that can call bots, and each one it asks its host for."""
    calls = Calls(("127.0.0.1", 0), _Call)
    calls.asked = queue.Queue()
    threading.Thread(target=calls.serve_forever, daemon=True).start()
    try:
        for url in _serve({"BOT_SPAWNER_URL": f"http://127.0.0.1:{calls.server_port}"}):
            yield url, calls.asked
    finally:
        calls.shutdown()


def _serve(env: dict[str, str]) -> Iterator[str]:
    if shutil.which("node") is None or not (ROOT / "node_modules" / "tsx").exists():
        pytest.skip("Node dependencies are required for the real-server contract test")

    port = free_port()
    process = subprocess.Popen(
        [
            "node",
            "--import",
            "tsx",
            "packages/server/src/index.ts",
        ],
        cwd=ROOT,
        env={**os.environ, "PORT": str(port), **env},
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    assert process.stdout is not None
    selector = selectors.DefaultSelector()
    selector.register(process.stdout, selectors.EVENT_READ)
    deadline = time.monotonic() + 10
    ready = False
    while time.monotonic() < deadline:
        if process.poll() is not None:
            stderr = process.stderr.read() if process.stderr else ""
            raise RuntimeError(f"room server exited early: {stderr}")
        for _key, _events in selector.select(timeout=0.1):
            line = process.stdout.readline()
            if "listening" in line:
                ready = True
                break
        if ready:
            break
    selector.close()
    if not ready:
        process.terminate()
        raise RuntimeError("timed out waiting for room server")

    try:
        yield f"ws://127.0.0.1:{port}/ws"
    finally:
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=5)


async def seat_person(room_server: str, room: str) -> Connection:
    """A bot can't join a room with no people in it, so every scenario seats one first."""
    return await connect(None, room, "person", direct_url=room_server, bot=False)


def test_a_bot_never_joins_an_empty_room(room_server: str) -> None:
    async def scenario() -> None:
        with pytest.raises(RoomConnectionError, match="no one here"):
            await connect(None, "python-empty", "observer", direct_url=room_server)

    asyncio.run(scenario())


def test_connects_and_decodes_real_room_server(room_server: str) -> None:
    async def scenario() -> None:
        person = await seat_person(room_server, "python-contract")
        connection = await connect(
            None,
            "python-contract",
            "observer",
            direct_url=room_server,
        )
        try:
            assert connection.transport == "direct"
            assert connection.welcome.room == "python-contract"
            assert connection.welcome.id.startswith("p")
            me = next(p for p in connection.welcome.players if p.id == connection.id)
            assert me.bot, "the server flags us as a bot from the join URL"

            while True:
                message = await asyncio.wait_for(connection.receive(), timeout=RECEIVE_TIMEOUT)
                if isinstance(message, Snapshot):
                    assert message.tick > connection.welcome.tick
                    assert any(player.id == connection.id for player in message.players)
                    break
        finally:
            await connection.close()
            await person.close()

    asyncio.run(scenario())


def test_observer_reports_real_snapshots(room_server: str) -> None:
    async def scenario() -> dict[str, Any]:
        person = await seat_person(room_server, "python-observer")
        try:
            return await run_observer_bot(
                "python-observer",
                "observer",
                seconds=0.25,
                direct_ws_url=room_server,
            )
        finally:
            await person.close()

    report = asyncio.run(scenario())

    assert report["completed"]
    assert report["transport"] == "direct"
    assert report["requested_room"] == "python-observer"
    assert report["session_room"] == "python-observer"
    assert report["snapshots"] >= 2
    assert report["last_tick"] > report["first_tick"]
    assert report["event_counts"]["welcome"] == 1
    assert report["event_counts"]["snap"] == report["snapshots"]
    assert report["final_state"]["self_id"] == report["observer_id"]


def test_circle_bot_orbits_the_only_other_player(room_server: str) -> None:
    async def scenario() -> tuple[dict[str, object], list[tuple[float, float]], str]:
        target = await connect(
            None,
            "python-circle",
            "target",
            direct_url=room_server,
            bot=False,
        )
        positions: list[tuple[float, float]] = []
        circle = asyncio.create_task(
            run_circle_bot(
                "python-circle",
                seconds=0.6,
                direct_ws_url=room_server,
            )
        )
        try:
            while not circle.done():
                message = await asyncio.wait_for(target.receive(), timeout=RECEIVE_TIMEOUT)
                if isinstance(message, Snapshot):
                    player = next(
                        (player for player in message.players if player.name == "circle-bot"),
                        None,
                    )
                    if player:
                        positions.append((player.pos.x, player.pos.z))
            return await circle, positions, target.id
        finally:
            await target.close()

    report, positions, target_id = asyncio.run(scenario())

    assert report["completed"]
    assert report["target"] == target_id
    assert len(positions) >= 2
    assert (
        math.hypot(
            positions[-1][0] - positions[0][0],
            positions[-1][1] - positions[0][1],
        )
        > 0.5
    )


def test_stalker_stands_where_it_asks_as_tung_watches_the_person_breaks_out_of_an_egg_and_dies_to_kill_bots(
    room_server: str,
) -> None:
    async def eat(yoshi: Connection, stop: asyncio.Event) -> None:
        """Stick the tongue out straight ahead, once, and stand there."""
        for seq in itertools.count(1):
            if stop.is_set():
                return
            frame = {"seq": seq, "mx": 0, "my": 0, "yaw": 0, "pitch": 0, "jump": False, "reading": None, "use": None}
            await yoshi.send({"t": "input", "f": {**frame, "actions": ["tongue"] if seq == 1 else []}})
            await asyncio.sleep(1 / 30)

    async def scenario() -> tuple[dict[str, object], float, int]:
        person = await seat_person(room_server, "python-stalker")
        stalker = asyncio.create_task(
            run_stalker_bot(
                "python-stalker",
                seconds=30,
                direct_ws_url=room_server,
                spawn=Vec3(112, 20, 0),
                avatar="elizabeth",
            )
        )
        started = time.monotonic()
        try:
            while True:
                message = await asyncio.wait_for(person.receive(), timeout=RECEIVE_TIMEOUT)
                if not isinstance(message, Snapshot):
                    continue
                me = next(p for p in message.players if p.id == person.id)
                bot = next((p for p in message.players if p.name == "stalker-bot"), None)
                if bot is None:
                    continue
                assert (bot.pos.x, bot.pos.y, bot.pos.z) == pytest.approx((112, 21.7, 0)), "on floor 1"
                assert bot.avatar == "sahur", "whatever it was asked to wear"
                facing = math.atan2(me.pos.x - bot.pos.x, me.pos.z - bot.pos.z)
                if abs(math.remainder(bot.yaw - facing, math.tau)) < 1e-6:
                    break
            # A Yoshi beside it eats it, and it works its way out of the egg it's laid in.
            yoshi = await connect(
                None, "python-stalker", "yoshi", direct_url=room_server, spawn=Vec3(112, 20, -1.5), avatar="yoshi"
            )
            stop = asyncio.Event()
            eating = asyncio.create_task(eat(yoshi, stop))
            laid = out = None
            while out is None:
                message = await asyncio.wait_for(person.receive(), timeout=RECEIVE_TIMEOUT)
                if isinstance(message, Snapshot):
                    bot = next(p for p in message.players if p.name == "stalker-bot")
                    if bot.eaten == "egg" and laid is None:
                        laid = message.tick
                    elif bot.eaten == "out":
                        out = message.tick
            stop.set()
            await eating
            await yoshi.close()
            assert laid is not None
            await person.send({"t": "chat", "text": "/kill-bots"})
            return await asyncio.wait_for(stalker, timeout=10), time.monotonic() - started, out - laid
        finally:
            await person.close()

    report, took, in_egg = asyncio.run(scenario())

    assert in_egg < 2.5 * 30, "out as soon as an egg lets anyone, not when it breaks by itself"
    assert not report["completed"], "the run ends when its corpse is dropped, not at 30 s"
    assert took < 15
    assert report["watching"] is not None


def test_a_route_walks_up_the_tower_stair_and_out_onto_a_balcony(room_server: str) -> None:
    ground = load_ground()
    angle = math.radians(255)  # a floor-1 balcony door, just past where the stair's first flight ends
    goal = ground.node_at(Vec3(112 + 21.5 * math.cos(angle), 20, 21.5 * math.sin(angle)))
    assert goal is not None

    async def scenario() -> Vec3:
        person = await seat_person(room_server, "python-route")
        walker = await connect(None, "python-route", "walker", direct_url=room_server, spawn=Vec3(91, 0, 0))
        state = WorldState(walker.welcome, walker.room)
        controls = Controls(walker)
        stop = asyncio.Event()
        inputs = asyncio.create_task(run_input_loop(controls, stop))
        route: Route | None = None
        try:
            async with asyncio.timeout(30):
                while True:
                    state.apply(await walker.receive())
                    me = state.me
                    assert me is not None
                    if route is None or route.stuck(state.tick):
                        start = ground.node_at(Vec3(me.pos.x, me.pos.y - 1.7, me.pos.z))
                        assert start is not None
                        path = ground.path(start, goal)
                        assert path is not None
                        route = Route(ground, path, state.tick)
                    if not route.steer(me.pos, state.tick, controls):
                        return me.pos
        finally:
            stop.set()
            inputs.cancel()
            with suppress(asyncio.CancelledError, RoomConnectionError):
                await inputs
            await walker.close()
            await person.close()

    eye = asyncio.run(scenario())
    assert eye.y == pytest.approx(21.7), "on floor 1"
    assert math.hypot(eye.x - 112, eye.z) > 20, "outside the wall"


def test_a_route_told_the_doors_opens_the_pineapples_front_door_on_its_way_in(room_server: str) -> None:
    ground = load_ground()
    slab = next(slab for door, slab in ground.doors if door == "front")
    # Out from the doorway toward the middle of the world, and in from it, on the dune's floor.
    out = Vec3(-slab.x, 0, -slab.z)
    length = math.hypot(out.x, out.z)
    outside = Vec3(slab.x + 4 * out.x / length, slab.base + 1, slab.z + 4 * out.z / length)
    goal = ground.node_at(Vec3(slab.x - 4 * out.x / length, slab.base, slab.z - 4 * out.z / length))
    assert goal is not None

    async def scenario() -> tuple[Vec3, list[Event]]:
        person = await seat_person(room_server, "python-door")
        walker = await connect(None, "python-door", "walker", direct_url=room_server, spawn=outside)
        state = WorldState(walker.welcome, walker.room)
        assert state.doors["front"] is False
        controls = Controls(walker)
        stop = asyncio.Event()
        inputs = asyncio.create_task(run_input_loop(controls, stop))
        route: Route | None = None
        swung: list[Event] = []
        try:
            async with asyncio.timeout(30):
                while True:
                    message = await walker.receive()
                    state.apply(message)
                    if isinstance(message, Event) and message.t == "door":
                        swung.append(message)
                    me = state.me
                    assert me is not None
                    if route is None or route.stuck(state.tick):
                        start = ground.node_at(Vec3(me.pos.x, me.pos.y - 1.7, me.pos.z))
                        assert start is not None
                        path = ground.path(start, goal, doors=True)
                        assert path is not None
                        route = Route(ground, path, state.tick, doors=state.doors)
                    if not route.steer(me.pos, state.tick, controls):
                        return me.pos, swung
        finally:
            stop.set()
            inputs.cancel()
            with suppress(asyncio.CancelledError, RoomConnectionError):
                await inputs
            await walker.close()
            await person.close()

    eye, swung = asyncio.run(scenario())
    assert [(e.data["id"], e.data["open"]) for e in swung] == [("front", True)], "it opened the door once"
    there = ground.nodes[goal]
    assert math.hypot(eye.x - there.x, eye.z - there.z) < 1, "and walked in"


def test_sniper_fires_at_a_person_in_sight_then_waits_out_its_cooldown(
    room_server: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Chest shots only: a headshot kills at once and there'd be no second shot to time.
    monkeypatch.setattr(sniper_bot, "AIM_ZONES", {"chest": 1.0})
    monkeypatch.setattr(sniper_bot, "PLACES", {"indoors": 1.0})

    async def scenario() -> tuple[list[int], dict[str, Any]]:
        person = await seat_person(room_server, "python-sniper")
        me = next(p for p in person.welcome.players if p.id == person.id)
        # It starts on a floor indoors; here the only one is the spot on the main disc's floor
        # nearest a point 20 m nearer its middle than the person, with nothing in the way, and the
        # only place it may perch, so it stands its ground there.
        away = 20 / max(1.0, math.hypot(me.pos.x, me.pos.z))
        near = (me.pos.x * (1 - away), me.pos.z * (1 - away))
        ground = copy.copy(load_ground())
        floor = (n for i, n in enumerate(ground.nodes) if i not in ground.areas and n.y == 0)
        nearest = sorted(floor, key=lambda n: math.hypot(n.x - near[0], n.z - near[1]))
        spot = next(n for n in nearest if load_solids().clear(Vec3(n.x, n.y + 1.7, n.z), me.pos))
        ground.insides = (Region("disc", spot.x, spot.z, 0, r=0.5),)
        monkeypatch.setattr(sniper_bot, "load_ground", lambda: ground)
        sniper = asyncio.create_task(run_sniper_bot("python-sniper", seconds=8, direct_ws_url=room_server))
        shot_ticks: list[int] = []
        tick = person.welcome.tick
        try:
            while not sniper.done():
                message = await asyncio.wait_for(person.receive(), timeout=RECEIVE_TIMEOUT)
                if isinstance(message, Snapshot):
                    tick = message.tick
                elif isinstance(message, Event) and message.t == "shot" and message.data["id"] != person.id:
                    shot_ticks.append(tick)
            return shot_ticks, await sniper
        finally:
            await person.close()

    shot_ticks, report = asyncio.run(scenario())

    assert report["shots"] >= 2 and len(shot_ticks) == report["shots"], report
    assert all(b - a >= 90 for a, b in itertools.pairwise(shot_ticks)), f"3 s between shots: {shot_ticks}"


def test_a_fighter_takes_up_its_weapon_finds_a_person_and_hurts_them(room_server: str) -> None:
    async def scenario() -> tuple[str | None, float]:
        person = await seat_person(room_server, "python-fighter")
        me = next(p for p in person.welcome.players if p.id == person.id)
        # Out of sight of the person, the tower's wall between them: it has them to find.
        fighter = asyncio.create_task(
            run_fighter_bot("python-fighter", seconds=60, direct_ws_url=room_server, spawn=Vec3(130, 0, 0))
        )
        held: str | None = None
        hearts = me.hearts
        try:
            async with asyncio.timeout(50):
                while hearts == me.hearts:
                    message = await person.receive()
                    if isinstance(message, Snapshot):
                        bot = next((p for p in message.players if p.name == "fighter-bot"), None)
                        held = bot.item.id if bot is not None and bot.item is not None else held
                    elif isinstance(message, Event) and message.t == "hit" and message.data["victim"] == person.id:
                        hearts = message.data["hearts"]
            return held, hearts
        finally:
            fighter.cancel()
            with suppress(asyncio.CancelledError):
                await fighter
            await person.close()

    held, hearts = asyncio.run(scenario())
    assert held in ARMS, "holding one of the weapons a fighter knows"
    assert hearts < 10


def test_a_race_calls_its_bot_seats_it_and_it_drives_the_track(
    calling_server: tuple[str, queue.Queue[dict[str, Any]]],
) -> None:
    room_server, asked = calling_server

    async def scenario() -> None:
        # The room's master, as the browser makes a racing room: one racer, and a bot to race.
        async with websockets.connect(f"{room_server}?room=py-race&name=master&game=racing&mode=create") as master:
            for change in ({"bots": "more"}, {"bot": 0, "level": 5}):
                await master.send(json.dumps({"t": "settings", "change": change}))
            await master.send(json.dumps({"t": "game", "do": "start"}))
            while (call := await asyncio.to_thread(asked.get, timeout=RECEIVE_TIMEOUT))["bot"] != "racer":
                pass  # the room's own starting bots, which nothing here starts
            assert (call["room"], call["name"]) == ("py-race", "bot 1")
            bot = asyncio.create_task(
                run_racer_bot(call["room"], call["name"], 120, direct_ws_url=room_server, avatar=call["avatar"])
            )

            # Let go, it's off its grid at once and down the road it was put on: 100 m on, and still
            # on the track.
            race: dict[str, Any] | None = None
            looks: dict[str, str] = {}
            start: tuple[float, float] | None = None
            left: int | None = None  # the tick it was first seen off its grid
            async with asyncio.timeout(60):
                while True:
                    message = json.loads(await master.recv())
                    if message["t"] == "game":
                        race = message["game"]["round"]
                        looks = {racer["name"]: racer["avatar"] for racer in message["game"]["racers"]}
                    if message["t"] != "snap" or race is None:
                        continue
                    kart = next((k for k in message["karts"] if k["driver"] not in (None, "p1")), None)
                    if kart is None:
                        continue
                    at = (kart["pos"]["x"], kart["pos"]["z"])
                    if start is None or message["tick"] < race["go"]:
                        start = at
                    elif left is None and math.dist(at, start) > 0.001:
                        left = message["tick"]
                    if math.dist(at, start) > 100:
                        break
            assert left is not None and left - race["go"] <= 1, (
                "a racer of the top level holds the gas through the count"
            )
            middle = load_roads().track(race["track"]).points
            assert min(math.dist(at, (p.x, p.z)) for p in middle) < 12, "on its track"
            assert looks["bot 1"] == call["avatar"] != "standard", "in the look the room drew for it"
        # The master gone, the room ends, and the bot's run with it.
        assert (await bot)["races"] == 1

    asyncio.run(scenario())
