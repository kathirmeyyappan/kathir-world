"""The bots app's Modal workers, one per kind of bot (see ``bots/__init__.py``).

Both share the image, Secret, timeout and CPU, and each packs its bots its own way: bots are async,
so a container runs many on one event loop. The room's sidecar spawns them by name
(``infra/config.py``); by hand, ``modal run modal-bots/app.py --bot circle --room <room> --seconds 60``
picks the bot's worker (``--name`` renames it, and ``--target kat,bob`` aims a combat bot).
"""

import os
from typing import Any

import modal
from bots import COMBAT_BOTS, get_combat_bot, get_dumb_bot
from common import Vec3
from common.deployment import (
    BOT_CPU,
    BOT_TIMEOUT_SECONDS,
    MAX_BOT_CONTAINERS,
    MAX_COMBAT_BOTS_PER_CONTAINER,
    MAX_DUMB_BOTS_PER_CONTAINER,
    TARGET_COMBAT_BOTS_PER_CONTAINER,
    TARGET_DUMB_BOTS_PER_CONTAINER,
    app,
    bot_config,
    bot_image,
)

worker = app.function(
    image=bot_image,
    secrets=[bot_config],
    cpu=BOT_CPU,
    timeout=BOT_TIMEOUT_SECONDS,
    max_containers=MAX_BOT_CONTAINERS,
)


@worker
@modal.concurrent(max_inputs=MAX_DUMB_BOTS_PER_CONTAINER, target_inputs=TARGET_DUMB_BOTS_PER_CONTAINER)
async def run_dumb_bot(
    bot: str,
    room: str,
    seconds: float = 300,
    name: str | None = None,
    spawn: dict[str, float] | None = None,
    avatar: str | None = None,
) -> dict[str, Any]:
    """Run a named dumb bot in a room for a while. It plays as ``name``, or ``<bot>-bot`` without
    one, standing at ``spawn`` ({x, y, z}, feet) and wearing ``avatar`` when given (the room's
    BotPlacement)."""
    return await get_dumb_bot(bot)(
        room=room,
        name=name or f"{bot}-bot",
        seconds=seconds,
        lobby_url=os.environ["WORLD_LOBBY_URL"],
        spawn=_vec(spawn),
        avatar=avatar,
    )


@worker
@modal.concurrent(max_inputs=MAX_COMBAT_BOTS_PER_CONTAINER, target_inputs=TARGET_COMBAT_BOTS_PER_CONTAINER)
async def run_combat_bot(
    bot: str,
    room: str,
    seconds: float = 300,
    name: str | None = None,
    targets: list[str] | None = None,
    level: int | None = None,
    spawn: dict[str, float] | None = None,
    avatar: str | None = None,
) -> dict[str, Any]:
    """As ``run_dumb_bot``, for a combat bot: it goes after players whose names contain any of
    ``targets`` (any case), or every person when there are none, at ``level`` (BOT_LEVELS) for one
    that plays at a level, else the middle one."""
    return await get_combat_bot(bot)(
        room=room,
        name=name or f"{bot}-bot",
        seconds=seconds,
        targets=tuple(targets or ()),
        level=level,
        lobby_url=os.environ["WORLD_LOBBY_URL"],
        spawn=_vec(spawn),
        avatar=avatar,
    )


def _vec(spawn: dict[str, float] | None) -> Vec3 | None:
    return Vec3(spawn["x"], spawn["y"], spawn["z"]) if spawn else None


@app.local_entrypoint()
def main(bot: str, room: str, seconds: float = 30, name: str = "", target: str = "") -> None:
    """Run one bot by hand on its worker, as ``name`` if given, with ``target`` as comma-separated
    name substrings. The workers take placement as a dict, which ``modal run`` can't parse, so this
    is the command line."""
    if bot in COMBAT_BOTS:
        wanted = [part for part in target.split(",") if part]
        report = run_combat_bot.remote(bot=bot, room=room, seconds=seconds, name=name or None, targets=wanted)
    else:
        report = run_dumb_bot.remote(bot=bot, room=room, seconds=seconds, name=name or None)
    print(report)
