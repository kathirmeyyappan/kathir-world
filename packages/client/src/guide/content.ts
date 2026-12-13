// The guide's words: what each character, item, place and bot is, said plainly. No numbers live
// here: anything the game decides (speeds, damage, heights, counts) is read off the code in
// stats.ts. The tables are keyed by the registries' ids, so a new skin or item doesn't build until
// it has an entry. `facts` are shown under a thing's numbers when there are any.
import {
  KARTS,
  controlName,
  type AvatarId,
  type BotFlag,
  type BotId,
  type Control,
  type GearId,
  type ItemId,
  type KartId,
  type PickupKind,
  type GameModeId,
  GAME_MODES,
  RACE,
  TRACK_LENGTH,
} from '@world/shared';
import { DRIVING, GET_OUT } from '../ui/legend';
import type { AbilityId } from './stats';

export interface Entry {
  title: string;
  summary: string;
  facts: string[];
}

export const INTRO = ['this is the kathir world official (can I call it that?) guide.'];

// What each game mode is, a paragraph to a string, starting from the home screen's line for it
// (GAME_MODES' blurb), with photos of a game of it (public/assets/guide/modes/).
export const MODE_ORDER: GameModeId[] = ['racing', 'shootout', 'freeplay'];
export const MODES: Record<GameModeId, { text: string[]; photos: Photo[] }> = {
  racing: {
    text: [
      `${GAME_MODES.racing.blurb} Per race, all players travel ${TRACK_LENGTH.min / 1000}-${TRACK_LENGTH.max / 1000} km in the standard kart, vying to finish as quickly as possible.`,
      `The room master opens the room and controls game settings like number of races, bots (and respective levels), etc. Your vehicle has standard durability so if it blows up mid-race, you're eliminated. Racers have ${RACE.close}s to finish each round after the first place finisher.`,
      'The racer with the most points at the end of the game wins!',
    ],
    photos: [
      { file: 'racing-grid-luigi', caption: 'Luigi on the grid behind the pack' },
      { file: 'racing-grid-sandy', caption: 'Sandy at the start, Mr. Krabs and Peach alongside' },
      { file: 'racing-bank', caption: 'Peach climbing a banked road' },
      { file: 'racing-boost', caption: 'Boosting round a bend' },
      { file: 'racing-lakitu', caption: 'Lakitu fishing a kart back onto the track' },
      { file: 'racing-results', caption: 'The results at the end of a game' },
    ],
  },
  shootout: {
    text: [
      GAME_MODES.shootout.blurb,
      'Up to 4 teams (even number of players on each, including bots) compete against each other for the most points at the end of the match. Kills get your team 2 points and deaths lose your team 1 point.',
      "The whole map is available to you, and deaths immediately respawn you near the map center. In-game, certain commands (like turning into a dragon) aren't allowed, but you can switch weapons at will.",
    ],
    photos: [
      { file: 'shootout-start', caption: 'Squidward told the rules as the match begins' },
      { file: 'shootout-teams', caption: 'Picking teams in the menu' },
      { file: 'shootout-pineapple', caption: 'Waluigi coming through SpongeBob’s living room' },
      { file: 'shootout-score', caption: 'Holding the house with the score in the corner' },
      { file: 'shootout-results', caption: 'The results when the clock runs out' },
    ],
  },
  freeplay: {
    text: [
      GAME_MODES.freeplay.blurb,
      "There are no restrictions on /commands you're allowed to run, and you can respawn infinitely. Call sniper bots into the room, fly around as a dragon, or drive around the map as you wish!",
    ],
    photos: [],
  },
};

// The keys, on foot, as a dragon and in a kart.
const keys = (...controls: Control[]): string =>
  [...new Set(controls.map((control) => controlName(control, 'keyboard') ?? control))].join(' / ');
const SHARED: [string, string][] = [
  [keys('perspective'), 'first or third person'],
  [keys('bare'), 'HUD off or on'],
  [keys('commands'), 'every command as a button'],
  [keys('chat'), 'chat, or a /command'],
  [keys('menu', 'mouse'), 'menu'],
  [keys('map'), 'map: near or the whole world'],
];
export const CONTROL_SHEETS: { title: string; keys: [string, string][] }[] = [
  {
    title: 'Standard',
    keys: [
      [keys('move'), 'move'],
      [keys('run'), 'hold to run'],
      [keys('jump'), 'jump'],
      [keys('pound'), 'special move (character dependent)'],
      ['Mouse', 'look; click to shoot, open a door or read a cube'],
      ...SHARED,
    ],
  },
  {
    title: 'Dragon',
    keys: [
      [keys('forward'), 'fly forward'],
      ['Mouse', 'steer; hold click to breathe'],
      [keys('roar-1', 'roar-2', 'roar-3'), 'roar'],
      ...SHARED,
    ],
  },
  {
    title: 'Kart',
    keys: [
      ...[...DRIVING, GET_OUT].map(([controls, does]): [string, string] => [keys(...controls), does]),
      ['Mouse', 'look around'],
      ...SHARED,
    ],
  },
];

