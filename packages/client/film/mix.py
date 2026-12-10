"""Cuts a film's rolls together and mixes its sound (docs/filming.md): `mix.py <edit.json>`, the
edit a scene's `take.edit` writes (film/take.ts `Edit`). The clips are joined in turn; each one's
game sounds (what its roll heard, film/src/film/Director.ts `Heard`) are played where they happened,
as loud as the game plays them from where the camera stood; the music is streamed from its cut's
segments in public/music (fetched from MUSIC_URL where they're missing), and the cues are laid over
it all."""

import json
import random
import subprocess
import sys
import urllib.request
from pathlib import Path

import numpy as np

CLIENT = Path(__file__).resolve().parent.parent
SOUNDS = CLIENT / "public" / "assets" / "sounds"
MUSIC = CLIENT / "public" / "music"
CUTS = json.loads((CLIENT / "src" / "audio" / "cuts.json").read_text())
MUSIC_URL = "https://kathirmey--kathir-world-lobby.modal.run/music"
RATE = 48000
FPS = 30
MUSIC_LEVEL = -20.0  # dB a piece is heard at unless its row says
CRY_GAP = 0.6  # seconds a voice keeps quiet after its last cry
LOUDNESS = -14  # LUFS the cut is levelled to, as video sites play it
KILL_DELAY = 0.5  # seconds from a kill to the killer's line

# What the game plays each kind of sound at, up close (src/audio/Sfx.ts SOUNDS), and the metres
# from the listener where it's half as loud.
WEAPONS = {"gun": ("gun.mp3", 0.35, 10), "sniper": ("sniper.mp3", 0.32, 10)}
SPRAYS = {"flamethrower": ("flame.mp3", "flame-start.mp3", 0.12), "ice-blower": ("ice.mp3", None, 0.1)}
HURT = ("hurt.mp3", 0.3, 6)
CRY, KILL = 0.25, 0.2
BOOM = ("kart-boom.mp3", 0.4, 16)

random.seed(7)
_decoded: dict[Path, np.ndarray] = {}


