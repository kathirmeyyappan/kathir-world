// world.kathirm.com/logins/: every person's join, newest first, a page at a time from the lobby's
// GET /logins (infra/lobby.py), which keeps them on the events Volume.
import { AVATARS, NAMED_COLORS, type AvatarId } from '@world/shared';
import { lobbyUrl } from '../net/lobbyUrl';
import { nameColour } from '../render/liveries';

interface Login {
  at: string; // ISO, UTC
  name: string;
  room: string;
  outcome: 'created' | 'joined' | 'refused';
  reason?: string; // why it was refused
  avatar: string;
  color: string;
  game?: string;
  public?: boolean;
  agent: string; // the browser's user agent
}

interface Page {
  logins: Login[];
  more: boolean;
}

const rows = document.querySelector('tbody')!;
const status = document.querySelector<HTMLElement>('#status')!;
const more = document.querySelector<HTMLButtonElement>('#more')!;
const lobby = lobbyUrl();
let oldest = '';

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
  const refused = login.outcome === 'refused';
  // Global is never listed, but anyone can join it
  const privacy = login.public || login.room === 'global' ? 'public' : 'private';
  const avatar = cell(look);
  avatar.style.color = avatarColour(login) ?? '';
  tr.append(
    cell(WHEN.format(new Date(login.at)), 'dim'),
    cell(login.name || '(no name)', login.name ? '' : 'dim'),
    avatar,
    cell(login.room, login.room === 'global' ? 'global' : ''),
    cell(refused ? `refused: ${login.reason ?? ''}` : login.outcome, login.outcome),
    cell(refused ? '' : login.game || 'freeplay'),
    cell(refused ? '' : privacy, privacy),
    cell(device(login.agent), device(login.agent)),
  );
  tr.title = login.agent;
  return tr;
}

async function load(): Promise<void> {
  if (!lobby) {
    status.textContent = 'no lobby to ask';
    return;
  }
  more.disabled = true;
  status.textContent = 'loading...';
  try {
    const query = new URLSearchParams({ limit: '100' });
    if (oldest) query.set('before', oldest);
    const res = await fetch(`${lobby}/logins?${query}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`${res.status}`);
    const page = (await res.json()) as Page;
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
void load();
