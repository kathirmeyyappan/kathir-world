// Wario in SpongeBob's living room, up close, the TV and the couch behind him.
import { ahead, type Take } from '../take';

const FLOOR = 3; // the house's floor, on its dune
const MIDDLE = { x: 42.28, y: FLOOR, z: 105.93 }; // the living room's middle (PINEAPPLE_LEVELS)
const LOOK = (9 * Math.PI) / 180; // toward the TV, the front door behind the camera

export default async function livingRoom(take: Take): Promise<void> {
  const camera = ahead(MIDDLE, LOOK, -1.4);
  const wario = ahead(camera, LOOK, 2.6, -0.75);
  await take.cast('Wario', { avatar: 'wario' }, wario, LOOK + (215 * Math.PI) / 180);
  await take.camera({
    from: { ...camera, y: FLOOR + 1.75 },
    at: { ...ahead(camera, LOOK, 10), y: FLOOR + 1.3 },
    fov: 56,
  });
  await take.settle();
  await take.shoot('wario', { now: true });
}
