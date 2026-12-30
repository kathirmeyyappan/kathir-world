// How a sticky session finds its container, as a picture
// (https://modal.com/docs/guide/sticky-sessions): what's in it and the ways between them.
import type { Point } from './pen';

export type Tint = 'start' | 'request' | 'metrics';
interface Plan {
  planes: [name: string, x: number, y: number, w: number, h: number][];
  groups: [name: string, x: number, y: number, w: number, h: number][];
  boxes: [lines: string[], x: number, y: number, w: number, h: number][];
  wires: [Tint, ...Point[]][];
  words: [Tint, words: string, x: number, y: number][];
}
export const PICTURE = { w: 640, h: 360 } as const;
export const SESSIONS: Plan = {
  planes: [
    ['Routing Plane', 128, 88, 240, 200],
    ['Compute Plane', 396, 92, 238, 262],
  ],
  groups: [
    ['fprs', 236, 108, 122, 156],
    ['Container Y', 404, 100, 222, 78],
    ['Container X', 404, 186, 222, 148],
    ['Session Relay', 412, 204, 116, 122],
  ],
  boxes: [
    [['Client', 'SDK / HTTP'], 6, 196, 98, 56],
    [['NLB'], 148, 196, 60, 56],
    [['Start Request', 'Queue'], 244, 138, 106, 50],
    [['Autoscaler'], 412, 10, 200, 40],
    [['Session Relay'], 412, 122, 108, 46],
    [['Replica A'], 544, 122, 76, 46],
    [['Session 1'], 422, 222, 96, 28],
    [['Session 2'], 422, 266, 96, 28],
    [['Replica B'], 544, 210, 76, 114],
  ],
  wires: [
    ['start', [104, 214], [148, 214]],
    ['start', [178, 196], [178, 163], [244, 163]],
    ['start', [350, 163], [384, 163], [384, 152], [412, 152]],
    ['start', [384, 163], [384, 212], [412, 212]],
    ['request', [104, 236], [148, 236]],
    ['request', [208, 236], [374, 236], [374, 138], [412, 138]],
    ['request', [374, 236], [422, 236]],
    ['request', [374, 236], [374, 280], [422, 280]],
    ['request', [520, 145], [544, 145]],
    ['request', [518, 236], [544, 236]],
    ['request', [518, 280], [544, 280]],
    ['metrics', [296, 108], [296, 30], [412, 30]],
    ['metrics', [452, 50], [452, 92]],
    ['metrics', [586, 122], [586, 50]],
  ],
  words: [
    ['start', 'start', 126, 201],
    ['request', 'request', 126, 244],
    ['metrics', 'metrics', 354, 16],
    ['metrics', 'scale', 474, 60],
    ['metrics', 'containers', 494, 73],
    ['metrics', 'metrics', 560, 60],
  ],
};
