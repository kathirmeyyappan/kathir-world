// A map of the world drawn onto a canvas: every map there is draws through this, the HUD's minimap
// (Minimap.ts), the menu's (menu/Map.ts) and the guide's, so they all show the one world, the
// outline (WORLD_GROUND) and the landmarks (content/landmarks.ts) as shared has them, in the colours
// of the scenery it's asked for (a MapLook, render/scenery/days.ts). Three views:
// CLOSE and WIDE keep you centred and turn so you always face up, CLOSE round you and WIDE further
// out; WORLD shows the whole outline north-up.
// Everything is drawn each frame as shapes in world metres through the view's transform, at the
// screen's own pixel density (RES canvas pixels to the CSS pixel), so edges stay smooth at any zoom
// and as the near view turns: the outline's parts (discs, bridges, bends and slices), landmarks grey
// on the floor (SpongeBob's house, the Krusty Krab and the YAML Mines as themselves, the mines' rooms
// only from near, a road's climbs as arrowheads pointing up them and its boost pads as rainbows), and
// up past HIGH_UP the walkways up there too.
// Over them go the places' names (content/areas.ts), tiny, each only while its grounds are drawn wide
// enough for it, so they go as the map zooms out (the middle's places giving way to one name for them
// all), and none while a track is in play. `placeAt` is the place whose name is at a spot.
// Markers go on top: cubes as faint specks, people as smaller copies of your arrow pointing their
// way, bots as squares, and anyone on another level (a floor above, a bridge below) faded. The
// canvas can be any size and change it; each draw fits the view to the size it has.
import {
  AREAS,
  type Area,
  EYE_HEIGHT,
  MINES_YAW,
  atMines,
  ROADS,
  ROAD_WIDTH,
  roadEnds,
  type Disc,
  spotAt,
  stripEnds,
  type Track,
  HIGH_LANDMARKS,
  HIGH_UP,
  LANDMARKS,
  WORLD_GROUND,
  hexagonCorners,
  type KrustyKrabMark,
  type Landmark,
  type Pad,
  type MinesMark,
  type PineappleMark,
  type Bounds,
  type RoadMark,
  type SceneryKind,
  type Slope,
  type Span,
  type Sweep,
  type Vec3,
  type WorldPart,
} from '@world/shared';
import { BOOST_RAINBOW } from '../render/BoostPads';
import { hillFacets } from '../render/mines/rock';
import { mapLook, type MapLook } from '../render/scenery/days';
import type { Sighted } from './sight';
import type { Elevation } from './Elevation';

export interface MinimapFrame {
  me: { x: number; y: number; z: number; yaw: number };
  players: (Sighted & { x: number; y: number; z: number; yaw: number; bot: boolean })[];
  cubes: { x: number; z: number }[];
  // The track in play (the shared package's `Rules.track`): all else is dulled, its finish line is
  // marked, and everyone on the map is marked as boldly as you. Null: none.
  track: Track | null;
  scenery: SceneryKind; // what it's drawn as
}

export type MinimapView = 'close' | 'wide' | 'world';
// Closest first: what P steps through, and the toggles' order.
export const MINIMAP_VIEWS: readonly MinimapView[] = ['close', 'wide', 'world'];

// How a view is drawn beyond its own framing: `zoom` times closer, and slid `pan` metres along the
// view's own right and up (so a view centred on you pans as you turn).
export interface Framing {
  zoom: number;
  pan: { right: number; up: number };
}

export const STILL: Framing = { zoom: 1, pan: { right: 0, up: 0 } };

// Canvas pixels per CSS pixel: the screen's own density, and at least two, so a plain screen gets
// the map drawn finer and smoothed down.
const RES = Math.min(3, Math.max(2, Math.ceil(window.devicePixelRatio || 1)));
// Metres from you to the nearer edge in each view centred on you.
const RANGES: Record<Exclude<MinimapView, 'world'>, number> = { close: 32, wide: 100 };
const WORLD_MARGIN = 8; // metres round the outline in the world view
const HEIGHTS_BUDGET = 8; // milliseconds a draw spends working out the heights, until they're all in
const GRID_SPACING = 10;
const EDGE = 2.2; // CSS pixels of outline outside the world's edge
const ROAD_SIDE = 1; // CSS pixels of a road's side line, outside it on the floor it crosses
const LANDMARK = 'rgba(150, 150, 158, 0.78)';
const RING = 'rgb(70, 70, 78)'; // a landmark's inner circles
// A slope's arrowheads: CSS pixels from one to the next at the least (and metres, zoomed in), and
// how much of the road's width each spans.
const CLIMB_SPACING = { px: 7, m: 5 };
const CLIMB_SPAN = 0.6;
const WOOD = 'rgb(138, 100, 64)'; // a wooden walkway's footprint (the terrace's staircases)
// SpongeBob's house: its dune's sand, the fruit's skin and the diamonds hatched across it, and its
// leaves, the outer ones darker.
const SAND = 'rgb(214, 196, 140)';
const PINEAPPLE = 'rgb(232, 168, 58)';
const HATCH = 'rgba(128, 72, 24, 0.85)';
const LEAVES = ['rgb(62, 140, 62)', 'rgb(118, 192, 84)'];
const LEAF_EDGE = 'rgba(24, 64, 28, 0.8)';
// The Krusty Krab: its plinth, the arches at its ends, the barrel of its roof and the seams between
// the roof's staves.
const PLINTH = 'rgb(104, 78, 54)';
const ARCH = 'rgb(150, 114, 78)';
const ROOF = 'rgb(84, 62, 44)';
const SEAM = 'rgba(36, 24, 14, 0.9)';
// The YAML Mines: their hill's rock from in shade to full in the light, how it's dulled where the
// rooms in it show, each level's rooms and walls, how many metres thick a wall is drawn, and how near
// they show: metres to a CSS pixel at which they start to, zooming in, and are all there.
const ROCK = [
  'rgb(58, 56, 62)',
  'rgb(80, 77, 82)',
  'rgb(103, 99, 102)',
  'rgb(127, 122, 123)',
  'rgb(151, 146, 144)',
  'rgb(176, 171, 166)',
];
const ROCK_DULLED = 'rgba(14, 18, 24, 0.62)';
const LEVELS = {
  deep: { room: 'rgba(158, 102, 236, 0.5)', wall: 'rgb(196, 158, 255)' },
  upper: { room: 'rgba(98, 222, 142, 0.42)', wall: 'rgb(160, 255, 190)' },
};
const WALL = 0.45;
const INDOORS = { from: 0.85, whole: 0.7 };
// Every road's own floor: what a look that paints its roads paints.
const ROAD_PARTS = new Set<WorldPart>(ROADS.flatMap((road) => road.floor));
// A track's finish line: metres along the road it's drawn, and CSS pixels at the least.
const FINISH = { m: 3, px: 2.5 };
// A place's name: CSS pixels to a letter, across and down, and to a line, how much wider than its
// grounds it can be (`alone`: one that no other covers, with open ground round it), and how far under their middle it stands, as a share of their radius: clear of
// what's built there.
const NAME = { px: 6, line: 9, spill: 1.2, alone: 1.8, under: 0.65 };
const OTHERS = 0.6; // other people's arrows, as a fraction of yours
const BOT = 5; // CSS pixels across a bot's square, inside its light edge: still under a person's arrow
const LEVEL = 3; // metres of height difference at which another player reads as above or below you

