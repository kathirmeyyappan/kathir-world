#!/usr/bin/env python3
"""A velocity edit of the duo rolls, from the list `edl.py` writes. Run it where the song and the list are:
`cut.py edl.json [--preview] [--log] [--from s --to s] [--out file]`. Needs ffmpeg, numpy and opencv.
--preview renders a third of the size, fast; --log prints the world seconds of its roll each cut covers.

edl: {rolls, song, size:[w,h], end, fade:[video_from, audio_from], dense:{roll: frames per world second},
      cuts:[{at, roll | panel, ...}]}
A cut runs from its `at` (seconds of song) to the next cut's. Times in a cut's keys are song seconds.
  speed    number or [[t, v], ...]: world seconds a second, eased between keys
  span     [w0, w1]: the cut covers just that much of the roll's world time, its speed keys only the shape
  sync     [world_t, song_t]: the roll's world time at a song time (else `in`, world seconds at the cut's start;
           or carry: true to run on from where the last cut's world time got to)
  flash    white at the cut's start (0..1.5);  black: a dip to black at its start
  hits     [t...] punch + flash + shake again;   impact [t...] frames of inked black and white
  impactFrames  how many frames an impact treatment holds (2.5 by default)
  punch, shake, split (chromatic, px), zblur (zoom blur at hits)
  zoom     [[t, z], ...]   fisheye [[t, k], ...] (k 0 none, 1 strong, 3 a peephole)   tilt [[t, deg], ...]
  bars     [[t, share of height], ...]   dim [[t, 0..1], ...]   bw 0..1   strobe [t0, t1] (every other frame black)
  whipIn / whipOut  'l' 'r' 'u' 'd': the picture smeared in / out that way over 5 frames
  sharp    true: take the nearest source frame, with no temporal blend (for crisp camera moves)
Each cut's source frames (pre-fx, at its retimed speed) are also written to cuts/NN-name.mp4.
"""
import json, os, subprocess, sys
import numpy as np, cv2

FPS = 60
SHUTTER = 0.7  # of a frame's time its picture gathers


def probe(path):
    out = subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries',
                                   'stream=width,height,nb_frames,r_frame_rate', '-of', 'csv=p=0', path]).decode().strip().split(',')
    a, b = out[2].split('/')
    return int(out[0]), int(out[1]), int(out[3]), float(a) / float(b)


