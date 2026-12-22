// The window at the top of the menu's PLAY tab: the map (Map.ts) and the player's own body
// (BodyView.ts), the two swapping places at a click on the one in the small square in the corner. The map
// starts big.
import type { Area } from '@world/shared';
import { BodyView } from '../../render/BodyView';
import type { Minimap } from '../Minimap';
import { MenuMap } from './Map';
import type { Me } from './tabs';

export class Preview {
  readonly el = document.createElement('div');
  private readonly body = document.createElement('div'); // the view of the body
  private readonly view = new BodyView();
  private readonly map: MenuMap;
  private mapBig = true; // the map fills the window and the body is in the corner

  constructor(minimap: Minimap, teleport: (to: Area) => void) {
    this.el.className = 'preview';
    this.map = new MenuMap(minimap, teleport);
    this.body.className = 'view player';
    this.body.append(this.view.canvas);
    // Each view is named by a caption under its square while it's small, where it's a button to bring
    // it up (the button covers the square, so no drag reaches it). Filling the window, the body has a
    // title across its top; the map needs none, its view buttons standing there.
    for (const [view, name] of [
      [this.body, 'PLAYER VIEW'],
      [this.map.el, 'MAP'],
    ] as const) {
      const swap = Object.assign(document.createElement('button'), { className: 'swap' });
      swap.append(Object.assign(document.createElement('span'), { className: 'caption', textContent: name }));
      swap.addEventListener('click', () => this.swap());
      view.append(swap);
    }
    this.body.prepend(
      Object.assign(document.createElement('span'), { className: 'title', textContent: 'PLAYER VIEW' }),
    );
    this.el.append(this.body, this.map.el);
    this.place();
  }

  // Once a frame: drawn while `visible`, as `me` is.
  sync(me: Me, visible: boolean): void {
    this.view.sync(me, visible);
    if (visible) this.map.sync();
  }

  private swap(): void {
    this.mapBig = !this.mapBig;
    this.place();
    this.view.resize(); // the canvas is another size
  }

  private place(): void {
    this.body.classList.toggle('big', !this.mapBig);
    this.body.classList.toggle('small', this.mapBig);
    this.map.el.classList.toggle('big', this.mapBig);
    this.map.el.classList.toggle('small', !this.mapBig);
  }
}
