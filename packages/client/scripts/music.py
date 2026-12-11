"""Cuts a piece of music into what the game streams (audio/music.ts), and moves the cuts to and from
the Modal Volume the game serves them from. CLAUDE.md's "Adding music" is the whole process.

    pip install -r packages/client/scripts/requirements.txt   (and ffmpeg on the path)
    python packages/client/scripts/music.py cut <id> <source> --title T [--from F] [--by B] [--fit lobby racing ...]
        [--loop A B | --whole] [--start S]
    python packages/client/scripts/music.py upload [cuts.zip]   (npm run music:upload [-- cuts.zip])
    python packages/client/scripts/music.py pull

`cut` takes any file ffmpeg reads (an MP3, an MP4) and finds where it loops: a rip of a game's track
plays its loop twice or more, so the loop is the lag at which the music repeats itself for longest,
measured to the sample, and starts wherever in the repeating its join matches best (`find_loop`).
What comes before that is the lead-in, played once from the first sound (or `--start`). `--loop A B`
gives the loop in seconds instead, and `--whole` loops everything from the first sound to the last
and a REST, for a piece that never repeats. The last CROSSFADE of the loop is blended into what
leads into its start, so the join back to it is seamless even where the second pass isn't sample for
sample the first. `cut` prints how well the join matches (1 is exact) and refuses one under
JOIN_FLOOR, which wants a `--loop` or `--whole`.

Each part is split into SEGMENT-second MP3s encoded with LAME, whose header tells a decoder the
padding to trim, so every segment decodes to its exact length. Each carries on OVERLAP past its end
into what follows it, which the game crossfades the next one in over, since no MP3 starts or ends
exactly on its samples; each is checked, and an overlap that LAME misses runs a few samples longer. Only a
few segments are decoded at a time, so a long piece costs memory by the segment, not by its length.
The segments go in `public/music/<id>-<hash>/` (kept out of git; Vite serves them in dev), named for
their content so a browser keeps them for good. The piece's rows go in the catalogue: its credit (what it's from, who it's by, or both) and
what it's fit for in the shared package's content/music.json (`--fit` the stages a room leaving its
music to chance deals it to: lobby, or a game mode; none, only picked by name), and its cut in the
client's audio/cuts.json. A re-cut keeps the credit and fit already there unless given.

Mono unless `--stereo`: what's heard of the music is mostly one channel, and a decoded second channel
doubles what each segment costs. The rate is the source's unless `--rate`; the browser decodes to its
own rate whatever the file's, so a lower rate shrinks the download and nothing else. The file keeps
its source's loudness, which cuts.json records and every use reckons its `plays` from, so pieces
used alike play alike however loud each was ripped.

`upload` puts every cut cuts.json names that isn't on the Volume yet there (a cut's name is its
content, so one already there is the same), unpacking a zip of cut folders into public/music first
if it's given one (what a cloud session hands over), and `pull` brings down whatever cuts.json names
that isn't here yet, for dev; `npm run dev` runs it first (`predev`), so nobody has to.
"""

from __future__ import annotations

import argparse
import hashlib
import importlib.util
import itertools
import json
import shutil
import subprocess
import sys
import tempfile
import zipfile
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
CROSSFADE = 0.25  # seconds of the loop's end blended into what leads into its start
JOIN_FLOOR = 0.9  # how well a found loop's join has to match (correlation) to be cut
OVERLAP = 0.08  # seconds each segment runs on into the next, for the crossfade between them
REST = 1.5  # seconds of silence after a piece looped whole, before it begins again
SILENCE = 10 ** (-50 / 20)  # a sample under this is silence, for where a piece starts and ends


# What LAME is asked for: a source's own rate and channels at about what its own encoding had.
def bitrate(rate: int, channels: int) -> str:
    return "128k" if channels == 2 else "48k" if rate <= 24000 else "64k"


NUDGE = 1152  # samples an overlap may run on to land on a length LAME decodes exactly (one frame)


def decode(path: Path, rate: int, channels: int, start: float = 0, end: float | None = None) -> np.ndarray:
    """`path` from `start` to `end` seconds as float32 samples, (frames, channels)."""
    import numpy as np

    span = ["-ss", str(start)] + (["-to", str(end)] if end is not None else [])
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", *span, "-i", str(path), "-ac", str(channels), "-ar", str(rate), "-f", "f32le", "-"],
        capture_output=True,
        check=True,
    ).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, channels)


