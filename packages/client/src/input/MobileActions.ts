// Touch replacements for the keyboard and mouse actions: one context button that selects when the
// crosshair is on a cube and fires when holding a weapon, a scope button that only exists for items
// that can scope, a swap button on a ladder, a button for a look's own move where it stands (a
// crouch on the ground, a pound in the air, a strike, a tongue), and buttons for the item wheel, the chat and the commands.
// Each is named by its control (the shared package's `CONTROLS`). Plain DOM, only mounted on touch
// devices. The Game tells it what's true each frame; it never reads game state itself.
import { ITEMS, type Control, type ItemId } from '@world/shared';
import { buttonOf } from './controls';
import { IS_TOUCH } from './touch';

export interface MobileActionState {
  hot: boolean; // crosshair on something selectable
  item: ItemId | null;
  scoped: boolean;
  canFire: boolean; // false for a scope-only weapon that isn't scoped
  climbing: boolean; // on a ladder: SWAP goes round to its other face
  driving: boolean; // in a kart: there's no SELECT, its corner being the pedals' (a tap on the view opens a cube)
  out: boolean; // OUT ends something: gets a driver out of a kart they may leave, or parts a rider and the body they ride
  equips: boolean; // ITEMS opens the item wheel
  move: { control: 'crouch' | 'pound' | 'strike' | 'tongue'; on: boolean } | null; // a look's own move where it stands, and whether it's on
}

export interface MobileActionHandlers {
  onActionDown: () => void; // SELECT / FIRE pressed; FIRE stays down until onActionUp
  onActionUp: () => void;
  onScope: () => void;
  onPress: (control: Control) => void; // a button that's a control's alone
  onChat: () => void;
  onCommands: () => void;
}

export class MobileActions {
  private readonly action = document.getElementById('action-button') as HTMLButtonElement | null;
  private readonly scope = document.getElementById('scope-button') as HTMLButtonElement | null;
  private readonly swap = document.getElementById('swap-button') as HTMLButtonElement | null;
  private readonly out = document.getElementById('out-button') as HTMLButtonElement | null;
  private readonly pound = document.getElementById('pound-button') as HTMLButtonElement | null;
  private readonly items = document.getElementById('items-button') as HTMLButtonElement | null;
  private readonly chat = document.getElementById('chat-button') as HTMLButtonElement | null;
  private readonly commands = document.getElementById('commands-button') as HTMLButtonElement | null;
  private label = '';
  private move: Control | null = null;

  constructor(handlers: MobileActionHandlers) {
    if (!IS_TOUCH) return;
    tap(this.action, handlers.onActionDown, handlers.onActionUp);
    tap(this.scope, handlers.onScope);
    tap(this.swap, () => handlers.onPress('swap-left'));
    tap(this.out, () => handlers.onPress('exit'));
    tap(this.pound, () => this.move && handlers.onPress(this.move));
    tap(this.items, () => handlers.onPress('wheel'));
    tap(this.chat, handlers.onChat);
    tap(this.commands, handlers.onCommands);
  }

  update(state: MobileActionState): void {
    if (!IS_TOUCH || !this.action || !this.scope) return;
    const fire = state.canFire ? buttonOf('shoot') : `${buttonOf('scope')} TO ${buttonOf('shoot')}`;
    const label = state.item ? fire : state.hot && !state.driving ? buttonOf('select') : '';
    if (label !== this.label) {
      this.label = label;
      this.action.textContent = label;
      this.action.classList.toggle('hidden', !label);
      this.action.classList.toggle('fire', !!state.item && state.canFire);
      this.action.classList.toggle('disabled', !!state.item && !state.canFire);
    }
    const canScope = !!state.item && 'scope' in ITEMS[state.item].actions;
    this.scope.classList.toggle('hidden', !canScope);
    this.scope.classList.toggle('on', state.scoped);
    this.swap?.classList.toggle('hidden', !state.climbing);
    this.out?.classList.toggle('hidden', !state.out);
    this.items?.classList.toggle('hidden', !state.equips);
    if (this.pound) {
      this.pound.classList.toggle('hidden', !state.move);
      this.pound.classList.toggle('on', !!state.move?.on);
      this.move = state.move?.control ?? null;
      const label = this.move && buttonOf(this.move);
      if (label && this.pound.textContent !== label) this.pound.textContent = label;
    }
  }
}

// A press that fires once on touchstart, with a pressed look until release, which `onUp` hears
// about for buttons that are held. Touch only, so a synthesized click never double-fires.
function tap(button: HTMLButtonElement | null, onDown: () => void, onUp?: () => void): void {
  if (!button) return;
  button.addEventListener(
    'touchstart',
    (e) => {
      e.preventDefault();
      button.classList.add('active');
      onDown();
    },
    { passive: false },
  );
  const up = () => {
    button.classList.remove('active');
    onUp?.();
  };
  button.addEventListener('touchend', up);
  button.addEventListener('touchcancel', up);
}
