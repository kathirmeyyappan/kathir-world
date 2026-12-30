// Static scenery: the ground's slab, its floor and the kerb along its edge built a chunk at a time
// (Floor.ts) and streamed in by the loader, the ground past the edge OUTSIDE_HEIGHT below as one
// plane under it all, all three drawn by one shader; and the sky. Each is drawn as the world's
// lighting has it this frame (scenery/days.ts): in Retro the ground gridded under stars, by day painted as
// the day's ground under its sun and clouds, and the fog and the lights with them. Sky billboards
// live in SkyObject.ts.
import {
  Color3,
  Effect,
  Mesh,
  MeshBuilder,
  RawTexture,
  ShaderMaterial,
  Texture,
  Vector2,
  Vector3,
  Vector4,
  VertexData,
  type Scene,
} from '@babylonjs/core';
import {
  CHUNK,
  DAY_IDS,
  isNightScenery,
  retroLightsAt,
  ICE,
  OUTSIDE_HEIGHT,
  ROAD_WIDTH,
  SIGHT,
  STEP_UP,
  isUnevenFloor,
  offRoad,
  type DayId,
  type Ground,
  type Ice,
  type Raised,
  type Road,
  type Scenery,
  type Shift,
  type Structures,
  type Track,
  type Vec3,
} from '@world/shared';
import { BASE_FOG_DENSITY, Engine } from './Engine';
import { COVER_VERTEX, GROUND_FRAGMENT, GROUND_VERTEX, SKY_FRAGMENT, SKY_VERTEX } from './shaders';
import { floorChunk } from './Floor';
import { around, type Loader } from './Loader';
import { Quads } from './Quads';
import { RISEN_SIDE, over, raisedGround } from './RaisedGround';
import type { Bed } from './Marks';
import { Prints } from './Prints';
import { topCaked } from './Structures';
import { TireTrack, TireTracks } from './TireTracks';
import { dugOut, type Flat } from './hollows';
import { HILL_SIDE } from './mines/look';
import { nudge, roadPaint } from './RoadPaint';
import { roadsMask, trackMask, type RoadMask } from './RoadMasks';
import { AirField, STILL, fallingAt } from './scenery/Air';
import { cake } from './scenery/Caps';
import { CoverField } from './scenery/Cover';
import { DAYS, Lighting, type Cover, type Day, type Soft } from './scenery/days';

// The ground shader's `side` for the slab's meshes, which carry each vertex's own (Floor.ts).
const SIDE_PER_VERTEX = -1;
const BARE_FLOOR = 0.001; // metres from the floor's own height a footing is the floor within
// The sand of the world's own dune, by day and by night, which nothing lights (Structures.ts).
const SAND: Soft = { footfall: 'crunch', print: [0.79, 0.68, 0.44] };
const UNLIT = Color3.White();
const OUTSIDE_TILES = 16; // across the ground past the edge
const FOG_HALF_LIFE = 0.12; // seconds, for the scope's fog change

const ENVIRONMENTS = new WeakMap<Scene, Environment>();

// The scene's environment, if it has one: the world's has, the menu's preview of the player has not.
export function environmentOf(scene: Scene): Environment | null {
  return ENVIRONMENTS.get(scene) ?? null;
}

export class Environment {
  private readonly materials: ShaderMaterial[] = [];
  private readonly grounds: ShaderMaterial[] = []; // the floor's, the ground's past the edge, the kerb's and any ripple's
  private fogScale = 1;
  private fogTarget = 1;
  private readonly bounds;
  private readonly span: number;
  private readonly outside: Mesh;
  private laid: [x: number, z: number] = [NaN, NaN]; // the tile it's laid round
  time = 0; // seconds the sky and the ground have run: their shaders' clock
  private readonly iced = new Vector4(); // the ground's `ice`
  private readonly ponds = new Vector3(); // and a cover's `ponds`
  private lies: Shift | null = null; // where an icy day's ice may lie
  // What each day with a cover has heaped on the grounds round the player.
  private readonly covers = new Map<DayId, CoverField>();
  private readonly airs = new Map<DayId, AirField>();
  private falling = STILL; // how the day's air is falling
  private readonly capsColour = new Color3();
  // What feet and tires have left in what's soft, each from the first of them.
  private prints: Prints | null = null;
  private tireTracks: TireTracks | null = null;
  private readonly caked = new Map<number, boolean>(); // whether a day cakes a piece's top, by the piece, for each asked about
  private readonly eye = new Vector3(); // where the camera is
  // The track in play as the ground's shader reads it (RoadMasks.ts), and where its corner is; with
  // no track, a picture of nowhere, for the shader to have one bound.
  private track: { picture: RawTexture; corner: Vector2 } | null = null;
  private readonly noTrack: RawTexture;
  // Every road, read the same way, with where the dashes down their middles fall: what a day's
  // ground paints its roads from.
  private readonly roads: { picture: RawTexture; dashes: RawTexture; corner: Vector2 };
  private readonly sky: ShaderMaterial;
  private lighting = new Lighting();

