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
dense = {r: D for r in ['brawl', 'race', 'air', 'leap', 'duel-zoom', 'duel-scope', 'duel-fall', 'turn', 'standoff']}
dense.update({r: 120 for r in ['goliath', 'goliath-rush', 'goliath-orbit', 'colgera-pov', 'duel-orbit', 'duel-waluigi', 'duel-krabs'] + [f'orbit-{n}' for n in range(1, 7)]})
dense.update({'eyes-waluigi': 150, 'eyes-krabs': 150, 'face': 120, 'back': 120} if refilmed else {'eyes-waluigi': 60, 'eyes-krabs': 60, 'face': 60, 'back': 60})
cuts = []
# The round of them in three long, wide looks at the world, flashes only marking the change of place.
opening = [1, 3, 5]; step = 2.36 / len(opening)
for i, roll in enumerate(opening):
    a = i * step
    cuts.append({'at': round(a, 3), 'roll': f'orbit-{roll}', 'in': 0.08,
                 'speed': 0.75, 'sharp': True})
cuts.append({'at': 2.36, 'panel': [
    {'roll': 'eyes-waluigi', 'at': 2.36, 'band': [0.0, 0.31], 'slide': 0.25, 'in': 0.3},
    {'roll': 'eyes-krabs', 'at': 2.95, 'band': [0.69, 1.0], 'slide': -0.25, 'in': 0.3},
    {'roll': 'face', 'at': 3.26, 'band': [0.31, 0.69], 'in': 0.6}]})
cuts.append({'at': 3.81, 'roll': 'back', 'in': 0.75, 'flash': 0.45, 'punch': 0.05, 'zoom': [[3.81, 1.0], [4.7, 1.04]], 'split': 3,
             'fisheye': [[3.81, 0.14], [4.1, 0.08], [4.7, 0.08]], 'whipOut': 'u'})
# The fight: fast in, a breath on the second hit as he crouches, up, and all but stopped as he lands.
cuts.append({'at': 4.7, 'roll': 'brawl', 'sync': [2.27, 6.45], 'name': 'brawl',
             'speed': [[4.7, 1.25], [5.4, 1.25], [5.55, 0.2], [5.72, 0.2], [5.95, 2.1], [6.3, 2.1], [6.43, 0.18], [6.9, 0.18], [7.2, 1.0], [7.7, 0.35], [8.2, 0.35], [8.45, 1.5]],
             'flash': 0.65, 'hits': [5.55, 6.45], 'punch': 0.12, 'shake': 20, 'split': 8, 'zblur': 0.08, 'whipIn': 'u',
             'fisheye': [[4.7, 0.25], [5.0, 0.08], [8.45, 0.08]],
             'zoom': [[4.7, 1.35], [5.5, 1.1], [6.2, 1.0], [6.45, 1.18], [7.2, 1.0]], 'tilt': [[4.7, -4], [6.4, 3], [6.45, -3], [7.5, 0]]})
# Six authored race compositions: full field, Sandy chase, clean duo, Sulley drift, overhead field,
# and a head-on duo finish. No supporting-cast formation repeats on consecutive cuts.
world = [0, 1.15, 2.35, 3.55, 4.8, 6.0, 7.2]
song = [8.45, 9.4, 10.4, 11.35, 12.4, 13.4, 14.4]
for i in range(6):
    a, b = song[i], song[i + 1]
    d = b - a
    settle = min(0.16, d * 0.25)
    speed = [[a, 0.55], [a + settle, 0.7], [b - 0.1, 1.15], [b, 1.0]]
    c = {'at': a, 'roll': 'race', 'span': [world[i] + 0.02, world[i + 1] - 0.02], 'name': f'race-{i + 1}', 'speed': speed,
         'flash': 0.28 if i in [0, 3] else 0.14, 'punch': 0.02, 'shake': 1.5, 'split': 1.5, 'glow': 0.45}
    cuts.append(c)
# The full long jump is the hero punctuation between ensemble race and duel. Its source interval is
# shorter than the song interval, producing real slow motion with every filmed frame intact.
cuts.append({'at': 14.4, 'roll': 'leap', 'span': [0.08, 1.05], 'speed': 1.0,
             'flash': 0.14, 'punch': 0.01, 'shake': 0.5, 'split': 1, 'glow': 0.5})
