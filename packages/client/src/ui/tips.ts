// Shown on the loading screen, one at a time. Commands and {braced} game terms are drawn in the
// accent colour.
export const TIPS: readonly string[] = [
  'create your own room for gamemodes other than {freeplay} such as {racing} and {shootout}',
  'become a dragon using the /light-dragon command',
  'use the /kart command to spawn a custom vehicle in front of you',
  'you can use shortcuts for commands, e.g. /s instead of /sniper',
  'you can use /teleport [player name] to teleport to your friends',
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
  'you can use /teleport [location name] to teleport to specific locations on the map',
  'you can double click (or tap) on a location name in the {menu} map to teleport there',
  '{headshots} with certain weapons can deal anywhere from 2x to 3x normal damage',
  'the {ice-blower} also leaves ice over all surfaces that its cone touches, lowering their traction',
  'ice can be melted by all forms of flame in the game ({flamethrower}, {light-dragon} breath, etc.)',
  'turn your microphone on/off in {menu > settings > sound} to communicate with others in the room',
  'as {room master}, you can change how {voice chat} works (proximity based, team based, etc.)',
];

const TIP_MS = 6000;
const SHIFT_KEY = 'world.tipShift';

// Tips are timed by the clock, so the pages a join goes through (launcher, lobby, room host) carry on
// one tip where the last left it. A click shifts the clock to the next tip's start, kept for the
// tab's later pages on this origin.
export function showTips(line: HTMLElement): void {
  let shift = Number(sessionStorage.getItem(SHIFT_KEY)) || 0;
  const write = (at: number) => {
    line.replaceChildren(
      ...TIPS[at].split(/((?<!\w)\/[\w-]+|\{[^}]+\})/).map((part) => {
        const term = part.startsWith('/') ? part : part.startsWith('{') ? part.slice(1, -1) : null;
        if (term === null) return part;
        const span = document.createElement('span');
        span.className = 'term';
        span.textContent = term;
        return span;
      }),
    );
  };
  const sync = () => {
    const now = Date.now() + shift;
    write(Math.floor(now / TIP_MS) % TIPS.length);
    line.style.animation = 'none';
    void line.offsetWidth;
    line.style.animation = '';
    line.style.animationDuration = `${TIP_MS}ms`;
    line.style.animationDelay = `${-(now % TIP_MS)}ms`;
  };
  sync();
  line.addEventListener('animationiteration', sync);
  line.parentElement!.addEventListener('click', () => {
    shift += TIP_MS - ((Date.now() + shift) % TIP_MS);
    sessionStorage.setItem(SHIFT_KEY, String(shift));
    sync();
  });
  const screen = line.closest('#loading')!;
  new MutationObserver(() => {
    if (!screen.classList.contains('hidden')) sync();
  }).observe(screen, { attributes: true, attributeFilter: ['class'] });
}