  constructor(
    private readonly engine: Engine,
    private readonly ground: Ground,
    private readonly structures: Structures,
    private readonly loader: Loader,
    roads: readonly Road[] = [],
  ) {
    ENVIRONMENTS.set(engine.scene, this);
    this.bounds = ground.bounds;
    this.span = Math.max(this.bounds.maxX - this.bounds.minX, this.bounds.maxZ - this.bounds.minZ);
    Effect.ShadersStore['worldGroundVertexShader'] = GROUND_VERTEX;
    Effect.ShadersStore['worldGroundFragmentShader'] = GROUND_FRAGMENT;
    Effect.ShadersStore['worldCoverVertexShader'] = COVER_VERTEX;
    Effect.ShadersStore['worldSkyVertexShader'] = SKY_VERTEX;
    Effect.ShadersStore['worldSkyFragmentShader'] = SKY_FRAGMENT;
    this.noTrack = RawTexture.CreateRGBATexture(
      new Uint8Array([255, 0, 255, 0]),
      1,
      1,
      engine.scene,
      false,
      false,
      Texture.NEAREST_SAMPLINGMODE,
    );
    const mask = roadsMask(
      roads,
      ground.parts.filter((part) => part.kind === 'disc'),
    );
    this.roads = {
      picture: this.picture(mask, mask.data),
      dashes: this.picture(mask, mask.dashes),
      corner: new Vector2(mask.x, mask.z),
    };
    this.outside = this.createOutside();
    this.createGround(loader);
    this.createRaised(
      loader,
      roads.map((road) => road.raised).filter((lengths) => lengths.length > 0),
    );
    this.createPaint(roads);
    this.sky = this.createSky();
    this.light(this.lighting);
  }

  // The roads painted on the floor (RoadPaint.ts): drawn after everything solid, over the floor
  // it lies in, and writing no depth, so each of its triangles covers the ones before it.
  private createPaint(roads: readonly Road[]): void {
    if (roads.length === 0) return;
    const material = this.groundMaterial('paint', RISEN_SIDE, { last: true });
    material.disableDepthWrite = true;
    nudge(material);
    const mesh = new Mesh('road-paint', this.engine.scene);
    roadPaint(roads).data().applyToMesh(mesh);
    mesh.isPickable = false;
    mesh.material = material;
    mesh.freezeWorldMatrix();
  }

  // A road mask's bytes as a picture the shader reads texel by texel.
  private picture(mask: RoadMask, bytes: Uint8Array): RawTexture {
    const picture = RawTexture.CreateRGBATexture(
      bytes,
      mask.width,
      bytes.length / 4 / mask.width,
      this.engine.scene,
      false,
      false,
      Texture.NEAREST_SAMPLINGMODE,
    );
    picture.wrapU = picture.wrapV = Texture.CLAMP_ADDRESSMODE;
    return picture;
  }

  // The ground past the edge as one plane under everything but what's dug out of the ground, hidden
  // by the slab wherever the floor is.
  private createOutside(): Mesh {
    const outside = new Mesh('outside-ground', this.engine.scene);
    outside.isPickable = false;
    outside.material = this.groundMaterial('outside-ground', 1);
    outside.alwaysSelectAsActiveMesh = true;
    return outside;
  }

