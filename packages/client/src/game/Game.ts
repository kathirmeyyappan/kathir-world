// Ties everything together for one session in one room: renders the world, predicts the local
// player, interpolates everyone else, and forwards input to the room host through a Connection.
import { Ray, UniversalCamera, Vector3 } from '@babylonjs/core';
import {
  CUBES,
  GEAR,
  ITEMS,
  parseCommand,
  isNightScenery,
  SKY_OBJECTS,
  TICK_DT,
  INPUT_WAIT_TICKS,
  WALL_FRAMES,
  INTERIOR_BUILDINGS,
  stranded,
  atFullHealth,
  touchesPickup,
  shutAt,
  WORLD_GROUND,
  DOOR_REACH,
  lookVector,
  movesHelp,
  EAVED,
  PROPS,
  Props,
  WORLD_STRUCTURES,
  TOYS,
  middleOf,
  ROAD_PADS,
  ROAD_RAISED,
  ROADS,
  actionHelp,
  canPart,
  paired,
  say,
  classOf,
  lifeOf,
  createRng,
  clockAt,
  heldAt,
  dayAt,
  hashSeed,
  asBody,
  stands,
  poundOf,
  poundPower,
  strikeOf,
  tongueOf,
  captive,
  crouchOf,
  floatOf,
  itemStats,
  lookDirection,
  resolveFire,
  rulesOf,
  courseOf,
  FREEPLAY,
  type AvatarId,
  type Eaten,
  type FrostCell,
  type PropKind,
  type GameState,
  type DayId,
  type Scenery,
  type ItemAction,
  type ItemId,
  type ItemState,
  type Kart,
  type Mounted,
  type KillItem,
  type LifeSpec,
  type ClassSpec,
  type Control,
  type PlayerClass,
  type PlayerState,
  type ServerMessage,
  type ToyId,
  type Track,
  type Vec3,
  type Podium,
  EYE_HEIGHT,
  bodyOf,
  AVATARS,
  PODIUMS,
  podiumCamera,
  KARTS,
  KART_ACTIONS,
  SEATED,
  eyeOf,
  seatedAt,
  statureOf,
  walkSpeedOf,
  SCOPED_SIGHT,
  SIGHT,
  hourAt,
  growthAt,
  iceAt,
  minesDepth,
  iceShift,
  underWay,
  type Audibility,
} from '@world/shared';
import { Footsteps } from '../audio/Footsteps';
import { Conductor } from './Conductor';
import { appearanceOf } from '../modes/bots';
import { Driving } from './Driving';
import { TOY_PLAYS, TOY_SHOWN } from './toys';
import { Rescuers } from '../render/lakitu/Rescuers';
import { Starter } from '../render/lakitu/Starter';
import {
  ITEM_SOUNDS,
  KART_SOUNDS,
  START_SOUNDS,
  SPARK_RATE,
  heard,
  kartLoops,
  levelAt,
  loopsOf,
  Sfx,
  voiceOf,
  type SoundId,
} from '../audio/Sfx';
import {
  BOOST_CRY,
  mountSound,
  PROP_SOUNDS,
  swingOf,
  take,
  tongueSounds,
  TONGUE_SOUNDS,
  twirlOf,
  VOICES,
} from '../audio/voices';
import { device, isKey, nameControls, nameOf } from '../input/controls';
import { InputManager } from '../input/InputManager';
import { NAV, PadCursor } from '../ui/padCursor';
import { MobileActions, type MobileActionState } from '../input/MobileActions';
import { MobileControls } from '../input/MobileControls';
import { IS_TOUCH, onTap } from '../input/touch';
import { MODE_BRIEFING, MODE_HUD, NOTHING, type Showing } from '../modes';
import type { Connection } from '../net/Connection';
import { Interpolation, type RemotePlayer } from '../net/Interpolation';
import type { Direction, Shot } from '../film/shot';
import { Prediction } from '../net/Prediction';
import { createAvatar, wantLook, type Avatar } from '../render/avatars';
import type { Saddle } from '../render/avatars/Saddle';
import type { Seat } from '../render/vehicles/Seat';
import { wantKart } from '../render/vehicles/KartMesh';
import type { Caption, Captions } from '../render/captions';
import { CubeMesh } from '../render/CubeMesh';
import { Engine } from '../render/Engine';
import { Environment } from '../render/Environment';
import { Daytime } from '../render/scenery/Daytime';
import { DAYS, Lighting, moonRoad } from '../render/scenery/days';
import { Barrier } from '../render/Barrier';
import { FinishLine } from '../render/FinishLine';
import { strayLines } from '../render/strayLines';
import { Interiors } from '../render/Interiors';
import { FrostLayer } from '../render/Frost';
import { Loader } from '../render/Loader';
import { Models } from '../render/models/Models';
import { buildBoostPads } from '../render/BoostPads';
import { MINES_AIR } from '../render/mines/look';
import { Mines } from '../render/mines/Mines';
import { buildSkyline } from '../render/Skyline';
import { PodiumsView } from '../render/Podiums';
import { buildStructures } from '../render/Structures';
import { Pickups } from '../render/Pickups';
import { blast } from '../render/Blast';
import { poof } from '../render/Poof';
import { PropsView } from '../render/Props';
import { poundRing } from '../render/PoundRing';
import { footprintOf } from '../render/Prints';
import { WallFrames } from '../render/WallFrames';
import { Viewmodel } from '../render/Weapons';
import { placeSkyObjects, type SkyObject } from '../render/SkyObject';
import { AreaTitle } from '../ui/AreaTitle';
import { Bubble } from '../ui/Bubble';
import { CommandHint } from '../ui/CommandHint';
import { CommandsMenu } from '../ui/CommandsMenu';
import { ItemWheel } from '../ui/ItemWheel';
import { refusedBy, teleportRow, type Row as CommandRow } from '../ui/commands';
import { Alert } from '../ui/Alert';
import { Iris } from '../ui/Iris';
import { RoomClock, type ClockTime } from '../ui/RoomClock';
import { NowPlaying } from '../ui/NowPlaying';
import { Condition } from '../ui/Condition';
import { KartGauge } from '../ui/KartGauge';
import { EdgeFlash } from '../ui/EdgeFlash';
import { Death } from '../ui/Death';
import { secondsUntil } from '../ui/clock';
import { GameBanner, saying, type BannerLine, type Said } from '../ui/GameBanner';
import { Results, resultsOf } from '../ui/Results';
import { Scores } from '../ui/Scores';
import { TrackPreview } from '../ui/TrackPreview';
import { colourOf, shownTo } from '../ui/sight';
import { StartGate } from '../ui/StartGate';
import { Fuel } from '../ui/Fuel';
import { GearHud } from '../ui/GearHud';
import { Hearts } from '../ui/Hearts';
import { HitNotice } from '../ui/HitNotice';
import { Hud, type Wrenches } from '../ui/Hud';
import { legendOf } from '../ui/legend';
import { Minimap } from '../ui/Minimap';
import { Overlay } from '../ui/Overlay';
import { NameTags } from '../ui/NameTags';
import { DamageNumbers } from '../ui/DamageNumbers';
import { Pins } from '../ui/Pins';
import { Menu, toggleFullscreen } from '../ui/menu/Menu';
import { toggleBareView } from '../ui/bareView';
import { rideGround } from './ride';
import {
  KART_VIEW,
  MOUNT_VIEW,
  riderBoom,
  VIEWS,
  View,
  boomOf,
  kartBoom,
  kartFov,
  screenBoom,
  screenFov,
  type Boom,
} from './View';

// Who a room's voice chat reaches, as its master sets it.
const REACHES: Record<Audibility, string> = {
  proximity: 'nearby players only',
  static: 'the whole room',
  team: 'your team only',
};
const FINAL_COUNT = 10; // seconds of a game's clock counted down in the middle of the view
const CORRECTION_HALF_LIFE = 0.06;
// Seconds for the camera to catch up when it goes from riding the ground (ride.ts) to following the
// body through the air, or back.
const STEP_EASE_HALF_LIFE = 0.05;
// The nearest the camera draws, in metres: NEAR, or for eyes so low that its corners would reach
// past the floor under them, NEAR_SHARE of their height (Plankton's).
const NEAR = 0.1;
const NEAR_SHARE = 0.2;
const SNAP_DISTANCE = 3;
// Metres a reconcile can move someone else's kart and still be eased there: its driver's keys can
// take it that far from where it was predicted in a round trip. Further, it was put somewhere (by
// Lakitu), and is drawn there at once.
const KART_SNAP_DISTANCE = 10;
const PING_INTERVAL_MS = 2000;
const START_INTRO_LATE_MS = 6000; // how long the intro of the look a player comes in as may take to arrive and still be said
const JOIN_INTRO_MS = 1000; // how long after someone else joins they may first be drawn and still be heard saying their intro
const HOVER_RANGE = 400; // metres a look reaches for something to point at
const EYE_EASE = 0.25; // seconds the camera takes to settle at a new avatar's eye height and view
const CEILING_GAP = 0.15; // metres the camera keeps under a lintel or ceiling the body passes beneath
// A smaller body sees wider and a bigger one narrower, by its stature to this power: Mike's view
// is 5° wider than the standard body's and Tung Tung Tung's 5° narrower, enough to feel and no more.
const FOV_SHRINK = 0.15;
// Head bob: the eyes dip with each footfall, by this many metres at the standard body's full walk,
// in proportion to its stature, and in step with the footstep sounds. Small, so the view never
// swims and the crosshair stays where it was.
const BOB = 0.02;
// The furthest the third-person shoulder sits out to the side, as a share of the boom's length
// behind the eyes: any further and a tiny body, its camera close behind it, is off the screen.
const SHOULDER_REACH = 0.6;
const BOB_EASE = 0.15; // seconds the bob takes to come and go with the walk
const CUBE_SELECT_RANGE = 25; // cubes only from close by, so a far one isn't opened by accident
const CAPTION_RANGE = 40; // metres from a thing with a line you can read it: the tower's width, wall to wall
const SCOPED_FOV = 0.3;
// The scope's clear circle across the shorter side of the screen (35vmin either way, `#scope` in
// styles.css); everything outside it is black.
const SCOPE_CIRCLE = 0.7;
// The fog's density is scaled by the root of this: thinned while scoped to be as thick at
// SCOPED_SIGHT as it is at SIGHT unscoped.
const SCOPED_FOG_SCALE = (SIGHT / SCOPED_SIGHT) ** 2;
const CHEST = 0.75; // of a body's height: where what a hit took falls out of it
// Metres ahead of the player's own eyes, and under where they look, that what a hit took off them
// falls: low in the view, clear of whoever they're looking at.
const OWN_HIT = { ahead: 1.5, under: 0.55 };
const HIP_KICK = 0.02;
const SCOPED_KICK = 0.035;
const KICK_HALF_LIFE = 0.06;
const MENU_SCROLL_PX = 80; // one arrow press or W/S on the commands menu
// Your own shots play at this share of their volume: right at your ear, they'd drown out the rest.
const OWN_SHOT = 0.7;
const NEAR_MISS_DELAY = 0.1; // seconds after the shot that a near miss whizzes by (about 4 frames)
const OWN_WEAPON_SCALE = 2.2; // your own guns, seen from the boom: at true size they read as toys
// A roar comes back off the world: the same again, this much later and this much quieter.
const ECHO_DELAY = 0.5;
const ECHO_LEVEL = 0.3;
const GLOAT_DELAY = 0.4; // seconds after a kill that the killer's own line for one starts, clear of the shot
const OWN_MOVE = 0.6; // the share of its volume the player's own ground pound turns over at, as their own steps do (Footsteps.ts)
const DEATH_SOUND_DELAY = 0.5; // seconds from dying to the look's death sound: the hurt sound or cry of the last hit, played out
const CRY_GAP_MS = 600; // a player's cries, at a hit or a boost, come no closer together than this, however short the cry
const DIRGE = 'dirge'; // who says the look's death sound (Sfx.play's `by`): nobody's voice, so it cuts no cry and a respawn can end it
type Line = 'hurt' | 'kill' | 'boost' | 'enter' | 'death'; // the lines of a look's voice that are a list of takes (voices.ts)
// A living player as the music and a dragon's cries take them: who, in what look, where (the eye
// point), and for a dragon whether it has risen out of the ground yet (null for anyone on foot).
// The player themselves and everyone else heard: no ghost but them.
interface Living {
  id: string;
  avatar: AvatarId;
  at: Vec3;
  risen: boolean | null;
}

const LOOK_HOLD = Math.PI / 2 - 0.01; // radians either side of facing a ladder the look may turn while on it
const SWING_HALF_LIFE = 0.08; // seconds: the camera's swing round a ladder is mostly over in a third of a second

