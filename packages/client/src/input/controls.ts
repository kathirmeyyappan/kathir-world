// The controls (the shared package's `CONTROLS`) as this device has them.
import { CONTROLS, controlName, isControl, naming, type Control, type Device } from '@world/shared';
import { IS_TOUCH } from './touch';

export const DEVICE: Device = IS_TOUCH ? 'touch' : 'keyboard';

// Controls named as the hints name them, "[X]", which the HUD draws as a key cap.
export const HINTED = naming(DEVICE, (name) => `[${name}]`);

// Controls named in plain words, "hold Space to fly".
export const SPOKEN = naming(DEVICE);

// What a control is called here, or null where this device has no key or button for it.
export function nameOf(control: Control): string | null {
  return controlName(control, DEVICE);
}

// A control's key cap, for a line of HTML.
export function kbd(control: Control): string {
  return `<kbd translate="no">${nameOf(control) ?? ''}</kbd>`;
}

// The touch button a control is on, by the name it shows, whatever this device is.
export function buttonOf(control: Control): string {
  return controlName(control, 'touch') ?? '';
}

// Names everything under `root` marked as a control's: a `data-control` key cap as this device
// names it, a `data-button` touch button as touch does.
export function nameControls(root: ParentNode): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-control], [data-button]')) {
    const { control, button } = el.dataset;
    if (isControl(control)) el.textContent = nameOf(control);
    else if (isControl(button)) el.textContent = buttonOf(button);
  }
}

// Whether a key event is one of the controls' keys.
export function isKey(e: KeyboardEvent, ...controls: Control[]): boolean {
  return controls.some((control) => CONTROLS[control].keys.includes(e.code));
}