  // It's in tiles (one triangle across the whole world interpolates depth coarsely far off), laid
  // round the tile the camera is in, so it reaches the horizon however far out anyone goes.
  private layOutside(x: number, z: number): void {
    const size = (this.span * 6) / OUTSIDE_TILES;
    const [tx, tz] = [Math.floor(x / size), Math.floor(z / size)];
    if (tx === this.laid[0] && tz === this.laid[1]) return;
    this.laid = [tx, tz];
    const data = new VertexData();
    const [positions, normals, uvs, indices] = [[], [], [], []] as number[][];
    const half = OUTSIDE_TILES / 2;
    for (let i = tx - half; i <= tx + half; i++)
      for (let j = tz - half; j <= tz + half; j++) {
        const [x0, x1, z0, z1] = [i * size, (i + 1) * size, j * size, (j + 1) * size];
        const tile: Flat = [
          [x0, z0],
          [x1, z0],
          [x1, z1],
          [x0, z1],
        ];
        for (const piece of dugOut(tile, this.ground.hollows)) {
          const first = positions.length / 3;
          for (const [px, pz] of piece) {
            positions.push(px, OUTSIDE_HEIGHT, pz);
            normals.push(0, 1, 0);
            uvs.push(0, 0);
          }
          for (let k = 2; k < piece.length; k++) indices.push(first, first + k - 1, first + k);
        }
      }
    Object.assign(data, { positions, normals, uvs, indices }).applyToMesh(this.outside, true);
  }

  // Each slab a chunk at a time: a chunk's floor and kerb, built when the loader gets to it and
  // stood at its slab's height.
  private createGround(loader: Loader): void {
    const scene = this.engine.scene;
    const { structures } = this;
    const slabMat = this.groundMaterial('slab', SIDE_PER_VERTEX);
    for (const slab of this.ground.slabs) {
      const b = slab.bounds;
      for (let cx = Math.floor(b.minX / CHUNK); cx <= Math.floor(b.maxX / CHUNK); cx++)
        for (let cz = Math.floor(b.minZ / CHUNK); cz <= Math.floor(b.maxZ / CHUNK); cz++) {
          const box = { minX: cx * CHUNK, maxX: (cx + 1) * CHUNK, minZ: cz * CHUNK, maxZ: (cz + 1) * CHUNK };
          if (slab.partsIn(box).length === 0) continue;
          let mesh: Mesh | null = null;
          loader.add({
            x: (cx + 0.5) * CHUNK,
            z: (cz + 0.5) * CHUNK,
            r: (CHUNK * Math.SQRT2) / 2,
            load: function* () {
              const data = yield* floorChunk(slab, structures, cx, cz);
              if (!data) return;
              mesh = new Mesh(`slab-${slab.top}-${cx},${cz}`, scene);
              data.applyToMesh(mesh);
              mesh.position.y = slab.top;
              mesh.isPickable = false;
              mesh.material = slabMat;
              mesh.freezeWorldMatrix();
            },
            unload: () => {
              mesh?.dispose();
              mesh = null;
            },
          });
        }
    }
  }

  // The lengths of road that are the floor risen, each road's one mesh in the floor's look, built
  // when the loader gets to it.
  private createRaised(loader: Loader, roads: readonly (readonly Raised[])[]): void {
    if (roads.length === 0) return;
    const scene = this.engine.scene;
    const material = this.groundMaterial('risen', RISEN_SIDE);
    roads.forEach((lengths, i) => {
      let mesh: Mesh | null = null;
      loader.add({
        ...around(lengths.map(over)),
        load: function* () {
          const quads = new Quads();
          for (const length of lengths) {
            raisedGround(length, quads);
            yield;
          }
          mesh = new Mesh(`risen-${i}`, scene);
          quads.data().applyToMesh(mesh);
          mesh.isPickable = false;
          mesh.material = material;
          mesh.freezeWorldMatrix();
        },
        unload: () => {
          mesh?.dispose();
          mesh = null;
        },
      });
    });
  }

  // Shows the cover of the day the world reads as (scenery/Cover.ts), made the first time its day
  // is drawn, and hides every other: each drawn after everything solid, which it's hidden by and
  // hides, and writing no depth.
  private showCover(): void {
    const kind = this.lighting.kind;
    const cover = this.cover;
    if (!isNightScenery(kind) && cover && !this.covers.has(kind)) {
      const material = this.groundMaterial(`cover-${kind}`, 0, { last: true, vertex: 'worldCover' });
      material.disableDepthWrite = true;
      const { engine, loader, ground, structures } = this;
      this.covers.set(kind, new CoverField(`cover-${kind}`, cover, material, engine.scene, loader, ground, structures));
    }
    for (const [day, field] of this.covers) field.show(day === kind);
  }

  // The air of the day drawn (scenery/Air.ts), made the first time its day's ground shows, as much
  // of it as that ground shows; any other day's is put away.
  private blow(dt: number): void {
    const { day, shown, ground } = this.lighting;
    const air = DAYS[day].air;
    if (air && shown > 0 && !this.airs.has(day)) {
      this.airs.set(day, new AirField(`air-${day}`, air, this.engine.scene, this.structures));
    }
    for (const [of, field] of this.airs) field.update(dt, of === day ? shown : 0, ground, this.falling);
  }

