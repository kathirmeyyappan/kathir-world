// What a hit took, falling out of whoever (or whichever kart) took it: "-2" in white, and beside a
// headshot's how many times over it landed, "x2.5", smaller and yellow. Page text like the names
// (NameTags.ts), and sized as they are, each hops up out of the body off to one side and drops,
// going along with the body as it falls and gone in under a second, so a spray's are a stream. Like
// the body it falls from, one is out of sight past a structure and further off than the eye sees.
import { Vector3, type Camera } from '@babylonjs/core';
import { WORLD_STRUCTURES, type Vec3 } from '@world/shared';
import { tagOnScreen, type Lettering } from './NameTags';

const LETTERING: Lettering = { em: 0.4, min: 16, max: 48 };
const LIFE = 0.9; // seconds one lasts
const FADE = 0.3; // seconds of that it fades out over
// How it moves, in its own lettering's heights, so a far-off one falls as plainly as a near one.
const HOP = 4.5; // a second, up
const GRAVITY = 22; // a second, a second
const ASIDE = [0.6, 1.6]; // a second, to its side, least and most
const OUT = 0.8; // how far to its side it starts
const AT_EYE = 2; // metres: nearer the camera than this it's the viewer's own, and no wall hides it
const MOST = 48; // at once; past it the oldest go

interface Falling {
  el: HTMLDivElement;
  id: string; // whose it is, a player or a kart
  spot: number | null; // which of their spots it falls from, once it has been placed
  at: Vec3 | null; // where that was last seen
  age: number;
  aside: number; // lettering heights a second to the right
}

export class DamageNumbers {
  private readonly root = document.getElementById('damage-numbers')!;
  private falling: Falling[] = [];
  private side = 1;

  // `damage` off `id`, a headshot landing `times` over; `at` is where, for one who's gone by the
  // time it's drawn.
  add(id: string, damage: number, times: number | null = null, at: Vec3 | null = null): void {
    const el = document.createElement('div');
    el.append(`-${damage}`);
    if (times !== null) {
      const by = document.createElement('span');
      by.textContent = `x${times}`;
      el.append(by);
    }
    this.root.append(el);
    this.side = -this.side;
    const aside = this.side * (ASIDE[0] + Math.random() * (ASIDE[1] - ASIDE[0]));
    this.falling.push({ el, id, spot: null, at, age: 0, aside });
    if (this.falling.length > MOST) this.falling.shift()!.el.remove();
  }

  // Moves each on `dt` seconds: `spotsOf` is where on a body, as it's drawn, its numbers can fall
  // from (none for one who's gone), and `sight` the metres the eye sees.
  update(dt: number, camera: Camera, canvas: HTMLCanvasElement, sight: number, spotsOf: (id: string) => Vec3[]): void {
    this.falling = this.falling.filter((f) => {
      f.age += dt;
      if (f.age < LIFE) return true;
      f.el.remove();
      return false;
    });
    for (const f of this.falling) {
      const spots = spotsOf(f.id);
      if (spots.length > 0) f.spot ??= nearestMiddle(spots, camera);
      f.at = spots[f.spot ?? 0] ?? f.at;
      const at = f.at && new Vector3(f.at.x, f.at.y, f.at.z);
      const far = at ? Vector3.Distance(camera.globalPosition, at) : Infinity;
      const seen = at && far <= sight && (far < AT_EYE || WORLD_STRUCTURES.clear(camera.globalPosition, at));
      const screen = seen ? tagOnScreen(at, camera, canvas.clientWidth, canvas.clientHeight, LETTERING) : null;
      f.el.style.display = screen ? 'block' : 'none';
      if (!screen) continue;
      const x = screen.x + (Math.sign(f.aside) * OUT + f.aside * f.age) * screen.px;
      const y = screen.y - (HOP * f.age - (GRAVITY * f.age * f.age) / 2) * screen.px;
      f.el.style.fontSize = `${screen.px}px`;
      f.el.style.opacity = String(Math.min(1, (LIFE - f.age) / FADE));
      f.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    }
  }
}

// Which of `spots` is nearest the middle of the view: a long body's hits are seen to come off the
// part of it being looked at.
function nearestMiddle(spots: Vec3[], camera: Camera): number {
  const ahead = camera.getForwardRay().direction;
  const off = spots.map((s) => {
    const to = new Vector3(s.x, s.y, s.z).subtractInPlace(camera.globalPosition).normalize();
    return -Vector3.Dot(to, ahead);
  });
  return off.indexOf(Math.min(...off));
}
