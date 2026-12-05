"""Approves Kathir's PRs, but only outside work hours. Deploy with `modal deploy pr-bot/app.py`.

A PR opened (or reopened, or marked ready) goes into the queue, and the queue is drained at once if
it's allowed hours, else at 7pm New York time when the workday ends.
"""

import asyncio
import hashlib
import hmac
import os
import time
from datetime import datetime
from zoneinfo import ZoneInfo

import httpx
import jwt
import modal
from fastapi import HTTPException, Request

REPO = "kathirmeyyappan/kathir-world"
AUTHOR = "kathirmeyyappan"
BOT = "kw-pr-bot"
NEW_YORK = ZoneInfo("America/New_York")
ENQUEUE_ON = {"opened", "reopened", "ready_for_review"}
NOT_PERMITTED = f"I'm not permitted to approve this PR.\n\ncc @{AUTHOR}"
WORKDAY = "**❌ mf, stop making PRs during the workday**\n\nI'll approve this later."

app = modal.App("kathir-world-pr-bot")
image = modal.Image.debian_slim().pip_install("fastapi[standard]", "httpx", "pyjwt[crypto]")
# GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY, GITHUB_WEBHOOK_SECRET
secret = modal.Secret.from_name("kathir-world-pr-bot")
pr_queue = modal.Dict.from_name("kathir-world-pr-bot-queue", create_if_missing=True)


def allowed_hours(now: datetime) -> bool:
    local = now.astimezone(NEW_YORK)
    # any time except weekdays 9-7
    return local.weekday() >= 5 or not 9 <= local.hour < 19


def github() -> httpx.Client:
    now = int(time.time())
    token = jwt.encode(
        {"iat": now - 60, "exp": now + 540, "iss": os.environ["GITHUB_APP_ID"]},
        os.environ["GITHUB_APP_PRIVATE_KEY"],
        algorithm="RS256",
    )
    headers = {"Accept": "application/vnd.github+json"}
    with httpx.Client(base_url="https://api.github.com", headers=headers) as client:
        auth = {"Authorization": f"Bearer {token}"}
        installation = client.get(f"/repos/{REPO}/installation", headers=auth).raise_for_status().json()
        access = client.post(f"/app/installations/{installation['id']}/access_tokens", headers=auth)
        headers["Authorization"] = f"Bearer {access.raise_for_status().json()['token']}"
    return httpx.Client(base_url=f"https://api.github.com/repos/{REPO}", headers=headers)


@app.function(
    image=image,
    secrets=[secret],
    max_containers=1,
    schedule=modal.Cron("0 19 * * 1-5", timezone="America/New_York"),
)
def drain() -> None:
    with github() as client:
        for number in list(pr_queue.keys()):
            pr = client.get(f"/pulls/{number}").raise_for_status().json()
            if pr["state"] == "open":
                reviews = client.get(f"/pulls/{number}/reviews", params={"per_page": 100}).raise_for_status().json()
                if not any(r["user"]["login"] == f"{BOT}[bot]" and r["state"] == "APPROVED" for r in reviews):
                    client.post(f"/pulls/{number}/reviews", json={"event": "APPROVE"}).raise_for_status()
            pr_queue.pop(number)


def comment(number: int, body: str) -> None:
    with github() as client:
        client.post(f"/issues/{number}/comments", json={"body": body}).raise_for_status()


@app.function(image=image, secrets=[secret])
@modal.fastapi_endpoint(method="POST")
async def webhook(request: Request) -> None:
    body = await request.body()
    expected = "sha256=" + hmac.new(os.environ["GITHUB_WEBHOOK_SECRET"].encode(), body, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, request.headers.get("X-Hub-Signature-256", "")):
        raise HTTPException(status_code=401)
    if request.headers.get("X-GitHub-Event") != "pull_request":
        return

    event = await request.json()
    pr = event["pull_request"]
    if event["action"] not in ENQUEUE_ON or pr["draft"]:
        return
    if pr["user"]["login"] != AUTHOR:
        # let non-Kathir jits know that they ain't built like that
        await asyncio.to_thread(comment, pr["number"], NOT_PERMITTED)
        return

    # enqueue PR for approval
    await pr_queue.put.aio(pr["number"], True)
    if allowed_hours(datetime.now(NEW_YORK)):
        await drain.spawn.aio()
    else:
        await asyncio.to_thread(comment, pr["number"], WORKDAY)