# The duel in one legible move: establish them, reveal Krabs, look down the scope, then fire.
cuts.append({'at': 15.75, 'roll': 'duel-orbit', 'span': [0.0, 2.609], 'speed': [[15.75, 0.7], [16.15, 0.8], [17.0, 1.3], [17.8, 1.1]],
             'flash': 0.4, 'hits': [16.9], 'punch': 0.05, 'shake': 6, 'split': 4, 'fisheye': [[15.75, 0.25], [16.1, 0.1], [17.8, 0.1]], 'bars': 0.06})
cuts.append({'at': 17.8, 'roll': 'duel-zoom', 'span': [0.0, 1.49], 'speed': [[17.8, 1.2], [18.45, 1.0], [18.85, 0.45], [19.2, 0.3]],
             'hits': [18.85], 'flash': 0, 'punch': 0.05, 'shake': 6, 'split': 4, 'fisheye': [[17.8, 0.12], [19.2, 0.2]], 'bars': 0.06})
# Hold through the real in-game red damage flash, then continue directly into Luigi's clean fall.
cuts.append({'at': 19.2, 'roll': 'duel-scope', 'span': [0.0, 0.95], 'speed': 1.0, 'flash': 0.1, 'glow': 0.2})
cuts.append({'at': 20.25, 'roll': 'duel-fall', 'span': [1.7, 2.7], 'speed': 1.0, 'flash': 0.08, 'punch': 0.025, 'shake': 3,
             'split': 3, 'fisheye': 0.06, 'bars': 0.05})
cuts.append({'at': 21.35, 'panel': [
    {'roll': 'duel-waluigi', 'at': 21.35, 'column': [0.0, 0.5], 'slide': -0.7, 'offset': -0.16, 'in': 0.0, 'speed': 0.3, 'bw': 0.72},
    {'roll': 'duel-krabs', 'at': 21.51, 'column': [0.5, 1.0], 'slide': 0.7, 'offset': 0.16, 'in': 0.0, 'speed': 0.3, 'bw': 0.72}],
    'hits': [21.51, 22.0], 'shake': 6, 'split': 5, 'flash': 0.18})
# Colgera: up out of the ground as the camera falls back, a breath on each hit.
h = [22.45, 22.8, 23.35, 24.2, 25.1]
speed = []
for a, b in zip(h, h[1:]):
    speed += [[a, 0.45], [a + 0.1, 0.45], [a + 0.22, 2.4], [b - 0.1, 2.4]]
cuts.append({'at': 22.45, 'roll': 'goliath', 'span': [0.15, 4.25], 'speed': speed, 'flash': 0.35, 'hits': h[1:4], 'punch': 0.025, 'shake': 3, 'split': 2,
             'fisheye': [[22.45, 0.2], [25.1, 0.35]], 'glow': 0.45})
# From Colgera's distant point of view all the way in to their reaction.
cuts.append({'at': 25.1, 'roll': 'goliath-rush', 'span': [0.0, 1.55], 'speed': [[25.1, 0.45], [25.55, 0.55], [25.8, 2.2], [26.4, 2.2], [26.7, 0.7]],
             'flash': 0.25, 'punch': 0.025, 'shake': 2, 'split': 2, 'glow': 0.45})
# Complete the low 360 through five worlds, then hold its final heavy-snow standoff into black.
cuts.append({'at': 26.7, 'roll': 'goliath-orbit', 'span': [0.0, 2.4], 'speed': 1.0,
             'flash': 0.25, 'hits': [27.18, 27.66, 28.14, 28.62], 'punch': 0.025, 'shake': 3, 'split': 2, 'fisheye': 0.2, 'glow': 0.5})
cuts.append({'at': 29.1, 'roll': 'goliath-orbit', 'span': [2.4, 3.18], 'speed': 1.0,
             'shake': 1, 'split': 1, 'fisheye': 0.2, 'glow': 0.5})
json.dump({'rolls': rolls, 'song': 'song.mp3', 'size': [1080, 1920], 'end': 30.0, 'fade': [29.1, 29.0], 'out': 'duo.mp4', 'dense': dense, 'cuts': cuts}, open('edl.json', 'w'), indent=1)
