// Shown on the loading screen, one at a time. Commands and {braced} game terms are drawn in the
// accent colour.
export const TIPS: readonly string[] = [
  'create your own room for gamemodes other than {freeplay} such as {racing} and {shootout}',
  'become a dragon using the /light-dragon command',
  'use the /kart command to spawn a custom vehicle in front of you',
  'you can use shortcuts for commands, e.g. /s instead of /sniper',
  'commands can be invoked via the {commands menu} and by user {chat}',
  'fighter bots in {shootout} mode are programmed to try to run you over in a vehicle if possible',
  'beware: if a {room master} leaves the room, the room will end for everyone',
  'navigate to {menu > settings} in-game to change your FPS, render fidelity, and more',
  'you can choose the music track you want to listen to in {menu > settings > stereo}',
  'all of the {yoshi} skins have {flutter jump} and {eating} abilities',
  '{peach} and {daisy} can {hover} if you hold the jump button',
  'some {mario} characters can {ground pound}, {crouch}, {long jump}, and {backflip} via the special commands',
  "the {random} option for music in special game modes isn't truly random — it's a curated subset that I've decided goes well with that mode",
  "you can click on the {horn} in the bedroom in {spongebob's house} to hear the classic alarm sound from the show",
  '{headshots} on all projectile weapons deal 2.5x damage',
  'the {ice-blower} also leaves ice over all surfaces that its cone touches, lowering their traction',
  'ice can be melted by all forms of flame in the game ({flamethrower}, {light-dragon} breath, etc.)',
];

// The tip's CSS animation runs one cycle per tip and restarts whenever the screen is shown again.
export function showTips(line: HTMLElement): void {
  let at = Math.floor(Math.random() * TIPS.length);
  const write = () => {
    line.replaceChildren(
      ...TIPS[at].split(/(\/[\w-]+|\{[^}]+\})/).map((part) => {
        const term = part.startsWith('/') ? part : part.startsWith('{') ? part.slice(1, -1) : null;
        if (term === null) return part;
        const span = document.createElement('span');
        span.className = 'term';
        span.textContent = term;
        return span;
      }),
    );
  };
  const next = () => {
    at = (at + 1) % TIPS.length;
    write();
  };
  write();
  line.addEventListener('animationiteration', next);
  line.parentElement!.addEventListener('click', () => {
    next();
    line.style.animation = 'none';
    void line.offsetWidth;
    line.style.animation = '';
  });
}