export class Game {
  private readonly engine: Engine;
  private readonly environment: Environment;
  private readonly finishLine: FinishLine;
  private readonly strayBarrier: Barrier;
  private track: Track | null = null; // the track in play, as the room's game has it (`Rules.track`)
  private readonly loader = new Loader(); // streams the world in round the player
  private direction: Direction | null = null; // a film's camera, in the player's place
  private filmed = false; // whether this frame is the film's camera's
  private readonly models: Models;
  private readonly frost: FrostLayer; // the ice sprayed over the world's surfaces (sim/frost.ts)
  private readonly props = new Props(WORLD_STRUCTURES, EAVED); // the day's props as the room has them (sim/props.ts)
  private readonly propsView: PropsView;
  // What a click uses, under the crosshair within reach: a door (sim/doors.ts).
  private hoveredUse: string | null = null;
  private introduced = false; // the look the player came into this body as has said its intro
  private use: string | null = null; // a door clicked since the last input frame
  private readonly driving: Driving;
  private readonly rescuers: Rescuers;
  private readonly starter: Starter;
  private readonly camera: UniversalCamera;
  private readonly input: InputManager;
  private readonly mobile: MobileControls;
  private readonly mobileActions: MobileActions;
  private readonly overlay = new Overlay();
  private readonly hud: Hud;
  private readonly pins = new Pins();
  private readonly nameTags = new NameTags();
  private readonly damageNumbers = new DamageNumbers();
  private readonly interp = new Interpolation();
  private readonly cubes = new Map<string, CubeMesh>();
  private readonly cubeByMesh = new Map<string, CubeMesh>();
  private readonly avatars = new Map<string, Avatar>();
  private stature: number | null = null; // the worn avatar's size beside the standard one, eased over a change of look
  private readonly view = new View();
  private aim = { yaw: 0, pitch: 0 }; // the look sent this frame: the camera's, or in third person the eyes' at the crosshair's target
  private ownAvatar: Avatar | null = null; // the player's own body, drawn in third person
  private classId: PlayerClass | null = null; // the class the player was last seen as
  private look: AvatarId | null = null; // the avatar the player was last seen as
  private wearing: string | null = null; // the avatar and item the player was last seen with, for dropping the scope
  private heldFace: { piece: number; side: 1 | -1; way: 1 | -1 } | null = null; // the ladder face the player was last seen holding
  private swing = 0; // radians the camera has still to turn after a swap round a ladder
  private readonly pounds = new Map<string, RemotePlayer['pound']>(); // the stage each player's ground pound was last seen at
  private readonly strikes = new Map<string, number>(); // how far into a strike each player striking was last seen
  private readonly steeds = new Set<string>(); // the players last seen ridden (sim/mounts.ts)
  private readonly tongues = new Map<string, number>(); // how far into sticking its tongue out each player doing so was last seen
  // Each player in a mouth or an egg (sim/eating.ts) as last seen: which, the seconds of keys held
  // in the egg, and when (performance.now) the sound of working at it last played runs out.
  private readonly eatens = new Map<string, { in: 'mouth' | 'egg'; mash: number; quiet: number }>();
  private readonly cried = new Set<string>(); // the dragons heard crying on their way out of the ground
  private readonly criedOut = new Map<string, number>(); // when each player may next cry out (performance.now)
  private readonly arriving = new Map<string, number>(); // players who joined and haven't been drawn yet: when (performance.now)
  private bobbing = 0; // share of the full head bob in play: eased up with the walk and down when it stops
  private sky: SkyObject[] = [];
  private readonly bubble = new Bubble();
  private readonly captions: Captions = new Map();
  private readonly captionBubble = new Bubble('plain'); // the line of the one looked at, over it
  private readonly wallFrames: WallFrames;
  private readonly interiors: Interiors;
  private readonly minimap = new Minimap();
  // The room's game, as the Room last told of it, and the Room's tick as of its last snapshot, which
  // the game's clocks are read against.
  private game: GameState = {
    mode: FREEPLAY,
    master: null,
    phase: null,
    podium: null,
    until: null,
    bots: [],
    botSkins: 'all',
    soundtrack: null,
    audibility: 'proximity',
    theme: { pick: 'shuffle', on: null, paused: false },
    scenery: { pick: 'retro', day: 'grassland', time: heldAt(0), seed: 0 },
  };
  private tick = 0;
  // The time of day the world is drawn at (render/scenery), following the room's scenery from its
  // welcome on, and the lighting that comes to this frame; `staged` is a scenery held in the room's
  // place, for a film or a check.
  private daytime: Daytime | null = null;
  private readonly lighting = new Lighting();
  private readonly podiums: PodiumsView;
  private staged: Scenery | null = null;
  private readonly banner = new GameBanner();
  private readonly results = new Results();
  private readonly scores = new Scores();
  private readonly trackPreview = new TrackPreview();
  private readonly master = (): boolean => this.game.master === this.myId;
  // What leaving the room does besides, which every way out warns of first: closing it for
  // everyone, when it's the room master leaving.
  private readonly leaving = (): string | null =>
    this.master() ? "You're the room master: leaving closes this room for everyone." : null;
  private readonly death = new Death(() => this.conn.send({ t: 'respawn' }), this.leaving);
  private readonly startGate: StartGate;
  private readonly hearts = new Hearts();
  // The wrenches of the kart they drive, under the hearts while they drive one.
  private readonly wrenches = new Hearts(document.getElementById('wrenches')!, WRENCHES);
  private readonly fuel = new Fuel();
  private readonly gearHud = new GearHud();
  private readonly condition = new Condition();
  private readonly kartGauge = new KartGauge();
  private readonly alert = new Alert();
  private readonly iris = new Iris();
  private readonly commandHint = new CommandHint();
  private readonly areaTitle = new AreaTitle();
  private readonly commandsMenu = new CommandsMenu();
  private readonly wheel = new ItemWheel();
  private readonly nowPlaying = new NowPlaying();
  private readonly clock = new RoomClock();
  private time: ClockTime = { hour: 0, day: false }; // the room's, as the world is drawn
  private readonly menu: Menu;
  private readonly damageFlash = new EdgeFlash(document.getElementById('damage-flash')!, 160);
  private readonly healFlash = new EdgeFlash(document.getElementById('heal-flash')!, 900);
  private readonly hitNotice = new HitNotice();
  private readonly viewmodel: Viewmodel;
  private readonly pickups: Pickups;
  private dead = false;
  private lying = false; // dead with no death screen over the body, which is watched lying there
  private body = 0; // which of the player's bodies they're in (sim/types.ts): a new one is taken up as it's seen
  private teamSaidFor = -1; // the body of theirs whose team they were last told
  private briefed = false; // they've been told the rules of the game they're on a side in
  private readonly bodies = new Map<string, number>(); // and which of theirs everyone else was last drawn in
  private scoped = false;
  private canHit = false;
  private lastScopeNag = -Infinity;
  private shootWasHeld = false; // last frame's shoot level, for the press edge
  private readonly padCursor = new PadCursor();
  private mouseFiring = false; // the current mouse/FIRE hold started as a shot, not a select
  private mouseWasHeld = false;
  private localCooldownUntil = 0; // when the viewmodel may kick again; mirrors the server's cooldown
  private kick = 0; // camera recoil, radians of upward pitch that decays back
  private stepEase = 0; // metres the camera trails the predicted eye height after leaving the ground or landing
  private hearsKarts = false; // a kart's sounds have been sent for
  private hearsStart = false; // a race's start's have
  private readonly drivers = new Set<AvatarId>(); // the looks seen driving a kart, whose boost cries have been sent for
  private riding: number | null = null; // metres the camera's ground is over the sim's feet while it rides the ground
  private walkDir = { x: 0, z: 1 }; // the way the body last moved across the floor, for the ride
  private lastPos: { x: number; z: number } | null = null;
  private hoveredSky: SkyObject | null = null;
  private hoveredCaption: Caption | null = null;
  private readonly sfx = new Sfx();
  readonly conductor = new Conductor(this.sfx, boomLength);
  private readonly footsteps = new Footsteps(
    this.sfx,
    WORLD_STRUCTURES,
    (feet) => this.environment.trodden(feet)?.soft.footfall ?? null,
  );
  // Other players' tap shots this tick, heard before the tick's snapshot says where they stood and
  // looked; `hitMe` once a hit on the local player from them comes in.
  private pendingShots: { shooter: string; hitMe: boolean }[] = [];

  private prediction: Prediction | null = null;
  private myId = '';
  private accumulator = 0;
  private correction = new Vector3();
  private readonly kartCorrections = new Map<string, Vector3>(); // each kart's but theirs, as `correction` is theirs
  private shownKarts: Kart[] = []; // every kart as it was last drawn
  private hovered: CubeMesh | null = null;
  private pingTimer = 0;

  constructor(
    private readonly canvasEl: HTMLCanvasElement,
    private readonly conn: Connection,
    roomId: string,
    private readonly onDisconnect: (reason: string) => void,
  ) {
    const canvas = canvasEl;
    this.engine = new Engine(canvas, true);
    this.environment = new Environment(this.engine, WORLD_GROUND, WORLD_STRUCTURES, this.loader, ROADS);
    this.finishLine = new FinishLine(this.engine.scene);
    this.strayBarrier = new Barrier(this.engine.scene, 'stray');
    this.interiors = new Interiors(INTERIOR_BUILDINGS, (door) => this.models.ajar(door));
    buildStructures(this.engine, WORLD_STRUCTURES, this.loader, this.interiors);
    buildBoostPads(this.engine, ROAD_PADS, this.loader);
    this.podiums = new PodiumsView(this.engine, this.loader);
    buildSkyline(this.engine, WORLD_GROUND, ROAD_RAISED.flat(), WORLD_STRUCTURES.list, this.loader);
    this.frost = new FrostLayer(this.engine, WORLD_STRUCTURES.list, WORLD_GROUND);
    this.propsView = new PropsView(this.engine, this.props);
    this.models = new Models(this.engine, this.loader, this.interiors);
    new Mines(this.engine, this.environment, this.loader, this.interiors, this.captions);
    this.driving = new Driving(this.engine);
    this.rescuers = new Rescuers(this.engine.scene);
    this.starter = new Starter(this.engine);
    this.starter.onLamp = (at) => this.sfx.play(START_SOUNDS.lamp, at);
    this.starter.onGo = (at) => this.sfx.play(START_SOUNDS.go, at);
    this.driving.onKnock = (at, id, wrenches) => {
      this.sfx.play(KART_SOUNDS.knock, at);
      this.damageNumbers.add('kart', id, wrenches);
    };
    this.driving.onSpark = (at, spark) => this.sfx.play(KART_SOUNDS.spark, at, { rate: SPARK_RATE[spark] });
    this.driving.onBoost = (at, driver) => {
      this.sfx.play(KART_SOUNDS.boost, at);
      if (driver) this.cry(driver, 'boost');
    };
    this.driving.onTrick = (at) => this.sfx.play(KART_SOUNDS.trick, at);
    this.wallFrames = new WallFrames(this.engine, WALL_FRAMES, this.interiors, this.captions);
    this.camera = new UniversalCamera('camera', new Vector3(0, 1.7, 0), this.engine.scene);
    this.camera.minZ = NEAR;
    this.camera.fov = VIEWS.walker.fov;
    this.engine.scene.activeCamera = this.camera;
    this.viewmodel = new Viewmodel(this.engine, this.camera);
    this.pickups = new Pickups(this.engine);

    this.startGate = new StartGate(canvas, conn.voice);
    nameControls(document);
    this.input = new InputManager(canvas);
    this.input.onPress = (control) => this.pressed(control);
    this.mobile = new MobileControls(this.input);
    this.mobileActions = new MobileActions({
      // SELECT opens the cube under the crosshair; otherwise the button is the trigger, held.
      onActionDown: () => {
        if (this.hovered) this.overlay.show(this.hovered.content);
        else this.input.fireHeld = true;
      },
      onActionUp: () => (this.input.fireHeld = false),
      onScope: () => this.setScoped(!this.scoped),
      onPress: (control) => this.input.press(control),
      onChat: () => this.hud.openChat(),
      onCommands: () => this.commandsMenu.toggle(),
    });
    this.hud = new Hud(roomId, conn.voice?.speaking);
    this.hud.onChat = (text) => {
      this.wantCommand(text, true);
      conn.send({ t: 'chat', text });
      this.commandsMenu.set(false); // typed over the commands: the card goes, so what it did is in view
    };
    this.commandsMenu.refused = this.wheel.refused = this.hud.refused = (row) => this.refusedCommand(row);
    this.commandsMenu.onUse = (row) => this.useCommand(row, () => this.commandsMenu.set(false));
    this.commandsMenu.onPoint = (row) => this.wantCommand(row.tap, false);
    this.wheel.onOpen = () => {
      this.hud.clearMoveHint();
      this.commandHint.clear();
    };
    this.wheel.onPick = (row) => this.useCommand(row, () => {});
    this.wheel.onDismiss = () => this.input.hold('wheel', false);
    // Chat, the commands and the menu are what the nudge points at: one found, it's done with.
    // The commands free the mouse for their buttons; the world has it back when they go.
    this.commandsMenu.onOpenChange = (open) => {
      if (open) this.commandHint.retire();
      else if (!IS_TOUCH && !document.pointerLockElement && !this.isBlocked()) canvas.requestPointerLock?.();
    };
    this.hud.onChatOpenChange = (open) => {
      if (open) this.commandHint.retire();
      this.syncBlocked();
      // Sending or cancelling a message is a key press, so the browser lets us take the mouse
      // straight back rather than making the player click into the world again.
      if (!open && !IS_TOUCH && !this.isBlocked()) canvas.requestPointerLock?.();
    };
    this.menu = new Menu({
      roomId,
      online: conn.kind !== 'local',
      sfx: this.sfx,
      voice: conn.voice,
      view: this.view,
      picture: this.engine.picture,
      minimap: this.minimap,
      rename: (name) => conn.send({ t: 'rename', name }),
      leaving: this.leaving,
      game: () => this.game,
      master: this.master,
      set: (change) => conn.send({ t: 'settings', change }),
      listed: (id) => this.hud.listed(id),
      // The menu goes as the game is asked for anything, so what comes of it is in view.
      act: (action) => {
        conn.send({ t: 'game', do: action });
        this.menu.hide(true);
      },
      commands: () => this.commandsMenu.set(true),
      command: (word) => conn.send({ t: 'chat', text: `/${word}` }),
      refusedCommand: (row) => this.refusedCommand(row),
      useCommand: (row) => this.useCommand(row, (back) => this.menu.hide(back)),
      pointCommand: (row) => this.wantCommand(row.tap, false),
      teleport: (to) => this.useCommand(teleportRow(to), (back) => this.menu.hide(back)),
      conductor: this.conductor,
      time: () => this.time,
    });
    if (!IS_TOUCH) document.getElementById('room-panel')!.before(this.clock.el, this.nowPlaying.el);
    // Closing it back into the world is a click or a key press, which lets us take the mouse too.
    this.menu.onOpenChange = (open, back) => {
      if (open) this.commandHint.retire();
      this.syncBlocked();
      if (!open && back && !IS_TOUCH && !this.isBlocked()) canvas.requestPointerLock?.();
    };
    // The mouse is free only with something to use it on: the chat, a card, the death screen or
    // the menu. Losing the pointer any other way (Esc, which the browser answers itself without a
    // key event, a click outside the page, a switch of window) opens the menu, so a visible mouse
    // always means the menu is up.
    document.addEventListener('pointerlockchange', () => {
      if (!IS_TOUCH && !document.pointerLockElement && !this.isBlocked()) this.menu.show();
    });
    // The commands card is a little page: the arrows and the walk's keys scroll it.
    window.addEventListener('keydown', (e) => {
      if (!this.commandsMenu.isOpen) return;
      if (isKey(e, 'back')) this.commandsMenu.scroll(MENU_SCROLL_PX);
      else if (isKey(e, 'forward')) this.commandsMenu.scroll(-MENU_SCROLL_PX);
    });
    window.addEventListener(
      'wheel',
      (e) => {
        if (!this.commandsMenu.isOpen) this.hoveredCaption?.scroll?.(e.deltaY); // a long widget, under the crosshair
      },
      { passive: true },
    );
    // Shooting is not a click handler: the input layer samples the mouse button into the
    // frame's actions like any key. A click only opens the cube under the crosshair, and only
    // when the press started on it: a hold that began as a shot stays a shot.
    canvas.addEventListener('click', () => {
      if (!this.isBlocked() && !this.wheel.isOpen && this.hovered && !this.mouseFiring)
        this.overlay.show(this.hovered.content);
    });
    // On touch a finger on the world drags the look, so a tap (down and up in place) is the press
    // that uses the door under the crosshair; the FIRE button, when there is one, uses it too.
    onTap(canvas, () => {
      if (this.isBlocked()) return;
      if (this.hoveredUse) this.use = this.hoveredUse;
    });

    conn.onMessage((m) => this.handle(m));
    conn.onClose((reason) => this.stop(reason));
  }

