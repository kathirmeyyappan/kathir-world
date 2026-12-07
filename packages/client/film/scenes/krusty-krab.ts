// Patrick ordering from Squidward at the Krusty Krab's boat, Mrs. Puff and Larry at a table behind
// them and Mr. Krabs walking the floor.
import { KRUSTY_KRAB_PLACEMENT as KK } from '@world/shared';
import { on, type Take } from '../take';

// A spot in the building's frame (metres from its middle, the door facing +z), on the floor or
// whatever stands under the roof there, `up` metres over it.
function inside(lx: number, lz: number, up = 0) {
  const [sin, cos] = [Math.sin(KK.yaw), Math.cos(KK.yaw)];
  return on(KK.x + lx * cos + lz * sin, KK.z - lx * sin + lz * cos, up, 4);
}

export default async function krustyKrab(take: Take): Promise<void> {
  const squid = await take.cast('Squidward', { avatar: 'squidward' }, inside(0, -2.6), inside(0, 3));
  const pat = await take.cast('Patrick', { avatar: 'patrick' }, inside(0, 1.1), inside(0, -3));
  await take.cast('Mrs. Puff', { avatar: 'puff' }, inside(-11.35, 2.35), inside(-10.15, 2.25));
  await take.cast('Larry', { avatar: 'larry' }, inside(-10.1, 3.45), inside(-10.15, 2.25));
  const krabs = await take.cast('Mr. Krabs', { avatar: 'krabs' }, inside(-2.6, 2.2), inside(-2.6, 8));

  await take.camera({ from: inside(4.6, -1, 2.8), at: inside(-0.8, -0.1, 2.1), fov: 53 });
  await take.settle();
  await take.wait(1.4);
  await krabs.walk();
  await take.wait(0.3);
  await take.shoot('order', { now: true });
  void squid;
  void pat;
}
