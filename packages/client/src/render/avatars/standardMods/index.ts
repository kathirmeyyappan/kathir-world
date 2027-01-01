import { statureOf, type StandardMod } from '@world/shared';
import { skinMaterial } from '../skinned';
import { standardFigure } from '../Standard';
import type { Build } from '../Walker';
import { modal } from './modal';

const outfits = { modal, 'modal-black': modal };

export function repaint(who: StandardMod, outfit: keyof typeof outfits): Build {
  const portrait = outfits[outfit];
  return (engine, id, base) => {
    const suit = skinMaterial(engine.scene, `outfit-${id}`, `standard-${outfit}`);
    const skin = skinMaterial(engine.scene, `portrait-${id}`, who);
    return standardFigure(engine, id, base, { suit, skin, portrait, scale: statureOf(who) });
  };
}