  start(): void {
    this.pingTimer = window.setInterval(() => this.conn.send({ t: 'ping', at: performance.now() }), PING_INTERVAL_MS);
    this.engine.run((dt) => this.frame(dt));
    this.startGate.show();
  }

  private stop(reason: string): void {
    clearInterval(this.pingTimer);
    this.mobile.dispose();
    this.engine.dispose();
    this.onDisconnect(reason);
  }

  private get held() {
    return this.prediction?.state.item ?? null;
  }

  private canFire(): boolean {
    return !!this.held && (!ITEMS[this.held.id].fireNeedsScope || this.scoped);
  }

  // The item actions to put in this tick's frame. Shoot is a level: key or mouse button down
  // (a press shorter than a tick still counts). A mouse press over a cube is a select, not a
  // shot; one that started clear of a cube keeps firing however the crosshair moves until
  // release. Scope is the local toggle, reported while on so the server's state follows it.
  private itemActions(): ItemAction[] {
    // The pad's fire is the drift in a kart.
    const trigger = this.input.fireHeld || (!this.prediction?.state.riding && this.input.isDown('shoot'));
    const mouse = trigger && !this.wheel.isOpen;
    if (mouse && !this.mouseWasHeld) {
      // A press on a door or a toy uses it, and one on a cube selects it; neither is a shot.
      if (this.hoveredUse) this.use = this.hoveredUse;
      this.mouseFiring = !this.hovered && !this.hoveredUse;
    }
    if (!mouse) this.mouseFiring = false;
    this.mouseWasHeld = mouse;

    if (this.dead) return [];
    if (this.prediction?.state.riding) return this.driving.actions(this.input);
    const actions: ItemAction[] = [];
    // Riding or ridden (sim/mounts.ts), there's the one way out of it, and a ridden body has no other key.
    const own = this.prediction?.state;
    if (own && canPart(own) && this.input.wasPressed('exit')) actions.push('exit');
    if (own?.mounted?.as === 'steed') return actions;
    const held = this.held;
    if (held) {
      const spec = ITEMS[held.id];
      if (spec.actions.shoot && this.mouseFiring) actions.push('shoot');
      if (spec.actions.scope && this.scoped) actions.push('scope');
    }
    this.localEffects(actions.includes('shoot'));
    // Gear actions are holds; the class's own are taps, reported as levels like the shot.
    if (own?.gear)
      for (const action of Object.keys(GEAR[own.gear.id].actions) as ItemAction[])
        if (this.input.isDown(action)) actions.push(action);
    // The body their keys move, with its moves: the one they ride, else their own.
    const self = this.prediction?.steed ?? own;
    if (self)
      for (const action of Object.keys(classOf(self.avatar).actions) as ItemAction[])
        if (this.input.isDown(action) || this.input.wasPressed(action)) actions.push(action);
    if (self?.climb) {
      if (this.input.wasPressed('swap-left')) actions.push('swap-left');
      else if (this.input.wasPressed('swap-right')) actions.push('swap-right');
    }
    if (this.input.isDown('run')) actions.push('run');
    // A crouch latched on by touch lasts until the feet leave the ground.
    if (!self || !crouchOf(self.avatar) || !stands(self)) this.input.hold('crouch', false);
    if (self && crouchOf(self.avatar) && this.input.isDown('crouch')) actions.push('crouch');
    if (self && floatOf(self.avatar) && this.input.isDown('float')) actions.push('float');
    if (self && poundOf(self.avatar) && this.input.wasPressed('pound')) actions.push('pound');
    if (self && strikeOf(self.avatar) && this.input.wasPressed('strike')) actions.push('strike');
    if (self && tongueOf(self.avatar) && this.input.wasPressed('tongue')) actions.push('tongue');
    return actions;
  }

  // On a ladder the look stays within LOOK_HOLD of facing it, and a change of face (a swap, or
  // taking hold through to the far face) takes it half a turn round with the body, the way the
  // body went, the camera swinging after it rather than snapping.
  private holdLook(dt: number): void {
    const hold = this.prediction!.state.climb;
    const was = this.heldFace;
    this.heldFace = hold && { ...hold };
    this.swing *= Math.pow(0.5, dt / SWING_HALF_LIFE);
    if (Math.abs(this.swing) < 1e-3) this.swing = 0;
    if (!hold) return;
    const facing = WORLD_STRUCTURES.ladderFacing(hold.piece, hold.side);
    let off = wrapAngle(this.input.yaw - facing);
    if ((!was || was.piece !== hold.piece || was.side !== hold.side) && Math.abs(off) > Math.PI / 2) {
      this.input.yaw += Math.PI;
      this.swing -= hold.way * Math.PI;
      off = wrapAngle(this.input.yaw - facing);
    }
    if (Math.abs(off) > LOOK_HOLD) this.input.yaw = facing + Math.sign(off) * LOOK_HOLD;
  }

  // What the local player sees on the press of a tap weapon, before the server confirms:
  // viewmodel recoil, camera kick, scope flash. Hold weapons show their jet from the sim's
  // firing state instead. An unscoped sniper explains itself.
  private localEffects(shootHeld: boolean): void {
    const pressed = shootHeld && !this.shootWasHeld;
    this.shootWasHeld = shootHeld;
    if (!pressed || !this.held) return;
    const spec = ITEMS[this.held.id];
    if (!this.canFire()) {
      if (performance.now() - this.lastScopeNag > 2000) {
        this.lastScopeNag = performance.now();
        this.hitNotice.note(`the ${this.held.id} only fires while scoped${IS_TOUCH ? '' : ` (${nameOf('scope')})`}`);
      }
      return;
    }
    if (spec.actions.shoot !== 'tap' || performance.now() < this.localCooldownUntil) return;
    this.localCooldownUntil = performance.now() + spec.cooldownTicks * TICK_DT * 1000;
    this.viewmodel.fire();
    this.ownAvatar?.fire();
    const shot = ITEM_SOUNDS[this.held.id].shot;
    if (shot) this.sfx.play(shot, null, { level: OWN_SHOT });
    // Recoil the camera up and let it settle. Bigger for the sniper, whose viewmodel is hidden
    // behind the scope, and flash the scope so the shot is unmistakable.
    this.kick = this.scoped ? SCOPED_KICK : HIP_KICK;
    if (this.scoped) {
      const scope = document.getElementById('scope')!;
      scope.classList.add('flash');
      setTimeout(() => scope.classList.remove('flash'), 90);
    }
  }

  // Aim down the scope: narrow the camera, slow the look, swap the viewmodel for the overlay.
  private setScoped(on: boolean): void {
    const can = !!this.held && 'scope' in ITEMS[this.held.id].actions && !this.lockedCamera;
    on = on && can;
    if (on === this.scoped) return;
    this.scoped = on;
    this.camera.fov = on ? SCOPED_FOV : this.wornFov();
    this.input.lookScale = on ? SCOPED_FOV / this.wornFov() : 1;
    document.getElementById('scope')!.classList.toggle('hidden', !on);
  }

  // The view the player has when not scoped: driving, their kart's, opened out through a boost;
  // riding or ridden, a walker's, whatever the size of either; else the worn avatar's class's, for
  // a walker a little wider or narrower by its stature. Each is widened for a portrait screen.
  private wornFov(): number {
    if (this.prediction?.kart) return kartFov(screenFov(KART_VIEW.fov, this.aspect()), this.driving.rush);
    if (this.prediction && paired(this.prediction.state)) return screenFov(VIEWS.walker.fov, this.aspect());
    const cls = this.prediction ? classOf(this.prediction.state.avatar) : null;
    const fov = (cls ? VIEWS[cls.id].fov : VIEWS.walker.fov) * Math.pow(this.stature ?? 1, -FOV_SHRINK);
    return screenFov(fov, this.aspect());
  }

  // Radians from the look to the scope's circle's edge.
  private scopeCone(): number {
    return Math.atan(SCOPE_CIRCLE * Math.tan(SCOPED_FOV / 2) * Math.min(1, this.aspect()));
  }

  private aspect(): number {
    return this.engine.scene.getEngine().getAspectRatio(this.camera);
  }

  // Metres a driver's eyes are over their kart's seat: the share of the worn body's height that
  // stands out of it.
  private seatedEyes(): number {
    return (this.stature ?? 1) * EYE_HEIGHT * SEATED;
  }

  // The boom the camera hangs on in third person: a driver's kart's, a pair's (sim/mounts.ts), else
  // the worn look's scaled to a walker's stature, fitted to a portrait screen.
  private boom(): Boom {
    const kart = this.prediction!.kart;
    if (kart) {
      const boom = kartBoom(kart.size, this.seatedEyes(), this.driving.rush);
      return screenBoom(boom, this.wornFov(), this.aspect());
    }
    const { mounted } = this.prediction!.state;
    if (mounted && mounted.as !== 'off') {
      const boom = mounted.as === 'rider' ? riderBoom(this.seatedEyes()) : MOUNT_VIEW;
      return screenBoom(boom, this.wornFov(), this.aspect());
    }
    const avatar = this.prediction!.state.avatar;
    const boom = boomOf(avatar);
    const scale = classOf(avatar).id === 'walker' ? (this.stature ?? 1) : 1;
    // A small body is no narrower across the shoulders than its gun arm reaches, and a tiny one's
    // shoulder no further out than SHOULDER_REACH of the boom, so the body stays on screen.
    const back = boom.back * scale;
    const right = Math.min(boom.right * Math.max(1, scale), back * SHOULDER_REACH);
    const scaled = { back, right, up: boom.up * scale };
    return screenBoom(scaled, this.wornFov(), this.aspect());
  }

  // A control pressed afresh: the ones that open, close and toggle things rather than move the body.
  // While the menu is open it has the keyboard, so only a pad's press of its button reaches here.
  private pressed(control: Control): void {
    const way = NAV[control];
    if (way) this.padCursor.move(way);
    else if (control === 'confirm') this.padCursor.press();
    if (this.menu.isOpen) {
      if (control === 'menu' || control === 'close') this.menu.hide(true);
      return;
    }
    if (this.commandsMenu.isOpen) {
      if (control === 'close' || control === 'commands') this.commandsMenu.set(false);
      return;
    }
    if (this.overlay.isVisible()) {
      if (control === 'close') this.overlay.hide();
      return;
    }
    if (this.isBlocked()) return;
    if (control === 'map') this.minimap.toggle();
    else if (control === 'commands') this.commandsMenu.set(true);
    else if (control === 'menu') this.menu.show();
    else if (control === 'fullscreen') toggleFullscreen();
    else if (control === 'perspective') this.view.toggle();
    else if (control === 'bare') toggleBareView();
    else if (control.startsWith('slot-') && this.canEquip && this.input.isDown('wheel'))
      this.wheel.pick(Number(control.slice(5)));
    else if (control === 'scope' && this.held && ITEMS[this.held.id].actions.scope) this.setScoped(!this.scoped);
  }

  private isBlocked(): boolean {
    return (
      this.dead || this.overlay.isVisible() || this.hud.isChatOpen() || this.commandsMenu.isOpen || this.menu.isOpen
    );
  }

  private get canEquip(): boolean {
    return !this.isBlocked() && !!this.prediction && this.wheel.offers(this.prediction.state);
  }

  private syncBlocked(): void {
    this.input.setBlocked(this.isBlocked());
  }

