"""Grade Trailer 2 and cut its 60 fps rolls to Big Dawgs."""

import argparse
import subprocess
import tempfile
from math import cos, exp, pi, sin
from pathlib import Path

import cv2 as cv
import numpy as np

FILM = Path(__file__).resolve().parents[1]
FPS = 60
FRAMES = 1572
CARD = 1350
RUNNERS = ("yoshi", "squidward", "daisy", "sahur", "luigi", "wario", "mike", "spongebob")
width, height = 1080, 1920
center = (540, 960)
y, x = np.ogrid[-1 : 1 : height * 1j, -1 : 1 : width * 1j]
vig = np.uint8(np.clip(269 - 30 * x**2 - 42 * y**2 - 10 * (x * y) ** 2, 0, 255))
vig = cv.merge([vig] * 3)


def grade(name):
    low, high, gamma, contrast, sat = {
        "sun": ([10, 2, 5], [222, 243, 255], 0.89, 1.13, 1.12),
        "night": ([13, 4, 6], [255, 241, 248], 0.70, 1.10, 1.32),
        "ice": ([18, 8, 3], [255, 251, 241], 0.95, 1.16, 1.12),
        "day": ([9, 5, 2], [249, 249, 253], 0.93, 1.15, 1.15),
        "fire": ([12, 5, 4], [205, 242, 255], 0.9, 1.15, 1.13),
        "intro": ([13, 4, 4], [242, 244, 255], 0.84, 1.10, 1.13),
    }[name]
    z = np.linspace(0, 1, 256) ** gamma
    z = (z - 0.43) * contrast + 0.43
    z = np.clip(z, 0, 1)
    return np.uint8(np.array(low) + (np.array(high) - np.array(low)) * z[:, None])[None, :, :], sat


looks = {key: grade(key) for key in ("night", "intro", "sun", "day", "ice", "fire")}


def transform(im, zoom, dx=0, dy=0, angle=0):
    m = cv.getRotationMatrix2D(center, angle, zoom)
    m[:, 2] += [1.5 * dx, 1.5 * dy]
    return cv.warpAffine(im, m, (width, height), flags=cv.INTER_LINEAR, borderMode=cv.BORDER_REFLECT_101)


def color(im, name, saturate=1):
    lut, sat = looks[name]
    im = cv.LUT(im, lut)
    grey = cv.cvtColor(cv.cvtColor(im, cv.COLOR_BGR2GRAY), cv.COLOR_GRAY2BGR)
    im = cv.addWeighted(im, sat * saturate, grey, 1 - sat * saturate, 0)
    glow = cv.resize(im, (90, 160), interpolation=cv.INTER_AREA)
    glow = cv.GaussianBlur(cv.subtract(glow, (145, 145, 145, 0)), (9, 9), 2)
    im = cv.addWeighted(im, 1, cv.resize(glow, (width, height)), 0.21, 0)
    return cv.multiply(im, vig, scale=1 / 255)


def burst(im, strength):
    if strength < 0.012:
        return im
    halo = cv.resize(im, (60, 107), interpolation=cv.INTER_AREA)
    halo = cv.GaussianBlur(halo, (13, 13), 3.1)
    im = cv.addWeighted(im, 1 - 0.45 * strength, cv.resize(halo, (width, height)), 0.94 * strength, 0)
    return cv.addWeighted(im, 1 - 0.62 * strength, im, 0, 199 * strength**1.48)


def radial(im, strength):
    if strength < 0.03:
        return im
    streak = cv.addWeighted(transform(im, 1 + 0.041 * strength), 0.56, transform(im, 1 + 0.1 * strength), 0.44, 0)
    im = cv.addWeighted(im, 1 - 0.39 * strength, streak, 0.39 * strength, 0)
    b, g, r = cv.split(im)
    delta = round(9 * strength)
    return cv.merge([np.roll(b, delta, axis=1), g, np.roll(r, -delta, axis=1)])


def pulse(t, center, spread):
    return exp(-(((t - center) / spread) ** 2))


def ease(t):
    t = max(0, min(1, t))
    return t * t * (3 - 2 * t)


def jolt(im, t, roll=0, gain=1):
    force = gain * exp(-t / 5.1) if 0 <= t < 27 else 0
    a = roll + force * 1.85 * cos(t * 1.04)
    zoom = 1.02 + 0.0308 * abs(a) + 0.111 * force
    im = transform(im, zoom, 17 * force * sin(1.25 * t), force * 19 * cos(1.3 * t), a)
    return radial(im, force * 0.89)


