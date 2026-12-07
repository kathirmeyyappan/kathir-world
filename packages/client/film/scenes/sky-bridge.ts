// Mario and Luigi's duel on Tung Tung Tower's sky bridge, fire against ice, the two streams meeting
// between them: one held moment seen from several angles.
import { on, type Take } from '../take';

export default async function skyBridge(take: Take): Promise<void> {
  // Further apart than either reaches (20 m), so the streams clash in the middle and neither is hit.
  const luigi = await take.cast('Luigi', { avatar: 'luigi' }, on(86, 0), on(60, 0));
  const mario = await take.cast('Mario', { avatar: 'mario' }, on(64, 0), on(90, 0));
  await luigi.say('/ice-blower');
  await mario.say('/flamethrower');

  const deck = on(80, 0).y;
  const angles = {
    'over-mario': { from: { x: 60.8, y: deck + 0.9, z: 1.2 }, at: { x: 86, y: deck + 2.4, z: -4 }, fov: 35 },
    'over-luigi': { from: { x: 89.2, y: deck + 0.9, z: -1.2 }, at: { x: 64, y: deck + 2.4, z: 4 }, fov: 35 },
    profile: { from: { x: 75, y: deck + 3, z: -18 }, at: { x: 75, y: deck + 1.6, z: 0 }, fov: 42 },
    crane: { from: { x: 90, y: deck + 9, z: -10 }, at: { x: 74, y: deck + 0.5, z: 0 }, fov: 40 },
    'low-luigi': { from: { x: 79, y: deck + 0.4, z: 1.2 }, at: { x: 86, y: deck + 2, z: -0.4 }, fov: 50 },
    'low-mario': { from: { x: 71, y: deck + 0.4, z: -1.6 }, at: { x: 64, y: deck + 2, z: 0.4 }, fov: 50 },
  };

  await take.camera(angles['over-mario']);
  await take.settle();
  await luigi.hold({ actions: ['shoot'] });
  await mario.hold({ actions: ['shoot'] });
  await take.wait(1.2);
  for (const [name, camera] of Object.entries(angles)) {
    await take.camera(camera);
    await take.settle({ still: true });
    await take.shoot(name, { now: true });
  }
}