const plain = (title: string, summary: string): Entry => ({ title, summary, facts: [] });

// A character's special abilities (stats.ts `abilityStats`): what each is called.
export const ABILITIES: Record<AbilityId, string> = {
  leap: 'Long jump',
  pound: 'Ground pound',
  crouch: 'Crouch',
  backflip: 'Backflip',
  float: 'Float',
  chain: 'Triple jump',
  strike: 'Bat',
  tongue: 'Tongue',
  saddle: 'Ridden',
};

export const CHARACTERS: Record<AvatarId, Entry> = {
  standard: plain('Standard', 'The default skin.'),
  mario: plain('Mario', 'Italian plumber.'),
  luigi: plain('Luigi', 'The green goat.'),
  wario: plain('Wario', 'Evil Mario.'),
  waluigi: plain('Waluigi', 'Most underrated Mario character.'),
  peach: plain('Peach', 'Princess Peach.'),
  daisy: plain('Daisy', 'Princess Daisy.'),
  yoshi: plain(
    'Yoshi',
    'Mario’s dinosaur. Whoever his tongue touches he swallows and lays in an egg, and whoever lands on his back rides him.',
  ),
  spongebob: plain('SpongeBob SquarePants', 'The one and only SpongeBob SquarePants.'),
  patrick: plain('Patrick Star', 'SpongeBob’s best friend. Is mayonnaise an instrument?'),
  krabs: plain('Eugene Krabs', 'Standing at the concession. Plotting our oppression.'),
  squidward: plain('Squidward Tentacles', 'SpongeBob’s grumpy ahh neighbor.'),
  gary: plain('Gary', 'SpongeBob’s pet snail.'),
  plankton: plain('Plankton', 'Mr. Krabs’ arch nemesis and the smallest character.'),
  sandy: plain('Sandy Cheeks', 'A squirrel from Texas who lives under the sea.'),
  puff: plain('Mrs. Puff', 'Driving instructor for Bikini Bottom.'),
  larry: plain('Larry the Lobster', 'Goo Lagoon’s buff lifeguard.'),
  sahur: plain('Tung Tung Tung Sahur', 'Tung Tung Tung Sahur.'),
  mike: plain('Mike Wazowski', 'Mike Wazowski from Monsters, Inc.'),
  sulley: plain('Sulley', 'Sulley from Monsters, Inc.'),
  elizabeth: plain('Elizabeth', 'Elizabeth from Gintama.'),
  'light-dragon': plain('Light Dragon', 'The Light Dragon from Tears of the Kingdom.'),
  colgera: plain(
    'Colgera',
    'The Wind Temple boss from Tears of the Kingdom. Its weak points are the 3 circular crystals on its underbelly.',
  ),
};

export const ITEM_TEXT: Record<ItemId, Entry> = {
  gun: plain('Handgun', 'A handgun.'),
  sniper: plain('Sniper rifle', 'A sniper rifle.'),
  flamethrower: plain('Flamethrower', 'A flamethrower.'),
  'ice-blower': plain('Ice blower', 'An ice blower.'),
  firebreath: plain('Fire breath', ''),
  frostbreath: plain('Frost breath', ''),
};

export const GEAR_TEXT: Record<GearId, Entry> = {
  jetpack: plain('Jetpack', 'A jetpack.'),
};

export const KART_TEXT: Record<KartId, Entry> = {
  standard: plain(
    KARTS.standard.name,
    'The Standard Kart from Mario Kart 8, painted for whoever drops it. Walk or jump into an empty one to get in.',
  ),
};

export const PICKUP_TEXT: Record<PickupKind, Entry> = {
  heart: plain('Heart', 'A heart.'),
  'big-heart': plain('Big heart', 'Worth 10 hearts. Typically drops when a player dies.'),
};

export const SPEEDY: Entry = plain('Speed boost', 'A speed boost.');