  private handle(m: ServerMessage): void {
    const now = performance.now();
    switch (m.t) {
      case 'welcome': {
        this.myId = m.id;
        this.tick = m.tick;
        this.setGame(m.game);
        this.daytime = new Daytime(m.game.scenery, m.tick);
        // The sky is seeded by the room's key (the Modal session id), which welcome carries, so
        // everyone in a session shares one sky and a new session gets a new one.
        this.sky = placeSkyObjects(
          this.engine,
          SKY_OBJECTS,
          createRng(hashSeed(m.room)),
          moonRoad(),
          () => this.lighting.stars,
        );
        const me = m.players.find((p) => p.id === m.id)!;
        this.body = me.body;
        WORLD_STRUCTURES.placeCubes(m.cubes);
        this.prediction = new Prediction(me, WORLD_STRUCTURES, (driver, tick) =>
          rulesOf(this.game).held(this.game, driver, tick),
        );
        this.prediction.reconcile(m.players, m.karts, m.tick);
        this.input.yaw = me.yaw;
        this.input.pitch = me.pitch;
        this.interp.push(m, now);
        this.hud.setSelf(m.id);
        this.hud.setPlayers(m.players);
        for (const door of m.doors) {
          WORLD_STRUCTURES.setDoor(door.id, door.open);
          this.models.setDoor(door.id, door.open, false);
        }
        this.setFrost(m.frost, true);
        this.props.follow(growthAt(m.game.scenery, m.tick), m.tick);
        for (const [prop, at] of m.broken) this.props.shatter([prop], at);
        for (const p of m.players) if (p.id !== m.id) this.addAvatar(p);
        this.hud.system(
          IS_TOUCH
            ? `you are ${me.name}. drag to look, pad to move, SELECT on a cube.`
            : `you are ${me.name}. WASD to move, click cubes, Enter to chat.`,
        );
        return;
      }
      case 'snap': {
        this.tick = m.tick;
        this.interp.push(m, now);
        WORLD_STRUCTURES.placeCubes(m.cubes);
        const me = m.players.find((p) => p.id === this.myId);
        if (me) {
          this.hearts.show(!me.ghost); // a ghost has no life to lose
          this.hearts.setLife(lifeOf(me.avatar), me.hearts);
          // A pickup's worth of hearts flashes; a regen's trickle each tick doesn't.
          if (me.hearts - this.hearts.count >= 1 && !this.dead) this.healFlash.flash();
          this.hearts.set(me.hearts);
          if (me.body !== this.body) this.embody(me);
          const kart = m.karts.find((k) => k.id === me.riding);
          this.wrenches.show(!!kart);
          if (kart) {
            this.wrenches.setLife({ ...WRENCHES, hearts: KARTS[kart.kart].wrenches }, kart.wrenches);
            this.wrenches.set(kart.wrenches);
          }
        }
        this.hud.updateStats(
          m.players.map((p) => ({
            ...p,
            colour: colourOf(this.game, p),
            side: rulesOf(this.game).side(this.game, p.id)?.name ?? null,
            kart: wrenchesOf(m.karts.find((k) => k.driver === p.id)),
          })),
        );
        this.hearShots(m.players);
        const moved = this.prediction?.reconcile(m.players, m.karts, m.tick);
        if (me && moved) {
          ease(this.correction, moved.me, SNAP_DISTANCE);
          // The kart they drive is eased as they are, sat in it.
          for (const [id, by] of moved.karts)
            if (id !== me.riding) ease(this.kartCorrection(id), by, KART_SNAP_DISTANCE);
        }
        return;
      }
      case 'game':
        this.setGame(m.game);
        return;
      case 'join':
        this.addAvatar(m.p);
        this.hud.addPlayer(m.p);
        this.arriving.set(m.p.id, performance.now());
        return;
      case 'leave': {
        this.dropAvatar(m.id);
        this.bodies.delete(m.id);
        this.criedOut.delete(m.id);
        this.arriving.delete(m.id);
        this.pounds.delete(m.id);
        this.strikes.delete(m.id);
        this.steeds.delete(m.id);
        this.hud.removePlayer(m.id, m.name);
        this.conn.voice?.leave(m.id);
        return;
      }
      case 'chat':
        this.hud.chat(m.id, m.name, m.text);
        return;
      case 'system':
        this.hud.system(m.text);
        return;
      case 'refused':
        // The reason goes in the log like any system line, and in the red box.
        this.hud.system(m.text);
        this.alert.flash(m.text);
        return;
      case 'shot':
        if (m.id !== this.myId) this.pendingShots.push({ shooter: m.id, hitMe: false });
        return;
      case 'door':
        WORLD_STRUCTURES.setDoor(m.id, m.open);
        this.models.setDoor(m.id, m.open);
        return;
      case 'toy':
        this.setOff(m.id);
        return;
      case 'boom': {
        const last = this.driving.wrenchesOf(m.kart); // none where its last knock was already seen
        if (last > 0) this.damageNumbers.add('kart', m.kart, last, null, m.at);
        blast(this.engine, new Vector3(m.at.x, m.at.y, m.at.z));
        this.sfx.play(KART_SOUNDS.boom, m.at);
        return;
      }
      case 'broke':
        this.breakProps(m.props, m.tick);
        return;
      case 'frost':
        this.setFrost(m.on, true);
        this.setFrost(m.off, false);
        return;
      case 'action': {
        const actor = m.id === this.myId ? this.ownAvatar : this.avatars.get(m.id);
        const call = actor && voiceOf(actor.kind)?.roars[m.action];
        const at = this.headOf(m.id);
        const ghost = m.id === this.myId ? this.prediction?.state.ghost : this.drawn(m.id)?.ghost;
        if (call && at && !ghost) {
          this.sfx.call(call, at);
          this.sfx.call(call, at, { delay: ECHO_DELAY, level: ECHO_LEVEL });
        }
        actor?.act?.(m.action);
        return;
      }
      case 'hit':
        this.onHit(m);
        return;
      case 'kill':
        this.hud.announceKill(m.shooter, m.victim, m.item, m.headshot, this.sameSide(m.shooter, m.victim));
        this.hud.setDead(m.victim);
        if (m.victim === this.myId) this.die(`${KILLED_BY[m.item] ?? 'shot'} by ${this.hud.playerName(m.shooter)}`);
        this.say(m.shooter, 'kill', GLOAT_DELAY);
        return;
      case 'fell':
        this.hud.announceFall(m.victim);
        this.hud.setDead(m.victim);
        if (m.victim === this.myId) this.die('you fell');
        return;
      case 'out':
        this.hud.announceOutOfBounds(m.victim);
        this.hud.setDead(m.victim);
        if (m.victim === this.myId) this.die('you went out of bounds');
        return;
      case 'spiked':
        this.hud.announceSpiked(m.victim, m.on);
        this.hud.setDead(m.victim);
        if (m.victim === this.myId) this.die(`you ran into ${PROP_NAMES[m.on]}`);
        return;
      case 'crashed':
        this.hud.announceCrash(m.victim);
        this.hud.setDead(m.victim);
        if (m.victim === this.myId) this.die('you crashed');
        return;
      case 'pong':
        this.hud.setPing(now - m.at);
        return;
      case 'error':
        this.hud.system(m.message);
        return;
    }
  }

  // Whether two players are on one side of the room's game, where it has sides.
  private sameSide(a: string, b: string): boolean {
    const side = (id: string) => rulesOf(this.game).side(this.game, id)?.name ?? null;
    return side(a) !== null && side(a) === side(b);
  }

  // The room's game as the Room tells of it, in its welcome and whenever it changes. A game back in
  // its lobby with no results shown was ended by its room master.
  private setGame(game: GameState): void {
    const ended = underWay(this.game.phase) && game.phase === 'lobby';
    const voice = this.conn.voice;
    if (voice && voice.audibility !== game.audibility) {
      voice.audibility = game.audibility;
      this.hud.system(`voice chat now reaches ${REACHES[game.audibility]}`);
    }
    this.game = game;
    const track = rulesOf(game).track(game);
    if (track !== this.track) {
      this.track = track;
      WORLD_STRUCTURES.course = track && courseOf(track);
      this.environment.setTrack(track);
      this.finishLine.set(track);
      this.strayBarrier.set(track && strayLines(track));
    }
    document.getElementById('app')!.classList.toggle('ceremony', this.podium !== null);
    this.hud.setMaster(game.master);
    this.hud.sided = rulesOf(game).standings(game).length > 0;
    this.commandsMenu.refresh();
    if (ended) this.banner.say(saying('room master ended the game!'));
  }

  // What the game has standing over the view right now (ui/GameBanner.ts): in its lobby, what
  // everyone is waiting on, through its start, which of its bots have come and the count down to it,
  // then what the mode's game has to say (`showing`), and for a ghost it says nothing to and shows
  // no leaderboard, what they are.
  private standing(showing: Showing): BannerLine | null {
    const { phase, until, bots } = this.game;
    if (phase === 'lobby') {
      if (!this.master()) return { text: 'Waiting for room master to organize and start the game...' };
      return {
        text: IS_TOUCH
          ? 'Go to the menu to start the game.'
          : `Go to the menu (press ${nameOf('menu')}) to start the game.`,
      };
    }
    if (phase === 'gathering' && until !== null) {
      const come = bots.filter((bot) => bot.id !== null).length;
      const left = Math.max(1, secondsUntil(until, this.tick));
      return {
        text: `${come}/${bots.length}\nWaiting for bots... ${left}`,
        tone: 'big',
        crew: bots.map((bot) => ({ who: appearanceOf(bot.look), here: bot.id !== null })),
      };
    }
    if (phase === 'starting' && until !== null)
      return { text: `${Math.max(1, secondsUntil(until, this.tick))}\nGame is starting`, tone: 'big' };
    // A game on a clock counts its last seconds down, big, over whatever its mode would say.
    if (phase === 'playing' && until !== null) {
      const left = secondsUntil(until, this.tick);
      if (left <= FINAL_COUNT) return { text: String(Math.max(1, left)), tone: 'big' };
    }
    if (phase === 'ceremony' && until !== null)
      return { text: `Back to the lobby in ${Math.max(1, secondsUntil(until, this.tick))}` };
    if (showing.line || showing.board) return showing.line;
    return this.prediction?.state.ghost ? { text: 'Spectating as a ghost until this game ends.' } : null;
  }

  // Each new body of the player's on a side in a game: which team that is (a side that is one player,
  // with their look, is no team), and with the first of the game, its rules.
  private sayTeam(): void {
    if (!this.prediction) return;
    const side = rulesOf(this.game).side(this.game, this.prediction.state.id);
    if (!side) {
      this.briefed = false;
      return;
    }
    if (this.body === this.teamSaidFor) return;
    this.teamSaidFor = this.body;
    const lines: Said[] = side.avatar ? [] : [saying(`You're on ${side.name}`, side.colour)];
    const briefing = MODE_BRIEFING[this.game.mode];
    if (!this.briefed && briefing) lines.push(briefing);
    this.briefed = true;
    if (lines.length) this.banner.say(...lines);
  }

  // Frost comes and goes for the sim (so prediction slides where the server does) and the eye alike.
  // A toy set off: its sound from where it stands, and what it shows from close by.
  private setOff(id: ToyId): void {
    const toy = TOYS.get(id);
    if (!toy) return;
    const at = middleOf(toy);
    this.sfx.soon(TOY_PLAYS[toy.id].sound, at);
    if (Vector3.Distance(this.camera.position, new Vector3(at.x, at.y, at.z)) < TOY_SHOWN)
      TOY_PLAYS[toy.id].show(this.engine);
  }

  // The day's props `ids` broke off at `tick` (sim/props.ts): each goes in splinters, and is heard.
  private breakProps(ids: readonly number[], tick: number): void {
    for (const id of ids) {
      const at = this.propsView.burst(id);
      if (at) this.sfx.play(PROP_SOUNDS[this.props.list[id].kind], at);
    }
    this.props.shatter(ids, tick);
  }

  private setFrost(cells: FrostCell[], on: boolean): void {
    for (const cell of cells) {
      WORLD_STRUCTURES.frost.set(cell, on);
      this.frost.set(cell, on);
    }
  }

  // Anyone else as they're drawn right now, or null.
  private drawn(id: string): RemotePlayer | null {
    return this.interp.sample(performance.now(), this.myId).players.find((rp) => rp.id === id) ?? null;
  }

  // Where a player's head is right now: the local player's by prediction, anyone else's as drawn.
  private headOf(id: string): Vec3 | null {
    if (id === this.myId) return this.prediction?.state.pos ?? null;
    const p = this.drawn(id);
    return p ? { x: p.x, y: p.y, z: p.z } : null;
  }

  // A player's body goes, a dead one's in a poof where it lay.
  private dropAvatar(id: string): void {
    const avatar = this.avatars.get(id);
    const corpse = avatar?.corpse();
    if (corpse) {
      poof(this.engine, corpse);
      this.sfx.play('hurt', corpse);
    }
    avatar?.dispose();
    this.avatars.delete(id);
  }

  // The local player died. Where the room's game puts the death screen over a death (the shared
  // package's modes/rules.ts `Dying`), `how` heads it; where it doesn't, the world stays in view,
  // the mouse stays the world's, and they watch their body lie until they're back.
  private die(how: string): void {
    this.dead = true;
    this.setScoped(false);
    this.syncBlocked();
    const { seconds, screen } = rulesOf(this.game).dying(this.game);
    this.lying = !screen;
    if (!screen) return;
    this.death.show(how, seconds);
    // The look's death plays over the death screen, a moment on so the last hit is heard first, and
    // over that hit's cry rather than cutting it, as the look's other lines cut its last. For as long
    // as it lasts it's the player's own music: the theme playing is gone by the time it starts, and
    // none comes back under it (`music`).
    const said = this.line(this.myId, 'death');
    if (!said || !this.sfx.play(said.sound, null, { delay: DEATH_SOUND_DELAY, by: DIRGE })) return;
    this.conductor.mourn(DEATH_SOUND_DELAY, DEATH_SOUND_DELAY + this.sfx.seconds(said.sound));
  }

