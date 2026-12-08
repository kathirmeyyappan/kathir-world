// Patrick ordering from Squidward at the Krusty Krab's boat, Larry eating behind them, Mrs. Puff
// on her way to a table and Mr. Krabs talking with SpongeBob by the mast.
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
  const puff = await take.cast('Mrs. Puff', { avatar: 'puff' }, inside(-4.15, 7.45), inside(-5, 2.58));
  const larry = await take.cast('Larry', { avatar: 'larry' }, inside(-11.7, 2.4), inside(-10.15, 2.25));
  await larry.hold({ pitch: 0.6 });
  await take.cast('Mr. Krabs', { avatar: 'krabs' }, inside(-8, -2.2), inside(-6.6, -2.6));
  await take.cast('SpongeBob', { avatar: 'spongebob' }, inside(-6.6, -2.6), inside(-8, -2.2));

  const from = inside(5.5, 7.5, 3.4);
  await take.camera({ from, at: inside(-2.85, -1.15, 3.3), fov: 58 });
  await take.settle();
  await puff.walk();
  const mark = inside(-4.4, 6);
  const off = async () => {
    const { pos } = await puff.where();
    return Math.hypot(pos.x - mark.x, pos.z - mark.z);
  };
  while ((await off()) > 0.3) await take.wait(1 / 30);
  await take.shoot('order', { now: true });
  await take.pan('panorama', { from, at: { ...inside(-2.85, -1.15), y: from.y }, fov: 58 });
  void squid;
  void pat;
}
