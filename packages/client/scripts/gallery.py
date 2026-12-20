"""The guide's photos and videos (its gallery's, its places' and its game modes', a folder each in
public/assets/guide/), filmed from the game and kept on the repo's `gallery` release rather than in
git, since every version of a file committed is in every clone for good.

    python packages/client/scripts/gallery.py clip <id> <film.mp4> --still S [--keep-source | --from S --to S]
    npm run gallery:upload -- [photos.zip] [--delete FILE ...]
    python packages/client/scripts/gallery.py pull

`clip` writes a video into the gallery folder (<id>.mp4, 1600 x 900) with its three stills: <id>.jpg,
the frame at `--still` seconds that the lightbox opens on; <id>-thumb.jpg, the gallery's; and
<id>-play.jpg, the thumb with the gallery's play button on it, which the README shows.
Use --keep-source for a finished video. It keeps the original file and poster dimensions
and crops only the thumbnails to fill the gallery tiles. A photo is
<id>.jpg at 1600 x 900 and its 480 x 270 <id>-thumb.jpg. The id then goes in GALLERY
(guide/content.ts), with `video: true` for a video, and in the README, linked where Pages serves it.

`upload` unpacks an optional ZIP and uploads new and resized local files to the gallery release using gh.
A ZIP contains paths like gallery/duel.jpg. With --delete, only files from the ZIP are uploaded,
then the named files are removed. Omit the ZIP for deletion alone. Cached copies are moved to a
temporary directory so a later upload won't restore them. For example,

    npm run gallery:upload -- photos.zip --delete gallery/old.jpg gallery/old-thumb.jpg

`pull` fetches missing and resized assets before dev and deploy. Each release asset is named
`<folder>.<file>`.
"""

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import zipfile
from pathlib import Path

REPO = "kathirmeyyappan/kathir-world"
RELEASE = "gallery"
GUIDE = Path(__file__).resolve().parent.parent / "public/assets/guide"
FOLDERS = ("gallery", "places", "modes")
GALLERY = GUIDE / "gallery"
SIZE = (1600, 900)
THUMB = (480, 270)
CRF = 26
KINDS = {".jpg", ".mp4"}
BUTTON = 88  # px across the play button on a thumb, its border BORDER and its arrow on a 9-cell grid
BORDER = 6
ARROW = [1, 2, 3, 4, 5, 4, 3, 2, 1]  # cells lit in each row, from the third column


def clip(args: argparse.Namespace) -> None:
    from PIL import Image, ImageDraw, ImageOps

    span = (["-ss", str(args.start)] if args.start else []) + (["-to", str(args.end)] if args.end else [])
    scale = f"scale={SIZE[0]}:{SIZE[1]}:flags=lanczos"
    GALLERY.mkdir(parents=True, exist_ok=True)
    out = GALLERY / f"{args.id}.mp4"
    if args.keep_source:
        if args.start is not None or args.end is not None:
            raise SystemExit("--keep-source cannot trim a clip")
        if Path(args.source).resolve() != out.resolve():
            shutil.copyfile(args.source, out)
    else:
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", *span, "-i", args.source, "-vf", scale]
            + ["-c:v", "libx264", "-crf", str(CRF), "-preset", "slow", "-pix_fmt", "yuv420p"]
            + ["-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(out)],
            check=True,
        )
    with tempfile.TemporaryDirectory() as tmp:
        frame = Path(tmp) / "still.png"
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-ss", str(args.still), "-i", str(out), "-frames:v", "1", str(frame)],
            check=True,
        )
        still = Image.open(frame).convert("RGB")
    still.save(GALLERY / f"{args.id}.jpg", quality=85)
    thumb = ImageOps.fit(still, THUMB, method=Image.Resampling.LANCZOS)
    thumb.save(GALLERY / f"{args.id}-thumb.jpg", quality=85)
    left, top = (THUMB[0] - BUTTON) // 2, (THUMB[1] - BUTTON) // 2
    draw = ImageDraw.Draw(thumb)
    draw.rectangle([left, top, left + BUTTON - 1, top + BUTTON - 1], fill="white")
    draw.rectangle([left + BORDER, top + BORDER, left + BUTTON - BORDER - 1, top + BUTTON - BORDER - 1], fill="black")
    cell = (BUTTON - 2 * BORDER) // 15
    x0, y0 = left + (BUTTON - 9 * cell) // 2, top + (BUTTON - 9 * cell) // 2
    for row, lit in enumerate(ARROW):
        draw.rectangle(
            [x0 + 2 * cell, y0 + row * cell, x0 + (2 + lit) * cell - 1, y0 + (row + 1) * cell - 1], fill="white"
        )
    thumb.save(GALLERY / f"{args.id}-play.jpg", quality=85)
    print(f"gallery: {out.name}, {out.stat().st_size / 1e6:.1f} MB, and its stills")


def asset_name(value: str) -> str:
    folder, _, name = value.partition("/" if "/" in value else ".")
    if (
        folder not in FOLDERS
        or not re.fullmatch(r"[A-Za-z0-9_-][A-Za-z0-9_.-]*", name)
        or Path(name).suffix not in KINDS
    ):
        raise argparse.ArgumentTypeError(f"expected an exact guide asset like gallery/duel.jpg, got {value!r}")
    return f"{folder}.{name}"


