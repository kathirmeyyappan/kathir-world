"""Join and hold the connection, doing nothing at all."""

from __future__ import annotations

import asyncio
from typing import Any

from common import RoomConnectionError, Vec3, connect, log_message
from common.deployment import validate_duration


async def run_dumb_bot(
    room: str,
    name: str = "dumb-bot",
    seconds: float = 30,
    *,
    lobby_url: str | None = None,
    direct_ws_url: str | None = None,
    spawn: Vec3 | None = None,
    avatar: str | None = None,
) -> dict[str, Any]:
    validate_duration(seconds)
    connection = await connect(lobby_url, room, name, direct_url=direct_ws_url, spawn=spawn, avatar=avatar)
    log_message(name, "joined room", player_id=connection.id, room=connection.room)
    completed = False
    try:
        async with asyncio.timeout(seconds):
            while True:
                await connection.receive()
    except TimeoutError:
        completed = True
    except RoomConnectionError:
        pass  # dead and not brought back, or the room closed
    finally:
        if connection.close_code is None:
            await connection.close(reason=f"{name} complete")
    return {
        "player_id": connection.id,
        "transport": connection.transport,
        "completed": completed,
        "close_code": connection.close_code,
        "close_reason": connection.close_reason,
    }
