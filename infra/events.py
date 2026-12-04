"""What happens in the world, kept for good: one JSONL file a day per kind of event, under
`/events/<kind>/` on the events Volume (`logins` so far)."""

import json
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

EVENTS_DIR = Path("/events")


class EventLog:
    """One kind of event, a file a day, each line an event with its time (`at`, ISO, UTC)."""

    def __init__(self, root: Path) -> None:
        self.root = root

    def add(self, event: dict[str, Any]) -> None:
        at = datetime.now(UTC)
        self.root.mkdir(parents=True, exist_ok=True)
        with (self.root / f"{at.date()}.jsonl").open("a") as f:
            f.write(json.dumps({"at": at.isoformat(), **event}) + "\n")

    def page(
        self,
        before: str | None,
        limit: int,
        keep: Callable[[dict[str, Any]], bool] = lambda _: True,
        since: str | None = None,
    ) -> list[dict[str, Any]]:
        """The newest `limit` events that `keep` keeps from between `since` and `before` (each an
        `at`), newest first."""
        found: list[dict[str, Any]] = []
        days = sorted(self.root.glob("*.jsonl"), reverse=True) if self.root.exists() else []
        for day in days:
            if before and day.stem > before[:10]:
                continue
            if since and day.stem < since[:10]:
                break
            for line in reversed(day.read_text().splitlines()):
                event: dict[str, Any] = json.loads(line)
                if since and event["at"] < since:
                    return found
                if (before and event["at"] >= before) or not keep(event):
                    continue
                found.append(event)
                if len(found) == limit:
                    return found
        return found


# People's joins, logged by the lobby.
LOGINS = EventLog(EVENTS_DIR / "logins")