  // The local player is in a new body, `me` (the Room's `rebody`: back from the dead, or put
  // somewhere by a game): a new life, begun in third person, its look theirs and their own avatar
  // made afresh. Back from under the death screen, it and its sound end and the world has the mouse
  // again, behind the start press where the browser won't give it back without one (a respawn on
  // the Room's clock, nothing pressed since).
  private embody(me: PlayerState): void {
    this.body = me.body;
    this.view.set('third');
    this.input.yaw = me.yaw;
    this.input.pitch = me.pitch;
    this.ownAvatar?.dispose();
    this.ownAvatar = null;
    if (!this.dead) return;
    this.dead = false;
    this.lying = false;
    this.syncBlocked();
    if (!this.death.up) return;
    this.death.hide();
    this.sfx.hush(DIRGE);
    this.conductor.unmourn();
    if (!IS_TOUCH) Promise.resolve(this.canvasEl.requestPointerLock?.()).catch(() => this.startGate.show());
  }

  // A shot landed, or with no shooter, a fall hurt. The victim's client flashes red, plays the
  // hurt sound and drops hearts, the shooter's says who they hit, and everyone else sees the
  // victim blink; and what it took is seen to fall out of them.
  private onHit(m: {
    shooter: string | null;
    victim: string;
    damage: number;
    headshot: number | null;
    hearts: number;
  }): void {
    this.damageNumbers.add('player', m.victim, m.damage, m.headshot);
    if (m.victim === this.myId) {
      for (const s of this.pendingShots) if (s.shooter === m.shooter) s.hitMe = true;
      // The hurt sound at every hit, the one that kills like any other, and over it the look's cry
      // where it has one, held off while its last cry sounds so a spray's run of hits is a cry at a time.
      this.sfx.play('hurt');
      this.cry(m.victim, 'hurt');
      this.damageFlash.flash();
      this.hearts.set(m.hearts);
    } else {
      this.avatars.get(m.victim)?.flash();
      this.cry(m.victim, 'hurt');
    }
    if (m.shooter === this.myId) {
      this.hud.hitMarker();
      this.hitNotice.show(this.hud.playerName(m.victim), m.damage, m.headshot !== null);
    }
  }

  // What the touch button for a look's own moves does where the player is: BAT for a look with a
  // strike and TONGUE for one with a tongue, anywhere; else CROUCH on the ground, lit while crouched, and POUND in the air, off a
  // ladder and out of a pound; null for a look with none there.
  private ownMove(self: PlayerState): MobileActionState['move'] {
    if (strikeOf(self.avatar)) return { control: 'strike', on: false };
    if (tongueOf(self.avatar)) return { control: 'tongue', on: false };
    if (self.pound || self.climb) return null;
    if (stands(self)) return crouchOf(self.avatar) ? { control: 'crouch', on: self.crouch } : null;
    return poundOf(self.avatar) ? { control: 'pound', on: false } : null;
  }

  // A player's ground pound (sim/avatars.ts `Pound`) as it's seen to change stage, `at` being
  // their eye point and `height` how far under where it began: its turn in the air is heard as it
  // starts, and where it lands a ring runs out over the floor as far as it hurts. The landing's thud
  // is the footsteps'.
  private pounding(id: string, avatar: AvatarId, stage: RemotePlayer['pound'], at: Vec3, height: number): void {
    const was = this.pounds.get(id) ?? null;
    if (stage === was) return;
    this.pounds.set(id, stage);
    const mine = id === this.myId;
    const twirl = twirlOf(avatar);
    if (stage === 'twirl' && twirl) this.sfx.play(twirl, mine ? null : at, { level: mine ? OWN_MOVE : 1 });
    const pound = poundOf(avatar);
    const reach = pound && poundPower(pound, height).reach;
    if (stage === 'land' && reach) poundRing(this.engine, new Vector3(at.x, at.y - EYE_HEIGHT, at.z), reach);
  }

  // A player's strike (sim/avatars.ts `Strike`), `strike` being how far into one they are and `at`
  // their eye point: its swing is heard as it starts.
  private striking(id: string, avatar: AvatarId, strike: number | null, at: Vec3): void {
    if (!began(this.strikes, id, strike)) return;
    const swing = swingOf(avatar);
    const mine = id === this.myId;
    if (swing) this.sfx.play(swing.sound, mine ? null : at, { level: mine ? OWN_MOVE : 1, rate: swing.rate });
  }

  // A player's tongue (sim/avatars.ts `Tongue`), `tongue` being how far into sticking it out they
  // are and `at` their eye point: heard as it goes out.
  private licking(id: string, tongue: number | null, at: Vec3): void {
    if (!began(this.tongues, id, tongue)) return;
    const mine = id === this.myId;
    this.sfx.play(TONGUE_SOUNDS.out, mine ? null : at, { level: mine ? OWN_MOVE : 1 });
  }

  // A player seen to take a rider on their back (sim/mounts.ts), `at` their eye point: said in the
  // log, and heard as the rider lands, flat by the two of them.
  private mounting(p: { id: string; avatar: AvatarId; mounted: Mounted | null }, at: Vec3): void {
    const rider = p.mounted?.as === 'steed' ? p.mounted.with : null;
    if ((rider !== null) === this.steeds.has(p.id)) return;
    if (rider === null) {
      this.steeds.delete(p.id);
      return;
    }
    this.steeds.add(p.id);
    this.hud.system(`${this.hud.playerName(rider)} mounted ${this.hud.playerName(p.id)}`);
    const sound = mountSound(p.avatar);
    const mine = p.id === this.myId || rider === this.myId;
    if (sound) this.sfx.play(sound, mine ? null : at, { level: mine ? OWN_MOVE : 1 });
  }

  // What's heard of a player being eaten (sim/eating.ts) as they're seen to be, `at` their eye
  // point: caught, swallowed into an egg, working at the egg (again once its last has run out) and
  // breaking out of it.
  private eating(id: string, eaten: Eaten | null, at: Vec3): void {
    const was = this.eatens.get(id);
    const where = id === this.myId ? null : at;
    if (eaten?.in !== 'mouth' && eaten?.in !== 'egg') {
      if (was?.in === 'egg') this.sfx.play(TONGUE_SOUNDS.hatch, where);
      this.eatens.delete(id);
      return;
    }
    if (!was && eaten.in === 'mouth') this.sfx.play(TONGUE_SOUNDS.eat, where);
    if (was?.in === 'mouth' && eaten.in === 'egg') this.sfx.play(TONGUE_SOUNDS.swallow, where);
    const mash = eaten.in === 'egg' ? eaten.mash : 0;
    const now = performance.now();
    let quiet = was?.quiet ?? 0;
    if (was && mash > was.mash && now >= quiet && this.sfx.play(TONGUE_SOUNDS.struggle, where))
      quiet = now + this.sfx.seconds(TONGUE_SOUNDS.struggle) * 1000;
    this.eatens.set(id, { in: eaten.in, mash, quiet });
  }

  // One of a player's lines in their own voice (voices.ts), `delay` seconds from now, from where
  // their head is, or the local player's own, from nowhere. False if their look has no such line.
  // A death is the dying player's own, played by `die`, and a cry (at a hit, at a boost) is `cry`'s.
  private say(id: string, line: 'enter' | 'kill', delay = 0): boolean {
    // An intro runs until its player takes another look, whose own takes its place if it has one.
    if (line === 'enter') this.sfx.hush(id);
    const said = this.line(id, line);
    if (!said) return false;
    // An intro is fetched as it's first said, so it's played the moment it's here.
    if (line === 'enter') {
      this.sfx.soon(said.sound, said.at, undefined, id);
      return true;
    }
    // Each line cuts its speaker's last.
    if (this.sfx.play(said.sound, said.at, { delay, by: id })) return true;
    // A kill line not here yet (lazy in SOUNDS, sent for in wantVoice) is played as it arrives.
    this.sfx.soon(said.sound, said.at, undefined, id);
    return true;
  }

  // The take a player would say a line with and where from (null: the local player's own, from
  // nowhere), or null if their look has no such line, they can't be placed, or they're a ghost,
  // whom nobody else hears.
  private line(id: string, line: Line): { sound: SoundId; at: Vec3 | null } | null {
    const mine = id === this.myId;
    const them = mine ? null : this.drawn(id);
    if (them?.ghost) return null;
    const avatar = mine ? this.prediction?.state.avatar : this.avatars.get(id)?.kind;
    const sound = avatar && take(VOICES[avatar][line]);
    const at = them && { x: them.x, y: them.y, z: them.z };
    return sound && (mine || at) ? { sound, at } : null;
  }

  // Sends for a look's jumps, hurts and kills (lazy in SOUNDS) as it's first seen worn, so they're
  // here by the time it hops, is hit or gloats, and with `mine` its death and its theme too, which
  // its own player hears whatever happens. A hurt that hasn't arrived by its hit is left out, and a
  // jump is the swoosh; a theme starts from the top as it arrives.
  private wantVoice(avatar: AvatarId, mine: boolean): void {
    const voice = VOICES[avatar];
    const mount = mountSound(avatar);
    const lines = [
      voice.jump,
      voice.leap,
      voice.hurt,
      voice.kill,
      voice.flutter,
      Object.values(tongueSounds(avatar) ?? {}),
      mount ? [mount] : undefined,
      mine ? voice.death : undefined,
    ];
    for (const id of lines.flatMap((l) => l ?? [])) this.sfx.want(id);
    if (voice.theme && (mine || voice.theme.heardBy === 'everyone')) this.sfx.wantMusic(voice.theme.music);
  }

  // What a command pointed at or `sent` is about to need, sent for ahead of the server's answer: a
  // look's body, and its voice too once it's sent, so the switch finds them here; a kart's files, in
  // the livery the player would drop it in, so it's drawn from the moment it drops.
  private refusedCommand(row: CommandRow): string | null {
    return refusedBy(this.game, this.prediction?.state ?? null, row);
  }

  // A command's button pressed, on the commands card or the menu (`close` puts it away, `back` into
  // the world): sent, the button's card going first so what it did is in view. One that does nothing
  // without its options, or that the game refuses, says why and leaves the card up.
  private useCommand(row: CommandRow, close: (back: boolean) => void): void {
    const why = row.needsArgs ? `type ${row.name}${row.args ? ` ${row.args}` : ''} in chat` : this.refusedCommand(row);
    if (why !== null) return this.alert.flash(why);
    close(true);
    this.hud.onChat?.(row.tap);
  }

  private wantCommand(text: string, sent: boolean): void {
    const command = parseCommand(text);
    if (command?.name === 'kart' && this.prediction) wantKart(this.engine.scene, command.kart, this.prediction.state);
    if (command?.name !== 'avatar') return;
    void wantLook(this.engine, {
      avatar: command.avatar,
      color: command.color ?? this.prediction?.state.color ?? '',
    }).catch(() => {});
    if (sent) this.wantVoice(command.avatar, true);
  }

  // A player's cry: at a hit, or as the kart they drive begins a boost. False if their look has
  // none for it, or their last cry is still sounding: none starts before the one before it has run
  // out, nor within CRY_GAP_MS of it, so boosts begun one on another are one cry. A boost's is a
  // take of another line, at the cry's own volume.
  private cry(id: string, line: 'hurt' | 'boost'): boolean {
    const now = performance.now();
    if (now < (this.criedOut.get(id) ?? 0)) return false;
    const said = this.line(id, line);
    const level = said && line === 'boost' ? levelAt(said.sound, BOOST_CRY) : 1;
    if (!said || !this.sfx.play(said.sound, said.at, { by: id, level })) return false;
    this.criedOut.set(id, now + Math.max(CRY_GAP_MS, this.sfx.seconds(said.sound) * 1000));
    return true;
  }

  // This tick's tap shots, each played where its shooter stands. One that passed close to the
  // local player without hitting them also whizzes by a moment later, sweeping past from the
  // nearest point of its path (so the farther it passed, the quieter).
  private hearShots(players: PlayerState[]): void {
    for (const s of this.pendingShots) {
      const p = players.find((q) => q.id === s.shooter);
      const sounds = p?.item && ITEM_SOUNDS[p.item.id];
      if (!p || !sounds) continue;
      this.avatars.get(p.id)?.fire();
      if (p.ghost) continue; // seen to fire, and not heard
      if (sounds.shot) this.sfx.play(sounds.shot, p.pos);
      const whiz = s.hitMe ? undefined : sounds.nearMiss;
      const miss = whiz && this.closestPass(p);
      if (whiz && miss && miss.distance <= whiz.within) {
        const sound = whiz.sounds[Math.floor(Math.random() * whiz.sounds.length)];
        this.sfx.play(sound, miss.at, { delay: NEAR_MISS_DELAY, along: miss.along });
      }
    }
    this.pendingShots = [];
  }

  // Where a shot from `p` (from their eyes along their look, stopped by walls and its range) came
  // closest to the local player's eyes, how far from them, and which way it was going; null if it
  // never came level with them.
  private closestPass(p: PlayerState): { at: Vec3; distance: number; along: Vec3 } | null {
    const me = this.prediction?.state;
    if (!me || this.dead || !p.item) return null;
    const dir = lookDirection(p.yaw, p.pitch);
    const from = eyeOf(p);
    const ear = eyeOf(me);
    const range = ITEMS[p.item.id].range;
    const reach = Math.min(range, WORLD_STRUCTURES.raycast(from, dir, range));
    const along = (ear.x - from.x) * dir.x + (ear.y - from.y) * dir.y + (ear.z - from.z) * dir.z;
    if (along <= 0 || along > reach) return null;
    const at = { x: from.x + dir.x * along, y: from.y + dir.y * along, z: from.z + dir.z * along };
    return { at, distance: Math.hypot(at.x - ear.x, at.y - ear.y, at.z - ear.z), along: dir };
  }

