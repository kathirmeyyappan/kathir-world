// The map in the menu's PLAY tab: the HUD minimap's view (MapCanvas.ts; CLOSE, WIDE or WORLD, the
// same toggle, P too) drawn in the preview's window, with a wheel or a pinch to zoom it, about the point
// under the pointer, and a drag to slide it about. A change of view starts the framing afresh.
// ELEVATION, a button of its own, lays the world's heights over the floor in whichever view
// (Elevation.ts), with the scale they're coloured by under it. It's drawn as the world is, night or
// its day, or as another the buttons in its corner pick, until the world next turns.
import { SCENERIES, SCENERY_KINDS, type SceneryKind } from '@world/shared';
import { Elevation } from '../Elevation';
import { MINIMAP_VIEWS, MapCanvas, coordsOf, type MinimapView } from '../MapCanvas';
import { MapControls } from '../mapControls';
import type { Minimap } from '../Minimap';

export class MenuMap {
  readonly el = document.createElement('div');
  private readonly canvas = document.createElement('canvas');
  private readonly map = new MapCanvas(this.canvas);
  private readonly controls = new MapControls(this.canvas, () => this.map.baseScale(this.view));
  private readonly toggle = document.createElement('div');
  private readonly coords = document.createElement('span');
  private readonly elevation = Object.assign(document.createElement('button'), { textContent: 'ELEVATION' });
  private heights: Elevation | null = null; // made, with its scale, the first time heights are shown
  private showsHeights = false;
  private view: MinimapView; // the view the framing is for
  private readonly sceneries = document.createElement('div');
  private world: SceneryKind = 'night'; // what the world was last drawn as
  private picked: SceneryKind | null = null; // null: as the world is

  constructor(private readonly minimap: Minimap) {
    this.el.className = 'view map';
    this.view = minimap.view;
    this.toggle.className = 'toggle';
    for (const view of MINIMAP_VIEWS) {
      const button = Object.assign(document.createElement('button'), { textContent: view.toUpperCase() });
      button.dataset.view = view;
      button.addEventListener('click', () => minimap.setView(view));
      this.toggle.append(button);
    }
    this.coords.className = 'coords';
    this.elevation.className = 'elevation';
    this.elevation.addEventListener('click', () => this.show(!this.showsHeights));
    this.sceneries.className = 'sceneries';
    for (const kind of SCENERY_KINDS) {
      const button = Object.assign(document.createElement('button'), { textContent: SCENERIES[kind].name });
      button.dataset.scenery = kind;
      button.addEventListener('click', () => (this.picked = kind));
      this.sceneries.append(button);
    }
    this.el.append(this.canvas, this.toggle, this.elevation, this.coords, this.sceneries);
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
    for (const b of this.toggle.children) {
      if (b instanceof HTMLElement) b.classList.toggle('on', b.dataset.view === view);
    }
    const frame = this.minimap.frame;
    if (!frame) return;
    if (frame.scenery !== this.world) this.picked = null;
    this.world = frame.scenery;
    const scenery = this.picked ?? this.world;
    for (const b of this.sceneries.children) {
      if (b instanceof HTMLElement) b.classList.toggle('on', b.dataset.scenery === scenery);
    }
    this.coords.textContent = coordsOf(frame.me);
    this.map.draw({ ...frame, scenery }, view, this.controls.framing, this.showsHeights ? this.heights : null);
  }
}
