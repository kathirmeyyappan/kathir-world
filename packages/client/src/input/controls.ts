// The controls (the shared package's `CONTROLS`) as this device has them.
import { CONTROLS, controlName, isControl, type Control, type Device } from '@world/shared';
import { IS_TOUCH } from './touch';

export const DEVICE: Device = IS_TOUCH ? 'touch' : 'keyboard';

// What a control is called here, or null where this device has no key or button for it.
export function nameOf(control: Control): string | null {
  return controlName(control, DEVICE);
}

// A control's key cap, in a line of HTML.
export function kbd(control: Control): string {
  return `<kbd translate="no">${nameOf(control) ?? ''}</kbd>`;
}

// Names every element under `root` marked with the control it stands for (`data-control`).
export function nameControls(root: ParentNode): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-control]')) {
    const control = el.dataset.control;
    if (isControl(control)) el.textContent = nameOf(control);
  }
}

// Whether a key event is one of the controls' keys.
export function isKey(e: KeyboardEvent, ...controls: Control[]): boolean {
  return controls.some((control) => CONTROLS[control].keys.includes(e.code));
}