  private addAvatar(p: PlayerState): void {
    if (this.avatars.has(p.id)) return;
    const avatar = createAvatar(this.engine, p);
    avatar.hide();
    this.avatars.set(p.id, avatar);
    this.wantVoice(p.avatar, false);
  }

  private frame(dt: number): void {
    if (!this.prediction) return;
    this.syncBlocked();
    const locked = this.lockedCamera;
    this.input.fixedCamera = locked && Math.atan2(locked.to.x - locked.from.x, locked.to.z - locked.from.z);
    this.input.update();
    this.wheel.update(this.canEquip ? this.input.isDown('wheel') : null, this.input.lean, this.prediction.state);
    this.input.setLeaning(this.wheel.isOpen);
    this.padCursor.update();
    this.holdLook(dt);
    const sampled = this.interp.sample(performance.now(), this.myId);
    // Off the eyes the camera's centre ray and theirs differ, so the look sent (the shot, the head's
    // turn) is the eyes' at what the crosshair is on, from where the camera was last frame. A
    // rider's look is the body's they ride (sim/mounts.ts), which the crosshair is never on.
    const ridden = this.prediction.steed;
    this.aim = locked
      ? { yaw: this.input.yaw, pitch: this.input.pitch }
      : this.view.aim(
          eyeOf(ridden ?? this.prediction.state),
          this.camera.position,
          this.input.yaw,
          this.input.pitch,
          this.myId,
          targets(seated(sampled.players, this.shownKarts).filter((rp) => rp.id !== ridden?.id)),
          WORLD_STRUCTURES,
        );

    // After a long frame the ticks it covered are all sent, up to as many as the server waits for
    // (each stepped in its own place there); time past that is let go, and the server has stepped on.
    this.accumulator += Math.min(dt, TICK_DT * INPUT_WAIT_TICKS);
    while (this.accumulator >= TICK_DT) {
      this.accumulator -= TICK_DT;
      const frame = this.input.sampleFrame(
        this.prediction.nextSeq(),
        this.overlay.reading,
        this.itemActions(),
        this.interp.viewTick,
        this.prediction.state.riding ? 'drive' : classOf(this.prediction.state.avatar).keysApart ? 'fly' : 'walk',
      );
      if (!locked) {
        frame.yaw = this.aim.yaw;
        frame.pitch = this.aim.pitch;
      }
      frame.use = this.use;
      this.use = null;
      this.prediction.apply(frame);
      this.conn.send({ t: 'input', f: frame });
    }

    const decay = Math.pow(0.5, dt / CORRECTION_HALF_LIFE);
    this.correction.scaleInPlace(decay);
    for (const [id, c] of this.kartCorrections)
      if (this.prediction.karts.some((k) => k.id === id)) c.scaleInPlace(decay);
      else this.kartCorrections.delete(id);
    this.stepEase *= Math.pow(0.5, dt / STEP_EASE_HALF_LIFE);
    const self = this.prediction.state;
    const drawn = this.prediction.between(this.accumulator);
    // Every kart is drawn where it's predicted, between its ticks, each eased from its last
    // correction (the kart the player drives as they are), and whoever drives one sat in it. A
    // driver is where their kart is drawn, and their look turns with it.
    const between = this.prediction.kartsBetween(this.accumulator);
    const driven = (self.riding && between.find((k) => k.id === self.riding)) || null;
    const karts = between.map((k) => {
      const c = k === driven ? this.correction : this.kartCorrections.get(k.id);
      return c ? { ...k, pos: { x: k.pos.x + c.x, y: k.pos.y + c.y, z: k.pos.z + c.z } } : k;
    });
    this.shownKarts = karts;
    seated(sampled.players, karts);
    this.driving.follow(this.input, driven, dt);
    // Ridden (sim/mounts.ts), their body is moved by its rider's keys, so it's where the Room has
    // it, as everyone else is; and the body a rider rides is where they predict it, eased as they are.
    const carried = self.mounted?.as === 'steed' ? sampled.me : null;
    if (carried) this.correction.set(0, 0, 0);
    const steed = this.prediction.steed;
    const mount = steed ? sampled.players.findIndex((rp) => rp.id === steed.id) : -1;
    if (drawn.steed && mount >= 0) {
      const { x, y, z } = this.correction;
      const under = drawn.steed;
      sampled.players[mount] = { ...under, x: under.x + x, y: under.y + y, z: under.z + z };
    }
    const p = driven ? seatedAt(driven) : carried ? { x: carried.x, y: carried.y, z: carried.z } : drawn.me;
    const eye = new Vector3(p.x + this.correction.x, p.y + this.correction.y, p.z + this.correction.z);
    // The camera sits at the avatar's own eyes with its own width of view, easing there when the
    // look changes, and never up through a lintel or ceiling the body fits under.
    const worn = statureOf(self.avatar);
    this.stature = this.stature === null ? worn : this.stature + (worn - this.stature) * Math.min(1, dt / EYE_EASE);
    // A new class is seen its own way (a dragon from behind and above, by default).
    const cls = classOf(self.avatar).id;
    if (cls !== this.classId) {
      if (cls === 'asian-dragon') this.view.set('third');
      this.mobile.setClass(cls);
      this.classId = cls;
    }
    // Whether the room's game keeps them in the kart they drive: no way out is offered then.
    const kept = rulesOf(this.game).seated(this.game, this.myId);
    this.hud.setKeys(legendOf(self, kept, steed, !this.dead && this.wheel.offers(self)));
    this.mobile.setKart(driven);
    if (self.avatar !== this.look) {
      if (this.look) this.say(this.myId, 'enter');
      this.look = self.avatar;
      this.wantVoice(self.avatar, true);
    }
    // The look the player comes in as says its intro too, once the start press (ui/StartGate.ts)
    // has let sound play, with longer to arrive than a switch's: it is fetched among everything
    // else the world's first seconds send for.
    if (!this.introduced && !this.startGate.up) {
      this.introduced = true;
      const intro = take(VOICES[self.avatar].enter);
      if (intro) this.sfx.soon(intro, null, START_INTRO_LATE_MS, this.myId);
    }
    // A new look or a new item in hand takes the scope with it, as death does.
    const wearing = `${self.avatar} ${self.item?.id ?? ''}`;
    if (wearing !== this.wearing) {
      this.wearing = wearing;
      this.setScoped(false);
    }
    // Metres the eyes are above the body's eye point: sat in a kart, its feet on the seat, they're
    // down at the share of its height that stands out of it.
    const sat = !!self.riding || self.mounted?.as === 'rider';
    const lift = sat ? this.seatedEyes() - EYE_HEIGHT : (this.stature - 1) * EYE_HEIGHT;
    this.camera.minZ = Math.min(NEAR, this.stature * EYE_HEIGHT * NEAR_SHARE);
    // On its feet, the camera rides the ground (ride.ts) rather than the sim's feet; a change
    // between the two is eased like a step.
    if (this.lastPos) {
      const dx = p.x - this.lastPos.x;
      const dz = p.z - this.lastPos.z;
      const moved = Math.hypot(dx, dz);
      if (moved > 1e-4 && moved < SNAP_DISTANCE) this.walkDir = { x: dx / moved, z: dz / moved };
    }
    this.lastPos = { x: p.x, z: p.z };
    const feet = p.y - EYE_HEIGHT;
    const rides = cls === 'walker' && !this.dead && !self.climb && !self.riding && stands(self);
    const ground = () => rideGround(WORLD_STRUCTURES, p.x, p.z, this.walkDir, feet);
    const riding = rides ? asBody(self, WORLD_STRUCTURES, ground) - feet : null;
    if ((this.riding === null) !== (riding === null)) this.stepEase += (this.riding ?? 0) - (riding ?? 0);
    this.riding = riding;
    const above = lift + (riding ?? 0) + this.stepEase; // metres the camera's eyes are over the body's eye point
    if (!this.scoped) this.camera.fov = this.wornFov();
    // The bob follows the feet's own walk, so it fades out against a wall and stops in the air,
    // down the scope and in death; its dip is deepest as each step lands.
    const walking =
      !this.dead && !this.scoped && stands(self) ? Math.sqrt(Math.min(1, self.walk / walkSpeedOf(self.avatar))) : 0;
    this.bobbing += (walking - this.bobbing) * Math.min(1, dt / BOB_EASE);
    const dip =
      ((BOB * this.stature * this.bobbing) / 2) * (1 + Math.cos(2 * Math.PI * this.footsteps.phase(this.myId)));
    const room = above > 0 ? Math.max(eye.y, WORLD_STRUCTURES.ceilingAt(eye.x, eye.z, eye.y) - CEILING_GAP) : Infinity;
    const eyes = new Vector3(eye.x, Math.min(eye.y + above, room), eye.z);
    this.view.watching = this.lying || captive(self) || paired(self) || !!locked;
    this.view.place(
      this.camera,
      eyes,
      dip,
      this.input.yaw + this.swing,
      this.input.pitch,
      this.boom(),
      this.scoped,
      WORLD_STRUCTURES,
      dt,
    );
    this.kick *= Math.pow(0.5, dt / KICK_HALF_LIFE);
    if (this.kick < 1e-4) this.kick = 0;
    this.camera.rotation.set(this.input.pitch - this.kick, this.input.yaw + this.swing, 0);
    const directed = this.direction?.(sampled.players) ?? null;
    this.filmed = !!directed;
    const shot = directed ?? locked;
    if (shot) this.film(shot);
    const atEyes = this.view.atEyes && !shot;
    const centre = shot ? this.camera.position : eye;

    this.environment.setVisibility(shot ? (SIGHT / shot.sight) ** 2 : this.scoped ? SCOPED_FOG_SCALE : 1);
    if (this.daytime) {
      const scenery = this.staged ?? this.game.scenery;
      this.daytime.follow(scenery, this.tick, dt);
      this.environment.light(
        this.lighting
          .set(this.daytime.day, this.daytime.light, this.daytime.sun, this.daytime.moon)
          .under(MINES_AIR, minesDepth(this.camera.position) / MINES_AIR.deep),
      );
      this.podiums.show(this.lighting.day, this.lighting.shown);
      // Ice is underfoot as the room has it, and drawn once the ground is the day it lies on.
      WORLD_STRUCTURES.ice = iceAt(this.game.scenery, this.tick);
      const day = dayAt(scenery, this.tick);
      const drawn = this.daytime.day === day;
      const cover = DAYS[day].cover;
      if (cover) this.footsteps.expect(cover.footfall);
      this.environment.ice(drawn ? iceAt(scenery, this.tick) : null, drawn ? iceShift(scenery, this.tick) : null);
      this.environment.weather(scenery, this.tick);
      const growth = growthAt(scenery, this.tick);
      if (growth) for (const kind of Object.keys(PROPS) as PropKind[]) this.sfx.want(PROP_SOUNDS[kind]);
      this.props.follow(growth, this.tick);
      this.propsView.update(this.tick, dt, drawn);
      this.time = { hour: hourAt(scenery, this.tick), day: !isNightScenery(this.lighting.kind) };
      this.clock.set(this.time);
    }
    this.environment.update(dt, centre);
    this.strayBarrier.update(centre, this.environment.time);
    for (const object of this.sky) object.update(this.camera.position, this.lighting.clouds, this.environment.time);
    this.frost.update(dt, this.camera.position);
    this.interiors.update(this.camera, this.scoped ? this.scopeCone() : null);
    this.wallFrames.update(this.camera);
    const held = this.held;
    if (!held || locked) this.setScoped(false);
    this.viewmodel.show(held && !this.scoped && !this.dead && atEyes ? held.id : null, self.avatar);
    this.viewmodel.setFiring(self.firing);
    this.viewmodel.setGhost(self.ghost);
    this.viewmodel.swing(atEyes && !this.dead ? self.strike : null, strikeOf(self.avatar), dt);
    this.viewmodel.lick(atEyes && !this.dead ? self.tongue : null, tongueOf(self.avatar));
    this.viewmodel.update(dt);
    const showHint = held && !this.dead && !captive(self);
    // A driver on a mouse device, their hands empty, is told how to get out (unless Lakitu has
    // their kart: there's no getting out of his hands), and how their kart is going; on touch the
    // OUT button says the one, and there's no room for the other.
    const driving = !!self.riding && !this.dead && !IS_TOUCH;
    const free = driving && !kept && !this.prediction.kart?.rescue;
    // Riding or ridden (sim/mounts.ts), the way out of it is said where a kart's is, once there is one.
    const pair = self.mounted && self.mounted.as !== 'off' && canPart(self) && !this.dead ? self.mounted.as : null;
    const out = free
      ? actionHelp({ exit: KART_ACTIONS.exit }, device())
      : pair && !IS_TOUCH
        ? say(MOUNT_HINTS[pair], device())
        : null;
    this.hud.setItemHint(
      out ?? (showHint ? itemHint(held.id, this.scoped, classOf(self.avatar)) : ''),
      held && !ITEMS[held.id].own ? itemStats(held.id) : '',
      free ? 'kart' : out ? 'mount' : showHint ? held.id : '',
      held ? ITEMS[held.id].element : null,
    );
    const fuelMax = held && ITEMS[held.id].fuelSeconds;
    this.fuel.set(
      held && fuelMax && held.fuel !== null && !this.dead ? held.fuel / fuelMax : null,
      held ? ITEMS[held.id].element : null,
    );
    this.gearHud.set(this.dead ? null : self.gear);
    this.condition.set(this.dead ? 0 : self.chilled, !this.dead && captive(self));
    this.kartGauge.set(driving ? this.prediction.kartPace() : null);
    // Driving a kart off the map, or off the course it's held to, there's nothing to do but wait for
    // Lakitu (sim/vehicles/rescue.ts). On foot there, the Room bleeds hearts.
    const lost = !this.dead && self.riding ? this.prediction.kart : null;
    const outside =
      !this.dead &&
      !self.ghost &&
      !self.riding &&
      cls === 'walker' &&
      WORLD_GROUND.beyond({ ...self.pos, y: self.pos.y - EYE_HEIGHT });
    // A pickup touched at full health is left where it is (sim/pickups.ts), as a ghost leaves any.
    const full =
      !this.dead &&
      !self.ghost &&
      atFullHealth(self) &&
      sampled.pickups.some((pickup) => touchesPickup(pickup.kind, pickup, self.pos, EYE_HEIGHT));
    this.alert.hold(
      lost && lost.due !== null
        ? `you're off the ${stranded(lost, WORLD_GROUND) ? 'map' : 'track'}!\nLakitu's coming in ${tenths(lost.due)}s`
        : outside
          ? "you're out of bounds!\nget back on the map"
          : full
            ? "you're already at full health"
            : null,
    );
    this.commandHint.update(this.startGate.up, this.isBlocked());
    // While a game is played its HUD is the mode's to fill in; over its results, the standings.
    const showing =
      this.game.phase === 'playing'
        ? MODE_HUD[this.game.mode](this.game, {
            me: this.myId,
            tick: this.prediction.nextTick,
            karts,
          })
        : NOTHING;
    if (showing.starter && !this.hearsStart) {
      this.hearsStart = true;
      for (const id of Object.values(START_SOUNDS)) this.sfx.want(id);
    }
    this.starter.update(showing.starter, dt);
    const line = this.startGate.up ? null : this.standing(showing);
    if (!this.startGate.up) this.sayTeam();
    this.banner.set(line);
    // A look's own moves get their hint as the look is taken, once the start press
    // (ui/StartGate.ts) has let the player in to read it.
    // None while driving: a kart's keys are its own. And none on a touch screen while the game
    // has a line standing over the view: between them the two cover a small screen.
    const moves =
      self.riding || pair || this.startGate.up || (IS_TOUCH && line) ? [] : movesHelp(self.avatar, device());
    this.hud.setMoveHint(self.avatar.toUpperCase(), moves);
    // A game's results stand whole until its winners are shown off, then aside.
    const over = this.game.phase === 'results' || this.game.phase === 'ceremony';
    this.results.set(over ? resultsOf(rulesOf(this.game).standings(this.game), self.id) : showing.board, !!this.podium);
    this.scores.set(showing.scores);
    // Everyone else the player is shown, as the game has it: a mode can hide some from others.
    const shown = shownTo(this.game, self, sampled.players);
    const map = {
      me: { x: p.x, y: p.y, z: p.z, yaw: this.input.yaw },
      players: shown,
      cubes: sampled.cubes,
      track: this.track,
      scenery: this.lighting.kind,
    };
    this.minimap.update(map);
    this.trackPreview.set(showing.preview === null || this.startGate.up ? null : map, showing.preview ?? '');
    this.menu.sync({
      name: self.name,
      avatar: self.avatar,
      color: self.color,
      item: held?.id ?? null,
      gear: self.gear?.id ?? null,
      chilled: self.chilled > 0,
      ghost: self.ghost,
      shattered: self.dragon?.shattered ?? [],
      kart: self.riding ? (this.prediction.kart?.kart ?? null) : null,
    });

    // Everyone else there is to hear: a ghost is seen and makes no sound but to itself.
    const heard = sampled.players.filter((rp) => !rp.ghost);
    const { loops: stepLoops, treads } = this.footsteps.update(
      [
        {
          id: this.myId,
          pos: self.pos,
          walk: self.walk,
          avatar: self.avatar,
          grounded: !this.dead && stands(self),
          leap: self.leap,
          hop: self.hop,
          backflip: self.backflip,
          crouch: self.crouch,
          climbing: self.climb !== null,
          pound: self.pound !== null,
          floating: self.floating,
          falling: -self.vy,
          self: true,
        },
        ...heard.map((rp) => ({
          id: rp.id,
          pos: { x: rp.x, y: rp.y, z: rp.z },
          walk: rp.walk,
          avatar: rp.avatar,
          grounded: rp.grounded && !rp.dead,
          leap: rp.leap,
          hop: rp.hop,
          backflip: rp.backflip,
          crouch: rp.crouch,
          climbing: rp.climb !== null,
          pound: rp.pound !== null,
          floating: rp.floating,
          self: false,
        })),
      ],
      dt,
    );
    for (const { id, avatar, at, heading, foot } of treads) {
      if (id === this.myId && self.ghost) continue;
      const print = footprintOf(avatar, at, heading, foot);
      this.environment.tread(print.feet, heading, print.length);
    }
    this.pounding(
      this.myId,
      self.avatar,
      self.pound?.stage ?? null,
      self.pos,
      self.pound ? self.pound.from - self.pos.y : 0,
    );
    this.striking(this.myId, self.avatar, self.strike, self.pos);
    this.licking(this.myId, self.tongue, self.pos);
    this.eating(this.myId, this.dead ? null : self.eaten, self.pos);
    this.mounting(self, self.pos);
    for (const rp of heard) {
      const at = { x: rp.x, y: rp.y, z: rp.z };
      this.pounding(rp.id, rp.avatar, rp.pound, at, rp.poundHeight);
      this.striking(rp.id, rp.avatar, rp.strike, at);
      this.licking(rp.id, rp.tongue, at);
      this.eating(rp.id, rp.dead ? null : rp.eaten, at);
      this.mounting(rp, at);
    }
    // Karts are drawn before bodies, so a driver sits in their kart where it's drawn this frame.
    this.driving.draw(karts, dt);
    this.rescuers.update(karts, this.camera.position, dt);
    // In Lakitu's hands the view closes to a circle on its driver's head and opens from it again.
    // The seconds into the tick to come run it on between a rescue's ticks, as they do the kart.
    const seat = self.riding ? this.driving.seatOf(self.riding) : null;
    const shut = driven?.rescue && !this.dead ? shutAt(driven.rescue.t + this.accumulator) : 0;
    const head = shut > 0 && seat ? new Vector3(seat.at.x, seat.at.y + this.seatedEyes(), seat.at.z) : null;
    this.iris.set(shut, head, this.camera);
    // What's heard of a kart is sent for as the first is seen, to be here by its first knock, and a
    // look's cry at a boost as it's first seen driving one.
    if (karts.length > 0 && !this.hearsKarts) {
      this.hearsKarts = true;
      for (const id of Object.values(KART_SOUNDS)) this.sfx.want(id);
    }
    for (const k of karts) {
      const driver = k.driver === this.myId ? self.avatar : k.driver && this.avatars.get(k.driver)?.kind;
      if (!driver || this.drivers.has(driver)) continue;
      this.drivers.add(driver);
      for (const id of VOICES[driver].boost ?? []) this.sfx.want(id);
    }
    const readers = new Map<string, number>();
    const seen = new Set<string>();
    for (const rp of sampled.players) {
      seen.add(rp.id);
      if (rp.reading) readers.set(rp.reading, (readers.get(rp.reading) ?? 0) + 1);
    }
    // A rider is drawn after everyone else, so they sit on the saddle of the body they ride as it's
    // drawn this frame.
    const astride = (body: { mounted: Mounted | null }) => body.mounted?.as === 'rider';
    const own = () => this.updateOwnAvatar(drawn.me, { x: eye.x, y: p.y + this.correction.y, z: eye.z }, held, carried);
    for (const rp of sampled.players) if (!astride(rp)) this.drawOther(rp);
    if (!astride(self)) own();
    for (const rp of sampled.players) if (astride(rp)) this.drawOther(rp);
    if (astride(self)) own();
    for (const [id, avatar] of this.avatars) if (!seen.has(id)) avatar.hide();
    this.pins.update(shown, this.camera, this.canvasEl);
    this.conn.voice?.update(p, this.input.yaw, sampled.players);
    this.nameTags.update(shown, this.camera, this.canvasEl, this.conn.voice?.speaking);
    const sight = shot ? shot.sight : this.scoped ? SCOPED_SIGHT : SIGHT;
    this.damageNumbers.update(dt, this.camera, this.canvasEl, sight, (id) => {
      if (id === this.myId) {
        if (atEyes || !this.view.showsBody) return [inView(this.camera)];
        return spotsOn({ ...self, x: eye.x, y: eye.y, z: eye.z });
      }
      const rp = sampled.players.find((o) => o.id === id);
      if (rp) return spotsOn(rp);
      const kart = karts.find((k) => k.id === id);
      return kart ? [{ ...kart.pos, y: kart.pos.y + bodyOf(kart).height }] : [];
    });
    this.bubble.update(this.camera, this.canvasEl);
    this.captionBubble.update(this.camera, this.canvasEl);
    this.areaTitle.update(p);

    this.loader.update(centre.x, centre.z);
    this.models.update();
    this.updateHover();
    // Red crosshair when a shot from here would land: same maths the server will run.
    const me = this.prediction.state;
    const hit =
      !!held &&
      !this.dead &&
      this.canFire() &&
      resolveFire(
        ITEMS[held.id],
        { ...me, yaw: this.aim.yaw, pitch: this.aim.pitch },
        targets(sampled.players),
        WORLD_STRUCTURES,
      ).length > 0;
    this.mobileActions.update({
      hot: !!this.hovered,
      item: held?.id ?? null,
      scoped: this.scoped,
      canFire: this.canFire(),
      climbing: !!self.climb,
      driving: !!self.riding,
      equips: !this.dead && this.wheel.offers(self),
      out: self.riding ? !kept : !!pair,
      move: this.dead || self.riding || carried ? null : this.ownMove(steed ?? self),
    });
    if (hit !== this.canHit) {
      this.canHit = hit;
      this.hud.setCrosshairTarget(this.canHit);
    }
    this.sfx.listen(this.camera.position, this.input.yaw);
    const living: Living[] = [
      ...(this.dead ? [] : [{ id: this.myId, avatar: self.avatar, at: self.pos, risen: self.dragon?.risen ?? null }]),
      ...sampled.players.flatMap((rp) =>
        rp.dead || rp.ghost
          ? []
          : [{ id: rp.id, avatar: rp.avatar, at: { x: rp.x, y: rp.y, z: rp.z }, risen: rp.dragon?.risen ?? null }],
      ),
    ];
    this.cryOut(living);
    this.sfx.setMusic(this.conductor.update(this.game, this.myId, living, this.camera.position));
    this.nowPlaying.set(this.conductor.playing);
    this.sfx.setLoops([
      ...loopsOf({ ...self, item: self.item?.id ?? null, gear: self.gear?.id ?? null, dead: this.dead }).map((id) => ({
        key: this.myId,
        id,
        at: null,
      })),
      ...heard.flatMap((rp) => loopsOf(rp).map((id) => ({ key: rp.id, id, at: rp }))),
      ...karts.flatMap((k) => this.kartLoops(k)),
      ...stepLoops,
    ]);
    this.pickups.update(
      sampled.pickups,
      sampled.players.filter((rp) => rp.dead),
    );
    for (const cs of sampled.cubes) {
      const cube = this.cubeFor(cs.id);
      if (!cube) continue;
      cube.setReaders(readers.get(cs.id) ?? 0);
      cube.update(cs);
    }
  }

