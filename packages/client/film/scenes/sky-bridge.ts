// Luigi and Mario on Tung Tung Tower's sky bridge, Mario's fire against Luigi's ice: Luigi with his
// back to the tower, Mario seen over his shoulder.
import { on, yawTo, type Take } from '../take';

export default async function skyBridge(take: Take): Promise<void> {
  const luigi = await take.cast('Luigi', { avatar: 'luigi' }, on(81, 0), on(70, 0));
  const mario = await take.cast('Mario', { avatar: 'mario' }, on(75, -0.5), on(90, 0));
  await luigi.say('/ice-blower');
  await mario.say('/flamethrower');

  const deck = on(80, 0).y;
  await take.camera({ from: { x: 69.5, y: deck + 5, z: 3.4 }, at: { x: 86, y: deck - 1.5, z: -5.5 }, fov: 55 });
  await take.settle();
  // Wide of Mario, who'd flash red with every hit.
  await luigi.hold({ actions: ['shoot'], yaw: yawTo(on(81, 0), on(77, -5)), pitch: 0.35 });
  // Wide of Luigi, splashing the tower beside him.
  await mario.hold({ actions: ['shoot'], yaw: yawTo(on(75, -0.5), on(85, 6.5)) });
  await take.wait(1.2);
  await take.shoot('fire-and-ice', { now: true });
}
