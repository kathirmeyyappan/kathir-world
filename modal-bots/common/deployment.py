"""Shared Modal resources for bot functions."""

from __future__ import annotations

from pathlib import Path

import modal

ROOT = Path(__file__).resolve().parent.parent
BOT_TIMEOUT_SECONDS = 3600
MAX_BOT_SECONDS = 3500

# Bots are async, so one container runs many on its event loop, which one thread steps: BOT_CPU
# (physical cores, two threads each) reserves that thread whole. A container takes up to its
# worker's MAX, all at once where a game asks for its bots together, so that's how many the thread
# keeps up with: a racer that misses frames has its kart's keys let go. Past a TARGET the autoscaler
# adds a container; MAX_BOT_CONTAINERS bounds each worker's fleet whatever chat asks for.
BOT_CPU = 0.5
MAX_DUMB_BOTS_PER_CONTAINER = 4
TARGET_COMBAT_BOTS_PER_CONTAINER = 8
MAX_COMBAT_BOTS_PER_CONTAINER = 16
MAX_BOT_CONTAINERS = 40

app = modal.App("kathir-world-bots")
bot_config = modal.Secret.from_name("kathir-world-bots-config")

bot_image = (
    modal.Image.debian_slim(python_version="3.12")
    .workdir("/app")
    .uv_pip_install("httpx", "websockets")
    .add_local_dir(ROOT / "common", "/app/common", copy=True)
    .add_local_dir(ROOT / "bots", "/app/bots", copy=True)
)


def validate_duration(seconds: float) -> None:
    if not 0 < seconds <= MAX_BOT_SECONDS:
        raise ValueError(f"seconds must be between 0 and {MAX_BOT_SECONDS}")