  // What the room's scenery has the day's air doing at `tick`: how it's falling.
  weather(scenery: Scenery, tick: number): void {
    if (this.lighting.stars > 0) {
      const { aurora, disco } = retroLightsAt(scenery, tick);
      this.sky.setFloat('aurora', aurora);
      this.sky.setFloat('disco', disco);
    }
    const air = DAYS[this.lighting.day].air;
    this.falling = air ? fallingAt(air, scenery, tick) : STILL;
  }

  // The day the world reads as: none by night.
  private get day(): Day | undefined {
    return isNightScenery(this.lighting.kind) ? undefined : DAYS[this.lighting.kind];
  }

  // Its cover, if it has one.
  private get cover(): Cover | undefined {
    return this.day?.cover;
  }

  // What's soft under feet or a tire at `at`: sand, or the day's cover wherever it's drawn, on the
  // floor, drifted over a road or caked on the top of something built (but not a model's roof).
  // Nothing on ice.
  trodden(at: Vec3): Bed | null {
    const { x, z } = at;
    const { structures, day, cover } = this;
    const { y, piece, surface, slope } = structures.footing(x, z, at.y + STEP_UP);
    if (y < at.y - STEP_UP) return null;
    const bed = (soft: Soft, over = 0): Bed => ({ soft, at: { x, y: y + over, z }, slope });
    if (surface === 'sand') return bed(SAND);
    if (!cover || surface !== 'hard') return null;
    const on = piece === null ? null : structures.list[piece];
    if (on && !on.floor) return day?.caps && this.cakedAt(x, y, z) ? bed(cover) : null;
    const floor = !on || isUnevenFloor(on);
    if (floor && Math.abs(y - structures.floor(x, z).y) > BARE_FLOOR) return null;
    const across = offRoad(x, y, z);
    if (floor && across === Infinity) return cover.covers(x, z) ? bed(cover, this.heaped(x, z)) : null;
    return cover.drifted(x, z, Math.min(across, ROAD_WIDTH / 2)) ? bed(cover) : null;
  }

  // Whether what's drawn of the tops at a spot is caked: a bare one covers any caked one it overlaps.
  private cakedAt(x: number, y: number, z: number): boolean {
    const { structures } = this;
    const drawn = structures.topsAt(x, z, y).filter(({ piece }) => !structures.list[piece].hidden);
    return drawn.length > 0 && drawn.every(({ piece }) => this.cakes(piece));
  }

  private cakes(piece: number): boolean {
    let caked = this.caked.get(piece);
    if (caked === undefined) this.caked.set(piece, (caked = topCaked(this.structures, this.structures.list[piece])));
    return caked;
  }

  // Whether a mark left at a spot could be seen from where the camera is: none is left further off.
  marksSeen({ x, y, z }: Vec3): boolean {
    return Math.hypot(x - this.eye.x, y - this.eye.y, z - this.eye.z) < SIGHT;
  }

  // What a mark in `soft` is lit by, or null while that isn't there.
  private readonly markLit = (soft: Soft): Color3 | null =>
    soft === SAND ? UNLIT : soft === this.cover ? this.lighting.ground : null;

  // A footfall, `feet` where the foot comes down and `heading` the way its body is going: leaves a
  // print `length` long in whatever is soft there.
  tread(feet: Vec3, heading: number, length: number): void {
    if (!this.marksSeen(feet) || !this.trodden(feet)) return;
    this.prints ??= new Prints(this.engine, this.markLit);
    this.prints.stamp(feet, heading, length, (at) => this.trodden(at));
  }

  // The track of one tire, for whatever it's on to roll.
  tireTrack(): TireTrack {
    return new TireTrack(
      () => (this.tireTracks ??= new TireTracks(this.engine, this.markLit)),
      (at) => this.trodden(at),
    );
  }

  // Metres the day's cover is drawn over the floor at (x, z): what stands on the floor there (a
  // shadow, a footprint) is drawn that high.
  heaped(x: number, z: number): number {
    const kind = this.lighting.kind;
    return isNightScenery(kind) ? 0 : (this.covers.get(kind)?.at(x, z, this.lies) ?? 0);
  }