def unpack(path: str, remove: set[str]) -> set[str]:
    with zipfile.ZipFile(path) as archive:
        if not remove:
            archive.extractall(GUIDE)
            return set()
        members = {}
        for entry in archive.infolist():
            name = entry.filename
            if entry.is_dir() or name.startswith("__MACOSX/") or Path(name).name == ".DS_Store":
                continue
            if "/" not in name:
                sys.exit(f"expected a folder in ZIP path {name!r}")
            try:
                members[asset_name(name)] = entry
            except argparse.ArgumentTypeError as e:
                sys.exit(str(e))
        if not members:
            sys.exit("gallery: no assets in ZIP")
        if conflict := remove.intersection(members):
            sys.exit(f"gallery: cannot upload and delete {', '.join(sorted(conflict))}")
        archive.extractall(GUIDE, members=members.values())
        return set(members)


def upload(args: argparse.Namespace) -> None:
    remove = set(args.delete)
    incoming = unpack(args.zip, remove) if args.zip else set()
    view = ["gh", "release", "view", RELEASE, "-R", REPO, "--json", "assets"]
    listed = subprocess.run(view, capture_output=True, text=True, check=False)
    if listed.returncode:
        if remove:
            sys.exit(listed.stderr.strip() or "gallery: could not read the release")
        notes = "The guide's gallery (packages/client/scripts/gallery.py)."
        subprocess.run(
            ["gh", "release", "create", RELEASE, "-R", REPO, "--title", "Gallery", "--notes", notes], check=True
        )
        listed = subprocess.run(view, capture_output=True, text=True, check=True)
    there = {a["name"]: a["size"] for a in json.loads(listed.stdout)["assets"]}
    here = {f"{folder}.{p.name}": p for folder in FOLDERS for p in sorted((GUIDE / folder).glob("*"))}
    files = {
        name: p
        for name, p in here.items()
        if (not remove or name in incoming) and p.suffix in KINDS and there.get(name) != p.stat().st_size
    }
    if files:
        with tempfile.TemporaryDirectory() as tmp:
            named = [shutil.copy(p, Path(tmp) / name) for name, p in files.items()]
            subprocess.run(["gh", "release", "upload", RELEASE, "-R", REPO, "--clobber", *named], check=True)
        print(f"gallery: uploaded {', '.join(files)}")
    elif not remove:
        print("gallery: the release has every file here")

    backup = None
    for name in sorted(remove):
        if name in there:
            subprocess.run(["gh", "release", "delete-asset", RELEASE, name, "-R", REPO, "--yes"], check=True)
            print(f"gallery: deleted {name}")
        else:
            print(f"gallery: already absent: {name}")
        if name in here and here[name].is_file():
            if backup is None:
                backup = Path(tempfile.mkdtemp(prefix="gallery-removed-"))
                print(f"gallery: saving removed local files in {backup}")
            shutil.move(here[name], backup / name)


def pull(_: argparse.Namespace) -> None:
    headers = {"Accept": "application/vnd.github+json"}
    if token := os.environ.get("GITHUB_TOKEN"):
        headers["Authorization"] = f"Bearer {token}"
    url = f"https://api.github.com/repos/{REPO}/releases/tags/{RELEASE}"
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=headers)) as response:
            assets = json.load(response)["assets"]
        for asset in assets:
            folder, _, name = asset["name"].partition(".")
            if folder not in FOLDERS:
                continue
            path = GUIDE / folder / name
            path.parent.mkdir(parents=True, exist_ok=True)
            if path.exists() and path.stat().st_size == asset["size"]:
                continue
            urllib.request.urlretrieve(asset["browser_download_url"], path)
            print(f"gallery: fetched {asset['name']}")
    except OSError as error:
        print(f"gallery: couldn't fetch the gallery ({error}); the guide runs without it", file=sys.stderr)
        if os.environ.get("CI"):
            raise


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(required=True)
    c = sub.add_parser("clip")
    c.add_argument("id")
    c.add_argument("source")
    c.add_argument("--still", type=float, required=True, help="seconds into the clip of the frame it opens on")
    c.add_argument("--keep-source", action="store_true", help="copy a finished MP4 without re-encoding")
    c.add_argument("--from", dest="start", type=float, help="seconds into the source the clip starts")
    c.add_argument("--to", dest="end", type=float, help="seconds into the source the clip ends")
    c.set_defaults(run=clip)
    u = sub.add_parser("upload")
    u.add_argument("zip", nargs="?", help="a zip of the guide's photo folders to unpack over them first")
    u.add_argument(
        "--delete",
        nargs="+",
        action="extend",
        type=asset_name,
        default=[],
        metavar="FILE",
        help="remove exact paths (gallery/duel.jpg or gallery.duel.jpg) after upload, or alone without a ZIP",
    )
    u.set_defaults(run=upload)
    sub.add_parser("pull").set_defaults(run=pull)
    args = parser.parse_args()
    args.run(args)


if __name__ == "__main__":
    main()