  // The mesh of a cube the room has, made the first time it's sent.
  private cubeFor(id: string): CubeMesh | null {
    const made = this.cubes.get(id);
    if (made) return made;
    const content = CUBES.find((c) => c.id === id);
    if (!content) return null;
    const cube = new CubeMesh(this.engine, content);
    this.cubes.set(id, cube);
    this.cubeByMesh.set(cube.mesh.name, cube);
    return cube;
  }

  // What's heard of kart `k` this frame: its loops, flat for the one the player drives (keyed apart,
  // so getting in or out crosses over between the two) and from where it is for any other, those
  // within earshot only, so a room full of karts costs the few that are near.
  private kartLoops(k: Kart): { key: string; id: SoundId; at: Vec3 | null; level: number; rate: number }[] {
    const mine = k.driver === this.myId;
    const away = Vector3.Distance(this.camera.position, new Vector3(k.pos.x, k.pos.y, k.pos.z));
    return kartLoops(k)
      .filter((loop) => mine || heard(loop.id, away) > 0)
      .map((loop) => ({ ...loop, key: mine ? `${k.id}:driven` : k.id, at: mine ? null : k.pos }));
  }

  // Every dragon with a voice rises out of the ground with its cry, kept trying until the recording
  // has arrived, and heard again from the same player's next rise.
  private cryOut(living: Living[]): void {
    for (const body of living) {
      const voice = voiceOf(body.avatar);
      if (!voice || body.risen === null) continue;
      if (body.risen) this.cried.delete(body.id);
      else if (!this.cried.has(body.id) && this.sfx.call(voice.cry, body.at)) this.cried.add(body.id);
    }
  }

  // The player's own body: where prediction has it (its eye point `at`, corrected but not trailing a
  // step like the camera), turned to the look sent. Drawn in third person, and from the eyes only
  // where the body goes on behind them without the head (a dragon's).
  // Draws the player's own body at `at`: `body`, as they predict it between its ticks, or `carried`, as
  // the Room has it, while someone else's keys move it.
  private updateOwnAvatar(body: RemotePlayer, at: Vec3, held: ItemState | null, carried: RemotePlayer | null): void {
    const self = this.prediction!.state;
    let avatar = this.ownAvatar;
    if (!avatar || avatar.kind !== self.avatar || (avatar.color !== undefined && avatar.color !== self.color)) {
      avatar = this.ownAvatar = createAvatar(this.engine, self, avatar);
      avatar.scaleWeapons(OWN_WEAPON_SCALE);
    }
    const own: Avatar = avatar;
    const shown = this.view.showsBody;
    if (this.filmed || (!shown && !own.setHeadless)) {
      own.hide();
      return;
    }
    own.setHeadless?.(!shown);
    const predicted = () => ({
      ...body,
      yaw: this.aim.yaw,
      pitch: this.aim.pitch,
      item: held?.id ?? null,
      grounded: stands(self),
    });
    own.update(
      { ...(carried ?? predicted()), ...at, dead: this.dead },
      this.footsteps.phase(this.myId),
      this.seatOf(self),
    );
  }

