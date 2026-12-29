// Babylon engine, scene, lights and post-processing. The retro look comes from rendering at a
// reduced internal resolution and letting the browser upscale with nearest-neighbour filtering;
// how reduced, and how many frames a second, are the picture's settings (Picture.ts).
import {
  Color3,
  Color4,
  DefaultRenderingPipeline,
  DirectionalLight,
  Engine as BabylonEngine,
  GlowLayer,
  HemisphericLight,
  Scene,
  StandardMaterial,
  Vector3,
  type AbstractMesh,
  type Mesh,
} from '@babylonjs/core';
import { SIGHT } from '@world/shared';
import { Picture } from './Picture';
import { RETRO } from './scenery/retro';

// A frame due this close to the display's next tick is drawn on it rather than the one after: the
// loop runs a little after each tick, and a frame due a hair before the next would otherwise wait a
// whole one.
const TICK_SLACK_MS = 3;
const MIN_TICK_MS = 4; // the loop never runs closer than this: a 240 Hz display's tick
const MAX_TICK_MS = 100; // a gap longer than this is a hitch or a sleeping tab, not the display's tick
const TICK_SAMPLES = 61; // gaps the tick is the median of: a second at 60 Hz

// EXP2, nine tenths thick at SIGHT: exp(-(density × SIGHT)²) is a tenth.
export const BASE_FOG_DENSITY = Math.sqrt(Math.LN10) / SIGHT;

export class Engine {
  readonly engine: BabylonEngine;
  readonly scene: Scene;
  readonly picture: Picture;
  private readonly glowing = new Map<number, Color3 | null>(); // the meshes that glow (`glow`), by uniqueId
  private readonly early = new Map<AbstractMesh, number>(); // the meshes drawn before the rest (`drawEarly`)
  private readonly halo: GlowLayer;
  private readonly key: DirectionalLight;
  private readonly fill: HemisphericLight;
  // Draws a frame on every tick of the display, whatever the frame rate: a film's clock ticks once
  // for each frame it keeps, however little of the world's time that is.
  everyTick = false;
  private drawnAt = performance.now(); // when the last frame was drawn
  private due = performance.now(); // when the next frame is due: the frame rate's interval on from the last
  private ran = performance.now(); // when the loop last ran, on a tick of the display
  private tick = Infinity; // ms between the display's ticks: the median of the last gaps between the loop's runs
  private gaps: number[] = [];

  // `main` is the game's own engine: its picture keeps the device's record of the sizes it has died
  // at, and its lost context is one of those deaths. A preview's (BodyView) is neither, or opening
  // the menu while the game tries a finer size would read the game's trial as a death.
  constructor(canvas: HTMLCanvasElement, main = false) {
    this.picture = new Picture(window.matchMedia('(pointer: coarse)').matches, performance.now(), main);
    this.engine = new BabylonEngine(canvas, false, { preserveDrawingBuffer: false, stencil: true });
    this.engine.setHardwareScalingLevel(this.picture.level);
    this.scene = new Scene(this.engine);
    // Retro's colours, which a scene with no world in it (a preview of a body) keeps; the world's
    // own are its lighting's from frame to frame (Environment.light). The fog's colour is the scene's
    // alone to say: whatever fades into the distance reads it there.
    this.scene.clearColor = new Color4(...RETRO.palette.fog, 1);
    this.scene.fogMode = Scene.FOGMODE_EXP2;
    this.scene.fogDensity = BASE_FOG_DENSITY;
    this.scene.fogColor = new Color3(...RETRO.palette.fog);

    this.key = new DirectionalLight('key', new Vector3(-0.4, -1, 0.6), this.scene);
    this.key.intensity = 0.9;
    this.fill = new HemisphericLight('fill', new Vector3(0, 1, 0), this.scene);
    this.fill.intensity = 0.35;
    this.light(
      new Color3(...RETRO.palette.key),
      new Color3(...RETRO.palette.fill),
      new Color3(...RETRO.palette.bounce),
    );

    this.scene.setRenderingOrder(0, (a, b) => {
      const da = this.early.get(a.getMesh());
      const db = this.early.get(b.getMesh());
      if (da === undefined || db === undefined) return (da === undefined ? 1 : 0) - (db === undefined ? 1 : 0);
      return da === db ? 0 : da - db;
    });

    // The glow is a blurred picture of the scene drawn over it. Every opaque mesh is drawn into that
    // picture with depth, black unless it glows, so whatever stands in front of a glowing mesh covers
    // its glow as it covers the mesh: drawing the glowing meshes alone would shine through walls.
    // A glow is the light of the thing itself, so the fog takes as much of it as it takes of the
    // thing: far off, where the thing is all fog, it has no halo.
    this.halo = new GlowLayer('glow', this.scene, { mainTextureRatio: 0.25, blurKernelSize: 24 });
    this.halo.intensity = 0.8;
    this.halo.customEmissiveColorSelector = (mesh, _subMesh, material, result) => {
      const own = material instanceof StandardMaterial ? material : null;
      const colour = this.glowing.get(mesh.uniqueId) ?? (this.glowing.has(mesh.uniqueId) && own?.emissiveColor);
      if (colour) {
        const level = (own?.emissiveTexture?.level ?? 1) * this.clearTo(mesh);
        result.set(colour.r * level, colour.g * level, colour.b * level, own?.alpha ?? 1);
      } else result.set(0, 0, 0, 1);
    };

    const pipeline = new DefaultRenderingPipeline('post', false, this.scene);
    // Anti-alias the low-res frame itself: pixels stay blocky after upscaling but stop shimmering.
    pipeline.samples = 4;
    pipeline.fxaaEnabled = true;
    pipeline.bloomEnabled = true;
    pipeline.bloomThreshold = 0.55;
    pipeline.bloomWeight = 0.35;
    pipeline.bloomKernel = 32;
    pipeline.bloomScale = 0.5;
    pipeline.imageProcessingEnabled = true;
    pipeline.imageProcessing.toneMappingEnabled = true;
    pipeline.imageProcessing.contrast = 1.15;
    pipeline.imageProcessing.vignetteEnabled = true;
    pipeline.imageProcessing.vignetteWeight = 1.2;
    pipeline.imageProcessing.vignetteColor = new Color4(0, 0, 0.02, 0);

    window.addEventListener('resize', () => this.engine.resize());
    // The GPU dropping the context leaves nothing to draw with: the size drawn is pinned off for
    // this device (Picture.lost) and the page starts over.
    if (main)
      this.engine.onContextLostObservable.add(() => {
        this.picture.lost();
        location.reload();
      });
  }

