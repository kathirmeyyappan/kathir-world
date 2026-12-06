"""Cuts a piece of music into what the game streams (audio/music.ts), and moves the cuts to and from
the Modal Volume the game serves them from.

    pip install numpy          (and ffmpeg on the path; `modal` for upload and pull)
    python packages/client/scripts/music.py cut <id> <source> --title T --from F [--fit lobby racing ...]
        [--loop A B] [--start S] [--intro FILE]
    python packages/client/scripts/music.py upload
    python packages/client/scripts/music.py pull

`cut` takes the source (any file ffmpeg reads: an MP4, an MP3) from `--start` to the end of its loop:
the lead-in from S up to A, then the loop from A to B, which comes round to A again. Without `--loop`
the source from S is the loop whole, and with `--intro` too the intro is another file, as the game's
older themes were cut. Each
part is split into SEGMENT-second MP3s encoded with LAME, whose header tells a decoder the padding to
trim, so every segment decodes to its exact length and the game plays them end to end without a gap;
each is checked, and a boundary that LAME misses is moved a few samples on. Only a few segments are
decoded at a time, so a long piece costs memory by the segment, not by its length. The segments go in
`public/music/<id>-<hash>/` (kept out of git; Vite serves them in dev), named for their content so a
browser keeps them for good. The piece's rows go in the catalogue: its credit and what it's fit for
in the shared package's content/music.json (`--fit` the stages a room leaving its music to chance
deals it to: lobby, or a game mode; none, only picked by name), and its cut in the client's
audio/cuts.json. A re-cut keeps the credit and fit already there unless given.

Mono unless `--stereo`: what's heard of the music is mostly one channel, and a decoded second channel
doubles what each segment costs. The rate is the source's unless `--rate`; the browser decodes to its
own rate whatever the file's, so a lower rate shrinks the download and nothing else. `--level` sets
the loudness of the file (as sound-levels.py measures it), which a piece's `plays` is then reckoned
from; leave it out to keep the source's.

`upload` puts every cut in public/music on the Volume (overwriting a cut already there is harmless:
a cut's name is its content), and `pull` brings down whatever cuts.json names that isn't here yet,
for dev; `npm run dev` runs it first (`predev`), so nobody has to.
"""

from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    import numpy as np

CLIENT = Path(__file__).resolve().parents[1]
CUTS = CLIENT / "public/music"
CATALOGUE = CLIENT.parent / "shared/src/content/music.json"
CUT_ROWS = CLIENT / "src/audio/cuts.json"
VOLUME = "kathir-world-music"  # MUSIC_VOLUME in infra/config.py
SEGMENT = 10.0  # seconds a segment runs, the last of each part shorter


# What LAME is asked for: a source's own rate and channels at about what its own encoding had.
def bitrate(rate: int, channels: int) -> str:
    return "128k" if channels == 2 else "48k" if rate <= 24000 else "64k"


NUDGE = 1152  # samples a boundary may move to land on a length LAME decodes exactly (one frame)

_levels = importlib.util.spec_from_file_location("levels", CLIENT / "scripts/sound-levels.py")
assert _levels and _levels.loader
levels = importlib.util.module_from_spec(_levels)
_levels.loader.exec_module(levels)


def decode(path: Path, rate: int, channels: int, start: float = 0, end: float | None = None) -> np.ndarray:
    import numpy as np

    """`path` from `start` to `end` seconds as float32 samples, (frames, channels)."""
    span = ["-ss", str(start)] + (["-to", str(end)] if end is not None else [])
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", *span, "-i", str(path), "-ac", str(channels), "-ar", str(rate), "-f", "f32le", "-"],
        capture_output=True,
        check=True,
    ).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, channels)


def loudness(pcm: np.ndarray, rate: int) -> float:
    import numpy as np

    """The loudness of `pcm` as sound-levels.py measures a file's, over its first minute, dB."""
    with tempfile.NamedTemporaryFile(suffix=".wav") as wav:
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", str(pcm.shape[1]), "-i", "-"]
            + [wav.name],
            input=np.ascontiguousarray(pcm, dtype=np.float32).tobytes(),
            check=True,
        )
        return float(levels.loudness(levels.samples(Path(wav.name), 60)))


def rate_of(path: Path) -> int:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=sample_rate", "-of", "csv=p=0"]
        + [str(path)],
        capture_output=True,
        check=True,
        text=True,
    ).stdout
    return int(out.strip())


def encode(pcm: np.ndarray, rate: int, out: Path) -> int:
    import numpy as np

    """Encodes `pcm` to `out` with LAME; the frames it decodes back to."""
    channels = pcm.shape[1]
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", str(channels), "-i", "-"]
        + ["-c:a", "libmp3lame", "-b:a", bitrate(rate, channels), "-write_xing", "1", str(out)],
        input=np.ascontiguousarray(pcm, dtype=np.float32).tobytes(),
        check=True,
    )
    return len(decode(out, rate, channels))


def split(part: np.ndarray, rate: int, into: Path, first: int) -> list[int]:
    """Writes `part` as segments numbered from `first` into `into`; each one's length in frames."""
    lengths: list[int] = []
    at = 0
    size = int(SEGMENT * rate)
    while at < len(part):
        end = min(at + size, len(part))
        for nudge in range(NUDGE + 1):
            stop = min(end + nudge, len(part))
            path = into / f"{first + len(lengths)}.mp3"
            if encode(part[at:stop], rate, path) == stop - at:
                break
            if stop == len(part):
                sys.exit(f"segment {path.name} of {stop - at} frames won't decode to its length")
        else:
            sys.exit(f"no length within {NUDGE} frames of {end - at} decodes exactly")
        lengths.append(stop - at)
        at = stop
    return lengths


