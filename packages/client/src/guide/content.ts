// The guide's words: what each character, item, place and bot is, said plainly. No numbers live
// here: anything the game decides (speeds, damage, heights, counts) is read off the code in
// stats.ts. The tables are keyed by the registries' ids, so a new skin or item doesn't build until
// it has an entry. `facts` are shown under a thing's numbers when there are any.
import {
  ANNEX,
  BUILDING_GROUNDS,
  KARTS,
  KRUSTY_KRAB_GROUNDS,
  MAIN_DISC,
  NORTH_ISLAND,
  controlName,
  standardMods,
  type AvatarId,
  type BotFlag,
  type BotId,
  type Control,
  type Disc,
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
import type { Drawing, Photo, Picture } from './photos';
import { plan, type PlanId } from './plans';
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
      { file: 'racing-room', caption: 'Setting up races and bots in the Room menu' },
      { file: 'racing-lights', caption: 'The lights turn green for nine racers' },
      { file: 'racing-boost-pad', caption: 'Hitting a boost pad on the bend' },
      { file: 'racing-podium', caption: 'The podium and final standings' },
    ],
  },
  shootout: {
    text: [
      GAME_MODES.shootout.blurb,
      'Up to 4 teams (even number of players on each, including bots) compete against each other for the most points at the end of the match. Kills get your team 2 points and deaths lose your team 1 point.',
      "The whole map is available to you, and deaths immediately respawn you near the map center. In-game, certain commands (like turning into a dragon) aren't allowed, but you can switch weapons at will.",
    ],
    photos: [
      { file: 'shootout-roster', caption: 'Picking teams in the Room menu' },
      { file: 'shootout-krusty-krab', caption: 'A firefight outside the Krusty Krab' },
      { file: 'shootout-living-room', caption: 'A standoff in SpongeBob’s living room' },
      { file: 'shootout-victory', caption: 'Blue Team wins by three points' },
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
      [keys('wheel'), 'hold for the item wheel; move the mouse or press a number to pick'],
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
  ...standardMods((id, { blurb }) => plain(id, blurb)),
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

export interface Place extends Omit<Entry, 'title'> {
  id:
    | 'pineapple'
    | 'krusty-krab'
    | 'yaml-mines'
    | 'welcome-building'
    | 'anime-building'
    | 'building4'
    | 'tower'
    | 'terrace';
  grounds: Disc; // its area's, whose name is its title (the shared package's content/areas.ts)
  photos: Picture[];
}

const floorPlan = (id: PlanId, of: string): Drawing => ({
  draw: () => plan(id, `Floor plan: ${of}`),
  caption: `Floor plan: ${of}`,
});

export const MUSIC_TEXT = 'These are the selected soundtracks used as music in the game.';

// The world as a whole, under its map (public/assets/guide/places/, as every place's photos are:
// filmed by `npm run film -- places`, each file a shot of that scene by name).
export const WORLD_PHOTOS: Photo[] = [
  { file: 'world-home', caption: 'The YAML Mines and the roads into town, by day' },
  { file: 'world-home-night', caption: 'The same in Retro' },
  { file: 'world-home-tundra', caption: 'The same on a tundra day' },
  { file: 'world-home-desert', caption: 'The same on a desert day' },
  { file: 'world-roads', caption: 'The roads up to the YAML Mines' },
  { file: 'world-roads-night', caption: 'The same roads in Retro' },
];

export const PLACES: Place[] = [
  {
    id: 'pineapple',
    grounds: BUILDING_GROUNDS[0],
    summary: 'SpongeBob’s house in as much of its glory as I could build.',
    facts: [],
    photos: [
      { file: 'pineapple-far', caption: 'SpongeBob’s pineapple, on its dune' },
      { file: 'pineapple-aerial', caption: 'From above' },
      { file: 'pineapple-living-room', caption: 'The living room' },
      { file: 'pineapple-kitchen', caption: 'The kitchen' },
      { file: 'pineapple-bathroom', caption: 'The bathroom' },
      { file: 'pineapple-bedroom', caption: 'The bedroom' },
      floorPlan('houseFront', 'cut open, from the front'),
      floorPlan('houseGround', 'the ground floor, from above'),
      floorPlan('houseUpstairs', 'the first floor, from above'),
      floorPlan('houseLibrary', 'the library, from above'),
    ],
  },
  {
    id: 'krusty-krab',
    grounds: KRUSTY_KRAB_GROUNDS,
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
    id: 'yaml-mines',
    grounds: NORTH_ISLAND,
    summary: 'Inspired by one of the meeting rooms at the Modal New York office. Made it into an actual mine (kinda).',
    facts: [],
    photos: [
      { file: 'yaml-mines-outside', caption: 'The mouth, from the roads' },
      { file: 'yaml-mines-outside-night', caption: 'The same in Retro' },
      { file: 'yaml-mines-hall', caption: 'The lounge, in the main hall' },
      { file: 'yaml-mines-scribbles', caption: 'Scribbles on a wall of the Deep' },
      { file: 'yaml-mines-desks', caption: 'The computers' },
      { file: 'yaml-mines-deep', caption: 'The Deep' },
      floorPlan('minesFront', 'cut open, from the front'),
      floorPlan('minesUpper', 'the mouth and the main hall, from above'),
      floorPlan('minesDeep', 'the Deep, from above'),
    ],
  },
  {
    id: 'welcome-building',
    grounds: BUILDING_GROUNDS[1],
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
    grounds: BUILDING_GROUNDS[2],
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
    grounds: BUILDING_GROUNDS[3],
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
    grounds: ANNEX,
    summary:
      'Tung Tung Tung Sahur’s abode. Some floors are clones of other standalone buildings’ interiors. Some floors have a stalker bot positioned in the middle.',
    facts: [],
    photos: [
      { file: 'tower-outside', caption: 'Tung Tung Tower from the bridge' },
      { file: 'tower-outside-night', caption: 'The tower in Retro' },
      { file: 'tower-aerial', caption: 'The tower, with the sky bridge from its top to the terrace' },
      { file: 'tower-inside', caption: 'The ground floor, and its stalker' },
      { file: 'tower-stalker', caption: 'The stalker on the second floor' },
      { file: 'tower-bridge', caption: 'Along the sky bridge to the tower' },
      { file: 'tower-roof', caption: 'The roof' },
    ],
  },
  {
    id: 'terrace',
    grounds: MAIN_DISC,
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