def loudness(pcm: np.ndarray, rate: int) -> float:
    """The loudness of `pcm` as sound-levels.py measures a file's, dB."""
    import numpy as np

    with tempfile.NamedTemporaryFile(suffix=".wav") as wav:
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", str(pcm.shape[1]), "-i", "-"]
            + [wav.name],
            input=np.ascontiguousarray(pcm, dtype=np.float32).tobytes(),
            check=True,
        )
        spec = importlib.util.spec_from_file_location("levels", CLIENT / "scripts/sound-levels.py")
        assert spec and spec.loader
        levels = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(levels)
        return float(levels.loudness(levels.samples(Path(wav.name), len(pcm) / rate + 1)))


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
    """Encodes `pcm` to `out` with LAME; the frames it decodes back to."""
    import numpy as np

    channels = pcm.shape[1]
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", str(channels), "-i", "-"]
        + ["-c:a", "libmp3lame", "-b:a", bitrate(rate, channels), "-write_xing", "1", str(out)],
        input=np.ascontiguousarray(pcm, dtype=np.float32).tobytes(),
        check=True,
    )
    return len(decode(out, rate, channels))


def split(part: np.ndarray, then: np.ndarray, rate: int, into: Path, first: int) -> list[int]:
    """Writes `part` as segments numbered from `first` into `into`, each running on OVERLAP into what
    follows it (`then` after the last), or a few samples more where LAME needs them to decode to its
    exact length; each one's length in frames, without that."""
    import numpy as np

    lengths: list[int] = []
    at = 0
    size, overlap = int(SEGMENT * rate), int(OVERLAP * rate)
    run = np.concatenate([part, then[: overlap + NUDGE]])
    while at < len(part):
        stop = min(at + size, len(part))
        path = into / f"{first + len(lengths)}.mp3"
        for on in range(stop + overlap, min(stop + overlap + NUDGE, len(run)) + 1):
            if encode(run[at:on], rate, path) == on - at:
                break
        else:
            sys.exit(f"no overlap within {NUDGE} frames of {overlap} decodes {path.name} exactly")
        lengths.append(stop - at)
        at = stop
    return lengths


ANALYSIS_RATE = 11025  # Hz the loop is looked for at, before it's measured to the sample
HOP = 256  # samples between frames of that analysis, about 23 ms
SHORTEST_LOOP = 12.0  # seconds: a lag under this is a bar or a phrase repeating, not the loop


# Each frame of `x` as its spectrum's shape in 48 bands, 60 Hz to 5 kHz, loudness taken out: what
# two moments of a piece share when they're the same music.
def frames(x: np.ndarray) -> np.ndarray:
    import numpy as np

    n = 2048
    count = 1 + (len(x) - n) // HOP
    windows = x[np.arange(n)[None, :] + HOP * np.arange(count)[:, None]] * np.hanning(n)
    spectrum = np.abs(np.fft.rfft(windows, axis=1))
    freqs = np.fft.rfftfreq(n, 1 / ANALYSIS_RATE)
    edges = np.geomspace(60, 5000, 49)
    bands = np.stack([spectrum[:, (freqs >= lo) & (freqs < hi)].sum(1) for lo, hi in itertools.pairwise(edges)], 1)
    f = np.log1p(bands * 10)
    f -= f.mean(1, keepdims=True)
    f /= np.linalg.norm(f, axis=1, keepdims=True) + 1e-9
    return f.astype(np.float32)


# The lag (seconds) at which `source` repeats itself for longest, and where that repeating starts.
def coarse_loop(source: Path) -> tuple[float, float] | None:
    import numpy as np

    f = frames(decode(source, ANALYSIS_RATE, 1)[:, 0])
    fps = ANALYSIS_RATE / HOP
    alike = f @ f.T
    smooth = np.ones(int(fps)) / int(fps)
    best: tuple[int, int, int] | None = None  # frames: how long it repeats, the lag, where it starts
    for lag in range(int(SHORTEST_LOOP * fps), len(f) - int(fps)):
        same = np.convolve(np.diagonal(alike, lag), smooth, "same") > 0.85
        edges = np.diff(np.concatenate([[0], same.astype(np.int8), [0]]))
        starts, ends = np.flatnonzero(edges == 1), np.flatnonzero(edges == -1)
        if len(starts) == 0:
            continue
        i = int(np.argmax(ends - starts))
        if best is None or ends[i] - starts[i] > best[0]:
            best = (int(ends[i] - starts[i]), lag, int(starts[i]))
    if best is None or best[0] < SHORTEST_LOOP * fps / 2:
        return None
    return best[1] / fps, best[2] / fps