def decode(path: Path) -> np.ndarray:
    if path not in _decoded:
        out = subprocess.run(
            ["ffmpeg", "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "2", "-ar", str(RATE), "-"],
            capture_output=True,
            check=True,
        ).stdout
        _decoded[path] = np.frombuffer(out, np.float32).reshape(-1, 2)
    return _decoded[path]


def lay(mix: np.ndarray, pcm: np.ndarray, at: float, gain: float) -> None:
    i = int(at * RATE)
    if i >= len(mix) or gain <= 0:
        return
    if i < 0:
        pcm, i = pcm[-i:], 0
    n = min(len(pcm), len(mix) - i)
    mix[i : i + n] += pcm[:n] * gain


def takes(avatar: str, line: str) -> list[Path]:
    return sorted(SOUNDS.glob(f"{avatar}-{line}-*.mp3")) + sorted(SOUNDS.glob(f"{avatar}-{line}.mp3"))


def music(name: str) -> np.ndarray:
    row = CUTS[name]
    folder = MUSIC / row["cut"]
    pcm = []
    for i, frames in enumerate(row["intro"] + row["loop"]):
        path = folder / f"{i}.mp3"
        if not path.exists():
            folder.mkdir(parents=True, exist_ok=True)
            urllib.request.urlretrieve(f"{MUSIC_URL}/{row['cut']}/{i}.mp3", path)
        pcm.append(decode(path)[: int(frames * RATE / row["rate"])])
    intro = len(row["intro"])
    lead, loop = np.concatenate(pcm[:intro] or [np.zeros((0, 2), np.float32)]), np.concatenate(pcm[intro:])
    return np.concatenate([lead] + [loop] * 4)


def game_sounds(
    mix: np.ndarray, heard: list[dict], start: float, offset: float, end: float, near: float, kill: float
) -> None:
    def gain(volume: float, half: float, h: dict, id: str | None) -> float:
        cam, who = h.get("camera"), h["who"].get(id or "")
        if not cam or not who:
            return volume
        d = np.linalg.norm([who["pos"][k] - cam[k] for k in "xyz"]) / near
        return volume / (1 + (d / half) ** 2)

    cried: dict[str, float] = {}
    spraying: dict[str, tuple[float, dict]] = {}

    def cry(h: dict, id: str, line: str, volume: float, delay: float = 0) -> None:
        who = h["who"].get(id)
        at = h["at"] + delay
        options = takes(who["avatar"], line) if who else []
        if not options or at < cried.get(id, -1):
            return
        pcm = decode(random.choice(options))
        cried[id] = at + len(pcm) / RATE + CRY_GAP
        lay(mix, pcm, offset + at - start, gain(volume, 6, h, id))

    for h in heard:
        if not start <= h["at"] < end:
            continue
        e, at = h["event"], offset + h["at"] - start
        t = e["t"]
        if t == "shot":
            item = (h["who"].get(e["id"]) or {}).get("item")
            if item in WEAPONS:
                file, volume, half = WEAPONS[item]
                lay(mix, decode(SOUNDS / file), at, gain(volume, half, h, e["id"]))
        elif t == "hit":
            lay(mix, decode(SOUNDS / HURT[0]), at, gain(HURT[1], HURT[2], h, e["victim"]))
            cry(h, e["victim"], "hurt", CRY)
        elif t == "kill":
            cry(h, e["shooter"], "kill", kill, KILL_DELAY)
        elif t == "poof":
            lay(mix, decode(SOUNDS / HURT[0]), at, gain(HURT[1] * 0.6, HURT[2], h, e["id"]))
        elif t == "boom":
            lay(mix, decode(SOUNDS / BOOM[0]), at, BOOM[1])
        elif t == "action" and e["action"] == "pound":
            who = h["who"].get(e["id"])
            heavy = who and who["avatar"] in ("wario", "patrick", "krabs", "sulley")
            twirl = "pound-twirl-heavy.mp3" if heavy else "pound-twirl.mp3"
            lay(mix, decode(SOUNDS / twirl), at, gain(0.12, 6, h, e["id"]))
        elif t == "firing":
            if e["on"]:
                spraying[e["id"]] = (h["at"], h)
            elif e["id"] in spraying:
                spray(mix, *spraying.pop(e["id"]), h["at"], start, offset, gain)
    for began, h in spraying.values():
        spray(mix, began, h, end, start, offset, gain)


def spray(mix, began, h, until, start, offset, gain) -> None:
    id = h["event"]["id"]
    item = (h["who"].get(id) or {}).get("item")
    if item not in SPRAYS:
        return
    file, intro, volume = SPRAYS[item]
    loop = decode(SOUNDS / file)
    head = decode(SOUNDS / intro) if intro else np.zeros((0, 2), np.float32)
    n = int((until - began) * RATE)
    pcm = np.concatenate([head] + [loop] * (n // max(1, len(loop)) + 2))[:n].copy()
    fade = min(n, int(0.15 * RATE))
    pcm[n - fade :] *= np.linspace(1, 0, fade, dtype=np.float32)[:, None]
    lay(mix, pcm, offset + began - start, gain(volume, 4, h, id))


def duration(video: Path) -> float:
    out = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-count_frames",
            "-select_streams",
            "v",
            "-show_entries",
            "stream=nb_read_frames",
            "-of",
            "csv=p=0",
            str(video),
        ],
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    return int(out.strip()) / FPS


def main() -> None:
    edit = json.loads(Path(sys.argv[1]).read_text())
    out = Path(edit["out"])
    near = edit.get("near", 1.0)

    parts, length = [], 0.0
    for clip in edit["clips"]:
        roll = Path(clip["roll"])
        start = clip.get("from", 0.0)
        end = clip.get("to", duration(roll.with_suffix(".mp4")))
        parts.append((roll, start, end, length, clip.get("quiet", False), clip.get("kill", KILL)))
        length += end - start

    mix = np.zeros((int(length * RATE) + RATE, 2), np.float32)
    for roll, start, end, offset, quiet, kill in parts:
        if not quiet:
            heard = json.loads(roll.with_suffix(".json").read_text())
            game_sounds(mix, heard, start, offset, end, near, kill)

    for m in edit.get("music", []):
        pcm = music(m["music"])
        loud = CUTS[m["music"]]["loudness"]
        at, until = m["at"], m.get("until", length)
        skip = int(m.get("from", 0) * RATE)
        pcm = pcm[skip : skip + int((until - at) * RATE)].copy()
        swell, fade = int(m.get("swell", 0) * RATE), int(m.get("fade", 0.5) * RATE)
        if swell:
            pcm[:swell] *= np.linspace(0, 1, min(swell, len(pcm)), dtype=np.float32)[:, None]
        if fade:
            fade = min(fade, len(pcm))
            pcm[-fade:] *= np.linspace(1, 0, fade, dtype=np.float32)[:, None]
        lay(mix, pcm, at, 10 ** ((m.get("level", MUSIC_LEVEL) - loud) / 20))

    for c in edit.get("cues", []):
        pcm = decode(SOUNDS / c["file"])
        if "until" in c:
            pcm = pcm[: int((c["until"] - c["at"]) * RATE)].copy()
            fade = min(int(c.get("fade", 0.5) * RATE), len(pcm))
            pcm[len(pcm) - fade :] *= np.linspace(1, 0, fade, dtype=np.float32)[:, None]
        lay(mix, pcm, c["at"], c.get("volume", 0.3))

    mix = mix[: int(length * RATE)]
    mix = np.tanh(mix / (float(np.abs(mix).max()) or 1))  # under full scale, levelled to LOUDNESS as it's encoded
    audio = out.with_suffix(".wav")
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "2", "-i", "-", str(audio)],
        input=mix.astype(np.float32).tobytes(),
        check=True,
    )

    inputs = [arg for roll, *_ in parts for arg in ("-i", str(roll.with_suffix(".mp4")))]
    trims = "".join(f"[{i}:v]trim={s}:{e},setpts=PTS-STARTPTS[v{i}];" for i, (_, s, e, *_) in enumerate(parts))
    joined = "".join(f"[v{i}]" for i in range(len(parts))) + f"concat=n={len(parts)}:v=1:a=0[v]"
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            *inputs,
            "-i",
            str(audio),
            "-filter_complex",
            trims + joined + f";[{len(parts)}:a]loudnorm=I={LOUDNESS}:TP=-1.5,aresample=48000[a]",
            "-map",
            "[v]",
            "-map",
            "[a]",
            "-c:v",
            "libx264",
            "-preset",
            "slow",
            "-crf",
            "16",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-shortest",
            str(out),
        ],
        check=True,
    )
    audio.unlink()


if __name__ == "__main__":
    main()
