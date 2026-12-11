// What every mode's settings have for the room's scenery (the shared package's modes/scenery.ts).
import { SCENERIES, SCENERY_PICKS } from '@world/shared';
import type { Choice } from '../app/Picker';
import type { Row } from '../ui/menu/rows';
import { SUN } from '../ui/pixelIcons';
import { settable } from './bots';
import type { ModeHooks } from './index';

export const SCENERY_CHOICES: Choice[] = SCENERY_PICKS.map((pick) => ({
  value: pick,
  label: SCENERIES[pick].name,
  note: SCENERIES[pick].blurb,
}));

export function sceneryRow(hooks: ModeHooks): Row {
  return {
    kind: 'select',
    label: 'SCENERY',
    icon: SUN,
    choices: SCENERY_CHOICES,
    value: () => hooks.game().scenery.pick,
    pick: (value) => hooks.set({ scenery: value }),
    can: () => settable(hooks),
  };
}
