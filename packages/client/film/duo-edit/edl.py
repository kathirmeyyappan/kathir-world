#!/usr/bin/env python3
"""Writes edl.json, the list `cut.py` cuts the duo rolls by: `edl.py rolls_dir [dense] [panels]`.

rolls_dir holds every roll of `npm run film -- duo` (the mp4s). `dense` is the DENSE they were filmed
at (240 unless given). `panels` is how the four rolls of the eyes panel and the back-to-back shot
(eyes-waluigi, eyes-krabs, face, back) were filmed: `refilmed` for this scene file's own (120, 150
and 120 frames to the world's second), or left out for the older rolls at 60 that the `in` and
`speed` of those cuts were tuned on. Every time in the list is a second of the song.
"""
import json, sys
rolls = sys.argv[1]
D = int(sys.argv[2]) if len(sys.argv) > 2 else 240
refilmed = len(sys.argv) > 3 and sys.argv[3] == 'refilmed'
dense = {r: D for r in ['brawl', 'race', 'air', 'duel-zoom', 'duel-scope', 'duel-fall', 'turn', 'standoff']}
dense.update({r: 120 for r in ['goliath', 'duel-orbit', 'duel-waluigi', 'duel-krabs'] + [f'orbit-{n}' for n in range(1, 7)]})
dense.update({'eyes-waluigi': 150, 'eyes-krabs': 150, 'face': 120, 'back': 120} if refilmed else {'eyes-waluigi': 60, 'eyes-krabs': 60, 'face': 60, 'back': 60})
cuts = []
# The round of them, place to place, each cut whipping in and easing off.
n = 6; step = 2.36 / n
for i in range(n):
    a = i * step
    cuts.append({'at': round(a, 3), 'roll': f'orbit-{i + 1}', 'in': 0.1,
                 'speed': [[a, 2.6], [a + 0.12, 2.2], [a + step - 0.05, 0.3]], 'flash': 0.55 if i else 0, 'punch': 0.1, 'split': 8,
                 'fisheye': [[a, 0.7], [a + 0.25, 0.15]], 'dim': [[0, 1], [0.25, 0]] if i == 0 else 0, 'bars': 0.07})
cuts.append({'at': 2.36, 'panel': [
    {'roll': 'eyes-waluigi', 'at': 2.36, 'band': [0.0, 0.31], 'slide': 0.25, 'in': 0.3},
    {'roll': 'eyes-krabs', 'at': 2.95, 'band': [0.69, 1.0], 'slide': -0.25, 'in': 0.3},
    {'roll': 'face', 'at': 3.26, 'band': [0.31, 0.69], 'in': 0.6}]})
cuts.append({'at': 3.81, 'roll': 'back', 'in': 1.0, 'flash': 0.7, 'punch': 0.12, 'zoom': [[3.81, 1.0], [4.7, 1.12]], 'split': 6,
             'fisheye': [[3.81, 0.5], [4.1, 0.1], [4.55, 0.1], [4.7, 0.9]], 'whipOut': 'u'})
# The fight: fast in, a breath on the second hit as he crouches, up, and all but stopped as he lands.
cuts.append({'at': 4.7, 'roll': 'brawl', 'sync': [2.27, 6.45], 'name': 'brawl',
             'speed': [[4.7, 1.25], [5.4, 1.25], [5.55, 0.2], [5.72, 0.2], [5.95, 2.1], [6.3, 2.1], [6.43, 0.05], [6.9, 0.05], [7.2, 1.0], [7.7, 0.35], [8.2, 0.35], [8.45, 1.5]],
             'flash': 0.8, 'hits': [5.55, 6.45], 'impact': [6.45], 'punch': 0.16, 'shake': 30, 'split': 14, 'zblur': 0.12, 'whipIn': 'u',
             'fisheye': [[4.7, 0.5], [5.0, 0.15], [6.3, 0.15], [6.45, 1.3], [6.9, 0.5], [7.3, 0.15]],
             'zoom': [[4.7, 1.35], [5.5, 1.1], [6.2, 1.0], [6.45, 1.18], [7.2, 1.0]], 'tilt': [[4.7, -4], [6.4, 3], [6.45, -3], [7.5, 0]]})
# The race: a camera to each hit, slow on the hit and away.
world = [0, 1.08, 2.28, 3.18, 4.82, 5.21, 5.93, 7.01, 8.1]
song = [8.45, 9.35, 10.35, 11.1, 13.15, 13.45, 14.0, 14.9, 15.75]
tilts = [14, -6, 8, -10, -16, 12, 6, -12]
whips = ['l', 'r', 'u', 'l', 'r', 'd', 'l', 'r']
for i in range(8):
    a, b = song[i], song[i + 1]
    d = b - a
    slow = min(0.22, d * 0.35)
    speed = [[a, 0.22], [a + slow, 0.3], [a + slow + 0.15, 2.4], [b - 0.08, 2.4], [b, 1.0]]
    if i == 3:  # the long one: a second breath in its middle
        speed = [[a, 0.22], [a + 0.22, 0.3], [a + 0.4, 2.6], [a + 0.9, 2.6], [a + 1.02, 0.15], [a + 1.3, 0.15], [a + 1.5, 2.8], [b - 0.08, 2.8], [b, 1.0]]
    c = {'at': a, 'roll': 'race', 'span': [world[i] + 0.02, world[i + 1] - 0.02], 'name': f'race-{i + 1}', 'speed': speed,
         'flash': 0.75, 'punch': 0.14, 'shake': 22, 'split': 12, 'zblur': 0.1, 'glow': 1.1,
         'tilt': [[a, tilts[i]], [b, tilts[i] * 0.45]], 'fisheye': [[a, 0.9], [a + 0.3, 0.2], [b, 0.2]],
         'whipOut': whips[i], 'whipIn': whips[i - 1] if i else 'u'}
    if i == 3: c['hits'] = [a + 1.0]; c['fisheye'] = [[a, 0.9], [a + 0.3, 0.2], [a + 0.98, 0.2], [a + 1.02, 1.1], [a + 1.4, 0.2]]
    cuts.append(c)
