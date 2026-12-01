// world.kathirm.com/logins/: every person's join, newest first, a page at a time from the lobby's
// GET /logins (infra/lobby.py), which keeps them on the events Volume.
import { AVATARS, NAMED_COLORS, type AvatarId } from '@world/shared';
import { lobbyUrl } from '../net/lobbyUrl';
import { nameColour } from '../render/liveries';

interface Login {
  at: string; // ISO, UTC
  name: string;
  room: string;
  action: 'created' | 'joined';
  avatar: string;
  color: string;
  game: string;
  public: boolean;
  agent: string; // the browser's user agent
}

interface Page {
  logins: Login[];
  more: boolean;
}

const rows = document.querySelector('tbody')!;
const status = document.querySelector<HTMLElement>('#status')!;
const more = document.querySelector<HTMLButtonElement>('#more')!;
const tags = document.querySelector<HTMLElement>('#tags')!;
const input = document.querySelector<HTMLInputElement>('#tag')!;
const lobby = lobbyUrl();
const HIDDEN_KEY = 'logins.hide';
// Notion's dark tag colours, one picked by a tag's letters so it keeps its colour.
const TAG_COLOURS = ['#373737', '#4a3228', '#5c3b23', '#564328', '#243d30', '#143a4e', '#3c2d49', '#4e2c3c', '#522e2a'];
let oldest = '';
let loading = 0; // bumped when the list starts over, so a page asked for before then is dropped
let hidden = remembered();

const WHEN = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function device(agent: string): string {
  if (/iPad|Tablet/i.test(agent)) return 'tablet';
  if (/iPhone|Android|Mobile/i.test(agent)) return 'phone';
  return agent ? 'desktop' : '';
}

// The avatar's livery primary, as names are coloured in the game.
function avatarColour(login: Login): string | null {
  const avatar = (login.avatar || 'standard') as AvatarId;
  if (!(avatar in AVATARS)) return null;
  return nameColour({ avatar, color: NAMED_COLORS[login.color] ?? '#e6e2da' });
}

function cell(text: string, className = ''): HTMLTableCellElement {
  const td = document.createElement('td');
  td.textContent = text;
  if (className) td.className = className;
  return td;
}

function row(login: Login): HTMLTableRowElement {
  const tr = document.createElement('tr');
  const look = `${login.avatar || 'standard'}${login.color ? ` (${login.color})` : ''}`;
  // Global is never listed, but anyone can join it
  const privacy = login.public || login.room === 'global' ? 'public' : 'private';
  const avatar = cell(look);
  avatar.style.color = avatarColour(login) ?? '';
  tr.append(
    cell(WHEN.format(new Date(login.at)), 'dim'),
    cell(login.name || '(no name)', login.name ? '' : 'dim'),
    avatar,
    cell(login.room, login.room === 'global' ? 'global' : ''),
    cell(login.action, login.action),
    cell(login.game || 'freeplay'),
    cell(privacy, privacy),
    cell(device(login.agent), device(login.agent)),
  );
  tr.title = login.agent;
  return tr;
}

// Parts of names left out of the list, kept for this browser.
function remembered(): string[] {
  try {
    return JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}

function hide(parts: string[]): void {
  hidden = parts;
  try {
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(parts));
  } catch {
    // Not kept past this visit.
  }
  drawTags();
  rows.replaceChildren();
  oldest = '';
  loading++;
  void load();
}

function drawTags(): void {
  tags.replaceChildren(
    ...hidden.map((part) => {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.style.background = TAG_COLOURS[[...part].reduce((sum, c) => sum + c.charCodeAt(0), 0) % TAG_COLOURS.length];
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '×';
      remove.addEventListener('click', () => hide(hidden.filter((p) => p !== part)));
      tag.append(part, remove);
      return tag;
    }),
  );
}

function commit(): void {
  const part = input.value.replace(/,/g, '').trim().toLowerCase();
  input.value = '';
  if (part && !hidden.includes(part)) hide([...hidden, part]);
}

input.addEventListener('input', () => {
  if (input.value.includes(',')) commit();
});
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') commit();
  else if (e.key === 'Backspace' && !input.value && hidden.length) hide(hidden.slice(0, -1));
});

async function load(): Promise<void> {
  if (!lobby) {
    status.textContent = 'no lobby to ask';
    return;
  }
  const asked = loading;
  more.disabled = true;
  status.textContent = 'loading...';
  try {
    const query = new URLSearchParams({ limit: '100' });
    if (oldest) query.set('before', oldest);
    if (hidden.length) query.set('hide', hidden.join(','));
    const res = await fetch(`${lobby}/logins?${query}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`${res.status}`);
    const page = (await res.json()) as Page;
    if (asked !== loading) return;
    rows.append(...page.logins.map(row));
    oldest = page.logins.at(-1)?.at ?? oldest;
    more.hidden = !page.more;
    status.textContent = rows.childElementCount ? '' : 'nobody yet';
  } catch (err) {
    status.textContent = `couldn't load: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    more.disabled = false;
  }
}

more.addEventListener('click', () => void load());
drawTags();
void load();
