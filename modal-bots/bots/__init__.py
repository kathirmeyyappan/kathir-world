"""Modal bots to make kathir world peak.

Each bot runs on one of the bots app's workers (``app.py``), which decides what it's given. A dumb
bot gets a room, a name, how long to stay and where to stand; a combat bot also gets the parts of
player names it goes after, empty for every person. Either loads the maps of the world it needs
itself (``common.map``). The worker a chat-called bot runs on is its ``worker`` in ``packages/shared/src/sim/bots.ts``.
"""

from collections.abc import Awaitable
from typing import Any, Protocol, TypeVar

from common import Vec3

from .circle_bot import run_circle_bot
from .dumb_bot import run_dumb_bot
from .fighter_bot import run_fighter_bot
from .racer_bot import run_racer_bot
from .sniper_bot import run_sniper_bot
from .stalker_bot import run_stalker_bot


class DumbBotInvocation(Protocol):
    def __call__(
        self,
        room: str,
        name: str,
        seconds: float,
        *,
        lobby_url: str | None,
        direct_ws_url: str | None = None,
        spawn: Vec3 | None = None,
        avatar: str | None = None,
    ) -> Awaitable[dict[str, Any]]: ...


class CombatBotInvocation(Protocol):
    def __call__(
        self,
        room: str,
        name: str,
        seconds: float,
        *,
        targets: tuple[str, ...] = (),
        level: int | None = None,
        lobby_url: str | None,
        direct_ws_url: str | None = None,
        spawn: Vec3 | None = None,
        avatar: str | None = None,
    ) -> Awaitable[dict[str, Any]]: ...


DUMB_BOTS: dict[str, DumbBotInvocation] = {
    "circle": run_circle_bot,
    "dumb": run_dumb_bot,
    "racer": run_racer_bot,
    "stalker": run_stalker_bot,
}

COMBAT_BOTS: dict[str, CombatBotInvocation] = {
    "fighter": run_fighter_bot,
    "sniper": run_sniper_bot,
}


def get_dumb_bot(name: str) -> DumbBotInvocation:
    return _get(DUMB_BOTS, name, "dumb")


def get_combat_bot(name: str) -> CombatBotInvocation:
    return _get(COMBAT_BOTS, name, "combat")


T = TypeVar("T")


def _get(registry: dict[str, T], name: str, kind: str) -> T:
    try:
        return registry[name]
    except KeyError:
        available = ", ".join(sorted(registry))
        raise ValueError(f"unknown {kind} bot {name!r}; choose one of: {available}") from None
