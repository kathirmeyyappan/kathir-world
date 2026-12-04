// world.kathirm.com/changelog/: the weeks of the page and its last line, written from changelog.csv as the client is
// built (vite.config.ts), so the page is served whole with nothing to fetch or run.

const REPO = 'https://github.com/kathirmeyyappan/kathir-world';
const COLUMNS = ['date', 'type', 'content', 'prs', 'issues'];
const DAY_MS = 24 * 60 * 60 * 1000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// A row's type and the heading it's listed under, in the order a week lists them.
const SECTIONS = { feature: 'new features', bugfix: 'bugfixes', tweak: 'minor tweaks' } as const;
type EntryType = keyof typeof SECTIONS;

interface Entry {
  day: number; // UTC midnight, ms
  type: EntryType;
  content: string;
  prs: string[];
  issues: string[];
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n') {
      rows.push([...row, field]);
      row = [];
      field = '';
    } else if (c !== '\r') field += c;
  }
  if (field || row.length) rows.push([...row, field]);
  return rows.filter((fields) => fields.some((f) => f.trim()));
}

function numbers(field: string, where: string): string[] {
  const list = field.trim() ? field.trim().split(/\s+/) : [];
  for (const n of list) if (!/^\d+$/.test(n)) throw new Error(`${where}: "${n}" is not a PR or issue number`);
  return list;
}

function entryOf(fields: string[], line: number): Entry {
  const where = `changelog.csv row ${line}`;
  if (fields.length !== COLUMNS.length) {
    throw new Error(`${where}: ${fields.length} fields for ${COLUMNS.join(',')} (quote content that has a comma)`);
  }
  const [date, type, content, prs, issues] = fields.map((f) => f.trim());
  const day = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00Z`) : NaN;
  if (Number.isNaN(day)) throw new Error(`${where}: date "${date}" is not YYYY-MM-DD`);
  if (!(type in SECTIONS))
    throw new Error(`${where}: type "${type}" is not one of ${Object.keys(SECTIONS).join(', ')}`);
  if (!content) throw new Error(`${where}: no content`);
  return { day, type: type as EntryType, content, prs: numbers(prs, where), issues: numbers(issues, where) };
}

function escape(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function item(entry: Entry): string {
  const refs = [
    ...entry.prs.map((n) => `<a class="pr" href="${REPO}/pull/${n}">#${n}</a>`),
    ...entry.issues.map((n) => `<a class="issue" href="${REPO}/issues/${n}">#${n}</a>`),
  ];
  const content = escape(entry.content).replace(/`([^`]+)`/g, '<code>$1</code>');
  return `<li>${content}${refs.length ? ` (${refs.join(', ')})` : ''}</li>`;
}

function weekOf(sunday: number, entries: Entry[]): string {
  const [year, month, day] = new Date(sunday).toISOString().slice(0, 10).split('-');
  const sections = (Object.keys(SECTIONS) as EntryType[]).flatMap((type) => {
    const items = entries.filter((entry) => entry.type === type).map(item);
    return items.length ? [`<h3 class="${type}">${SECTIONS[type]}</h3><ul>${items.join('')}</ul>`] : [];
  });
  return `<section class="week"><h2>week of ${month}-${day}-${year}</h2>${sections.join('')}</section>`;
}

// The changelog's weeks as HTML, each from its Sunday, the newest first, and in a week's section
// the oldest entry first (of one day's, in the file's order), then the line saying where it starts.
export function renderChangelog(csv: string): string {
  const [header, ...rows] = parseCsv(csv);
  if (header?.join(',') !== COLUMNS.join(',')) throw new Error(`changelog.csv has to start ${COLUMNS.join(',')}`);
  const oldestFirst = rows.map((fields, i) => entryOf(fields, i + 2)).sort((a, b) => a.day - b.day);
  const weeks = new Map<number, Entry[]>();
  for (const entry of oldestFirst) {
    const sunday = entry.day - new Date(entry.day).getUTCDay() * DAY_MS;
    weeks.set(sunday, [...(weeks.get(sunday) ?? []), entry]);
  }
  const first = new Date(Math.min(...weeks.keys()));
  const started = `${MONTHS[first.getUTCMonth()]} ${first.getUTCDate()}`;
  return (
    [...weeks]
      .reverse()
      .map(([sunday, of]) => weekOf(sunday, of))
      .join('') + `<p id="start">changelog started ${started}, so there's nothing to show before this!</p>`
  );
}
