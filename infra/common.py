"""Shared Modal objects. Importing this module is side-effect free apart from declaring them."""

import modal

from .config import APP_NAME, MUSIC_VOLUME, REPO

app = modal.App(APP_NAME)

# Runs the Node room server, which also serves the client bundle (see lobby.py for why).
room_image = (
    modal.Image.from_dockerfile(REPO / "infra/voice/Dockerfile", context_dir=REPO / "infra/voice", add_python="3.12")
    .workdir("/app")
    .add_local_dir(
        REPO,
        "/app",
        copy=True,
        ignore=[
            "node_modules",
            "dist",
            ".git",
            "docs",
            "infra",
            "modal-bots",
            "e2e",
            "__pycache__",
            "*.local",
            "packages/client/public/music",
        ],
    )
    .run_commands("npm ci", "npm run build")
)

lobby_image = modal.Image.debian_slim(python_version="3.12").uv_pip_install(
    "fastapi[standard]>=0.115", "opentelemetry-api<1.46"
)

rooms = modal.Dict.from_name(f"{APP_NAME}-rooms", create_if_missing=True)

# Event logs (see events.py), mounted at /events
events = modal.Volume.from_name(f"{APP_NAME}-events", create_if_missing=True)

# The game's music, cut into segments (packages/client/scripts/music.py `upload`), mounted read-only
# at MUSIC_DIR by the room containers and the lobby, which serve it under /music.
music = modal.Volume.from_name(MUSIC_VOLUME, create_if_missing=True).with_mount_options(read_only=True)
