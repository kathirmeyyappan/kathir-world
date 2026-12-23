"""The karts there are: how each drives, as much of it as a bot driving one plans by
(``packages/shared/src/sim/botMap/karts.ts``)."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from . import once, read


@dataclass(frozen=True, slots=True)
class Driven:
    """How a kart drives (sim/vehicles/kart.ts)."""

    speed: float  # m/s flat out on the gas
    boosted: float  # and at the full of a boost
    rise: float  # seconds a boost takes to come up to its full
    fall: float  # and to fall from it once it has held there
    turn: float  # metres: the radius of its turn with the wheel full over, at any speed
    air_turn: float  # of that turn, what it has in the air
    wheel: float  # per second: how fast the wheel follows the keys, a share of full over
    grip: float  # m/s² its tires hold across it: a turn that asks more slides wide
    # What leaves the ground, in m/s: over a crest it comes up to or onto level, going ``lift``
    # faster upward than the ground past it carries it; and on its way down, the ground falling away
    # ``falls`` faster than it was, where that's a fall as fast as ``lift`` too.
    lift: float
    falls: float
    gravity: float  # m/s² it falls at in the air
    hop: float  # seconds the hop a drift begins with is in the air, on the flat or any even slope
    # A trick: metres over the ground under it a kart has to have been for a press to trick it, and
    # the same in a flight it hopped into; and the seconds before it gets there that a press is
    # still that trick.
    trick_clear: float
    trick_hopped: float
    trick_early: float
    width: float  # metres: its box on the ground, at its model's size
    length: float
    drift_from: float  # m/s: the least a drift begins or carries on at
    # The share of its full turn a drift turns at, with the wheel held out of its way, let be, and
    # held into it.
    drift_wide: float
    drift_neutral: float
    drift_tight: float
    # Seconds of a drift on the ground it takes to come round to that turn from the one it began
    # with: with the wheel let be or held out of its way, and held full into it.
    drift_ease: float
    drift_ease_tight: float
    sparks: tuple[float, ...]  # seconds of a drift on the ground to each spark


class Karts:
    def __init__(self, karts: Mapping[str, Any]):
        self.karts = {
            str(kart): Driven(
                speed=float(d["speed"]),
                boosted=float(d["boosted"]),
                rise=float(d["boost"]["rise"]),
                fall=float(d["boost"]["fall"]),
                turn=float(d["turn"]),
                air_turn=float(d["airTurn"]),
                wheel=float(d["wheel"]),
                grip=float(d["grip"]),
                lift=float(d["lift"]),
                falls=float(d["falls"]),
                gravity=float(d["gravity"]),
                hop=float(d["hop"]),
                trick_clear=float(d["trick"]["clear"]),
                trick_hopped=float(d["trick"]["hopped"]),
                trick_early=float(d["trick"]["early"]),
                width=float(d["width"]),
                length=float(d["length"]),
                drift_from=float(d["drift"]["from"]),
                drift_wide=float(d["drift"]["wide"]),
                drift_neutral=float(d["drift"]["neutral"]),
                drift_tight=float(d["drift"]["tight"]),
                drift_ease=float(d["drift"]["ease"]["turn"]),
                drift_ease_tight=float(d["drift"]["ease"]["tight"]),
                sparks=tuple(float(t) for t in d["drift"]["sparks"]),
            )
            for kart, d in karts["karts"].items()
        }

    def of(self, kart: str) -> Driven:
        """How a kart drives; the standard one's for a kart the map doesn't know."""
        return self.karts.get(kart, self.karts["standard"])


@once
def load_karts() -> Karts:
    return Karts(read("karts"))