export const RESUME_CUBE: Entry = plain(
  'Resume cube',
  'Clickable pieces of my resume. Fun fact: these used to be the only things in kathir world back in the day.',
);

export interface Photo {
  file: string;
  caption: string;
  video?: boolean; // a clip, `<file>.mp4` (scripts/gallery.py), with its `.jpg` the still it opens on
}

// The gallery tab's photos (public/assets/guide/gallery/, on the `gallery` release), which the README shows too.
export const GALLERY: Photo[] = [
  { file: 'sky-bridge-mario', caption: 'Mario and Luigi’s duel on the sky bridge' },
  { file: 'race-oncoming', caption: 'The pack coming down the straight' },
  { file: 'living-room-wario', caption: 'Wario in SpongeBob’s living room' },
  { file: 'race-clip', caption: 'The whole cast racing into the chicanes', video: true },
  { file: 'krusty-krab-order', caption: 'Lunch rush at the Krusty Krab' },
  { file: 'sky-bridge-side', caption: 'Fire meets ice over the sky bridge' },
  { file: 'sky-bridge-luigi', caption: 'Luigi’s side of the duel' },
  { file: 'race-above', caption: 'The pack from above' },
  { file: 'sahur-spree', caption: 'Tung Tung Tung Sahur’s spree', video: true },
  { file: 'war-mario-crew', caption: 'War: the Mario crew gathers at the tower', video: true },
  { file: 'war-spongebob-crew', caption: 'War: SpongeBob’s crew gathers at the pineapple', video: true },
  { file: 'war-charge', caption: 'War: the charge', video: true },
  { file: 'war-puff-flame', caption: 'War: Mrs. Puff, and Mario’s flamethrower', video: true },
  { file: 'war-jets-pound', caption: 'War: a jetpack duel and Wario’s ground pound', video: true },
  { file: 'war-end', caption: 'War: the standoff and Tung’s shot', video: true },
  { file: 'tour-night-air', caption: 'The buildings by night' },
  { file: 'tour-desert-pineapple-dusk', caption: 'SpongeBob’s house at dusk on a desert day' },
  { file: 'tour-tundra-air', caption: 'The buildings on a tundra day' },
  { file: 'tour-night-tower-orbit', caption: 'Round Tung Tung Tower by night', video: true },
  { file: 'tour-desert-dusk', caption: 'Dusk on a desert day, into night', video: true },
  { file: 'tour-tundra-dawn', caption: 'Dawn on a tundra day', video: true },
  { file: 'sky-bridge-night', caption: 'The duel on the sky bridge by night' },
  { file: 'sky-bridge-tundra', caption: 'The duel over a tundra day' },
  { file: 'sky-bridge-desert', caption: 'The duel over a desert day' },
  { file: 'race-clip-night', caption: 'The race by night', video: true },
  { file: 'race-clip-tundra', caption: 'The race on a tundra day', video: true },
  { file: 'race-clip-desert', caption: 'The race on a desert day', video: true },
  { file: 'race-night', caption: 'The pack by night' },
  { file: 'race-tundra', caption: 'The pack on a tundra day' },
  { file: 'race-desert', caption: 'In the pack on a desert day' },
  { file: 'gang-night', caption: 'The whole cast in karts by night' },
  { file: 'gang-tundra', caption: 'The whole cast in karts on a tundra day' },
  { file: 'gang-desert', caption: 'The whole cast in karts on a desert day' },
  { file: 'sahur-spree-tundra', caption: 'Tung Tung Tung Sahur’s spree on a tundra day', video: true },
  { file: 'sahur-spree-desert', caption: 'Tung Tung Tung Sahur’s spree on a desert day', video: true },
  { file: 'krusty-krab-tundra', caption: 'The Krusty Krab’s lunch rush on a tundra day' },
  { file: 'tour-night-pineapple', caption: 'SpongeBob’s house by night' },
  { file: 'tour-night-tower', caption: 'Tung Tung Tower by night' },
  { file: 'tour-night-grid', caption: 'The Krusty Krab between two keeps by night' },
  { file: 'tour-night-road', caption: 'A road under the decks by night' },
  { file: 'tour-night-west', caption: 'The west island by night' },
  { file: 'tour-night-road-glide', caption: 'Down a road by night', video: true },
  { file: 'tour-tundra-krab', caption: 'The Krusty Krab on a tundra day' },
  { file: 'tour-tundra-keep', caption: 'A keep on a tundra day' },
  { file: 'tour-tundra-island', caption: 'Ice on the roads of a tundra day' },
  { file: 'tour-tundra-dusk', caption: 'Dusk on a tundra day' },
  { file: 'tour-tundra-krab-orbit', caption: 'Round the Krusty Krab on a tundra day', video: true },
  { file: 'tour-tundra-island-glide', caption: 'Over an island on a tundra day', video: true },
  { file: 'tour-desert-krab', caption: 'The Krusty Krab on a desert day' },
  { file: 'tour-desert-air', caption: 'The buildings on a desert day' },
  { file: 'tour-desert-pans', caption: 'Cracked pans on a desert day' },
  { file: 'tour-desert-pineapple-orbit', caption: 'Round SpongeBob’s house on a desert day', video: true },
  { file: 'tour-desert-road-glide', caption: 'Down a road on a desert day', video: true },
  { file: 'tour-grassland-dawn', caption: 'Dawn at Tung Tung Tower', video: true },
  { file: 'tour-grassland-sunrise', caption: 'Sunrise over the buildings' },
  { file: 'tour-grassland-golden', caption: 'Tung Tung Tower in the morning' },
];