def shock(im, t):
    yy, xx = np.ogrid[:height, :width]
    dx = np.float32(xx - 540)
    dy = np.float32(yy - 1000)
    r = np.sqrt(dx * dx + dy * dy)
    radius = 54 + 66 * t
    rim = np.exp(-(((r - radius) / 54) ** 2))
    v = 1 - 28 * rim / (r + 5)
    im = cv.remap(im, v * dx + 540, v * dy + 1000, cv.INTER_LINEAR, borderMode=cv.BORDER_REFLECT_101)
    return cv.add(im, cv.cvtColor(np.uint8(rim * 72), cv.COLOR_GRAY2BGR))


def mix(a, b, u):
    return cv.addWeighted(a, 1 - u, b, u, 0)


def night(im):
    im = color(im, "night", 1.01)
    sm = cv.resize(im, (72, 128), interpolation=cv.INTER_AREA)
    blue = cv.GaussianBlur(cv.subtract(sm, (54, 54, 54, 0)), (13, 13), 3.2)
    return cv.addWeighted(im, 1, cv.resize(blue, (1080, 1920)), 0.18, 1)


def orbit(im, n):
    u = n / 307
    a = -1.1 * cos(2 * pi * u) + 1.45 * sin(4 * pi * u)
    scale = 1.062 + 0.049 * sin(pi * u) ** 2 + 0.053 * cos(3 * pi * u) ** 2
    im = transform(im, scale, 0, 7, a)
    smudge = round(5 + 13 * (1 - cos(4 * pi * u)) * 0.5)
    im = night(mix(im, cv.blur(im, (smudge, 1)), 0.18))
    return cv.convertScaleAbs(im, alpha=1 - 0.65 * ease((u - 0.964) / 0.036))


def air(im, t):
    u = t / 159
    a = 3.95 * sin(2 * pi * u) - 1.42 * sin(4 * pi * u) - 0.9 * u
    z = 1.032 + 0.124 * (a / 4.6) ** 2 + 0.085 * sin(pi * u) ** 4 + 0.073 * u**6
    edge = 1 - sin(pi * u) ** 10
    match = ease((t - 134) / 25)
    im = transform(im, 1 + (z - 1) * edge, 17 * match, 23 * match, a * edge)
    im = night(im)
    if t < 14:
        im = burst(im, 0.93 * exp(-t / 2.7))
    return im


def hit(im, t):
    a = -2.8 * cos(t * 0.084) * exp(-t / 38)
    im = color(im, "sun", 1.02)
    if t < 2:
        lum = cv.cvtColor(im, cv.COLOR_BGR2GRAY)
        lum = cv.LUT(lum, np.uint8(np.clip((np.arange(256, dtype=float) - 66) * 5.8, 0, 255)))
        outline = cv.dilate(cv.Canny(cv.GaussianBlur(im, (5, 5), 1), 82, 184), np.ones((3, 3), np.uint8))
        ink = cv.bitwise_xor(lum, outline)
        im = cv.merge([cv.convertScaleAbs(ink, alpha=0.83), ink, ink])
        im = transform(im, 1.08 + 0.02 * t, 0, 18, -1.1)
    else:
        if t < 20:
            im = shock(im, t - 2)
        im = jolt(im, t - 2, a, 1.13)
        if t < 15:
            im = burst(im, 0.65 * exp(-(t - 2) / 3.8))
        if 50 <= t < 60:
            im = burst(im, 0.23 * exp(-(t - 50) / 3.1))
    return im


