// One of a few options, all in view: a row of buttons with the picked one lit (styles.css
// `.choices`), the first picked to start with, or with `start` null none until one is.
export class Choice<T extends string, Start extends T | null = T> {
  value: T | Start;
  private readonly buttons: HTMLButtonElement[];
  private readonly picked?: (value: T) => void;

  constructor(
    root: HTMLElement,
    options: { value: T; label: string }[],
    picked?: (value: T) => void,
    start: T | Start = options[0].value,
  ) {
    this.value = start;
    this.picked = picked;
    root.classList.add('choices');
    root.setAttribute('role', 'group');
    this.buttons = options.map(({ value, label }) => {
      const button = Object.assign(document.createElement('button'), { type: 'button', textContent: label });
      button.dataset.value = value;
      button.classList.toggle('on', value === this.value);
      button.addEventListener('click', () => this.choose(value));
      return button;
    });
    root.replaceChildren(...this.buttons);
  }

  choose(value: T): void {
    this.value = value;
    for (const b of this.buttons) b.classList.toggle('on', b.dataset.value === value);
    this.picked?.(value);
  }
}