export interface Place extends Entry {
  id: 'pineapple' | 'krusty-krab' | 'welcome-building' | 'anime-building' | 'building4' | 'tower' | 'terrace';
  building?: number; // a building's place, by its number less one: its title is the game's name for it (BUILDING_NAMES)
  photos: Photo[];
}

export const MUSIC_TEXT = 'These are the selected soundtracks used as music in the game.';

// The world as a whole, under its map (public/assets/guide/places/, as every place's photos are:
// filmed by `npm run film -- places`, each file a shot of that scene by name).
export const WORLD_PHOTOS: Photo[] = [
  { file: 'world-home', caption: 'The buildings and the roads round them, by day' },
  { file: 'world-home-night', caption: 'The same by night' },
  { file: 'world-home-tundra', caption: 'The same on a tundra day' },
  { file: 'world-home-desert', caption: 'The same on a desert day' },
  { file: 'world-roads', caption: 'The roads west of the crossroads' },
  { file: 'world-roads-night', caption: 'The same roads by night' },
  { file: 'world-roads-tundra', caption: 'The same roads on a tundra day' },
  { file: 'world-roads-desert', caption: 'The same roads on a desert day' },
];

export const PLACES: Place[] = [
  {
    id: 'pineapple',
    title: 'SpongeBob’s house',
    summary: 'SpongeBob’s house in as much of its glory as I could build.',
    facts: [],
    photos: [
      { file: 'pineapple-far', caption: 'SpongeBob’s pineapple, on its dune' },
      { file: 'pineapple-aerial', caption: 'From above' },
      { file: 'pineapple-living-room', caption: 'The living room' },
      { file: 'pineapple-kitchen', caption: 'The kitchen' },
      { file: 'pineapple-bathroom', caption: 'The bathroom' },
      { file: 'pineapple-bedroom', caption: 'The bedroom' },
      { file: 'pineapple-plan-ground-floor', caption: 'Floor plan: the ground floor' },
      { file: 'pineapple-plan-first-floor', caption: 'Floor plan: the first floor, round the bedroom' },
      { file: 'pineapple-plan-library', caption: 'Floor plan: the library' },
    ],
  },
  {
    id: 'krusty-krab',
    title: 'The Krusty Krab',
    summary: 'The Krusty Krab, with its dining room and the cashier’s boat inside.',
    facts: [],
    photos: [
      { file: 'krusty-krab-outside', caption: 'The Krusty Krab, from outside' },
      { file: 'krusty-krab-end', caption: 'The rope net under one of its arches' },
      { file: 'krusty-krab-inside', caption: 'The dining room' },
      { file: 'krusty-krab-boat', caption: 'The cashier’s boat, under the menu and the order window' },
    ],
  },
  {
    id: 'welcome-building',
    building: 1,
    title: '',
    summary: 'A room with some info about me and a live Spotify widget.',
    facts: [],
    photos: [
      { file: 'welcome-building-outside', caption: 'Outside' },
      { file: 'welcome-building-climb', caption: 'Its staircase from the roof up to the terrace' },
      { file: 'welcome-building-inside', caption: 'Inside' },
      { file: 'welcome-building-spotify', caption: 'The Spotify widget' },
    ],
  },
  {
    id: 'anime-building',
    building: 2,
    title: '',
    summary: 'A room with some peak anime as well as a live tracker of my recently watched / read media.',
    facts: [],
    photos: [
      { file: 'anime-building-outside', caption: 'Outside' },
      { file: 'anime-building-climb', caption: 'Its staircase from the roof up to the terrace' },
      { file: 'anime-building-inside', caption: 'Inside' },
      { file: 'anime-building-anime', caption: 'The anime list' },
    ],
  },
  {
    id: 'building4',
    building: 3,
    title: '',
    summary: 'Empty for now.',
    facts: [],
    photos: [
      { file: 'building-4-outside', caption: 'Outside' },
      { file: 'building-4-climb', caption: 'Its staircase from the roof up to the terrace' },
      { file: 'building-4-inside', caption: 'Inside, under the open roof' },
    ],
  },
  {
    id: 'tower',
    title: 'Tung Tung Tower',
    summary:
      'Tung Tung Tung Sahur’s abode. Some floors are clones of other standalone buildings’ interiors. Some floors have a stalker bot positioned in the middle.',
    facts: [],
    photos: [
      { file: 'tower-outside', caption: 'Tung Tung Tower from the bridge' },
      { file: 'tower-outside-night', caption: 'The tower by night' },
      { file: 'tower-aerial', caption: 'The tower, with the sky bridge from its top to the terrace' },
      { file: 'tower-inside', caption: 'The ground floor, and its stalker' },
      { file: 'tower-stalker', caption: 'The stalker on the second floor' },
      { file: 'tower-bridge', caption: 'Along the sky bridge to the tower' },
      { file: 'tower-roof', caption: 'The roof' },
    ],
  },
  {
    id: 'terrace',
    title: 'Terrace',
    summary:
      'A brick terrace above the middle of the world, reached by staircases from the roofs of the Welcome Building, the Anime Building and Building 4, and by the bridge from the tower.',
    facts: [],
    photos: [
      { file: 'terrace-overview', caption: 'The terrace, with its staircases and the sky bridge' },
      { file: 'terrace-below', caption: 'From the floor under it' },
      { file: 'terrace-deck', caption: 'On the deck' },
    ],
  },
];

