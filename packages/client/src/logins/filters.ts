// The row of filters over the list, each adding what it asks for to the lobby's GET /logins.

export interface Filter {
  readonly element: HTMLElement;
  apply(query: URLSearchParams): void;
}

// How far back the list goes (`since`), picked from a dropdown.
const SPANS: { label: string; hours: number }[] = [
  { label: '1 hour', hours: 1 },
  { label: '1 day', hours: 24 },
  { label: '1 week', hours: 24 * 7 },
  { label: '1 month', hours: 24 * 30 },
  { label: 'all time', hours: Infinity },
];

export class SinceFilter implements Filter {
  readonly element = document.createElement('label');
  private readonly select = document.createElement('select');

  constructor(changed: () => void) {
    this.element.className = 'filter since';
    this.select.append(...SPANS.map(({ label, hours }) => new Option(label, String(hours))));
    this.select.value = String(24 * 7);
    this.select.addEventListener('change', changed);
    this.element.append('last:', this.select);
  }

  apply(query: URLSearchParams): void {
    const hours = Number(this.select.value);
    if (hours !== Infinity) query.set('since', new Date(Date.now() - hours * 3_600_000).toISOString());
  }
}

// A box of tags, sent as a comma-separated query parameter of its own (`<field>` keeps rows that
// match a tag, `not_<field>` drops them).
export interface FilterSpec {
  label: string;
  param: string;
  // Its tags until the viewer sets their own.
  initial?: string[];
}

// Notion's dark tag colours, one picked by a tag's letters so it keeps its colour.
const TAG_COLOURS = ['#373737', '#4a3228', '#5c3b23', '#564328', '#243d30', '#143a4e', '#3c2d49', '#4e2c3c', '#522e2a'];

export class TagFilter implements Filter {
  readonly element: HTMLLabelElement;
  private parts: string[];
  private readonly tags = document.createElement('span');
  private readonly input = document.createElement('input');

  constructor(
    readonly spec: FilterSpec,
    private readonly changed: () => void,
  ) {
    this.parts = this.remembered();
    this.element = document.createElement('label');
    this.element.className = 'filter';
    const box = document.createElement('span');
    box.className = 'box';
    Object.assign(this.input, { type: 'text', autocomplete: 'off', spellcheck: false });
    box.append(this.tags, this.input);
    this.element.append(`${spec.label}:`, box);
    this.input.addEventListener('input', () => {
      if (this.input.value.includes(',')) this.commit();
    });
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.commit();
      else if (e.key === 'Backspace' && !this.input.value && this.parts.length) this.set(this.parts.slice(0, -1));
    });
    this.draw();
  }

  // Its tags as the lobby takes them, if it has any.
  apply(query: URLSearchParams): void {
    if (this.parts.length) query.set(this.spec.param, this.parts.join(','));
  }

  private get key(): string {
    return `logins.${this.spec.param}`;
  }

  private remembered(): string[] {
    try {
      const kept = localStorage.getItem(this.key);
      if (kept !== null) return JSON.parse(kept) as string[];
    } catch {
      // Not kept from an earlier visit.
    }
    return this.spec.initial ?? [];
  }

  private set(parts: string[]): void {
    this.parts = parts;
    try {
      localStorage.setItem(this.key, JSON.stringify(parts));
    } catch {
      // Not kept past this visit.
    }
    this.draw();
    this.changed();
  }

  private commit(): void {
    const part = this.input.value.replace(/,/g, '').trim().toLowerCase();
    this.input.value = '';
    if (part && !this.parts.includes(part)) this.set([...this.parts, part]);
  }

  private draw(): void {
    this.tags.replaceChildren(
      ...this.parts.map((part) => {
        const tag = document.createElement('span');
        tag.className = 'tag';
        tag.style.background = TAG_COLOURS[[...part].reduce((sum, c) => sum + c.charCodeAt(0), 0) % TAG_COLOURS.length];
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = '×';
        remove.addEventListener('click', () => this.set(this.parts.filter((p) => p !== part)));
        tag.append(part, remove);
        return tag;
      }),
    );
  }
}
