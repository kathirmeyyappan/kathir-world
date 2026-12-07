"""Lays level frames taken from one spot round a cylinder (film/take.ts `pan`).

python3 panorama.py OUT FOV APART FRAME... : FOV the frames' vertical field of view in degrees,
APART the degrees of yaw from each frame to the next, left to right. Each column of the panorama is
taken from the frame whose middle is nearest it, so every frame is used only within APART / 2 of
its middle, and the panorama is cropped to the height all of them cover there.
"""

import sys

import numpy as np
from PIL import Image


def sample(frame: np.ndarray, y: np.ndarray, x: np.ndarray) -> np.ndarray:
    """The frame at (y, x), in pixels, blended between the four pixels round each."""
    h, w, _ = frame.shape
    y = np.clip(y, 0, h - 1)
    x = np.clip(x, 0, w - 1)
    y0, x0 = np.minimum(y.astype(int), h - 2), np.minimum(x.astype(int), w - 2)
    dy, dx = (y - y0)[..., None], (x - x0)[..., None]
    top = frame[y0, x0] * (1 - dx) + frame[y0, x0 + 1] * dx
    bottom = frame[y0 + 1, x0] * (1 - dx) + frame[y0 + 1, x0 + 1] * dx
    return top * (1 - dy) + bottom * dy


def main() -> None:
    out, fov, apart, *paths = sys.argv[1:]
    frames = [np.asarray(Image.open(p).convert("RGB"), dtype=np.float32) for p in paths]
    h, w, _ = frames[0].shape
    f = (h / 2) / np.tan(np.radians(float(fov)) / 2)  # pixels to a unit of tangent
    step = np.radians(float(apart))
    width = round(len(frames) * step * f)
    height = round(h * np.cos(step / 2)) // 2 * 2

    azimuth = (np.arange(width) + 0.5) / f - len(frames) * step / 2
    rise = (np.arange(height) + 0.5 - height / 2) / f  # height up the cylinder, a unit from the eye
    nearest = np.clip(np.round(azimuth / step + (len(frames) - 1) / 2), 0, len(frames) - 1).astype(int)
    pano = np.zeros((height, width, 3), dtype=np.float32)
    for i, frame in enumerate(frames):
        cols = np.nonzero(nearest == i)[0]
        off = azimuth[cols] - (i - (len(frames) - 1) / 2) * step
        x = w / 2 + f * np.tan(off) - 0.5
        y = h / 2 + np.outer(rise, 1 / np.cos(off)) * f - 0.5
        pano[:, cols] = sample(frame, y, np.broadcast_to(x, y.shape))
    Image.fromarray(np.clip(pano, 0, 255).astype(np.uint8)).save(out)


if __name__ == "__main__":
    main()
