// What a hit took, falling off whoever (or whichever kart) took it: "-2", pale blue off a player and
// light grey off a kart, and beside a headshot's how many times over it landed, "x2.5", smaller and
// yellow. Page text like the names (NameTags.ts), and sized as they are, each pops out of the body,
// hops off to one side, tips over and drops to about its feet, shrinking away as it goes and moving
// with the body all the while, so a spray's are a stream off both sides. Like the body, one past a
// structure or further off than the eye sees isn't seen, judged once, as it's dealt.
import { Vector3, type Camera } from '@babylonjs/core';
import { WORLD_STRUCTURES, type Vec3 } from '@world/shared';
import { tagOnScreen, type Lettering } from './NameTags';

const LETTERING: Lettering = { em: 0.4, min: 16, max: 48 };
const LIFE = 1; // seconds one lasts
const FADE = 0.35; // seconds of that it shrinks and fades out over
const POP = { seconds: 0.14, size: 0.9 }; // how long it takes to settle to its size, and how much over it starts
// How it moves, in its own lettering's heights, so a far-off one falls as plainly as a near one.
const HOP = 4.5; // a second, up
const GRAVITY = 22; // a second, a second
const ASIDE = [2.2, 5]; // a second, to its side, least and most
const TIP = 10; // degrees it's turned over by for each height it has gone aside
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

  // `damage` off `id`, a player or a kart (`of`), a headshot landing `times` over; `at` is where, for one who's gone by the
  // time it's drawn.
  add(of: 'player' | 'kart', id: string, damage: number, times: number | null = null, at: Vec3 | null = null): void {
    const el = document.createElement('div');
    el.className = of;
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
      const spots = spotsOf(f.id);
      const dealt = f.spot === null;
      f.spot ??= nearestMiddle(spots, camera);
      f.at = spots[f.spot] ?? f.at;
      f.age += dt;
      if (f.at && f.age < LIFE && (!dealt || inSight(f.at, camera, sight))) {
        draw(f, f.at, camera, canvas);
        return true;
      }
      f.el.remove();
      return false;
    });
  }
}

function draw(f: Falling, at: Vec3, camera: Camera, canvas: HTMLCanvasElement): void {
  const screen = tagOnScreen(new Vector3(at.x, at.y, at.z), camera, canvas.clientWidth, canvas.clientHeight, LETTERING);
  f.el.style.display = screen ? 'block' : 'none';
  if (!screen) return;
  const aside = f.aside * f.age;
  const x = screen.x + aside * screen.px;
  const y = screen.y - (HOP * f.age - (GRAVITY * f.age * f.age) / 2) * screen.px;
  const left = Math.min(1, (LIFE - f.age) / FADE);
  const size = (1 + POP.size * Math.max(0, 1 - f.age / POP.seconds)) * (0.5 + left / 2);
  f.el.style.fontSize = `${screen.px}px`;
  f.el.style.opacity = String(left);
  f.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${aside * TIP}deg) scale(${size})`;
}

function inSight(at: Vec3, camera: Camera, sight: number): boolean {
  const eye = camera.globalPosition;
  const far = Vector3.Distance(eye, new Vector3(at.x, at.y, at.z));
  return far <= sight && (far < AT_EYE || WORLD_STRUCTURES.clear(eye, at));
}

// Which of `spots` is nearest the middle of the view: a long body's hits are seen to come off the
// part of it being looked at. The first, with none.
function nearestMiddle(spots: Vec3[], camera: Camera): number {
  const ahead = camera.getForwardRay().direction;
  const off = spots.map((s) => {
    const to = new Vector3(s.x, s.y, s.z).subtractInPlace(camera.globalPosition).normalize();
    return -Vector3.Dot(to, ahead);
  });
  return Math.max(0, off.indexOf(Math.min(...off)));
}
