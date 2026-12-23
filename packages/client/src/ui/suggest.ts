// What someone typing most likely means, out of any list of things with words that type them (the
// chat's commands, and the places and players a command takes). It knows nothing of what they are.
export interface Choice {
  words: readonly string[]; // its own first, then whatever else types it
}

const PER_SLIP = 4; // letters typed for each one that may be wrong

// The choices `typed` could be the start of, those by their own word first; or with none, the ones
// it's a slip or two from the start of, the nearest first.
export function suggest<T extends Choice>(typed: string, choices: readonly T[]): T[] {
  const started = (words: readonly string[]) =>
    words.some((word) => word.toLowerCase().startsWith(typed.toLowerCase()));
  const own = choices.filter(({ words }) => started(words.slice(0, 1)));
  const other = choices.filter((choice) => !own.includes(choice) && started(choice.words));
  if (own.length + other.length > 0) return [...own, ...other];
  return choices
    .map((choice) => ({ choice, slips: Math.min(...choice.words.map((word) => slipsFrom(typed, word))) }))
    .filter(({ slips }) => slips <= Math.floor(typed.length / PER_SLIP))
    .sort((a, b) => a.slips - b.slips)
    .map(({ choice }) => choice);
}

// Whether `typed` is one of the choice's words already.
export function names({ words }: Choice, typed: string): boolean {
  return words.some((word) => word.toLowerCase() === typed.toLowerCase());
}

// How many slips (a letter missed, added, wrong or swapped with the next) `typed` is from the
// nearest start of `word`, whatever their case: the edit distance, worked out a typed letter at a
// time, each row the slips to every start of the word.
function slipsFrom(typed: string, word: string): number {
  const [a, b] = [typed.toLowerCase(), word.toLowerCase()];
  let before: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      const swapped = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1];
      next[j] = Math.min(
        row[j] + 1,
        next[j - 1] + 1,
        row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
        swapped ? before[j - 2] + 1 : Infinity,
      );
    }
    [before, row] = [row, next];
  }
  return Math.min(...row);
}