export const BOT_NOTE = 'Bots run using Modal functions, and will not respawn after they die.';

// What each flag of a bot command does; its numbers (the default stay, the longest) are stats.ts's.
export const BOT_FLAG_TEXT: Record<BotFlag, string> = {
  time: 'how long it stays, in seconds',
  name: 'what it plays as',
  skin: 'how it looks: any skin’s command, like elizabeth, tung or red-yoshi',
  level: 'how good it is',
  target: 'who it goes after: the words up to the next flag, each any part of a name',
  respawn: 'brings it back each time it dies, until its time is up',
};

// What each bot's diagram shows, for a screen reader (botDiagrams.ts).
export const BOT_DIAGRAM_TEXT: Partial<Record<BotId, string>> = {
  fighter:
    'A fighter seen from above: from far off it goes to find a person, then keeps the range its weapon likes and circles them as it fires; it doesn’t shoot at one behind a wall, and breaks off for a heart when it’s hurt.',
  sniper:
    'The sniper seen from above: it shoots a person close by, keeps one further off in its sights, can’t see one behind a wall, and ducks behind cover to reload.',
  circle:
    'A circle bot seen from above: it strafes round the nearest player facing them, and when a wall or a drop is in the way tightens its ring to get round it, easing back out once there’s room.',
  stalker:
    'A stalker bot seen from above: it stands still and turns to face the nearest person as they walk past, ignoring bots and anyone further off.',
};

export const BOT_EXAMPLES: Record<BotId, [string, string]> = {
  fighter: [
    '/fighter-bot -t 120 -s mario --target kat',
    'spawns a fighter bot as Mario for 120s, going after players with “kat” in their username.',
  ],
  sniper: [
    '/sniper-bot -t 500 -n snipah -s elizabeth --target circ',
    'spawns a sniper bot named snipah for 500s with the Elizabeth avatar, targeting players with “circ” in their username.',
  ],
  circle: [
    '/circle-bot --skin tung',
    'spawns a circle bot named circle-bot with the Tung Tung Tung Sahur skin, for the default time.',
  ],
  stalker: ['/stalker-bot -t 60 -n watcher', 'spawns a stalker bot named watcher for 60s, as Tung Tung Tung Sahur.'],
  dumb: ['/dumb-bot -s patrick --respawn', 'spawns a dumb bot as Patrick that comes back each time it dies.'],
};