class Reel:
    """A roll's frames, read forward from wherever they were last asked for."""

    def __init__(self, path):
        self.path = path
        self.w, self.h, self.n, self.fps = probe(path)
        self.proc, self.next, self.kept = None, 0, {}

    def open(self, n):
        if self.proc: self.proc.kill(); self.proc.wait()
        self.proc = subprocess.Popen(['ffmpeg', '-v', 'error', '-ss', f'{max(0, (n - 0.4) / self.fps):.6f}', '-i', self.path,
                                      '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, bufsize=1 << 24)
        self.next = n

    def get(self, n):
        n = int(min(self.n - 1, max(0, n)))
        if n in self.kept: return self.kept[n]
        if self.proc is None or n < self.next or n > self.next + 400: self.open(n)
        size = self.w * self.h * 3
        while self.next <= n:
            raw = self.proc.stdout.read(size)
            if len(raw) < size:
                return self.kept[max(self.kept)] if self.kept else np.zeros((self.h, self.w, 3), np.uint8)
            self.kept[self.next] = np.frombuffer(raw, np.uint8).reshape(self.h, self.w, 3)
            self.next += 1
        for k in [k for k in self.kept if k < n - 40]: del self.kept[k]
        return self.kept[n]

    def span(self, a, b):
        """The picture gathered from file frame a to b (floats)."""
        a, b = max(0, a), min(self.n - 1, max(a, b))
        if b - a < 1.0:
            p = (a + b) / 2
            lo = int(np.floor(p)); k = p - lo
            if k < 0.03 or lo + 1 >= self.n: return self.get(lo)
            if k > 0.97: return self.get(lo + 1)
            return cv2.addWeighted(self.get(lo), 1 - k, self.get(lo + 1), k, 0)
        count = int(min(12, max(2, round(b - a) + 1)))
        acc = np.zeros((self.h, self.w, 3), np.float32)
        for p in np.linspace(a, b, count): acc += self.get(round(p))
        return (acc / count).astype(np.uint8)


_reels = {}


def reel(rolls, name):
    if name not in _reels: _reels[name] = Reel(os.path.join(rolls, name + '.mp4'))
    return _reels[name]


def ease(k):
    k = min(1.0, max(0.0, k)); return k * k * (3 - 2 * k)


def key(v, t, smooth=True):
    if not isinstance(v, list): return float(v or 0)
    if t <= v[0][0]: return float(v[0][1])
    for (t0, a), (t1, b) in zip(v, v[1:]):
        if t <= t1:
            k = (t - t0) / max(1e-9, t1 - t0)
            return a + (b - a) * (ease(k) if smooth else k)
    return float(v[-1][1])


def decay(t, tau):
    return float(np.exp(-t / tau)) if t >= 0 else 0.0


def world_times(cut, at, count, carry):
    """World seconds at each output frame's start, and one past the end."""
    sub = 8
    step = 1 / FPS / sub
    sp = np.array([key(cut.get('speed', 1), at + i * step) for i in range(count * sub + sub)])
    cum = np.concatenate([[0], np.cumsum(sp * step)])
    if 'span' in cut:
        w0, w1 = cut['span']
        return w0 + cum[::sub] * (w1 - w0) / max(1e-9, cum[count * sub])
    if 'sync' in cut:
        wt, st = cut['sync']
        i = (st - at) / step
        start = wt - np.interp(i, np.arange(len(cum)), cum)
    elif cut.get('carry'): start = carry
    else: start = cut.get('in', 0)
    return start + cum[::sub]


def fit(img, w, h):
    ih, iw = img.shape[:2]
    s = max(w / iw, h / ih)
    if abs(s - 1) > 1e-3:
        img = cv2.resize(img, (round(iw * s), round(ih * s)), interpolation=cv2.INTER_LANCZOS4 if s > 1 else cv2.INTER_AREA)
    ih, iw = img.shape[:2]
    x, y = (iw - w) // 2, (ih - h) // 2
    return img[y:y + h, x:x + w]


def affine(img, zoom=1.0, dx=0.0, dy=0.0, tilt=0.0):
    h, w = img.shape[:2]
    if abs(zoom - 1) < 1e-4 and abs(dx) < 0.01 and abs(dy) < 0.01 and abs(tilt) < 0.01: return img
    m = cv2.getRotationMatrix2D((w / 2, h / 2), tilt, zoom)
    m[0, 2] += dx; m[1, 2] += dy
    return cv2.warpAffine(img, m, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)


_grid = {}


def fisheye(img, k):
    """Bulges the picture out from its middle, its corners drawn in: the middle k+1 times bigger than the edge."""
    if abs(k) < 0.01: return img
    h, w = img.shape[:2]
    if (w, h) not in _grid:
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        half = np.hypot(w / 2, h / 2)
        dx, dy = (xx - w / 2) / half, (yy - h / 2) / half
        _grid[(w, h)] = (dx, dy, dx * dx + dy * dy, half)
    dx, dy, r2, half = _grid[(w, h)]
    s = (1 + k * r2) / (1 + k)
    return cv2.remap(img, (dx * s * half + w / 2).astype('float32'), (dy * s * half + h / 2).astype('float32'), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)


def zoom_blur(img, amount):
    if amount < 0.004: return img
    acc = img.astype(np.float32)
    n = 6
    for i in range(1, n): acc += affine(img, 1 + amount * i / (n - 1))
    return (acc / n).astype(np.uint8)


def smear(img, way, amount):
    """Smeared `amount` px along a way, and shifted that way."""
    if amount < 2: return img
    n = int(amount) | 1
    kern = np.zeros((1, n), np.float32) if way in 'lr' else np.zeros((n, 1), np.float32)
    kern[:] = 1 / n
    img = cv2.filter2D(img, -1, kern, borderType=cv2.BORDER_REFLECT)
    sign = -1 if way in 'lu' else 1
    return affine(img, 1, sign * amount * 0.8 if way in 'lr' else 0, sign * amount * 0.8 if way in 'ud' else 0)


def chroma(img, px, w):
    if px < 0.6: return img
    z = px / (w / 2)
    out = img.copy()
    out[..., 2] = affine(img[..., 2], 1 + z)
    out[..., 0] = affine(img[..., 0], 1 - z * 0.6)
    return out


def inked(img, flip):
    """An impact frame: the picture as black and white ink."""
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    g = cv2.GaussianBlur(g, (0, 0), 1.2)
    edges = cv2.Laplacian(g, cv2.CV_32F, ksize=3)
    t = np.where(g.astype(np.float32) + edges * 2 > np.percentile(g, 55), 255, 0).astype(np.uint8)
    if flip: t = 255 - t
    return cv2.cvtColor(t, cv2.COLOR_GRAY2BGR)


def grade(img, vig, glow):
    x = img.astype(np.float32) / 255
    if glow:
        small = cv2.resize(x, None, fx=0.125, fy=0.125, interpolation=cv2.INTER_AREA)
        small = cv2.GaussianBlur(np.clip(small - 0.55, 0, 1), (0, 0), 5)
        x = x + cv2.resize(small, (x.shape[1], x.shape[0]), interpolation=cv2.INTER_LINEAR) * glow
    x = np.clip((x - 0.5) * 1.14 + 0.5, 0, 1)
    g = x.mean(2, keepdims=True)
    x = np.clip(g + (x - g) * 1.2, 0, 1)
    return x * vig


def panel(cut, g, rolls, w, h, dense):
    """Slanted bands or full-height manga columns, each in at its own time."""
    canvas = np.zeros((h, w, 3), np.uint8)
    slant = round(70 * w / 1080)
    for part in cut['panel']:
        tt = g - part['at']
        if tt < 0: continue
        r = reel(rolls, part['roll'])
        d = dense.get(part['roll'], 60)
        p = (part.get('in', 0) + tt * part.get('speed', 1)) * d
        img = r.span(p, p + part.get('speed', 1) * d / FPS * SHUTTER)
        z = 1 + 0.10 * decay(tt, 0.12) + 0.03 * tt
        if 'column' in part:
            img = fit(img, w, h)
            dx = (part.get('offset', 0) + part.get('slide', 0) * decay(tt, 0.11)) * w
            img = affine(img, z, dx, 0)
        else:
            y0, y1 = [round(v * h) for v in part['band']]
            ph = y1 - y0 + 2 * slant
            img = fit(img, w, ph)
            img = affine(img, z, part.get('slide', 0) * decay(tt, 0.07) * w, 0)
        if part.get('bw'):
            gr = cv2.convertScaleAbs(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), alpha=1.5, beta=-50)
            img = cv2.addWeighted(img, 1 - part['bw'], cv2.cvtColor(gr, cv2.COLOR_GRAY2BGR), part['bw'], 0)
        img = cv2.addWeighted(img, 1, np.full_like(img, 255), decay(tt, 0.06), 0)
        gut = round(9 * w / 1080)
        mask = np.zeros((h, w), np.uint8)
        if 'column' in part:
            x0, x1 = [round(v * w) for v in part['column']]
            lean = round(part.get('lean', 0.12) * w)
            if x0 == 0:
                pts = np.array([[0, 0], [x1 + lean // 2 - gut, 0], [x1 - lean // 2 - gut, h], [0, h]], np.int32)
            else:
                pts = np.array([[x0 + lean // 2 + gut, 0], [w, 0], [w, h], [x0 - lean // 2 + gut, h]], np.int32)
        else:
            s0, s1 = [round(v * w / 1080) for v in part.get('slants', [70, 70])]
            pts = np.array([[0, y0 + s0 / 2 + gut], [w, y0 - s0 / 2 + gut], [w, y1 - s1 / 2 - gut], [0, y1 + s1 / 2 - gut]], np.int32)
        cv2.fillPoly(mask, [pts], 255, lineType=cv2.LINE_AA)
        if 'column' in part:
            full = img
        else:
            full = np.zeros((h, w, 3), np.uint8)
            ys = y0 - slant
            a, b = max(0, ys), min(h, ys + ph)
            full[a:b] = img[a - ys:b - ys]
        m = (mask.astype(np.float32) / 255)[..., None]
        canvas = (canvas * (1 - m) + full * m).astype(np.uint8)
    return canvas


def arg(name, default):
    return float(sys.argv[sys.argv.index(name) + 1]) if name in sys.argv else default


def main():
    edl = json.load(open(sys.argv[1]))
    preview = '--preview' in sys.argv
    w, h = edl['size']
    if preview: w, h = w // 3, h // 3
    rolls, end, dense = edl['rolls'], edl['end'], edl.get('dense', {})
    lo, hi = arg('--from', 0), arg('--to', end)
    cuts = edl['cuts']
    out = 'preview.mp4' if preview else edl.get('out', 'duo.mp4')
    if '--out' in sys.argv: out = sys.argv[sys.argv.index('--out') + 1]
    os.makedirs('cuts', exist_ok=True)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    r = np.hypot((xx - w / 2) / (w / 2), (yy - h / 2) / (h / 2))
    vig = (1 - 0.3 * np.clip(r - 0.5, 0, 1) ** 1.5)[..., None]
    enc = subprocess.Popen(['ffmpeg', '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{w}x{h}', '-r', str(FPS), '-i', '-',
                            '-ss', str(lo), '-t', str(hi - lo), '-i', edl['song'],
                            '-af', f"afade=t=in:d=0.03,afade=t=out:st={edl['fade'][1] - lo}:d={max(0.01, end - edl['fade'][1])}",
                            '-c:v', 'libx264', '-preset', 'veryfast' if preview else 'slow', '-crf', '23' if preview else '15', '-pix_fmt', 'yuv420p',
                            '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', '-shortest', out], stdin=subprocess.PIPE)
    rng = np.random.default_rng(7)
    carry = 0.0
    for n, cut in enumerate(cuts):
        at = cut['at']
        nxt = cuts[n + 1]['at'] if n + 1 < len(cuts) else end
        count = round(nxt * FPS) - round(at * FPS)
        wt = None
        if 'roll' in cut:
            wt = world_times(cut, at, count, carry)
            carry = float(wt[count])
            rl = reel(rolls, cut['roll'])
            d = dense.get(cut['roll'], 60)
            if '--log' in sys.argv: print(f"{at:6.2f} {cut['roll']:14s} world {wt[0]:.2f}..{wt[count]:.2f} of {rl.n / d:.2f}")
        if nxt <= lo or at >= hi: continue
        raw = None
        if wt is not None and not preview and lo == 0 and hi == end:
            raw = subprocess.Popen(['ffmpeg', '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{rl.w}x{rl.h}', '-r', str(FPS),
                                    '-i', '-', '-c:v', 'libx264', '-crf', '15', '-pix_fmt', 'yuv420p', f"cuts/{n:02d}-{cut.get('name', cut['roll'])}.mp4"], stdin=subprocess.PIPE)
        marks = [at] + cut.get('hits', [])
        for i in range(count):
            g = at + i / FPS
            if g < lo - 1e-6 or g >= hi - 1e-6: continue
            if wt is None: img = panel(cut, g, rolls, w, h, dense)
            else:
                a = wt[i] * d
                src = rl.get(round(a)) if cut.get('sharp') else rl.span(a, a + (wt[i + 1] - wt[i]) * d * SHUTTER)
                if raw: raw.stdin.write(src.tobytes())
                img = fit(src, w, h)
            last = max(x for x in marks if x <= g + 1e-6)
            since, first = g - last, last == at
            strength = 1 if first else 0.8
            zoom = key(cut.get('zoom', 1), g) * (1 + cut.get('punch', 0) * decay(since, 0.09) * strength)
            sh = cut.get('shake', 0) * decay(since, 0.14) * (w / 1080) * strength
            dx, dy, rot = (rng.uniform(-sh, sh), rng.uniform(-sh, sh), rng.uniform(-sh, sh) * 0.03) if sh > 0.3 else (0, 0, 0)
            tilt = key(cut.get('tilt', 0), g) + rot
            if tilt: zoom *= 1 + abs(tilt) * 0.022
            img = affine(img, zoom, dx, dy, tilt)
            img = zoom_blur(img, cut.get('zblur', 0) * decay(since, 0.07) * strength)
            img = fisheye(img, key(cut.get('fisheye', 0), g))
            frame, left = i, count - 1 - i
            if cut.get('whipIn') and frame < 5: img = smear(img, cut['whipIn'], (5 - frame) / 5 * 0.5 * w)
            if cut.get('whipOut') and left < 5: img = smear(img, cut['whipOut'], (5 - left) / 5 * 0.5 * w)
            img = chroma(img, cut.get('split', 0) * (0.25 + decay(since, 0.1)) * (w / 1080), w)
            impact_frames = cut.get('impactFrames', 2.5)
            ink = [x for x in cut.get('impact', []) if 0 <= g - x < impact_frames / FPS]
            if ink:
                age = round((g - ink[0]) * FPS)
                img = inked(img, age == 0 or age == round(impact_frames) - 1)
            x = grade(img, vig, 0 if ink else cut.get('glow', 0.5))
            if cut.get('bw'):
                gr = x.mean(2, keepdims=True); x = gr + (x - gr) * (1 - cut['bw'])
            x = x + cut.get('flash', 0) * decay(since, 0.06) * strength
            if cut.get('black') and first: x = x * (1 - cut['black'] * decay(since, 0.08))
            x = x * (1 - key(cut.get('dim', 0), g))
            if 'strobe' in cut and cut['strobe'][0] <= g < cut['strobe'][1] and (i // 2) % 2: x = x * 0.05
            bars = key(cut.get('bars', edl.get('bars', 0)), g)
            if bars > 0.002:
                b = round(bars * h); x[:b] = 0; x[h - b:] = 0
            if g > edl['fade'][0]: x = x * (1 - ease((g - edl['fade'][0]) / (end - 0.15 - edl['fade'][0])))
            enc.stdin.write((np.clip(x, 0, 1) * 255).astype(np.uint8).tobytes())
        if raw: raw.stdin.close(); raw.wait()
        for rr in _reels.values(): rr.kept.clear()
    enc.stdin.close(); enc.wait()
    print('wrote', out)


main()