def cut(args: argparse.Namespace) -> None:
    import numpy as np

    source = Path(args.source)
    channels = 2 if args.stereo else 1
    rate = args.rate or rate_of(source)
    if args.intro:
        intro = decode(Path(args.intro), rate, channels)
        loop = decode(source, rate, channels)
    elif args.loop:
        a, b = args.loop
        intro = decode(source, rate, channels, args.start, a)
        loop = decode(source, rate, channels, a, b)
    else:
        intro = np.zeros((0, channels), dtype=np.float32)
        loop = decode(source, rate, channels, args.start)
    if args.level is not None:
        now = loudness(np.concatenate([intro, loop]), rate)
        gain = 10 ** ((args.level - now) / 20)
        intro, loop = intro * gain, loop * gain
        peak = float(np.abs(np.concatenate([intro, loop])).max())
        if peak > 1:
            print(f"warning: peaks at {20 * np.log10(peak):.1f} dBFS at this level", file=sys.stderr)
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        intro_lengths = split(intro, rate, work, 0)
        loop_lengths = split(loop, rate, work, len(intro_lengths))
        files = sorted(work.iterdir(), key=lambda p: int(p.stem))
        digest = hashlib.sha256(b"".join(p.read_bytes() for p in files)).hexdigest()[:8]
        name = f"{args.id}-{digest}"
        into = CUTS / name
        into.mkdir(parents=True, exist_ok=True)
        for p in files:
            shutil.move(str(p), into / p.name)
    played = np.concatenate([decode(into / f"{i}.mp3", rate, channels) for i in range(len(files))])
    loud = loudness(played, rate)
    kb = sum(p.stat().st_size for p in into.iterdir()) / 1000
    print(f"wrote {into.relative_to(CLIENT)}: {len(files)} segments, {kb:.0f} KB, file loudness {loud:.1f} dB")
    credit = {"title": args.title, "from": args.source_from, "fit": args.fit}
    write_row(CATALOGUE, args.id, {k: v for k, v in credit.items() if v is not None})
    cut_row = {"cut": name, "rate": rate, "intro": intro_lengths, "loop": loop_lengths, "loudness": round(loud, 1)}
    write_row(CUT_ROWS, args.id, cut_row)
    subprocess.run(["npx", "prettier", "--write", str(CATALOGUE), str(CUT_ROWS)], cwd=CLIENT.parents[1], check=True)


# Puts `row` over the piece's row in a catalogue file, or adds one at its end.
def write_row(path: Path, id: str, row: dict[str, object]) -> None:
    rows = json.loads(path.read_text())
    merged = {**rows.get(id, {}), **row}
    missing = {"title", "from", "fit"} - merged.keys() if path == CATALOGUE else set()
    if missing:
        sys.exit(f"{id} is new: give --{' --'.join(sorted(missing))}")
    rows[id] = merged
    path.write_text(json.dumps(rows, indent=2, ensure_ascii=False) + "\n")


def upload(_: argparse.Namespace) -> None:
    for cut_dir in sorted(CUTS.iterdir()):
        if cut_dir.is_dir():
            subprocess.run(["modal", "volume", "put", "--force", VOLUME, str(cut_dir), f"/{cut_dir.name}"], check=True)


# Brings down every cut in cuts.json not here yet, each whole or not at all; without Modal (not
# installed, not logged in, offline) it says so and leaves dev to run without that music.
def pull(_: argparse.Namespace) -> None:
    wanted = [row["cut"] for row in json.loads(CUT_ROWS.read_text()).values()]
    missing = [name for name in wanted if not (CUTS / name).is_dir()]
    if not missing:
        return
    if not shutil.which("modal"):
        print(f"music: {len(missing)} pieces not here and no modal CLI to fetch them; dev runs without them")
        return
    CUTS.mkdir(parents=True, exist_ok=True)
    for name in missing:
        with tempfile.TemporaryDirectory() as tmp:
            got = subprocess.run(
                ["modal", "volume", "get", VOLUME, f"/{name}", tmp], capture_output=True, text=True, check=False
            )
            if got.returncode != 0:
                reason = (got.stderr.strip().splitlines() or ["unknown error"])[-1]
                print(f"music: couldn't fetch from the {VOLUME} Volume ({reason}); dev runs without it")
                return
            shutil.move(str(Path(tmp) / name), CUTS / name)
            print(f"music: fetched {name}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(required=True)
    c = sub.add_parser("cut")
    c.add_argument("id")
    c.add_argument("source")
    c.add_argument("--loop", nargs=2, type=float, metavar=("A", "B"))
    c.add_argument("--start", type=float, default=0.0)
    c.add_argument("--intro")
    c.add_argument("--stereo", action="store_true")
    c.add_argument("--rate", type=int)
    c.add_argument("--level", type=float)
    c.add_argument("--title")
    c.add_argument("--from", dest="source_from")
    c.add_argument("--fit", nargs="*", choices=["lobby", "racing", "shootout"])
    c.set_defaults(run=cut)
    sub.add_parser("upload").set_defaults(run=upload)
    sub.add_parser("pull").set_defaults(run=pull)
    args = parser.parse_args()
    args.run(args)


if __name__ == "__main__":
    main()
