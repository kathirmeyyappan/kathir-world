// A leaderboard standing over the view (docs/game-modes.md): a game's results, every side with its
// points, the best first, until the lobby; or what a mode puts up while its game is played (a
// race's, between one race and the next: the client's `MODE_HUD`). Whoever won stands
// big at the top with a crown, apart from everyone else, small under them in their order, rolled
// up and down where the screen has no room for them all. Nothing on it is pressed: the world goes
// on under it.
import { placeOf, type Appearance, type Standing } from '@world/shared';
import { nameColour } from '../render/liveries';
import { named } from './emblem';
import { CROWN, pixelSvg } from './pixelIcons';

export interface Leaderboard {
  title: string;
  colour: string | null; // the title's; null: the card's own
  lines: Line[];
  footer: string; // '': none
}

// A side with its points and what's noted beside them (what the last race gave it; '': nothing):
// the place it's numbered with, sides level on points sharing one, whether it's the side of the
// player looking, and where the side is one player, how they appear, for their emblem before their name.
export interface Line {
  place: number;
  name: string;
  colour: string;
  emblem: Appearance | null;
  note: string;
  points: number;
  won: boolean;
  mine: boolean;
}

// A game's results as its standings give them (the shared package's `Rules.standings`) to the
// player `me`. To someone on a team it's whether they won, tied for the win or lost; to anyone
// else it's the winner's by name.
export function resultsOf(standings: Standing[], me: string): Leaderboard {
  const mine = standings.find((s) => s.players.includes(me))?.side ?? null;
  const lines = standings.map((s, i) => {
    const who = s.side.avatar ? { avatar: s.side.avatar, color: s.side.colour } : null;
    return {
      place: placeOf(standings, i),
      name: s.side.name,
      colour: who ? nameColour(who) : s.side.colour,
      emblem: who,
      note: '',
      points: s.points,
      won: s.won,
      mine: s.side === mine,
    };
  });
  const winners = lines.filter((line) => line.won);
  const team = mine && !mine.avatar ? mine.name : null;
  const tie = winners.length !== 1;
  const theirs = winners.some((line) => line.name === team);
  const named = tie ? "IT'S A TIE!" : `${winners[0].name} WINS!`;
  return {
    title: team === null ? named : !theirs ? 'YOU LOSE!' : tie ? 'YOU TIED!' : 'YOU WIN!',
    colour: winners.length === 1 ? winners[0].colour : null,
    lines,
    footer: '',
  };
}

const ROLL = 40; // px a second everyone behind the winners is rolled at, where they don't all fit
const MOVING = 0.7; // the share of a roll spent moving, the rest held at its ends (styles.css)

export class Results {
  private readonly root = document.getElementById('results')!;
  private readonly title = this.root.querySelector<HTMLElement>('h1')!;
  private readonly winners = this.root.querySelector<HTMLElement>('.winners')!;
  private readonly rest = this.root.querySelector<HTMLElement>('.rest')!;
  private readonly others = this.rest.querySelector<HTMLElement>('ul')!;
  private readonly count = this.root.querySelector<HTMLElement>('.count')!;
  private shown = ''; // what's drawn, to draw only on a change

  constructor() {
    const sized = new ResizeObserver(() => this.roll());
    sized.observe(this.rest);
    sized.observe(this.others);
  }

  // Rolls everyone behind the winners up and down by as much of them as the card has no room for.
  private roll(): void {
    const over = Math.max(0, this.others.offsetHeight - this.rest.clientHeight);
    this.rest.classList.toggle('rolling', over > 0);
    this.others.style.setProperty('--over', `${over}px`);
    this.others.style.setProperty('--roll', `${over / ROLL / MOVING}s`);
  }

  // Null: away. `aside`: out of the way of what goes on under it.
  set(board: Leaderboard | null, aside = false): void {
    this.root.classList.toggle('aside', aside);
    const now = board === null ? '' : JSON.stringify(board);
    if (now === this.shown) return;
    this.shown = now;
    this.root.classList.toggle('hidden', board === null);
    if (board === null) return;
    this.title.textContent = board.title;
    this.title.style.color = board.colour ?? '';
    const row = (line: Line) => {
      const li = document.createElement('li');
      li.classList.toggle('mine', line.mine);
      li.style.setProperty('--side', line.colour);
      const span = (className: string, textContent: string) =>
        Object.assign(document.createElement('span'), { className, textContent });
      const name = span('name', '');
      if (line.won) name.append(pixelSvg(CROWN, 'crown'));
      name.append(...named(line.name, line.emblem));
      if (line.mine) name.append(span('you', '(YOU)'));
      li.append(span('place', String(line.place)), name, span('note', line.note), span('points', String(line.points)));
      return li;
    };
    const behind = board.lines.filter((line) => !line.won);
    this.winners.replaceChildren(...board.lines.filter((line) => line.won).map(row));
    this.others.replaceChildren(...behind.map(row));
    this.rest.classList.toggle('hidden', behind.length === 0);
    this.count.textContent = board.footer;
  }
}
