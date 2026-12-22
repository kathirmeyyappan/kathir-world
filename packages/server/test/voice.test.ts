import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VOICE_RANGE } from '@world/shared';
import { voiceRoutes } from '../src/VoiceRouter';

test('voice respects listener settings in both modes and uses a smaller radius for proximity re-entry', () => {
  const player = (id: string, bot = false) => ({ id, bot, pos: { x: 0, y: 0, z: 0 } });
  const listener = player('b');
  const players = [player('a'), listener, player('bot', true), player('offline')];
  const both = { mic: true, listen: true };
  const roles = { a: both, b: { mic: false, listen: true }, bot: both };
  const expected = { a: new Set(['b']) };
  const nearby = (previous: ReturnType<typeof voiceRoutes>) => voiceRoutes(players, roles, previous, () => VOICE_RANGE);
  const initial = nearby({});
  assert.deepEqual(initial, expected);
  listener.pos.y = VOICE_RANGE - 0.5;
  assert.deepEqual(nearby(initial), expected);
  assert.deepEqual(nearby({}), {});
  listener.pos.y = VOICE_RANGE;
  assert.deepEqual(nearby(initial), {});
  listener.pos.y = VOICE_RANGE * 4;
  const roomWide = voiceRoutes(players, roles, {}, () => Infinity);
  assert.deepEqual(roomWide, expected);
  assert.deepEqual(nearby(roomWide), {});
  listener.pos = { x: VOICE_RANGE * 0.6, y: 0, z: VOICE_RANGE * 0.6 };
  assert.deepEqual(nearby({}), expected);
  roles.b.listen = false;
  assert.deepEqual(
    voiceRoutes(players, roles, roomWide, () => Infinity),
    {},
  );
  assert.deepEqual(nearby(initial), {});
});
