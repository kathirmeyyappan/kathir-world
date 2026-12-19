export const DEFAULT_LEVEL = 50; // of 100, the level each sound was made for

// A channel's slider (0 to 100) and its speaker.
export interface Level {
  of: number;
  muted: boolean;
}

// The default level is each sound as it was made; 100 is twice that.
export function gainOf(level: Level): number {
  return level.muted ? 0 : level.of / DEFAULT_LEVEL;
}