// Pixel <-> world mapping for a view. `origin` is the world point at the canvas centre, `f`/`r` the
// world directions that map to screen up and right, `scale` metres per CSS pixel.
interface Transform {
  ox: number;
  oz: number;
  scale: number;
  fx: number;
  fz: number;
  rx: number;
  rz: number;
}

// A place's name on the map: its lines about their middle, and the room they take, in CSS pixels.
interface Named {
  area: Area;
  lines: string[];
  x: number;
  y: number;
  width: number;
  height: number;
}

export class MapCanvas {
  private readonly ctx: CanvasRenderingContext2D;
  // Offscreen layers, each masked to its shapes before it's laid under what's drawn.
  private readonly gridLayer = layer();
  private readonly floorLayer = layer();
  private readonly roadLayer = layer();
  private readonly roadSideLayer = layer();
  private readonly landmarkLayer = layer();
  private readonly woodLayer = layer();
  private readonly houseLayer = layer();
  private readonly dullLayer = layer();
  private readonly parts: Map<WorldPart, Path2D>; // each part's path, made once
  private readonly roadEnds: { disc: Disc; path: Path2D }[]; // the round end of every road (sim/tracks.ts)
  private readonly bounds;
  private named: Named[] = []; // the names as last drawn
  private width = 0; // CSS pixels, as last drawn
  private height = 0;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.parts = new Map(WORLD_GROUND.parts.map((part) => [part, partPath(part)]));
    this.roadEnds = ROADS.flatMap(roadEnds).map((disc) => ({ disc, path: partPath(disc) }));
    this.bounds = WORLD_GROUND.bounds;
  }

  // The frame in `view`, filling the canvas at the size it's shown at: the floor with its
  // landmarks, or with `heights` under how high everything on it stands, in their place.
  draw(frame: MinimapFrame, view: MinimapView, framing: Framing = STILL, heights: Elevation | null = null): void {
    this.fit();
    if (!this.width) return;
    const { x, y, z } = frame.me;
    const t = this.transform(frame.me, view, framing);
    const look = mapLook(frame.scenery);
    const high = y - EYE_HEIGHT > HIGH_UP;
    this.drawGround(t, high ? [...LANDMARKS, ...HIGH_LANDMARKS] : LANDMARKS, heights, look);
    this.named = frame.track ? [] : this.namesOn(t, high || !!heights);
    if (frame.track) this.drawTrack(t, frame.track, look);
    else this.drawNames();

    const ctx = this.ctx;
    ctx.setTransform(RES, 0, 0, RES, 0, 0); // markers in CSS pixels
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; // faint specks; players should stand out
    for (const c of frame.cubes) this.square(t, c.x, c.z, 2);
    for (const p of frame.players) {
      ctx.globalAlpha = Math.abs(p.y - y) < LEVEL ? 1 : 0.45;
      ctx.fillStyle = p.colour;
      if (p.bot) this.bot(t, p.x, p.z);
      else
        this.arrow(t, p.x, p.z, p.yaw - (view === 'world' ? 0 : frame.me.yaw), p.pointer || frame.track ? 1 : OTHERS);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff';
    this.arrow(t, x, z, view === 'world' ? frame.me.yaw : 0, 1);
  }

  // The whole world, north up, with no one on it: its floor and landmarks as from the ground, or
  // with `heights` its floor under how high everything on it stands.
  drawWorld(scenery: SceneryKind, framing: Framing = STILL, heights: Elevation | null = null): void {
    this.fit();
    if (!this.width) return;
    const t = this.transform({ x: 0, y: 0, z: 0, yaw: 0 }, 'world', framing);
    this.drawGround(t, LANDMARKS, heights, mapLook(scenery));
    this.named = this.namesOn(t, !!heights);
    this.drawNames();
  }

  // The place whose name is drawn within `reach` CSS pixels of a spot that many from the canvas's
  // corner, the nearest of them, or null.
  placeAt(x: number, y: number, reach: number): Area | null {
    const off = (n: Named) =>
      Math.hypot(Math.max(0, Math.abs(x - n.x) - n.width / 2), Math.max(0, Math.abs(y - n.y) - n.height / 2));
    const [nearest] = this.named.filter((n) => off(n) <= reach).sort((a, b) => off(a) - off(b));
    return nearest?.area ?? null;
  }

  // The floor through `t` with `landmarks` on it, or with `heights` laid over it in their place:
  // their picture, a little more of it worked out each time it's drawn until it's all there.
  private drawGround(t: Transform, landmarks: Landmark[], heights: Elevation | null, look: MapLook): void {
    this.drawFloor(t, heights ? [] : landmarks, look);
    if (!heights) return;
    heights.advance(HEIGHTS_BUDGET);
    const ctx = this.ctx;
    this.toWorld(ctx, t);
    ctx.imageSmoothingEnabled = false; // a metre a pixel, each kept square
    ctx.drawImage(heights.canvas, heights.x, heights.z);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  // The places' names there's room for through `t`, with those up high only where the map shows
  // what's up there (`high`). A place that covers others is named until all of those fit, and they
  // are from then.
  private namesOn(t: Transform, high: boolean): Named[] {
    const covered = new Set(AREAS.flatMap((area) => area.covers ?? []));
    const names = AREAS.filter(({ above }) => above === undefined || high).map((area): Named => {
      const r = area.grounds.r / t.scale;
      const spill = covered.has(area) ? NAME.spill : NAME.alone;
      const lines = linesOf(area.name.toUpperCase(), (2 * r * spill) / NAME.px);
      const { x, z } = area.sign ?? area.grounds;
      const [px, py] = this.toPixel(t, x, z);
      const width = Math.max(0, ...lines.map((line) => line.length)) * NAME.px;
      return { area, lines, x: px, y: area.sign ? py : py + r * NAME.under, width, height: lines.length * NAME.line };
    });
    const hidden = new Set<Area>();
    for (const { area } of names) {
      if (!area.covers) continue;
      const fit = names.every((n) => n.lines.length > 0 || !area.covers?.includes(n.area));
      for (const place of fit ? [area] : area.covers) hidden.add(place);
    }
    return names.filter((n) => n.lines.length > 0 && !hidden.has(n.area));
  }

  // The names, upright whichever way the view is turned.
  private drawNames(): void {
    const ctx = this.ctx;
    ctx.setTransform(RES, 0, 0, RES, 0, 0);
    ctx.font = `${NAME.px}px 'Press Start 2P', monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(8, 10, 17, 0.85)';
    ctx.fillStyle = '#fff';
    for (const { lines, x, y } of this.named)
      lines.forEach((line, i) => {
        const at = y + (i - (lines.length - 1) / 2) * NAME.line;
        ctx.strokeText(line, x, at);
        ctx.fillText(line, x, at);
      });
  }

  // A track in play over what's drawn: everything off it dulled, the track itself lit, and its
  // finish line across it.
  private drawTrack(t: Transform, track: Track, look: MapLook): void {
    const [W, H] = [this.width * RES, this.height * RES];
    const { end } = track.route;
    // The floor it has in play, solid on the layer in `colour`, `over` what's there: its road, and
    // all of the disc it ends on.
    const layer = this.dullLayer;
    const floor = (colour: string, over: GlobalCompositeOperation) => {
      this.toWorld(layer, t);
      layer.globalCompositeOperation = over;
      layer.strokeStyle = layer.fillStyle = colour;
      layer.lineWidth = ROAD_WIDTH;
      layer.lineJoin = 'round';
      layer.stroke(trackPath(track));
      layer.beginPath();
      layer.arc(end.x, end.z, end.r, 0, 2 * Math.PI);
      layer.fill();
      layer.setTransform(1, 0, 0, 1, 0, 0);
      layer.globalCompositeOperation = 'source-over';
    };
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // Everything dulled but that floor, then the floor lit, each laid on whole so the road and the
    // disc don't double up where they meet.
    layer.clearRect(0, 0, W, H);
    layer.fillStyle = look.dull;
    layer.fillRect(0, 0, W, H);
    floor('#000', 'destination-out');
    ctx.drawImage(layer.canvas, 0, 0);
    layer.clearRect(0, 0, W, H);
    floor('#000', 'source-over');
    layer.globalCompositeOperation = 'source-in';
    layer.fillStyle = look.lit;
    layer.fillRect(0, 0, W, H);
    layer.globalCompositeOperation = 'source-over';
    ctx.drawImage(layer.canvas, 0, 0);
    this.toWorld(ctx, t);
    // The line: white across the road, dashed black over it, so it reads as checkered at any size.
    const s = spotAt(track, track.finish);
    const [ax, az] = [Math.cos(s.yaw) * (ROAD_WIDTH / 2), -Math.sin(s.yaw) * (ROAD_WIDTH / 2)];
    ctx.lineWidth = Math.max(FINISH.m, FINISH.px * t.scale);
    for (const [colour, dash] of [
      ['#fff', []],
      ['#111', [ctx.lineWidth, ctx.lineWidth]],
    ] as const) {
      ctx.strokeStyle = colour;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(s.x - ax, s.z - az);
      ctx.lineTo(s.x + ax, s.z + az);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  // The framing of the world view that fills the canvas with `box`, and `margin` metres round it.
  framingOf(box: Bounds, margin: number): Framing {
    const b = this.bounds;
    const world = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) + 2 * WORLD_MARGIN;
    const span = Math.max(box.maxX - box.minX, box.maxZ - box.minZ) + 2 * margin;
    return {
      zoom: world / span,
      pan: {
        right: (box.minX + box.maxX) / 2 - (b.minX + b.maxX) / 2,
        up: (box.minZ + box.maxZ) / 2 - (b.minZ + b.maxZ) / 2,
      },
    };
  }

  // The world point under `x`, `y` CSS pixels from the canvas's corner, in the world view.
  worldAt(x: number, y: number, framing: Framing = STILL): { x: number; z: number } {
    this.fit();
    const t = this.transform({ x: 0, y: 0, z: 0, yaw: 0 }, 'world', framing);
    const right = (x - this.width / 2) * t.scale;
    const up = (this.height / 2 - y) * t.scale;
    return { x: t.ox + right * t.rx + up * t.fx, z: t.oz + right * t.rz + up * t.fz };
  }

  // Metres per CSS pixel the view is drawn at before any zoom: what a wheel's step is relative to.
  baseScale(view: MinimapView): number {
    this.fit();
    return this.transform({ x: 0, y: 0, z: 0, yaw: 0 }, view, STILL).scale;
  }

  // The canvas's backing store at the size it's shown at (RES to the CSS pixel), with the layers.
  private fit(): void {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    for (const c of [
      this.canvas,
      this.gridLayer.canvas,
      this.floorLayer.canvas,
      this.roadLayer.canvas,
      this.roadSideLayer.canvas,
      this.landmarkLayer.canvas,
      this.woodLayer.canvas,
      this.houseLayer.canvas,
      this.dullLayer.canvas,
    ]) {
      c.width = width * RES;
      c.height = height * RES;
    }
  }

  private transform(me: MinimapFrame['me'], view: MinimapView, framing: Framing): Transform {
    const short = Math.min(this.width, this.height);
    let t: Transform;
    if (view !== 'world') {
      t = {
        ox: me.x,
        oz: me.z,
        scale: (RANGES[view] * 2) / short,
        fx: Math.sin(me.yaw),
        fz: Math.cos(me.yaw),
        rx: Math.cos(me.yaw),
        rz: -Math.sin(me.yaw),
      };
    } else {
      const b = this.bounds;
      const span = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) + 2 * WORLD_MARGIN;
      t = { ox: (b.minX + b.maxX) / 2, oz: (b.minZ + b.maxZ) / 2, scale: span / short, fx: 0, fz: 1, rx: 1, rz: 0 };
    }
    t.scale /= framing.zoom;
    // The centre slid `pan` along the view's right and up: the point there is what's at the centre.
    t.ox += t.rx * framing.pan.right + t.fx * framing.pan.up;
    t.oz += t.rz * framing.pan.right + t.fz * framing.pan.up;
    return t;
  }

  // The floor as `look` has it (its roads and its grid, where it has them), `landmarks` and the
  // world's edge, as shapes in world metres through `t`, each only where it's on the canvas, so a
  // frame costs what's in view however big the world is.
  // The edge is every part's outline with everything inside the world rubbed out again, leaving the
  // outside half of the line round the whole; the rest goes under it, top first, each on a layer
  // masked to its shapes so overlapping parts don't double up.
  private drawFloor(t: Transform, all: Landmark[], look: MapLook): void {
    const view = this.view(t);
    const inView = WORLD_GROUND.partsIn(view);
    const parts = inView.map((part) => this.parts.get(part)!);
    const landmarks = all.filter((l) => overlaps(landmarkBox(l), view));
    const W = this.width * RES;
    const H = this.height * RES;
    const k = RES / t.scale; // canvas pixels per metre
    const place = (c: CanvasRenderingContext2D) => {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalCompositeOperation = 'source-over';
      c.clearRect(0, 0, W, H);
      this.toWorld(c, t);
    };
    const px = (n: number) => (n * RES) / k; // n CSS pixels, in metres
    // Covers `layer` wherever `shapes` do, solid, once however many overlap.
    const cover = (layer: CanvasRenderingContext2D, shapes: Path2D[]) => {
      layer.fillStyle = '#000';
      for (const s of shapes) layer.fill(s, 'evenodd');
      layer.setTransform(1, 0, 0, 1, 0, 0);
    };
    // Turns what's on `layer` to `fill`, keeping only where it is.
    const tint = (layer: CanvasRenderingContext2D, fill: string) => {
      layer.globalCompositeOperation = 'source-in';
      layer.fillStyle = fill;
      layer.fillRect(0, 0, W, H);
    };

    const ctx = this.ctx;
    place(ctx);
    ctx.strokeStyle = look.edge;
    ctx.lineWidth = px(2 * EDGE);
    // Every part's outline in one stroke, so where two run together the line is no heavier.
    const outlines = new Path2D();
    for (const p of parts) outlines.addPath(p);
    ctx.stroke(outlines);
    ctx.globalCompositeOperation = 'destination-out';
    for (const p of parts) ctx.fill(p);
    // A deck hides the edge of whatever floor it's over, as it hides the rest of it.
    for (const l of landmarks)
      if (l.kind === 'span') ctx.fill(stripPath(l));
      else if (l.kind === 'sweep') ctx.fill(partPath({ ...l, kind: 'bend' }));
    ctx.globalCompositeOperation = 'destination-over';

    ctx.strokeStyle = RING;
    ctx.lineWidth = px(1);
    for (const l of landmarks) {
      if (l.kind !== 'disc' || !l.rings) continue;
      for (let i = 1; i <= l.rings; i++) {
        ctx.beginPath();
        ctx.arc(l.x, l.z, (l.r * i) / (l.rings + 1), 0, 2 * Math.PI);
        ctx.stroke();
      }
    }
    // The roads' marks, listed from the highest down (content/landmarks.ts), each going under what's
    // drawn already: a climb's arrowheads, a pad's rainbow, and a deck, its top with its sides run
    // on across whatever passes under it.
    ctx.lineJoin = 'miter';
    for (const l of landmarks) {
      if (l.kind === 'slope') {
        ctx.strokeStyle = look.climb;
        ctx.lineWidth = px(1.2);
        ctx.stroke(climbPath(l, Math.max(CLIMB_SPACING.m, px(CLIMB_SPACING.px))));
      } else if (l.kind === 'pad') {
        const rainbow = ctx.createLinearGradient(l.ax, l.az, l.bx, l.bz);
        BOOST_RAINBOW.forEach((colour, i) => rainbow.addColorStop(i / (BOOST_RAINBOW.length - 1), colour));
        ctx.fillStyle = rainbow;
        ctx.fill(stripPath(l));
      } else if (l.kind === 'span' || l.kind === 'sweep') {
        ctx.fillStyle = look.deck;
        ctx.strokeStyle = look.edge;
        ctx.lineWidth = px(EDGE);
        ctx.fill(l.kind === 'span' ? stripPath(l) : partPath({ ...l, kind: 'bend' }));
        ctx.stroke(l.kind === 'span' ? deckPath(l) : sweepPath(l));
      }
    }
    const marks = landmarks.filter(
      (l): l is Footprint =>
        l.kind !== 'pineapple' &&
        l.kind !== 'krusty-krab' &&
        l.kind !== 'mines' &&
        l.kind !== 'slope' &&
        l.kind !== 'pad' &&
        l.kind !== 'span' &&
        l.kind !== 'sweep',
    );
    const wooden = (l: Footprint) => l.kind === 'bridge' && !!l.wood;
    place(this.landmarkLayer);
    cover(this.landmarkLayer, marks.filter((l) => !wooden(l)).map(partPath));
    place(this.woodLayer);
    cover(this.woodLayer, marks.filter(wooden).map(partPath));
    tint(this.woodLayer, WOOD);
    // The layer composited only when a house is on it: Chrome can keep showing a layer's last
    // drawing after a clear with nothing drawn over it, which left a house standing on the map
    // where it had been.
    place(this.houseLayer);
    let housed = false;
    for (const l of landmarks) {
      if (l.kind === 'pineapple') drawPineapple(this.houseLayer, l, px);
      else if (l.kind === 'krusty-krab') drawKrustyKrab(this.houseLayer, l, px);
      else if (l.kind === 'mines') drawMines(this.houseLayer, l, px);
      else continue;
      housed = true;
    }

    place(this.floorLayer);
    cover(this.floorLayer, parts);
    const under = [this.houseLayer, this.landmarkLayer, this.woodLayer];
    // Whatever stands on the floor stands on its roads too: none of a road shows through it.
    const standing = under.filter((l) => l !== this.houseLayer || housed);
    const clear = (layer: CanvasRenderingContext2D) => {
      layer.setTransform(1, 0, 0, 1, 0, 0);
      layer.globalCompositeOperation = 'destination-out';
      for (const s of standing) layer.drawImage(s.canvas, 0, 0);
    };
    const roads = [
      ...inView.filter((part) => ROAD_PARTS.has(part)).map((part) => this.parts.get(part)!),
      ...this.roadEnds.filter((end) => overlaps(landmarkBox(end.disc), view)).map((end) => end.path),
    ];
    if (look.roadSide && roads.length) {
      // Every road's outline in one stroke with the roads rubbed out again, as the world's edge is,
      // so where roads meet the line goes round them all, and kept only on the floor: over the drop
      // the world's edge is the road's side.
      const side = this.roadSideLayer;
      place(side);
      const outlines = new Path2D();
      for (const r of roads) outlines.addPath(r);
      side.strokeStyle = look.roadSide;
      side.lineWidth = px(2 * ROAD_SIDE);
      side.stroke(outlines);
      side.globalCompositeOperation = 'destination-out';
      for (const r of roads) side.fill(r);
      side.setTransform(1, 0, 0, 1, 0, 0);
      side.globalCompositeOperation = 'destination-in';
      side.drawImage(this.floorLayer.canvas, 0, 0);
      clear(side);
      under.push(side);
    }
    if (look.road) {
      place(this.roadLayer);
      cover(this.roadLayer, roads);
      clear(this.roadLayer);
      tint(this.roadLayer, look.road);
    }
    if (look.grid) {
      const grid = this.gridLayer;
      place(grid);
      const b = {
        minX: Math.max(this.bounds.minX, view.minX),
        maxX: Math.min(this.bounds.maxX, view.maxX),
        minZ: Math.max(this.bounds.minZ, view.minZ),
        maxZ: Math.min(this.bounds.maxZ, view.maxZ),
      };
      grid.beginPath();
      for (let x = Math.ceil(b.minX / GRID_SPACING) * GRID_SPACING; x <= b.maxX; x += GRID_SPACING) {
        grid.moveTo(x, b.minZ);
        grid.lineTo(x, b.maxZ);
      }
      for (let z = Math.ceil(b.minZ / GRID_SPACING) * GRID_SPACING; z <= b.maxZ; z += GRID_SPACING) {
        grid.moveTo(b.minX, z);
        grid.lineTo(b.maxX, z);
      }
      grid.strokeStyle = look.grid;
      grid.lineWidth = px(1);
      grid.stroke();
      // Only on the floor, and off any road that has a floor of its own.
      grid.setTransform(1, 0, 0, 1, 0, 0);
      grid.globalCompositeOperation = 'destination-in';
      grid.drawImage(this.floorLayer.canvas, 0, 0);
      if (look.road) {
        grid.globalCompositeOperation = 'destination-out';
        grid.drawImage(this.roadLayer.canvas, 0, 0);
      }
      under.push(grid);
    }
    if (look.road) under.push(this.roadLayer);
    tint(this.landmarkLayer, LANDMARK);
    tint(this.floorLayer, look.floor);
    under.push(this.floorLayer);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (const l of under) if (l !== this.houseLayer || housed) ctx.drawImage(l.canvas, 0, 0);
    if (look.outside) {
      ctx.fillStyle = look.outside;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // Sets `c` to draw in world metres as `t` views them.
  private toWorld(c: CanvasRenderingContext2D, t: Transform): void {
    const k = RES / t.scale; // canvas pixels per metre
    c.setTransform(
      k * t.rx,
      -k * t.fx,
      k * t.rz,
      -k * t.fz,
      (this.width * RES) / 2 - k * (t.rx * t.ox + t.rz * t.oz),
      (this.height * RES) / 2 + k * (t.fx * t.ox + t.fz * t.oz),
    );
  }

  // The box in world metres round all of the canvas as `t` draws it, a little past its edge so the
  // world's outline drawn just outside a part still shows at the canvas's side.
  private view(t: Transform): Bounds {
    const margin = 2 * EDGE * t.scale;
    const corners = [
      [0, 0],
      [this.width, 0],
      [0, this.height],
      [this.width, this.height],
    ].map(([x, y]) => {
      const right = (x - this.width / 2) * t.scale;
      const up = (this.height / 2 - y) * t.scale;
      return { x: t.ox + right * t.rx + up * t.fx, z: t.oz + right * t.rz + up * t.fz };
    });
    return {
      minX: Math.min(...corners.map((c) => c.x)) - margin,
      maxX: Math.max(...corners.map((c) => c.x)) + margin,
      minZ: Math.min(...corners.map((c) => c.z)) - margin,
      maxZ: Math.max(...corners.map((c) => c.z)) + margin,
    };
  }

  private toPixel(t: Transform, x: number, z: number): [number, number] {
    const dx = x - t.ox;
    const dz = z - t.oz;
    const lx = dx * t.rx + dz * t.rz;
    const ly = dx * t.fx + dz * t.fz;
    return [this.width / 2 + lx / t.scale, this.height / 2 - ly / t.scale];
  }

  // A square `size` CSS pixels across at (x, z), in the current fill.
  private square(t: Transform, x: number, z: number, size: number): void {
    const [px, py] = this.toPixel(t, x, z);
    this.ctx.fillRect(px - size / 2, py - size / 2, size, size);
  }

  // A bot at (x, z): a square in the current fill, edged light so it reads against the floor.
  private bot(t: Transform, x: number, z: number): void {
    const [px, py] = this.toPixel(t, x, z);
    const ctx = this.ctx;
    ctx.fillRect(px - BOT / 2, py - BOT / 2, BOT, BOT);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px - BOT / 2 - 0.5, py - BOT / 2 - 0.5, BOT + 1, BOT + 1);
  }

  // Your arrow at (x, z), turned `angle` clockwise from up and `scale` times your size, in the
  // current fill.
  private arrow(t: Transform, x: number, z: number, angle: number, scale: number): void {
    const [px, py] = this.toPixel(t, x, z);
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(6, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-6, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

// Your x, y, z for a map's corner: the sim's coordinates, with y the height of your feet rather than
// your eyes.
export function coordsOf(me: MinimapFrame['me']): string {
  const n = (v: number) => Math.round(v) || 0; // `|| 0` so a hair below zero reads 0, not -0
  return `${n(me.x)}, ${n(me.y - EYE_HEIGHT)}, ${n(me.z)}`;
}

// A name in one line of at most `letters`, or in the evenest two, or in none where neither fits.
function linesOf(name: string, letters: number): string[] {
  if (name.length <= letters) return [name];
  const words = name.split(' ');
  const longest = (lines: string[]) => Math.max(...lines.map((line) => line.length));
  const [evenest] = words
    .slice(1)
    .map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')])
    .sort((a, b) => longest(a) - longest(b));
  return evenest && longest(evenest) <= letters ? evenest : [];
}

function layer(): CanvasRenderingContext2D {
  return document.createElement('canvas').getContext('2d')!;
}

const strips = new WeakMap<Track, Path2D>();

// A track's middle as a path in world metres, made once: a line through its spots, begun afresh
// wherever they go back along it (a split's second strand, listed after its first).
function trackPath(track: Track): Path2D {
  let path = strips.get(track);
  if (path) return path;
  path = new Path2D();
  track.spots.forEach((s, i) => {
    if (i === 0 || s.at < track.spots[i - 1].at) path.moveTo(s.x, s.z);
    else path.lineTo(s.x, s.z);
  });
  strips.set(track, path);
  return path;
}

// A landmark filled in grey: any but those drawn as themselves.
type Footprint = Exclude<Landmark, PineappleMark | KrustyKrabMark | MinesMark | RoadMark>;

// The corners of a strip of road round its outline: along its left side from where it starts to
// where it stops, back across that end and along its right side, and across the end it starts
// at, each end cut as it meets whatever runs on from it (`stripEnds`).
function stripCorners(s: Pad | Span): [number, number][] {
  const [start, stop] = stripEnds(s);
  return [start[0], ...stop, ...[...start].reverse().slice(0, -1)].map(({ x, z }) => [x, z]);
}

// A strip of road, filled.
function stripPath(s: Pad | Span): Path2D {
  const path = new Path2D();
  stripCorners(s).forEach(([x, z], i) => (i ? path.lineTo(x, z) : path.moveTo(x, z)));
  path.closePath();
  return path;
}

// A deck's two sides, its left and its right as it runs, which cross whatever road passes under
// it; a side another deck runs along (where a road splits) has no line.
function deckPath(s: Span): Path2D {
  const [start, stop] = stripEnds(s);
  const path = new Path2D();
  const side = (from: Vec3, to: Vec3) => {
    path.moveTo(from.x, from.z);
    path.lineTo(to.x, to.z);
  };
  if (s.bare !== 'left' && s.bare !== 'both') side(start[0], stop[0]);
  if (s.bare !== 'right' && s.bare !== 'both') side(start[2], stop[2]);
  return path;
}

// A road's climb as arrowheads across it, `spacing` metres apart at the least, each pointing up it.
// A curved deck's two sides.
function sweepPath(s: Sweep): Path2D {
  const path = new Path2D();
  for (const r of [s.r - s.halfWidth, s.r + s.halfWidth]) {
    path.moveTo(s.x + r * Math.cos(s.from), s.z + r * Math.sin(s.from));
    path.arc(s.x, s.z, r, s.from, s.to);
  }
  return path;
}
function climbPath(s: Slope, spacing: number): Path2D {
  const path = new Path2D();
  const length = Math.hypot(s.bx - s.ax, s.bz - s.az);
  const [ux, uz] = [(s.bx - s.ax) / length, (s.bz - s.az) / length];
  const count = Math.max(1, Math.floor(length / spacing));
  const across = s.halfWidth * CLIMB_SPAN;
  const deep = Math.min(across, length / count / 2);
  for (let i = 0; i < count; i++) {
    const at = ((i + 0.5) * length) / count;
    const [x, z] = [s.ax + ux * at, s.az + uz * at];
    path.moveTo(x - ux * (deep / 2) - uz * across, z - uz * (deep / 2) + ux * across);
    path.lineTo(x + ux * (deep / 2), z + uz * (deep / 2));
    path.lineTo(x - ux * (deep / 2) + uz * across, z - uz * (deep / 2) - ux * across);
  }
  return path;
}

// SpongeBob's house from above, in world metres: its dune's sand, the fruit hatched in diamonds as
// its skin is, and its crown of leaves in the middle, a ring of long dark ones under a ring of short
// light ones between them. `px` is CSS pixels in metres.
function drawPineapple(c: CanvasRenderingContext2D, m: PineappleMark, px: (n: number) => number): void {
  const disc = (r: number) => {
    c.beginPath();
    c.arc(m.x, m.z, r, 0, 2 * Math.PI);
  };
  c.fillStyle = SAND;
  disc(m.sand);
  c.fill();
  c.fillStyle = PINEAPPLE;
  disc(m.r);
  c.fill();
  c.save();
  c.clip();
  c.strokeStyle = HATCH;
  c.lineWidth = px(1.2);
  c.beginPath();
  const step = m.r / 3.5;
  for (let d = -2 * m.r; d <= 2 * m.r; d += step) {
    c.moveTo(m.x + d - m.r, m.z - m.r);
    c.lineTo(m.x + d + m.r, m.z + m.r);
    c.moveTo(m.x + d - m.r, m.z + m.r);
    c.lineTo(m.x + d + m.r, m.z - m.r);
  }
  c.stroke();
  c.restore();
  c.strokeStyle = HATCH;
  c.lineWidth = px(1.2);
  disc(m.r);
  c.stroke();
  c.strokeStyle = LEAF_EDGE;
  c.lineWidth = px(0.8);
  LEAVES.forEach((fill, ring) => {
    const length = m.r * (ring === 0 ? 0.62 : 0.4);
    const width = length * 0.3;
    c.fillStyle = fill;
    for (let i = 0; i < 8; i++) {
      const a = ((i + ring / 2) / 8) * 2 * Math.PI;
      const [ux, uz] = [Math.cos(a), Math.sin(a)];
      const tip = { x: m.x + ux * length, z: m.z + uz * length };
      const mid = { x: m.x + (ux * length) / 2, z: m.z + (uz * length) / 2 };
      c.beginPath();
      c.moveTo(m.x, m.z);
      c.quadraticCurveTo(mid.x - uz * width, mid.z + ux * width, tip.x, tip.z);
      c.quadraticCurveTo(mid.x + uz * width, mid.z - ux * width, m.x, m.z);
      c.fill();
      c.stroke();
    }
  });
}

// The Krusty Krab from above, in world metres: its plinth, open at the door, the barrel of its roof
// with the seams between its staves running its length, and the arches across its two ends. `px`
// is CSS pixels in metres.
function drawKrustyKrab(c: CanvasRenderingContext2D, m: KrustyKrabMark, px: (n: number) => number): void {
  const arch = m.w * 0.08; // how much of the length each arch takes
  const roof = { w: m.w - 2 * arch - m.w * 0.05, d: m.d * 0.8 };
  c.save();
  c.translate(m.x, m.z);
  c.rotate(-m.yaw); // the building's own frame: its length across, its door toward +z
  c.fillStyle = PLINTH;
  c.fillRect(-m.w / 2, -m.d / 2, m.w, m.d);
  c.clearRect(-m.w * 0.085, m.d * 0.4, m.w * 0.17, m.d * 0.11); // the doorway
  c.fillStyle = ROOF;
  c.fillRect(-roof.w / 2, -roof.d / 2, roof.w, roof.d);
  c.strokeStyle = SEAM;
  c.lineWidth = px(0.8);
  c.beginPath();
  for (let i = 1; i < 6; i++) {
    const z = -roof.d / 2 + (roof.d * i) / 6;
    c.moveTo(-roof.w / 2, z);
    c.lineTo(roof.w / 2, z);
  }
  c.stroke();
  c.fillStyle = ARCH;
  for (const side of [-1, 1]) c.fillRect(side * (roof.w / 2 + arch / 2) - arch / 2, -m.d * 0.46, arch, m.d * 0.92);
  c.strokeRect(-m.w / 2, -m.d / 2, m.w, m.d);
  c.restore();
}

// The YAML Mines from above, as pictures of the square round them painted once each.
function minesPicture(m: MinesMark, scale: number): CanvasRenderingContext2D {
  const c = layer();
  c.canvas.width = c.canvas.height = 2 * m.r * scale;
  c.setTransform(scale, 0, 0, scale, (m.r - m.x) * scale, (m.r - m.z) * scale);
  return c;
}
const overMines = (m: MinesMark) => [m.x - m.r, m.z - m.r, 2 * m.r, 2 * m.r] as const;

// The rock of their hill, lit from the map's top left with north up.
function paintRock(m: MinesMark, scale: number): CanvasRenderingContext2D {
  const c = minesPicture(m, scale);
  c.lineJoin = 'round';
  c.lineWidth = 0.3;
  const [cos, sin] = [Math.cos(MINES_YAW), Math.sin(MINES_YAW)];
  for (const { corners, out } of [...hillFacets()].flat()) {
    const lit = 0.55 * out[1] + 0.6 * (out[2] * cos - out[0] * sin) - 0.6 * (out[0] * cos + out[2] * sin);
    c.fillStyle = c.strokeStyle = ROCK[Math.max(0, Math.min(ROCK.length - 1, Math.floor(lit * ROCK.length)))];
    c.beginPath();
    for (const [u, , v] of corners) {
      const { x, z } = atMines(u, v);
      c.lineTo(x, z);
    }
    c.closePath();
    c.fill();
    c.stroke(); // or what's under shows between them
  }
  return c;
}

// The levels inside it, the lower under the upper, seen through one another and the rock.
function paintInside(m: MinesMark, scale: number): CanvasRenderingContext2D {
  const c = paintRock(m, scale);
  c.globalCompositeOperation = 'source-atop'; // on the rock alone
  c.fillStyle = ROCK_DULLED;
  c.fillRect(...overMines(m));
  for (const [rooms, look] of [
    [m.deep, LEVELS.deep],
    [m.upper, LEVELS.upper],
  ] as const) {
    // On a picture of its own, so its rooms run into one.
    const level = minesPicture(m, scale);
    const floor = new Path2D();
    for (const room of rooms) floor.addPath(partPath(room));
    level.strokeStyle = look.wall;
    level.lineWidth = 2 * WALL;
    level.stroke(floor);
    level.globalCompositeOperation = 'destination-out';
    level.fill(floor);
    level.globalCompositeOperation = 'source-over';
    level.fillStyle = look.room;
    level.fill(floor);
    c.drawImage(level.canvas, ...overMines(m));
  }
  return c;
}

let rock: HTMLCanvasElement | null = null;
let inside: HTMLCanvasElement | null = null;
function drawMines(c: CanvasRenderingContext2D, m: MinesMark, px: (n: number) => number): void {
  const near = Math.max(0, Math.min(1, (INDOORS.from - px(1)) / (INDOORS.from - INDOORS.whole)));
  c.save();
  c.imageSmoothingQuality = 'medium';
  if (near < 1) c.drawImage((rock ??= paintRock(m, 3).canvas), ...overMines(m));
  c.globalAlpha = near;
  if (near > 0) c.drawImage((inside ??= paintInside(m, 6).canvas), ...overMines(m));
  c.restore();
}

// The box round a landmark in world metres, as the map draws it.
function landmarkBox(l: Landmark): Bounds {
  const round = (x: number, z: number, r: number): Bounds => ({ minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r });
  if (l.kind === 'disc' || l.kind === 'mines') return round(l.x, l.z, l.r);
  if (l.kind === 'pineapple') return round(l.x, l.z, l.sand);
  if (l.kind === 'krusty-krab') return round(l.x, l.z, Math.hypot(l.w, l.d) / 2);
  if (l.kind === 'sweep') return round(l.x, l.z, l.r + l.halfWidth);
  return {
    minX: Math.min(l.ax, l.bx) - l.halfWidth,
    maxX: Math.max(l.ax, l.bx) + l.halfWidth,
    minZ: Math.min(l.az, l.bz) - l.halfWidth,
    maxZ: Math.max(l.az, l.bz) + l.halfWidth,
  };
}

function overlaps(a: Bounds, b: Bounds): boolean {
  return a.maxX >= b.minX && a.minX <= b.maxX && a.maxZ >= b.minZ && a.minZ <= b.maxZ;
}

// A part of the outline, or a landmark, as one closed path in world metres (a landmark open in the
// middle as a second circle, which an even-odd fill leaves out). Bridges have round ends unless
// they're square.
function partPath(p: WorldPart | Footprint): Path2D {
  const path = new Path2D();
  if (p.kind === 'disc') {
    path.arc(p.x, p.z, p.r, 0, 2 * Math.PI);
    if ('inner' in p && p.inner) {
      path.moveTo(p.x + p.inner, p.z);
      path.arc(p.x, p.z, p.inner, 0, 2 * Math.PI);
    }
    return path;
  }
  if (p.kind === 'sector') {
    path.moveTo(p.x, p.z);
    path.arc(p.x, p.z, p.r, p.from, p.to);
    path.closePath();
    return path;
  }
  if (p.kind === 'hexagon') {
    hexagonCorners(p).forEach(([x, z], k) => (k === 0 ? path.moveTo(x, z) : path.lineTo(x, z)));
    path.closePath();
    return path;
  }
  if (p.kind === 'bend') {
    path.arc(p.x, p.z, p.r + p.halfWidth, p.from, p.to);
    path.arc(p.x, p.z, p.r - p.halfWidth, p.to, p.from, true);
    path.closePath();
    return path;
  }
  const w = p.halfWidth;
  const side = Math.atan2(p.bz - p.az, p.bx - p.ax) + Math.PI / 2; // the bearing of one side from the middle line
  if ('square' in p && p.square) {
    const [sx, sz] = [w * Math.cos(side), w * Math.sin(side)];
    path.moveTo(p.ax + sx, p.az + sz);
    path.lineTo(p.bx + sx, p.bz + sz);
    path.lineTo(p.bx - sx, p.bz - sz);
    path.lineTo(p.ax - sx, p.az - sz);
    path.closePath();
    return path;
  }
  path.arc(p.bx, p.bz, w, side, side - Math.PI, true);
  path.arc(p.ax, p.az, w, side - Math.PI, side, true);
  path.closePath();
  return path;
}