  // What lights whatever in the scene is lit: the light that falls on it, and the light all round
  // it, from the sky and back up off the ground.
  light(key: Color3, fill: Color3, bounce: Color3): void {
    this.key.diffuse.copyFrom(key);
    this.fill.diffuse.copyFrom(fill);
    this.fill.groundColor.copyFrom(bounce);
  }

  // Draws a mesh before everything else solid, those fewer metres `far` first, and the rest in the
  // order they were made; null puts it back among them. For what has to be there before what's
  // behind it, and what hides so much of it that it's worth not drawing.
  drawEarly(mesh: AbstractMesh, far: number | null = Infinity): void {
    if (far === null) this.early.delete(mesh);
    else {
      if (!this.early.has(mesh)) mesh.onDisposeObservable.addOnce(() => this.early.delete(mesh));
      this.early.set(mesh, far);
    }
  }

  // Gives a mesh a soft halo of its own light (its material's emissive colour and texture, or for one
  // in a shader of its own the `colour` given), hidden by anything in front of it and thinned by the
  // fog as the mesh is.
  glow(mesh: AbstractMesh, colour: Color3 | null = null): void {
    this.glowing.set(mesh.uniqueId, colour);
    mesh.onDisposeObservable.add(() => this.glowing.delete(mesh.uniqueId));
  }

  // Leaves a mesh out of the glow's picture, sparing it a second drawing every frame: one too far
  // off, where it's seen at all, for a glow behind it to be there to cover.
  keepFromGlow(mesh: Mesh): void {
    this.halo.addExcludedMesh(mesh);
    mesh.onDisposeObservable.add(() => this.halo.removeExcludedMesh(mesh));
  }

  // How much of a mesh the fog leaves to be seen from the camera, 0 to 1 (the scene's fog, EXP2).
  private clearTo(mesh: AbstractMesh): number {
    const camera = this.scene.activeCamera;
    if (!camera) return 1;
    const middle = mesh.getBoundingInfo().boundingSphere.centerWorld;
    const thick = Vector3.Distance(camera.globalPosition, middle) * this.scene.fogDensity;
    return Math.exp(-thick * thick);
  }

  // Every tick of the display, a frame when one is due: each is due the frame rate's interval on
  // from the one before, so a rate the display's doesn't divide (45 on 60 Hz) comes out right over
  // time, drawn on alternating ticks, and a rate past the display's is the display's. The game steps
  // by the time since the last frame drawn, the picture's auto pixel size judges the pace, and the
  // frame is drawn at whatever size that has settled on. A frame is late when it's drawn more than
  // a tick and a half after it could first have been (when it came due, or the last frame, if it
  // was due already): on time, the first run after that is within a tick of it. Judged from when
  // the loop actually let it through, since the loop's runs jitter round the display's tick, and a
  // frame coming due a hair before one (45 on a 120 Hz display does, every few frames) is let
  // through on that tick or the next as the jitter falls, both of them on time.
  run(update: (dt: number) => void): void {
    this.engine.runRenderLoop(() => {
      const now = performance.now();
      const gap = now - this.ran;
      this.ran = now;
      if (gap >= MIN_TICK_MS && gap < MAX_TICK_MS) this.measureTick(gap);
      if (!this.everyTick && now < this.due - TICK_SLACK_MS) return;
      const interval = now - this.drawnAt;
      const late = now - Math.max(this.due - TICK_SLACK_MS, this.drawnAt) > 1.5 * this.tick;
      this.drawnAt = now;
      // Behind (a slow frame), the next is due sooner to catch up, but never already: a tab back
      // from sleep draws on the next tick and goes on from there.
      this.due = Math.max(this.due + 1000 / this.picture.frameRate, now);
      this.picture.frame(now, interval, late);
      if (this.engine.getHardwareScalingLevel() !== this.picture.level)
        this.engine.setHardwareScalingLevel(this.picture.level);
      update(interval / 1000);
      this.scene.render();
    });
  }

  // The median, since the loop's runs jitter by a millisecond or two round the tick and now and then
  // come in a pair close together: a tick taken too short turns every frame on time into a late one.
  private measureTick(gap: number): void {
    this.gaps.push(gap);
    if (this.gaps.length > TICK_SAMPLES) this.gaps.shift();
    const sorted = [...this.gaps].sort((a, b) => a - b);
    this.tick = sorted[sorted.length >> 1];
  }

  dispose(): void {
    this.engine.stopRenderLoop();
    this.scene.dispose();
    this.engine.dispose();
  }
}
