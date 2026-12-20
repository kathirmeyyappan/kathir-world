import type { Take } from '../take';
import { opening, run } from '../trailer2/cast';
import { dragon, pound, bridge } from '../trailer2/action';
import { race, ramp } from '../trailer2/karts';

export default async function trailer2(take: Take) {
  const shots = { opening, run, dragon, pound, bridge, race, ramp };
  const names = process.env.SHOTS?.split(',') ?? Object.keys(shots);
  for (const [i, name] of names.entries()) {
    const shoot = shots[name as keyof typeof shots];
    if (!Object.hasOwn(shots, name)) throw new Error(`Unknown shot: ${name}`);
    if (i) await take.open();
    await shoot(take);
  }
}