# Where `ref` lines up best in `region`, by normalised cross-correlation, and how well.
def line_up(ref: np.ndarray, region: np.ndarray) -> tuple[int, float]:
    import numpy as np

    size = 1 << (len(region) + len(ref) - 1).bit_length()
    corr = np.fft.irfft(np.fft.rfft(region, size) * np.conj(np.fft.rfft(ref, size)), size)
    corr = corr[: len(region) - len(ref) + 1]
    energy = np.convolve(region**2, np.ones(len(ref)), "valid")
    score = corr / (np.sqrt(energy * (ref**2).sum()) + 1e-12)
    i = int(np.argmax(score))
    return i, float(score[i])


def alike(a: np.ndarray, b: np.ndarray) -> float:
    import numpy as np

    return float(np.corrcoef(a, b)[0, 1]) if a.std() > 0 and b.std() > 0 else 0.0


# The loop of `mono` (samples at `rate`) in samples, from the lag `source` repeats at: measured to
# the sample a few seconds into the repeating, then started wherever in the repeating its join (the
# crossfade and what follows it) matches best, nothing before the loop being heard more than once.
# With how exactly the music repeats and how well the join matches.
def find_loop(source: Path, mono: np.ndarray, rate: int) -> tuple[int, int, float, float] | None:
    found = coarse_loop(source)
    if found is None:
        return None
    lag, begins = found
    window, slack = int(3 * rate), int(0.15 * rate)
    rough = int(lag * rate)
    deep = int((begins + 6) * rate)
    if deep + rough + window + slack > len(mono):
        deep = int((begins + 1.5) * rate)
    offset, match = line_up(mono[deep : deep + window], mono[deep + rough - slack : deep + rough + window + slack])
    length = rough - slack + offset
    span = rate
    earliest = deep
    while (
        earliest > 0
        and alike(
            mono[earliest - rate // 4 : earliest - rate // 4 + span],
            mono[earliest - rate // 4 + length : earliest - rate // 4 + length + span],
        )
        > 0.9
    ):
        earliest -= rate // 4
    before, after = int((CROSSFADE + 0.25) * rate), rate // 4

    def join(a: int) -> float:
        return alike(mono[a - before : a + after], mono[a + length - before : a + length + after])

    last = min(deep + 10 * rate, len(mono) - length - after)
    candidates = range(earliest + before, max(earliest + before, last) + 1, rate // 20)
    a = max(candidates, key=join)
    return a, a + length, match, join(a)


# The first and the last sample of `pcm` that isn't silence.
def sounding(pcm: np.ndarray) -> tuple[int, int]:
    import numpy as np

    loud = np.flatnonzero(np.abs(pcm).max(1) > SILENCE)
    return (int(loud[0]), int(loud[-1]) + 1) if len(loud) else (0, len(pcm))


def cut(args: argparse.Namespace) -> None:
    import numpy as np

    source = Path(args.source)
    channels = 2 if args.stereo else 1
    rate = args.rate or rate_of(source)
    pcm = decode(source, rate, channels)
    first, last = sounding(pcm)
    start = int(args.start * rate) if args.start is not None else max(0, first - rate // 20)
    if args.whole:
        a, b = start, last
        print(f"looping the whole piece: {a / rate:.2f}s to {b / rate:.2f}s")
    elif args.loop:
        a, b = (int(t * rate) for t in args.loop)
    else:
        found = find_loop(source, pcm.mean(1), rate)
        if found is None:
            sys.exit(f"{source.name} never repeats itself: give --whole, or --loop A B")
        a, b, match, join = found
        print(f"loop {a / rate:.3f}s to {b / rate:.3f}s ({(b - a) / rate:.2f}s), repeats {match:.3f}, join {join:.3f}")
        if join < JOIN_FLOOR:
            sys.exit(f"the join matches only {join:.3f}: listen, and give --loop A B or --whole")
    start = min(start, a)
    intro = pcm[start:a]
    loop = pcm[a:b].copy()
    fade = min(int(CROSSFADE * rate), a - start, len(loop))
    if args.whole:
        loop = np.concatenate([loop, np.zeros((int(REST * rate), channels), dtype=np.float32)])
    elif fade:
        ramp = np.linspace(0, 1, fade, dtype=np.float32)[:, None]
        loop[-fade:] = loop[-fade:] * (1 - ramp) + pcm[a - fade : a] * ramp
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        intro_lengths = split(intro, loop, rate, work, 0)
        loop_lengths = split(loop, loop, rate, work, len(intro_lengths))
        files = sorted(work.iterdir(), key=lambda p: int(p.stem))
        digest = hashlib.sha256(b"".join(p.read_bytes() for p in files)).hexdigest()[:8]
        name = f"{args.id}-{digest}"
        into = CUTS / name
        into.mkdir(parents=True, exist_ok=True)
        for p in files:
            shutil.move(str(p), into / p.name)
    # Measured over the loop, which is what's heard of it for as long as it plays.
    looped = range(len(intro_lengths), len(files))
    looping = [decode(into / f"{i}.mp3", rate, channels)[:n] for i, n in zip(looped, loop_lengths, strict=True)]
    loud = loudness(np.concatenate(looping), rate)
    kb = sum(p.stat().st_size for p in into.iterdir()) / 1000
    print(f"wrote {into.relative_to(CLIENT)}: {len(files)} segments, {kb:.0f} KB, file loudness {loud:.1f} dB")
    credit = {"title": args.title, "from": args.source_from, "by": args.by, "fit": args.fit}
    write_row(CATALOGUE, args.id, {k: v for k, v in credit.items() if v is not None})
    cut_row = {
        "cut": name,
        "rate": rate,
        "overlap": int(OVERLAP * rate),
        "intro": intro_lengths,
        "loop": loop_lengths,
        "loudness": round(loud, 1),
    }
    write_row(CUT_ROWS, args.id, cut_row)
    subprocess.run(["npx", "prettier", "--write", str(CATALOGUE), str(CUT_ROWS)], cwd=CLIENT.parents[1], check=True)


# Puts `row` over the piece's row in a catalogue file, or adds one at its end.
def write_row(path: Path, id: str, row: dict[str, object]) -> None:
    rows = json.loads(path.read_text())
    merged = {**rows.get(id, {}), **row}
    if path == CATALOGUE:
        missing = {"title", "fit"} - merged.keys() | ({"from"} if not {"from", "by"} & merged.keys() else set())
        if missing:
            sys.exit(f"{id} is new: give --{' --'.join(sorted(missing))}" + (" (or --by)" if "from" in missing else ""))
    rows[id] = merged
    path.write_text(json.dumps(rows, indent=2, ensure_ascii=False) + "\n")


def upload(args: argparse.Namespace) -> None:
    if args.cuts:
        with zipfile.ZipFile(args.cuts) as cuts:
            cuts.extractall(CUTS)
    listed = subprocess.run(["modal", "volume", "ls", VOLUME, "/"], capture_output=True, text=True, check=True)
    there = {line.strip().strip("/") for line in listed.stdout.splitlines()}
    wanted = sorted({row["cut"] for row in json.loads(CUT_ROWS.read_text()).values()} - there)
    missing = [name for name in wanted if not (CUTS / name).is_dir()]
    if missing:
        sys.exit(f"not on the Volume nor in {CUTS.relative_to(CLIENT)}: {', '.join(missing)}")
    for name in wanted:
        subprocess.run(["modal", "volume", "put", VOLUME, str(CUTS / name), f"/{name}"], check=True)
    print(f"music: {len(wanted)} cuts uploaded, {len(there)} already on the Volume")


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
    looping = c.add_mutually_exclusive_group()
    looping.add_argument("--loop", nargs=2, type=float, metavar=("A", "B"))
    looping.add_argument("--whole", action="store_true")
    c.add_argument("--start", type=float)
    c.add_argument("--stereo", action="store_true")
    c.add_argument("--rate", type=int)
    c.add_argument("--title")
    c.add_argument("--from", dest="source_from")
    c.add_argument("--by")
    c.add_argument("--fit", nargs="*", choices=["lobby", "racing", "shootout"])
    c.set_defaults(run=cut)
    u = sub.add_parser("upload")
    u.add_argument("cuts", nargs="?", help="a zip of cut folders to unpack into public/music first")
    u.set_defaults(run=upload)
    sub.add_parser("pull").set_defaults(run=pull)
    args = parser.parse_args()
    args.run(args)


if __name__ == "__main__":
    main()
