"""Lobby turns a room id into a session (which lives on Room server) and sends the browser there.

GET /join/{id} looks the room up in a Dict, starts a session if there is none or it died, and
redirects to the Room server with the token in the query string. The proxy answers that with a
307 that moves the token into a host-bound cookie, and the Room's Node process then serves the
page; the game's WebSocket is same-origin from there, so the cookie covers it.

The lobby is the only component that ever holds proxy auth. It never imports `room.py`: executing
the `@app.server` decorator inside this container stalls it. Instead it takes a handle to the Room
server by id, from the ids Modal hands every container of the running app, which works under both
`modal serve` (ephemeral app, no name to look up) and `modal deploy`.
"""

import asyncio
import re
import time
from collections.abc import Callable, Coroutine
from typing import TYPE_CHECKING, Any, cast

import modal

from .common import app, events, lobby_image, music, rooms
from .config import (
    APP_NAME,
    LAUNCHER_URL,
    MUSIC_DIR,
    ROOM_BOOT_SECONDS,
    ROOMS_CACHE_SECONDS,
    SESSION_IDLE_TIMEOUT,
    WARMUP_SESSION_IDLE_TIMEOUT,
)
from .events import EVENTS_DIR, LOGINS, EventLog

if TYPE_CHECKING:
    from fastapi import FastAPI

# What the rooms Dict holds per room code: the live session's id, its proxy token, the game mode
# the room was created in (empty for freeplay), "1" under `public` if it was created public (listed
# by GET /rooms), what its scenery was set to as it was created and the hour it's held at (empty for
# the room's own choice), and when someone was last sent to it (seconds since the epoch).
Session = dict[str, str]

ROOM_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,23}$")
# The fields of a login GET /logins filters by.
LOGIN_FILTERS = ("name",)
# A game mode's id as it's passed on, or what a room's scenery is set to. Which ones there are is
# the Room's to know (the shared package's modes/), so only its shape is checked here.
GAME_MODE = re.compile(r"^[a-z][a-z-]{0,23}$")
# The hour a room's scenery is held at.
HOUR = re.compile(r"^[0-9]{1,2}$")
# The room everyone shares: always there to join, never anyone's to create, and always freeplay.
GLOBAL_ROOM = "global"


def room_server() -> modal.Server:
    """Handle to the Room server without importing its module.

    `Server.from_id` with the id Modal hands this container works for ephemeral (`modal serve`)
    and deployed apps alike, but only newer clients have it; older ones fall back to a lookup by
    name, which needs the app to be deployed."""
    from modal.app import _App

    container_app = _App._get_container_app()
    running = container_app._running_app if container_app is not None else None
    server: modal.Server
    if running is not None and hasattr(modal.Server, "from_id"):
        server = modal.Server.from_id(running.function_ids["Room"])
    else:
        server = modal.Server.from_name(APP_NAME, "Room")
    return server


async def session_alive(room_url: str, token: str) -> bool:
    """One authenticated request to the Room host. The proxy rejects tokens for sessions that idled
    out, expired, or belonged to a previous deployment."""
    import httpx

    try:
        async with httpx.AsyncClient(timeout=10) as client:
            res = await client.get(f"{room_url}/healthz", headers={"Modal-Authorization": f"Bearer {token}"})
        return res.status_code == 200
    except httpx.HTTPError:
        return False


async def live_session(room_id: str, room_url: str) -> Session | None:
    """The room's cached session, if it is still alive."""
    entry_info: Session | None = await rooms.get.aio(room_id)
    if entry_info is not None and await session_alive(room_url, entry_info["token"]):
        return entry_info
    return None


async def start_session(room_id: str, game: str, public: str, scenery: str, hour: str) -> Session:
    """Start a fresh session for the room and cache it, with the game the room is in, whether
    it's public and what its scenery is set to."""
    session = await room_server().sessions.start.aio(idle_timeout=SESSION_IDLE_TIMEOUT)
    entry_info: Session = {
        "session_id": session.session_id,
        "token": session.token,
        "game": game,
        "public": public,
        "scenery": scenery,
        "hour": hour,
        "sent": str(time.time()),
    }
    await rooms.put.aio(room_id, entry_info)
    return entry_info


async def hosted_rooms(room_url: str, token: str) -> list[Any]:
    """The public rooms a session's Room server says it's running (its GET /rooms): the session's
    own room with who's in it, or nothing once it has closed or the session is gone."""
    import httpx

    try:
        async with httpx.AsyncClient(timeout=10) as client:
            res = await client.get(f"{room_url}/rooms", headers={"Modal-Authorization": f"Bearer {token}"})
        return cast(list[Any], res.json()) if res.status_code == 200 else []
    except (httpx.HTTPError, ValueError):
        return []


