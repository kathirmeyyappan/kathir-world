from __future__ import annotations

import asyncio
import json

import httpx
import pytest
from common import RoomConnectionError, connection
from common.protocol import decode
from websockets.asyncio.client import connect as dial
from websockets.asyncio.server import ServerConnection, serve

from tests.helpers import welcome


class FakeWebSocket:
    def __init__(self, payload: str | None):
        self.payload = payload
        self.close_code: int | None = None
        self.close_reason: str | None = None

    async def recv(self) -> str:
        if self.payload is None:
            await asyncio.Future()  # never resolves: a server that never speaks
        assert self.payload is not None
        return self.payload

    async def close(self, code: int = 1000, reason: str = "") -> None:
        self.close_code, self.close_reason = code, reason


def test_lobby_ticket_is_small_and_redacted() -> None:
    async def scenario() -> connection._Ticket:
        def handler(request: httpx.Request) -> httpx.Response:
            assert request.url.path == "/join/test-room"
            return httpx.Response(
                302,
                headers={"location": ("https://room.example.test:8443/?modal_session_token=secret&room=test-room")},
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await connection._request_ticket(
                "https://lobby.example.test",
                "test-room",
                "observer name",
                timeout=1,
                client=client,
            )

    ticket = asyncio.run(scenario())
    assert ticket.url == ("wss://room.example.test:8443/ws?room=test-room&name=observer+name&bot=1")
    assert ticket.token == "secret"
    assert "secret" not in repr(ticket)


def test_lobby_failure_is_clear() -> None:
    async def scenario() -> None:
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _request: httpx.Response(400))) as client:
            await connection._request_ticket(
                "https://lobby.example.test",
                "bad-room",
                "observer",
                timeout=1,
                client=client,
            )

    with pytest.raises(RoomConnectionError, match="HTTP 400"):
        asyncio.run(scenario())


def test_connection_requires_welcome() -> None:
    socket = FakeWebSocket('{"t":"snap","tick":1,"players":[],"cubes":[],"pickups":[],"karts":[]}')
    with pytest.raises(RoomConnectionError, match="not 'welcome'"):
        asyncio.run(
            connection._welcome(
                socket,  # type: ignore[arg-type]
                "room",
                "observer",
                "direct",
                1,
            )
        )
    assert socket.close_code == 1002


def test_connection_accepts_welcome_and_times_out_cleanly() -> None:
    socket = FakeWebSocket(json.dumps(welcome()))
    client = asyncio.run(
        connection._welcome(
            socket,  # type: ignore[arg-type]
            "room",
            "observer",
            "direct",
            1,
        )
    )
    assert client.id == "p1"

    timeout_socket = FakeWebSocket(None)
    with pytest.raises(RoomConnectionError, match="timed out"):
        asyncio.run(
            connection._welcome(
                timeout_socket,  # type: ignore[arg-type]
                "room",
                "observer",
                "direct",
                0.01,
            )
        )
    assert timeout_socket.close_code == 1000


def test_a_bot_behind_its_room_takes_everything_waiting_at_once() -> None:
    async def scenario() -> None:
        more = asyncio.Event()

        async def room(socket: ServerConnection) -> None:
            for n in range(3):
                await socket.send(json.dumps({"t": "chat", "n": n}))
            await more.wait()
            await socket.send(json.dumps({"t": "chat", "n": 3}))
            await socket.wait_closed()

        async with serve(room, "127.0.0.1", 0) as server:
            port = next(iter(server.sockets)).getsockname()[1]
            async with dial(f"ws://127.0.0.1:{port}") as socket:
                client = connection.Connection("room", "bot", decode(json.dumps(welcome())), "direct", socket)  # type: ignore[arg-type]
                await asyncio.sleep(0.2)  # fallen behind: three messages wait
                behind = await client.receive_behind()
                assert [m.data["n"] for m in behind] == [0, 1, 2]  # type: ignore[union-attr]
                # Caught up, it waits for the next and takes it alone, none lost to the wait cut short.
                more.set()
                assert [m.data["n"] for m in await client.receive_behind()] == [3]  # type: ignore[union-attr]

    asyncio.run(scenario())
