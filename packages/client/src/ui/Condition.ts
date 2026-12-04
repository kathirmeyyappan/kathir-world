// What's the matter with you, under the hearts: a counter while chilled (an ice hit,
// sim/constants.ts) with the view frosted over, or, eaten (sim/eating.ts), the way out of the egg.
// Set every frame from the predicted state; the page is touched only when what it says changes.
const EATEN = 'EATEN! MOVE TO BREAK OUT';

export class Condition {
  private readonly frost = document.getElementById('frost')!;
  private readonly label = document.getElementById('condition')!;
  private text = '';

  // Seconds of the chill left, and whether they're in a mouth or an egg.
  set(chilled: number, eaten: boolean): void {
    const cold = chilled > 0;
    const text = eaten ? EATEN : cold ? `CHILLED ${(Math.ceil(chilled * 10) / 10).toFixed(1)}s` : '';
    if (text === this.text) return;
    this.text = text;
    this.label.textContent = text;
    this.frost.classList.toggle('chilled', cold);
    this.label.classList.toggle('hidden', !text);
  }
}