  // The track in play, which the floor is drawn against: off it the floor and the roads are grey,
  // and its sides are a bold line of the grid. Null: none, and all the floor is in play.
  setTrack(track: Track | null): void {
    this.track?.picture.dispose();
    this.track = null;
    if (track) {
      const mask = trackMask(track);
      this.track = { picture: this.picture(mask, mask.data), corner: new Vector2(mask.x, mask.z) };
    }
    for (const mat of this.grounds) this.showTrack(mat);
  }

  private showTrack(mat: ShaderMaterial): void {
    const picture = this.track?.picture ?? this.noTrack;
    mat.setFloat('trackOn', this.track ? 1 : 0);
    mat.setTexture('trackMask', picture);
    mat.setVector2('trackCorner', this.track?.corner ?? Vector2.Zero());
    mat.setVector2('trackSize', new Vector2(picture.getSize().width, picture.getSize().height));
  }

  // The world's lighting from this frame on: the sky's colours and what's in it, the day the ground
  // is painted as and how much of it shows, the fog everything fades to and the scene's lights.
  light(look: Lighting): void {
    this.lighting = look;
    const { scene } = this.engine;
    scene.fogColor.copyFrom(look.fog);
    this.engine.light(look.key, look.fill, look.bounce);
    for (const mat of this.grounds) this.paint(mat);
    this.showCover();
    const caps = DAYS[look.day].caps;
    // A lit material's colour is taken as the eye sees it, the ground's own as light.
    if (caps)
      this.capsColour.set(caps[0], caps[1], caps[2]).multiplyInPlace(look.ground).toGammaSpaceToRef(this.capsColour);
    cake(scene, caps ? this.capsColour : null, look.shown);
    this.sky.setColor3('fogColor', look.haze);
    this.sky.setColor3('zenithColor', look.zenith);
    this.sky.setColor3('horizonColor', look.horizon);
    this.sky.setFloat('stars', look.stars);
    this.sky.setFloat('clouds', look.clouds);
    this.sky.setFloat('moon', look.moon);
    this.sky.setVector3('moonDir', look.moonDir);
    this.sky.setVector3('sunDir', look.sunDir);
    this.sky.setColor3('sunColor', look.sun);
    this.sky.setColor3('cloudColor', look.cloud);
    this.sky.setColor3('cloudShade', look.cloudShade);
  }

  // The ice the day has laid over the ground (the shared package's sim/ice.ts), drawn from now on,
  // and where an icy day's ice lies whether or not any has formed (`iceShift`), which a cover keeps
  // clear of.
  ice(ice: Ice | null, lies: Shift | null): void {
    if (ice) this.iced.set(ice.cover, ice.time / ICE.breath, ice.shift[0], ice.shift[1]);
    else this.iced.set(0, 0, 0, 0);
    this.lies = lies;
    if (lies) this.ponds.set(1, lies[0], lies[1]);
    else this.ponds.set(0, 0, 0);
    for (const mat of this.grounds) {
      mat.setVector4('ice', this.iced);
      mat.setVector3('ponds', this.ponds);
    }
  }

  private paint(mat: ShaderMaterial): void {
    mat.setColor3('fogColor', this.lighting.fog);
    mat.setColor3('hazeColor', this.lighting.haze);
    mat.setFloat('daylight', this.lighting.light);
    mat.setFloat('dayKind', DAY_IDS.indexOf(this.lighting.day));
    mat.setColor3('dayLight', this.lighting.ground);
  }

  // A material in the ground's shader, drawing its meshes as `side`; `last`, after everything
  // solid has been drawn; its vertices placed by `vertex`, the ground's own unless given; compiled
  // with whatever it `defines`.
  private groundMaterial(
    name: string,
    side: number,
    { last = false, vertex = 'worldGround', defines = [] as string[] } = {},
  ): ShaderMaterial {
    const shaders = { vertex, fragment: 'worldGround' };
    const mat = new ShaderMaterial(`${name}Mat`, this.engine.scene, shaders, {
      needAlphaTesting: last, // the queue drawn between what's solid and what's seen through
      attributes: ['position', 'normal', 'uv', 'uv2', 'uv3', 'color'],
      defines,
      uniforms: [
        'world',
        'worldViewProjection',
        'cameraPos',
        'sideOf',
        'fogColor',
        'hazeColor',
        'fogScale',
        'time',
        'relief',
        'reliefGlow',
        'reliefCentre',
        'reliefRadius',
        'reliefStrength',
        'trackOn',
        'trackCorner',
        'trackSize',
        'daylight',
        'dayKind',
        'dayLight',
        'ice',
        'ponds',
        'roadCorner',
        'roadSize',
      ],
      samplers: ['trackMask', 'roadMask', 'roadDashes', 'minesArt'],
    });
    mat.setFloat('sideOf', side);
    mat.setFloat('relief', 0);
    mat.setFloat('fogScale', 1);
    mat.setTexture('roadMask', this.roads.picture);
    mat.setTexture('roadDashes', this.roads.dashes);
    mat.setVector2('roadCorner', this.roads.corner);
    const { width, height } = this.roads.picture.getSize();
    mat.setVector2('roadSize', new Vector2(width, height));
    mat.setVector4('ice', this.iced);
    mat.setVector3('ponds', this.ponds);
    this.paint(mat);
    this.showTrack(mat);
    mat.backFaceCulling = false;
    this.grounds.push(mat);
    this.materials.push(mat);
    return mat;
  }