  // Draws someone else as they were sampled, in the avatar of the body and look they have now.
  private drawOther(rp: RemotePlayer): void {
    // In a new body (sim/types.ts `body`), they're another avatar: the last goes, in a poof if it lay dead.
    if ((this.bodies.get(rp.id) ?? rp.body) !== rp.body) this.dropAvatar(rp.id);
    this.bodies.set(rp.id, rp.body);
    let avatar = this.avatars.get(rp.id);
    // A new look, or a new colour on the figure that wears it, is a new avatar.
    const was = avatar?.kind;
    if (!avatar || was !== rp.avatar || (avatar.color !== undefined && avatar.color !== rp.color)) {
      avatar = createAvatar(this.engine, rp, avatar ?? null);
      this.avatars.set(rp.id, avatar);
      this.wantVoice(rp.avatar, false);
    }
    // A look's intro is said as its player comes in wearing it and as they switch to it.
    const joined = this.arriving.get(rp.id);
    this.arriving.delete(rp.id);
    const arrived = joined !== undefined && performance.now() - joined < JOIN_INTRO_MS;
    if (arrived || (was && was !== rp.avatar)) this.say(rp.id, 'enter');
    avatar.update(rp, this.footsteps.phase(rp.id), this.seatOf(rp));
  }

  // What a body sits on, as it's drawn this frame: the seat of the kart it drives, or the saddle of
  // whoever it rides (sim/mounts.ts).
  private kartCorrection(id: string): Vector3 {
    let c = this.kartCorrections.get(id);
    if (!c) this.kartCorrections.set(id, (c = new Vector3()));
    return c;
  }

  private seatOf(body: { riding: string | null; mounted: Mounted | null }): Seat | Saddle | null {
    if (body.riding) return this.driving.seatOf(body.riding);
    if (body.mounted?.as !== 'rider') return null;
    const steed = body.mounted.with === this.myId ? this.ownAvatar : this.avatars.get(body.mounted.with);
    return steed?.saddle ?? null;
  }

  private updateHover(): void {
    // A door or a toy in reach of the look is used by a click; say so while the crosshair is on one.
    const me = this.prediction?.state;
    const look = lookVector(this.aim.yaw, this.aim.pitch);
    const uses = !!me && !this.dead && !me.ghost;
    const door = uses ? WORLD_STRUCTURES.doorAt(me.pos, look, DOOR_REACH) : null;
    const toy = uses && !door ? (TOYS.at(WORLD_STRUCTURES, me.pos, look)?.id ?? null) : null;
    const does = door ? `${WORLD_STRUCTURES.isOpen(door) ? 'shut' : 'open'} the door` : toy && TOY_PLAYS[toy].click;
    this.hitNotice.prompt(
      does ? (device() === 'touch' ? `tap to ${does}` : say(`{select} to ${does}`, device())) : null,
    );
    if (toy && toy !== this.hoveredUse) this.sfx.want(TOY_PLAYS[toy].sound);
    this.hoveredUse = door ?? toy;
    let nextCube: CubeMesh | null = null;
    let nextSky: SkyObject | null = null;
    let nextCaption: Caption | null = null;
    if (!this.isBlocked()) {
      const ray = new Ray(this.camera.position, this.camera.getForwardRay().direction, HOVER_RANGE);
      // What a name says is there to point at, less what's drawn over it and not meant to be (an old
      // screen's pass over a frame, a frame's border): a predicate of its own skips the pickable check.
      const hit = this.engine.scene.pickWithRay(ray, (mesh) => mesh.isPickable && /^(cube|frame)-/.test(mesh.name));
      // Structures aren't pickable; anything behind one is hidden by it.
      const blocked =
        !!hit?.pickedMesh && WORLD_STRUCTURES.raycast(ray.origin, ray.direction, hit.distance) < hit.distance;
      if (hit?.pickedMesh && !blocked) {
        if (hit.distance <= CUBE_SELECT_RANGE) nextCube = this.cubeByMesh.get(hit.pickedMesh.name) ?? null;
        if (hit.distance <= CAPTION_RANGE) nextCaption = this.captions.get(hit.pickedMesh.name) ?? null;
      }
      // The sky is behind everything: one of its objects is pointed at with nothing in the look's way.
      const open =
        !hit?.pickedMesh && WORLD_STRUCTURES.raycast(ray.origin, ray.direction, SCOPED_SIGHT) >= SCOPED_SIGHT;
      if (open) nextSky = this.sky.find((object) => object.under(ray.direction)) ?? null;
    }
    if (nextCube !== this.hovered) {
      this.hovered?.setHovered(false);
      nextCube?.setHovered(true);
      this.hovered = nextCube;
    }
    if (nextSky !== this.hoveredSky) {
      this.hoveredSky?.setHovered(false);
      nextSky?.setHovered(true);
      this.hoveredSky = nextSky;
      if (nextSky) this.bubble.hover(nextSky.content.line, nextSky.anchor());
      else this.bubble.release();
    }
    if (nextCaption) this.captionBubble.hover(nextCaption.line, nextCaption.above);
    else if (this.hoveredCaption) this.captionBubble.release();
    this.hoveredCaption = nextCaption;
    this.hud.setCrosshairHot(!!nextCube || !!nextSky || !!nextCaption || !!toy);
  }

  // Holds the world in a `day` at an hour whatever the room says: night, full day, or `at` seconds
  // into the clock's turn, from where it runs on.
  stage(day: DayId, at: 'night' | 'day' | number, seed = 0): void {
    const time = typeof at === 'number' ? clockAt(at, this.tick) : heldAt(at === 'night' ? 0 : 12);
    this.staged = { day, time, seed };
    this.daytime = new Daytime(this.staged, this.tick);
  }

  showSkyObjects(visible: boolean): void {
    for (const object of this.sky) object.mesh.setEnabled(visible);
  }

  // Hands the camera to a film (film/Director.ts), or back to the player with null. While it's
  // filmed, the player's own body and hands aren't drawn, the world streams in round the camera, and
  // every tick of the film's clock is a frame drawn.
  direct(direction: Direction | null): void {
    this.direction = direction;
    this.engine.everyTick = !!direction;
  }

  // The podium the room's game is showing its winners off on, or null: everyone watches it from
  // its one camera for as long as it does.
  private get podium(): Podium | null {
    const { phase, podium } = this.game;
    return phase === 'ceremony' && podium !== null ? PODIUMS[podium] : null;
  }

  private ceremonyShot(podium: Podium): Shot {
    const { from, at, fov } = podiumCamera(podium);
    return { from, to: at, fov: screenFov((fov * Math.PI) / 180, this.aspect()), sight: SIGHT };
  }

  // The shot the player's camera is locked to, or null: free, their own to turn. While it's locked
  // the keys walk and turn the body across its picture (`InputManager.fixedCamera`), their own
  // drawn for them to see it by, and nothing is scoped. Only a ceremony locks it.
  private get lockedCamera(): Shot | null {
    const podium = this.podium;
    return podium && this.ceremonyShot(podium);
  }

  private film(shot: Shot): void {
    const { from, to } = shot;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    this.camera.position.set(from.x, from.y, from.z);
    this.camera.rotation.set(Math.atan2(-dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0);
    this.camera.fov = shot.fov;
  }

  // A frame drawn with no time passing, so nothing in the world moves: the film's held clock.
  redraw(): void {
    this.engine.engine.beginFrame();
    this.frame(0);
    this.engine.scene.render();
    this.engine.engine.endFrame();
  }

  // Whether everything wanted round the camera has been built or fetched.
  get loaded(): boolean {
    return this.loader.settled;
  }

  // Exposed for the end-to-end test.
  setLook(yaw: number, pitch = 0): void {
    this.input.yaw = yaw;
    this.input.pitch = pitch;
  }

  debug(): {
    id: string;
    pos: { x: number; y: number; z: number };
    remotes: { id: string; name: string; x: number; y: number; z: number }[];
    sky: string[]; // the sky objects' ids
    frost: number; // cells frosted over
    audio: { sounds: number; music: number }; // bytes of decoded audio held
  } {
    const remotes = seated(this.interp.sample(performance.now(), this.myId).players, this.shownKarts).map((p) => ({
      id: p.id,
      name: p.name,
      x: p.x,
      y: p.y,
      z: p.z,
    }));
    const sky = this.sky.map((s) => s.content.id);
    return {
      id: this.myId,
      pos: { ...(this.prediction?.state.pos ?? { x: 0, y: 0, z: 0 }) },
      remotes,
      sky,
      frost: WORLD_STRUCTURES.frost.size,
      audio: this.sfx.decodedBytes(),
    };
  }
}

// How each of a pair ends the ride (sim/mounts.ts), as `say` reads it.
const MOUNT_HINTS = { rider: '{exit} to get off', steed: '{exit} to shake them off' };

// The hint bar's text. A look's own weapon (a dragon's breath) is its name alone: a click fires it
// as anywhere, and the look's keys are in the legend. A scope-only weapon leads with the step
// that's missing; a class with actions of its own has them after the item's. On touch, where the
// buttons say the rest, that step is all it says.
function itemHint(id: ItemId, scoped: boolean, cls: ClassSpec): string {
  const parts = [ITEMS[id].name.toUpperCase()];
  if (ITEMS[id].own) return parts[0];
  const on = device();
  const all = on !== 'touch';
  if (ITEMS[id].fireNeedsScope && !scoped)
    parts.push(say(all ? '{scope} to scope, then {shoot} to shoot' : '{scope} to shoot', on));
  else if (all) parts.push(actionHelp(ITEMS[id].actions, on, ' · '));
  const own = all ? actionHelp(cls.actions, on) : '';
  if (own) parts.push(own);
  return parts.join(' · ');
}

// Metres the camera hangs behind whoever wears `avatar` in third person.
function boomLength(avatar: RemotePlayer['avatar']): number {
  const boom = boomOf(avatar);
  return Math.hypot(boom.back, boom.right, boom.up);
}

// A kart's wrenches, as a life of them in a row (Hearts), however many its row in KARTS gives it.
const WRENCHES: LifeSpec = { hearts: KARTS.standard.wrenches, row: 5, sprite: 'wrench' };

// How the death screen says a kill was done, where it isn't a shot.
const KILLED_BY: Partial<Record<KillItem, string>> = { kart: 'run over', explosion: 'blown up' };
// What a prop is called, as the death screen says what its player ran into.
const PROP_NAMES: Record<PropKind, string> = { icicle: 'an icicle' };

// Takes up a reconcile's move of something drawn eased, `by`, into its correction `c`, which dies
// away: a move further than `snap` is a jump, drawn at once.
function ease(c: Vector3, by: Vec3, snap: number): void {
  const dist = Math.hypot(by.x, by.y, by.z);
  if (dist > snap) c.set(0, 0, 0);
  else if (dist > 1e-4) c.addInPlace(new Vector3(by.x, by.y, by.z));
}

// `players` with whoever drives one of `karts` sat in it where it's drawn, not where the snapshot
// had them: karts are predicted, everyone else drawn behind.
function seated(players: RemotePlayer[], karts: Kart[]): RemotePlayer[] {
  for (const rp of players) {
    const k = rp.riding ? karts.find((kart) => kart.id === rp.riding) : undefined;
    if (k) Object.assign(rp, seatedAt(k));
  }
  return players;
}

function targets(players: RemotePlayer[]) {
  return players.map((p) => ({
    id: p.id,
    pos: { x: p.x, y: p.y, z: p.z },
    dead: p.dead,
    ghost: p.ghost,
    avatar: p.avatar,
    dragon: p.dragon,
    riding: p.riding,
    mounted: p.mounted,
  }));
}

// Whether a move timed in seconds since it began (`t`, null out of one) is seen to begin now, by
// how far into one `id` was last `seen`.
function began(seen: Map<string, number>, id: string, t: number | null): boolean {
  const was = seen.get(id);
  if (t === null) seen.delete(id);
  else seen.set(id, t);
  return t !== null && (was === undefined || t < was);
}

// Seconds left to a tenth, never 0 while there are any.
function tenths(seconds: number): string {
  return (Math.ceil(seconds * 10 - 1e-6) / 10).toFixed(1);
}

// An angle brought within [-π, π].
function wrapAngle(a: number): number {
  return a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
}

// Where on a body, its eye point at `p`, what a hit took falls from: a walker's chest, or what stands
// out of a seat of it, or all down a dragon.
function spotsOn(p: Vec3 & Pick<RemotePlayer, 'avatar' | 'riding' | 'dragon'>): Vec3[] {
  const at = { x: p.x, y: p.y, z: p.z };
  if (p.dragon) {
    const spots = [at];
    const { spine } = p.dragon;
    for (let i = 0; i < spine.length; i += 3) spots.push({ x: spine[i], y: spine[i + 1], z: spine[i + 2] });
    return spots;
  }
  const top = AVATARS[p.avatar].hitbox.top * (p.riding ? SEATED : 1);
  return [{ ...at, y: p.y - EYE_HEIGHT + top * CHEST }];
}

// Where what a hit took off the player falls through their own view, seen from the eyes.
function inView(camera: UniversalCamera): Vec3 {
  const at = new Vector3(0, -OWN_HIT.under, OWN_HIT.ahead);
  const { x, y, z } = Vector3.TransformCoordinates(at, camera.getWorldMatrix());
  return { x, y, z };
}

// A kart's wrenches as its driver's row on the roster shows them; null with no kart.
function wrenchesOf(kart: Kart | undefined): Wrenches | null {
  return kart ? { wrenches: kart.wrenches, full: KARTS[kart.kart].wrenches } : null;
}