async def public_rooms() -> list[Any]:
    """Every public room that's running, as its Room server tells of it. Asking a session keeps it
    from idling out, so a room that says nothing once whoever was last sent to it has had time to
    arrive is forgotten, and is never asked again."""
    room_url = cast(str, await room_server().get_url.aio()).rstrip("/")
    public = [
        (room_id, entry) async for room_id, entry in rooms.items.aio() if entry.get("public") or room_id == GLOBAL_ROOM
    ]
    answers = await asyncio.gather(*(hosted_rooms(room_url, entry["token"]) for _, entry in public))
    for (room_id, entry), answer in zip(public, answers, strict=True):
        if answer or time.time() - float(entry.get("sent", 0)) <= ROOM_BOOT_SECONDS:
            continue
        # A join may have put a new session here, or been sent to this one, while it was asked.
        if await rooms.get.aio(room_id) == entry:
            await rooms.pop.aio(room_id, None)
    return [room for answer in answers for room in answer]


async def warm_room() -> None:
    """Boot a Room container before anyone needs it: a session start is what makes the Room scale up
    from zero, so start one that ends five seconds later. The container then waits its scaledown
    window for the real join. Best effort; a failure here only costs the head start."""
    try:
        await room_server().sessions.start.aio(idle_timeout=WARMUP_SESSION_IDLE_TIMEOUT)
    except Exception as e:  # noqa: BLE001
        print(f"room warm-up failed: {e}")


def home_page(referer: str, room_url: str) -> str:
    """Where a join goes back to, refused or left: the page it came from when that is one of the
    game's own (the launcher, the room host, a local dev page), else the launcher. An invite opened
    from a chat app's web page has that page as its referer, or none from the app itself, and the
    player must not land there."""
    from urllib.parse import urlparse

    def origin(url: str) -> str:
        parts = urlparse(url)
        return f"{parts.scheme}://{parts.netloc}"

    came_from = origin(referer)
    if came_from in (LAUNCHER_URL, origin(room_url)) or urlparse(referer).hostname in ("localhost", "127.0.0.1"):
        return came_from
    return LAUNCHER_URL


IMMUTABLE = "public, max-age=31536000, immutable"


