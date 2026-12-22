// What every mode's settings have for the room's scenery (the shared package's modes/scenery.ts).
import { SCENERIES, SCENERY_PICKS, isSceneryPick, picked, settingOf, stepTime } from '@world/shared';
import type { Choice } from '../app/Picker';
import type { Row } from '../ui/menu/rows';
import { SUN } from '../ui/pixelIcons';
import { clockText } from '../ui/RoomClock';
import { settable } from './bots';
import type { ModeHooks } from './index';

export const SCENERY_CHOICES: Choice[] = SCENERY_PICKS.map((pick) => ({
  value: pick,
  label: SCENERIES[pick].name,
  note: SCENERIES[pick].blurb,
}));

// The scenery, and under it the hour a held one is held at, `hour` being the room's clock.
export function sceneryRows(hooks: ModeHooks, hour: () => number): Row[] {
  const scenery = () => hooks.game().scenery;
  return [
    {
      kind: 'select',
      label: 'SCENERY',
      icon: SUN,
      choices: SCENERY_CHOICES,
      value: () => scenery().pick,
      pick: (value) => {
        if (isSceneryPick(value)) hooks.set(picked(value));
      },
      can: () => settable(hooks),
    },
    {
      kind: 'stepper',
      label: 'TIME',
      value: () => clockText(hour()),
      step: (by) => hooks.set(stepTime(settingOf(scenery()), by)),
      can: () => settable(hooks) && scenery().pick !== 'dynamic',
    },
  ];
}