def run(im, k, t):
    n = 154 + 20 * k + t / 2
    d = t / 2
    decay = (1.19 if k == 0 else 0.84) * exp(-d / 3.3)
    shake = decay * cos(d * 2.5)
    lead = max(0, 1 - (19.5 - d) / 3) ** 2
    direction = (-1) ** (k // 2)
    angle = 1.85 * sin(0.044 * n) + 0.9 * sin(0.108 * n) + direction * (shake * 1.95 + lead * 1.6)
    zoom = 1.063 + 0.142 * decay + 0.044 * lead + 0.012 * sin(n * 0.12)
    im = transform(im, zoom, direction * decay * 16 * sin(d * 2 + 0.7), shake * 21, angle)
    im = color(im, ("sun", "night", "ice", "fire", "ice", "night", "sun", "day")[k])
    im = radial(im, max(decay, lead * 0.5))
    if t < 8:
        power = (1.25 if k == 0 else 0.68) * exp(-d / 1.12)
        im = cv.addWeighted(im, 1 - 0.075 * power, im, 0, 54 * power)
    im = cv.convertScaleAbs(im, alpha=1 - 0.19 * lead)
    return burst(im, 0.75 * exp(-t / 2.95)) if k == 0 else im


def pound(im, t):
    if t >= 70:
        return hit(im, t - 70)
    im = color(im, "sun", 1.06)
    if t < 16:
        match = 1 - ease(t / 15)
        return transform(im, 1.056 + 0.066 * match, -25 * match, -41 * match, -0.9 + 1.9 * t / 16)
    im = jolt(im, t, np.interp(t, [16, 31, 52, 67, 76], [1, 5, 1, -4, 1]), 0.32)
    if t > 45:
        amt = 0.45 * ease((t - 45) / 21)
        im = mix(im, cv.blur(im, (1, round(amt * 95) + 1)), amt)
    return cv.convertScaleAbs(im, alpha=1 - 0.11 * (t - 66)) if t >= 67 else im


def race(im, n):
    i = min(3, n // 40)
    t = n - 40 * i
    u = t / (39 if i < 3 else 77)
    roll = (-3 + 5 * u, 5 * cos(pi * u), -4 * cos(pi * u), -4.2 * sin(2 * pi * u))[i]
    im = color(im, ("night", "intro", "ice", "sun")[i], 1.03)
    if t >= 52:
        roll = roll * (1 - ease((t - 58) / 36)) - 2.65 * pulse(t, 115, 29) + 1.3 * pulse(t, 168, 26)
        zoom = 1.02 + 0.0308 * (roll**2 + 0.22 * ease((t - 58) / 24)) ** 0.5
        im = transform(im, zoom, angle=roll)
        return cv.convertScaleAbs(im, alpha=1 - ease((t - 194) / 41))
    im = jolt(im, t, roll, (0.92, 0.72, 0.73, 0.55)[i])
    if t < 14:
        im = burst(im, (0.85, 0.38, 0.46, 0.74)[i] * exp(-t / 2.75))
    if 40 <= t < 49:
        im = burst(im, 0.22 * exp(-(t - 40) / 3.5))
    return im


def frames(path, count):
    video = cv.VideoCapture(str(path))
    try:
        if video.get(cv.CAP_PROP_FPS) != FPS:
            raise ValueError(f"Expected a {FPS} fps roll at {path}")
        for n in range(count):
            ok, im = video.read()
            if not ok:
                raise ValueError(f"Missing frame {n} in {path}")
            if im.shape[:2] != (height, width):
                im = cv.resize(im, (width, height))
            yield im
    finally:
        video.release()


def shots(folder):
    def roll(name, count):
        return enumerate(frames(folder / f"{name}.mp4", count))

    for t, im in roll("opening", 308):
        yield orbit(im, t)
    for k, name in enumerate(RUNNERS):
        for t, im in roll("run-" + name, 40):
            yield run(im, k, t)
    for t, im in roll("dragon", 160):
        yield air(im, t)
    for t, im in roll("pound", 160):
        yield pound(im, t)
    for t, im in roll("bridge", 100):
        if 40 <= t < 60:
            continue
        yield jolt(color(im, "ice" if t < 40 else "fire"), t % 60, gain=0.8)
    for t, im in roll("race", 120):
        yield race(im, t)
    for t, im in roll("ramp", 240):
        yield race(im, t + 120)


def edit(folder, outro):
    card = frames(outro, FRAMES - CARD)
    for n, im in enumerate(shots(folder)):
        if n >= CARD:
            im = cv.addWeighted(im, 1, next(card), ease((n - CARD) / 38), 0)
        yield im
    yield from card


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("song", type=Path)
    parser.add_argument("--rolls", type=Path, default=FILM / "out/trailer2")
    args = parser.parse_args()
    cv.setNumThreads(1)
    with tempfile.TemporaryDirectory() as tmp:
        outro = Path(tmp) / "card.mp4"
        subprocess.run(["bash", str(FILM / "outro.sh"), str(outro)], check=True)
        cmd = [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-f",
            "rawvideo",
            "-s",
            "1080x1920",
            "-pix_fmt",
            "bgr24",
            "-r",
            str(FPS),
            "-i",
            "-",
            "-ss",
            "20.14",
            "-t",
            str(FRAMES / FPS),
            "-i",
            str(args.song),
            "-map",
            "0:v",
            "-map",
            "1:a",
            "-af",
            "volume=0.767,afade=t=in:d=0.02,afade=t=out:st=22:d=4.2:curve=hsin",
            "-vf",
            "scale=out_color_matrix=bt709,format=yuv420p",
            "-colorspace",
            "bt709",
            "-color_primaries",
            "bt709",
            "-color_trc",
            "bt709",
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-b:v",
            "7500k",
            "-maxrate",
            "9500k",
            "-bufsize",
            "13500k",
            "-g",
            "60",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-movflags",
            "+faststart",
            str(args.rolls / "trailer2.mp4"),
        ]
        with subprocess.Popen(cmd, stdin=subprocess.PIPE) as enc:
            for frame in edit(args.rolls, outro):
                enc.stdin.write(frame.tobytes())
        if enc.returncode:
            raise subprocess.CalledProcessError(enc.returncode, cmd)


if __name__ == "__main__":
    main()
