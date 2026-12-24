// The map in the menu's PLAY tab: the HUD minimap's view (MapCanvas.ts; CLOSE, WIDE or WORLD, the
// same toggle, P too) drawn in the preview's window, with a wheel or a pinch to zoom it, about the point
// under the pointer, a drag to slide it about, and a double
// click on a place's name to teleport there. A change of view starts the framing afresh.
// ELEVATION, a button of its own, lays the world's heights over the floor in whichever view
// (Elevation.ts), with the scale they're coloured by under it. It's drawn as the world is, Retro or
// its day, or as another the buttons in its corner pick, until the world next turns. On touch the
// views are one button and the sceneries another, each stepping at a tap, and there's no ELEVATION.
import { SCENERIES, SCENERY_KINDS, type Area, type SceneryKind } from '@world/shared';
import { IS_TOUCH } from '../../input/touch';
import { Elevation } from '../Elevation';
import { MINIMAP_VIEWS, MapCanvas, coordsOf, type MinimapView } from '../MapCanvas';
import { MapControls } from '../mapControls';
import type { Minimap } from '../Minimap';

const NAME_REACH = IS_TOUCH ? 16 : 5; // CSS pixels off a place's name that still count as on it

// A button to each value with the one that's so lit, or on touch one that names it and steps to the
// next. Returns what shows which is so.
function choice<T extends string>(
  el: HTMLElement,
  values: readonly T[],
  name: (value: T) => string,
  pick: (value: T) => void,
): (on: T) => void {
  const button = (text = ''): HTMLButtonElement =>
    el.appendChild(Object.assign(document.createElement('button'), { textContent: text }));
  if (IS_TOUCH) {
    let at = -1;
    const step = button();
    step.addEventListener('click', () => pick(values[(at + 1) % values.length]));
    return (on) => {
      if (values[at] === on) return;
      at = values.indexOf(on);
      step.textContent = name(on);
    };
  }
  const buttons = values.map((value) => {
    const one = button(name(value));
    one.addEventListener('click', () => pick(value));
    return one;
  });
  return (on) => buttons.forEach((one, i) => one.classList.toggle('on', values[i] === on));
}

export class MenuMap {
  readonly el = document.createElement('div');
  private readonly canvas = document.createElement('canvas');
  private readonly map = new MapCanvas(this.canvas);
  private readonly controls = new MapControls(this.canvas, () => this.map.baseScale(this.view));
  private readonly showView: (view: MinimapView) => void;
  private readonly coords = document.createElement('span');
  private readonly elevation = Object.assign(document.createElement('button'), { textContent: 'ELEVATION' });
  private heights: Elevation | null = null; // made, with its scale, the first time heights are shown
  private showsHeights = false;
  private view: MinimapView; // the view the framing is for
  private readonly showScenery: (kind: SceneryKind) => void;
  private world: SceneryKind = 'retro'; // what the world was last drawn as
  private picked: SceneryKind | null = null; // null: as the world is

  constructor(
    private readonly minimap: Minimap,
    teleport: (to: Area) => void,
  ) {
    this.el.className = 'view map';
    this.view = minimap.view;
    const views = Object.assign(document.createElement('div'), { className: 'toggle' });
    this.showView = choice(
      views,
      MINIMAP_VIEWS,
      (view) => view.toUpperCase(),
      (view) => minimap.setView(view),
    );
    const sceneries = Object.assign(document.createElement('div'), { className: 'sceneries' });
    this.showScenery = choice(
      sceneries,
      SCENERY_KINDS,
      (kind) => SCENERIES[kind].name,
      (kind) => (this.picked = kind),
    );
    this.controls.onClick = (e, double) => {
      const place = double && this.placeAt(e);
      if (place) teleport(place);
    };
    this.canvas.addEventListener('pointermove', (e) => {
      this.canvas.style.cursor = this.placeAt(e) ? 'pointer' : '';
    });
    this.coords.className = 'coords';
    this.elevation.className = 'elevation';
    this.elevation.addEventListener('click', () => this.show(!this.showsHeights));
    const foot = Object.assign(document.createElement('div'), { className: 'foot' });
    foot.append(this.coords, sceneries);
    this.el.append(this.canvas, views, foot);
    if (!IS_TOUCH) this.el.append(this.elevation);
  }

  private placeAt(e: MouseEvent): Area | null {
    const { left, top } = this.canvas.getBoundingClientRect();
    return this.map.placeAt(e.clientX - left, e.clientY - top, NAME_REACH);
  }

  private show(heights: boolean): void {
    this.showsHeights = heights;
    if (heights && !this.heights) {
      this.heights = new Elevation();
      this.el.append(this.heights.legend());
    }
    this.el.classList.toggle('heights', heights);
    this.elevation.classList.toggle('on', heights);
  }

  // Once a frame while it's in view: the latest frame the HUD's minimap had, in its view.
  sync(): void {
    const view = this.minimap.view;
    if (view !== this.view) {
      this.view = view;
      this.controls.reset();
    }
    this.showView(view);
    const frame = this.minimap.frame;
    if (!frame) return;
    if (frame.scenery !== this.world) this.picked = null;
    this.world = frame.scenery;
    const scenery = this.picked ?? this.world;
    this.showScenery(scenery);
    this.coords.textContent = coordsOf(frame.me);
    this.map.draw({ ...frame, scenery }, view, this.controls.framing, this.showsHeights ? this.heights : null);
  }
}