  // The floor's look for a patch of it bent into ripples (render/GroundRipple.ts), kept in step
  // with the floor's own until it's released: the same pixels where the patch lies level and
  // unlit, shaded by how it's bent (its normals), and glowing `glow` as a pool round (x, z) out to
  // `radius` (at the strength its owner sets as `reliefStrength`) and on its crests (each vertex's
  // uv: its share of a crest, and of all the bending and glow); the ground past the edge's look where it's `outside`.
  rippleGround(x: number, z: number, radius: number, glow: Color3, outside: boolean): ShaderMaterial {
    const mat = this.groundMaterial('ripple', outside ? 1 : 0);
    mat.setFloat('relief', 1);
    mat.setColor3('reliefGlow', glow);
    mat.setVector2('reliefCentre', new Vector2(x, z));
    mat.setFloat('reliefRadius', radius);
    mat.setFloat('reliefStrength', 0);
    mat.setFloat('fogScale', this.fogScale);
    nudge(mat);
    return mat;
  }

  // The ground's look for the YAML Mines' hill and its cave (render/mines/).
  hillGround(): ShaderMaterial {
    return this.groundMaterial('mines', HILL_SIDE, { defines: ['#define MINES'] });
  }

  releaseGround(mat: ShaderMaterial): void {
    for (const list of [this.grounds, this.materials]) list.splice(list.indexOf(mat), 1);
    mat.dispose();
  }

  private createSky(): ShaderMaterial {
    const scene = this.engine.scene;
    const sky = MeshBuilder.CreateSphere(
      'sky',
      { diameter: this.span * 15, segments: 16, sideOrientation: Mesh.BACKSIDE },
      scene,
    );
    sky.isPickable = false;
    sky.infiniteDistance = true;
    sky.applyFog = false;
    const mat = new ShaderMaterial('skyMat', scene, 'worldSky', {
      attributes: ['position'],
      uniforms: [
        'worldViewProjection',
        'fogColor',
        'zenithColor',
        'horizonColor',
        'time',
        'stars',
        'clouds',
        'aurora',
        'disco',
        'moon',
        'moonDir',
        'sunDir',
        'sunColor',
        'cloudColor',
        'cloudShade',
      ],
    });
    mat.backFaceCulling = false;
    mat.disableDepthWrite = true;
    sky.material = mat;
    this.materials.push(mat);
    return mat;
  }

  // How far you can see, as a multiplier on the squared fog term: 1 is the normal murk, a small
  // number thins it so a scope can pick out a player at its full range. Eased in update().
  setVisibility(fogScale: number): void {
    this.fogTarget = fogScale;
  }

  // Once per frame: the shaders need the camera position for fades and a clock for pulses.
  update(dt: number, cameraPos: Vector3): void {
    this.time += dt;
    this.layOutside(cameraPos.x, cameraPos.z);
    this.eye.copyFrom(cameraPos);
    this.prints?.marks.update(dt);
    this.tireTracks?.marks.update(dt);
    this.blow(dt);
    if (this.fogScale !== this.fogTarget) {
      const k = 1 - Math.pow(0.5, dt / FOG_HALF_LIFE);
      this.fogScale += (this.fogTarget - this.fogScale) * k;
      if (Math.abs(this.fogScale - this.fogTarget) < 1e-3) this.fogScale = this.fogTarget;
      for (const g of this.grounds) g.setFloat('fogScale', this.fogScale);
      this.engine.scene.fogDensity = BASE_FOG_DENSITY * Math.sqrt(this.fogScale);
    }
    for (const m of this.materials) {
      m.setFloat('time', this.time);
      m.setVector3('cameraPos', cameraPos);
    }
  }
}
