import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VOICE_RANGE } from '@world/shared';
import { nearby } from '../src/VoiceRouter';

test('only willing pairs in range receive voice, with a smaller radius for re-entry', () => {
  const player = (id: string, bot = false) => ({ id, bot, pos: { x: 0, y: 0, z: 0 } });
  const listener = player('b');
  const players = [player('a'), listener, player('bot', true), player('offline')];
  const both = { mic: true, listen: true };
  const roles = { a: both, b: { mic: false, listen: true }, bot: both };
  const expected = { a: new Set(['b']) };
  const initial = nearby(players, roles, {});
  assert.deepEqual(initial, expected);
  listener.pos.y = VOICE_RANGE - 0.5;
  assert.deepEqual(nearby(players, roles, initial), expected);
  assert.deepEqual(nearby(players, roles, {}), {});
  listener.pos.y = VOICE_RANGE;
  assert.deepEqual(nearby(players, roles, initial), {});
  listener.pos = { x: VOICE_RANGE * 0.6, y: 0, z: VOICE_RANGE * 0.6 };
  assert.deepEqual(nearby(players, roles, {}), expected);
  roles.b.listen = false;
  assert.deepEqual(nearby(players, roles, initial), {});
});
