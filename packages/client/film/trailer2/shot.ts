import type { AvatarId, Vec3 } from '@world/shared';
import type { Take } from '../take';
export const fps = 60;
export async function roll(take: Take, name: string, frames: number, frame: (n: number) => Promise<void>) {
  await take.roll(name, frames / fps, (t) => frame(Math.round(t * fps)), { fps });
}
export async function driver(take: Take, avatar: AvatarId, at: Vec3, yaw: number) {
  const a = await take.place(avatar, { avatar }, at, yaw);
  await take.page.evaluate(([id, at, yaw]) => window.__film!.drive(id, at, yaw, 20), [a.id, at, yaw] as const);
  await a.hold({ my: 1, mx: 0 });
  return a;
}
