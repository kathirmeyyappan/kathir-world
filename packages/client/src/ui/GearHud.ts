// The worn gear's panel over the item hint: what it is, how to use it, how long it lasts, and its
// tank. Hidden while nothing is worn.
import { GEAR, actionHelp, type GearState } from '@world/shared';
import { capped, device } from '../input/controls';
import { Fuel } from './Fuel';

export class GearHud {
  private readonly el = document.getElementById('gear')!;
  private readonly label = this.el.querySelector('.label')!;
  private readonly fuel = new Fuel(this.el.querySelector<HTMLElement>('.tank')!);
  private text = '';

  set(gear: GearState | null): void {
    const text = gear
      ? [gear.id.toUpperCase(), actionHelp(GEAR[gear.id].actions, device()), `${Math.ceil(gear.left)}s`].join(' · ')
      : '';
    if (text !== this.text) {
      this.text = text;
      this.label.replaceChildren(...capped(text));
      this.el.classList.toggle('hidden', !gear);
    }
    this.fuel.set(gear ? gear.fuel / GEAR[gear.id].fuelSeconds : null);
  }
}