def build_api(
    warm: Callable[[], Coroutine[Any, Any, None]] = warm_room,
    logins: EventLog = LOGINS,
) -> "FastAPI":
    from urllib.parse import urlencode

    from fastapi import FastAPI, HTTPException, Request
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.responses import FileResponse, RedirectResponse

    api = FastAPI()
    # The launcher reads /rooms, and the guide /music, from its own origin.
    api.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET"])
    listing: dict[str, Any] = {"at": 0.0, "rooms": []}

    # A segment of the music (packages/client/src/audio/music.ts), named for its content.
    @api.get("/music/{cut}/{file}")
    def music_segment(cut: str, file: str) -> FileResponse:
        path = MUSIC_DIR / cut / file
        if not re.fullmatch(r"[\w-]+", cut) or not re.fullmatch(r"\d+\.mp3", file) or not path.is_file():
            raise HTTPException(404)
        return FileResponse(path, media_type="audio/mpeg", headers={"cache-control": IMMUTABLE})

    @api.get("/join/{room_id}")
    async def join(
        request: Request,
        room_id: str,
        name: str = "",
        bot: str = "",
        avatar: str = "",
        color: str = "",
        mode: str = "",
        game: str = "",
        public: str = "",
        scenery: str = "",
        hour: str = "",
    ) -> RedirectResponse:
        """Into a room as `mode` asks: `create` one no one is in, `join` one that's running, or
        with no mode (an older page) either. The global room is always there to join, started if
        it isn't running, and so never anyone's to create. A refused join is sent back to the page
        it came from with the reason as `?error=`. A room is in the game mode (`game`, freeplay
        when empty) of the join that starts it, kept with its session and handed to every join
        from then on, whatever that join asks for, as are whether it's public (`public=1`: listed by /rooms)
        and what its scenery is set to (`scenery`, held at `hour`); the
        global room is freeplay, and has its own way in. The join that
        starts a room's session is told it made the room (`made=1`), which the room server takes
        its word for. A bot (`bot=1`, what the bot framework sends) only joins a
        room that is already running: bots don't keep rooms open, so one must never start a room
        either."""
        print(f"Attempting to join room {room_id} with name {name}")

        room_id = room_id.lower()
        if not ROOM_ID.match(room_id):
            raise HTTPException(400, "invalid room id")
        if game and not GAME_MODE.match(game):
            raise HTTPException(400, "invalid game mode")
        if scenery and not GAME_MODE.match(scenery):
            raise HTTPException(400, "invalid scenery")
        if hour and not HOUR.match(hour):
            raise HTTPException(400, "invalid hour")
        always_open = room_id == GLOBAL_ROOM
        # get_url() is typed Optional; a deployed Server always has one. cast() is a no-op at runtime.
        room_url = cast(str, await room_server().get_url.aio()).rstrip("/")

        def refuse(reason: str) -> RedirectResponse:
            back = {"error": reason, "tab": mode, "code": room_id}
            # What a create would have made, so the form comes back as it was left.
            if game:
                back["game"] = game
            if public == "1":
                back["public"] = "1"
            if scenery:
                back["scenery"] = scenery
            if hour:
                back["hour"] = hour
            target = home_page(request.headers.get("referer", ""), room_url)
            return RedirectResponse(f"{target}/?{urlencode(back)}", status_code=302)

        entry_info = await live_session(room_id, room_url)
        if mode == "create" and (always_open or entry_info is not None):
            return refuse(f"room {room_id} already exists")
        made = entry_info is None
        if entry_info is None:
            if bot == "1":
                raise HTTPException(409, "no one here")
            if mode == "join" and not always_open:
                return refuse(f"room {room_id} doesn't exist")
            public = "1" if public == "1" and not always_open else ""
            entry_info = await start_session(
                room_id,
                "" if always_open else game,
                public,
                "" if always_open else scenery,
                "" if always_open else hour,
            )
        elif bot != "1":
            await rooms.put.aio(room_id, {**entry_info, "sent": str(time.time())})
        lobby_url = (await lobby.get_web_url.aio() or "").rstrip("/")
        params = {
            "modal_session_token": entry_info["token"],
            "room": room_id,
            "direct": "1",
            "name": name,
            "lobby": lobby_url,
        }
        if avatar:
            params["avatar"] = avatar
        if color:
            params["color"] = color
        for said in ("game", "public", "scenery", "hour"):
            if entry_info.get(said):
                params[said] = entry_info[said]
        if made:
            params["made"] = "1"
        # Where the room page sends the player to pick a room. From the room host itself that's its
        # own address, which the page ignores, keeping the home it was given on the way in.
        params["home"] = home_page(request.headers.get("referer", ""), room_url)
        if bot != "1":
            logins.add(
                {
                    "name": name,
                    "room": room_id,
                    "action": "created" if made and not always_open else "joined",
                    "avatar": avatar,
                    "color": color,
                    "game": entry_info.get("game", ""),
                    "public": entry_info.get("public", "") == "1",
                    "agent": request.headers.get("user-agent", ""),
                }
            )
        query = urlencode(params)
        return RedirectResponse(f"{room_url}/?{query}", status_code=302)

    @api.get("/rooms", response_model=None)
    async def listed_rooms() -> list[Any]:
        """The public rooms running now, global among them, for the home screen: each with its code,
        game mode and how many people and bots are in it. Every home page asks every few seconds, so the
        Room servers are asked at most once in ROOMS_CACHE_SECONDS."""
        if time.monotonic() - listing["at"] > ROOMS_CACHE_SECONDS:
            listing["at"] = time.monotonic()
            listing["rooms"] = await public_rooms()
        return cast(list[Any], listing["rooms"])

    @api.get("/logins", response_model=None)
    async def recent_logins(request: Request, before: str = "", since: str = "", limit: int = 100) -> dict[str, Any]:
        """People's joins, newest first: the `limit` between `since` and `before` (each an event's `at`) that pass
        the filters, and whether there are older ones. For each of LOGIN_FILTERS, `<field>` keeps
        only rows whose field contains one of its comma-separated parts and `not_<field>` drops
        rows whose field contains any, ignoring case."""
        limit = max(1, min(limit, 500))

        def parts(param: str) -> list[str]:
            return [part for part in request.query_params.get(param, "").lower().split(",") if part]

        wanted = {field: parts(field) for field in LOGIN_FILTERS}
        unwanted = {field: parts(f"not_{field}") for field in LOGIN_FILTERS}

        def keep(event: dict[str, Any]) -> bool:
            for field in LOGIN_FILTERS:
                value = str(event.get(field, "")).lower()
                if wanted[field] and not any(part in value for part in wanted[field]):
                    return False
                if any(part in value for part in unwanted[field]):
                    return False
            return True

        found = await asyncio.to_thread(logins.page, before or None, limit + 1, keep, since or None)
        return {"logins": found[:limit], "more": len(found) > limit}

    # response_model=None: FastAPI would otherwise turn the return annotation into a response model.
    @api.get("/healthz", response_model=None)
    async def healthz() -> dict[str, bool]:
        """The launcher pings this on load: it wakes the lobby and, in the background, a Room."""
        asyncio.create_task(warm())
        return {"ok": True}

    return api


# Not kept warm: the launcher pings /healthz on load, which wakes this container (and a Room, see
# warm_room) before Join is clicked. The longer idle window gives the player five minutes to click it.
@app.function(
    image=lobby_image,
    scaledown_window=1200,
    max_containers=1,
    volumes={str(EVENTS_DIR): events, str(MUSIC_DIR): music},
)
@modal.asgi_app()
def lobby() -> "FastAPI":
    return build_api()
