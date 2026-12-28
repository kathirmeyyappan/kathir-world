// How many of something there are, in words: '1 bot', '2 bots', '0 bots'.
export function counted(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}
