// Safari's Audio Session API (iOS 17 and on), not yet in TypeScript's DOM types.
declare global {
  interface Navigator {
    audioSession?: { type: 'auto' | 'playback' | 'transient' | 'transient-solo' | 'ambient' | 'play-and-record' };
  }
}

export function playback() {
  const session = navigator.audioSession;
  if (session && session.type !== 'play-and-record') session.type = 'playback';
}

export function record() {
  const session = navigator.audioSession;
  if (!session) return;
  const previous = session.type;
  session.type = 'play-and-record';
  return () => {
    session.type = previous;
  };
}