# Off the kicker: fast to the lip, hung in the air, and down.
cuts.append({'at': 15.75, 'roll': 'air', 'sync': [1.2, 16.6], 'speed': [[15.75, 1.6], [15.95, 1.6], [16.15, 0.1], [17.05, 0.1], [17.3, 1.9], [17.8, 1.9]],
             'flash': 0.9, 'impact': [15.75], 'punch': 0.16, 'shake': 26, 'split': 14, 'glow': 1.1, 'whipIn': 'r',
             'fisheye': [[15.75, 0.4], [16.15, 1.2], [17.0, 1.0], [17.3, 0.3]], 'tilt': [[15.75, 0], [17.0, -7], [17.8, 0]], 'bars': 0.0})
# The duel in one move: round the two, up to the roof, down the scope, the shot.
cuts.append({'at': 17.8, 'roll': 'duel-orbit', 'span': [0.0, 2.609], 'speed': [[17.8, 0.25], [18.05, 0.3], [18.25, 3.0], [18.55, 3.0], [18.7, 0.3], [18.85, 0.3], [19.0, 3.4], [19.2, 3.4]],
             'flash': 0.8, 'hits': [18.7], 'punch': 0.12, 'shake': 16, 'split': 10, 'fisheye': [[17.8, 0.8], [18.1, 0.25], [18.68, 0.25], [18.72, 0.8], [19.0, 0.25]], 'bars': 0.09})
cuts.append({'at': 19.2, 'roll': 'duel-zoom', 'span': [0.0, 1.49], 'speed': [[19.2, 3], [19.42, 6], [19.55, 0.5], [19.75, 0.12], [19.9, 0.12]],
             'hits': [19.55], 'flash': 0, 'punch': 0.14, 'shake': 20, 'split': 12, 'fisheye': [[19.2, 0.25], [19.5, 0.0], [19.55, 0.9], [19.8, 0.2]], 'bars': 0.09})
cuts.append({'at': 19.9, 'roll': 'duel-scope', 'sync': [0.8, 20.4], 'speed': 1.0, 'flash': 0.3, 'black': 0.0, 'whipIn': 'u', 'glow': 0.2})
cuts.append({'at': 20.4, 'roll': 'duel-fall', 'in': 0.02, 'speed': [[20.4, 0.08], [20.7, 0.08], [20.85, 4.0], [21.3, 4.0]], 'flash': 1.3, 'impact': [20.4], 'punch': 0.2, 'shake': 36,
             'split': 16, 'zblur': 0.16, 'fisheye': [[20.4, 1.0], [20.8, 0.3]], 'bars': 0.09})
cuts.append({'at': 21.3, 'panel': [
    {'roll': 'duel-waluigi', 'at': 21.3, 'band': [0.0, 0.5], 'slide': 0.3, 'in': 0.0, 'speed': 0.35, 'bw': 0.85, 'slants': [0, 110]},
    {'roll': 'duel-krabs', 'at': 21.62, 'band': [0.5, 1.0], 'slide': -0.3, 'in': 0.0, 'speed': 0.35, 'bw': 0.85, 'slants': [110, 0]}],
    'hits': [21.62, 22.0], 'shake': 14, 'split': 10, 'flash': 0.3})
# Colgera: up out of the ground as the camera falls back, a breath on each hit.
h = [22.45, 22.8, 23.35, 24.2, 25.1]
speed = []
for a, b in zip(h, h[1:]):
    speed += [[a, 0.45], [a + 0.1, 0.45], [a + 0.22, 2.4], [b - 0.1, 2.4]]
cuts.append({'at': 22.45, 'roll': 'goliath', 'span': [0.15, 4.25], 'speed': speed, 'flash': 0.6, 'hits': h[1:4], 'punch': 0.07, 'shake': 14, 'split': 8,
             'fisheye': [[22.45, 0.0], [25.1, 0.5]], 'bars': [[22.45, 0.09], [23.0, 0.0]]})
# Their faces, and round behind them onto it.
cuts.append({'at': 25.1, 'roll': 'turn', 'span': [0.0, 2.19], 'speed': [[25.1, 0.25], [25.85, 0.25], [26.1, 2.6], [26.8, 2.6], [27.1, 0.6]],
             'flash': 0.7, 'punch': 0.1, 'shake': 12, 'split': 8, 'fisheye': [[25.1, 0.3], [25.9, 0.1], [26.9, 1.2], [27.1, 1.6]], 'tilt': [[25.1, 0], [26.4, 9], [27.1, 0]]})
cuts.append({'at': 27.1, 'roll': 'standoff', 'span': [0.0, 1.78], 'speed': [[27.1, 0.5], [28.0, 0.7], [30, 0.45]], 'flash': 0.9, 'impact': [27.1], 'hits': [28.0, 28.85, 29.75],
             'punch': 0.1, 'shake': 30, 'split': 16, 'zblur': 0.1,
             'fisheye': [[27.1, 2.4], [27.55, 1.0], [27.98, 1.0], [28.0, 2.6], [28.45, 1.1], [28.83, 1.1], [28.85, 2.8], [29.4, 1.3], [30, 1.5]]})
json.dump({'rolls': rolls, 'song': 'song.mp3', 'size': [1080, 1920], 'end': 30.0, 'fade': [28.95, 28.5], 'out': 'duo.mp4', 'dense': dense, 'cuts': cuts}, open('edl.json', 'w'), indent=1)
