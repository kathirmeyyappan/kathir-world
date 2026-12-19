// A leaderboard standing over the view (docs/game-modes.md): a game's results, every side with its
// points, the best first, until the lobby; or what a mode puts up while its game is played (a
// race's, between one race and the next: the client's `MODE_HUD`). Whoever won stands
// big at the top with a crown, apart from everyone else, small under them in their order. Nothing
// on it is pressed: the world goes on under it.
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
// player `me`, with `seconds` to go before the lobby (null: not counted yet). To someone on a team
// it's whether they won, tied for the win or lost; to anyone else it's the winner's by name.
export function resultsOf(standings: Standing[], me: string, seconds: number | null): Leaderboard {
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
    footer: seconds === null ? '' : `back to the lobby in ${seconds}`,
  };
}

export class Results {
  private readonly root = document.getElementById('results')!;
  private readonly title = this.root.querySelector<HTMLElement>('h1')!;
  private readonly list = this.root.querySelector<HTMLElement>('ul')!;
  private readonly count = this.root.querySelector<HTMLElement>('.count')!;
  private shown = ''; // what's drawn, to draw only on a change

  // Null: away. `faint`: seen through, for what goes on under it.
  set(board: Leaderboard | null, faint = false): void {
    this.root.classList.toggle('faint', faint);
    const now = board === null ? '' : JSON.stringify(board);
    if (now === this.shown) return;
    this.shown = now;
    this.root.classList.toggle('hidden', board === null);
    if (board === null) return;
    this.title.textContent = board.title;
    this.title.style.color = board.colour ?? '';
    this.list.replaceChildren(
      ...board.lines.map((line) => {
        const li = document.createElement('li');
        li.classList.toggle('won', line.won);
        li.classList.toggle('mine', line.mine);
        li.style.setProperty('--side', line.colour);
        const span = (className: string, textContent: string) =>
          Object.assign(document.createElement('span'), { className, textContent });
        const name = span('name', '');
        if (line.won) name.append(pixelSvg(CROWN, 'crown'));
        name.append(...named(line.name, line.emblem));
        if (line.mine) name.append(span('you', '(YOU)'));
        li.append(
          span('place', String(line.place)),
          name,
          span('note', line.note),
          span('points', String(line.points)),
        );
        return li;
      }),
    );
    this.count.textContent = board.footer;
  }
}
