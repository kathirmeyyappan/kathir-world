// The podiums' blocks as they're drawn (the shared package's content/podiums.ts, where the sim has
// them as hidden boxes): each podium one mesh of its blocks, painted in a look of the scenery the
// world is drawn in, one of the marks on their faces (1, 2 and 3, or a crown), a plate each a
// hair off the face, and one of the rails along their edges, drawn in a look that has them. Night's
// look gives way to a day's as the ground does (`Lighting.shown`): the day's is drawn over it, as
// much there as the day's ground shows. All come and go through the loader, share their materials,
// and are built as the structures are, so a podium costs two or three draws of a few hundred
// triangles while it's in view, and twice that through the moment one look gives way to another.
import { Color3, DynamicTexture, Mesh, StandardMaterial, Texture, VertexData, type Scene } from '@babylonjs/core';
import {
  PODIUM,
  PODIUMS,
  PODIUM_BLOCKS,
  onPodium,
  type DayId,
  type Podium,
  type PodiumMark,
  type SceneryKind,
} from '@world/shared';
import type { Engine } from './Engine';
import type { Loader } from './Loader';
import { paintedMaterial, placed } from './Structures';
import { TEXELS, paintPixels, type MaterialSpec } from './structureMaterials';

type Paint = MaterialSpec['paint'];
const pick = (rng: () => number, colors: string[]) => colors[Math.floor(rng() * colors.length)];

// Grassland's: planks half a metre deep with dark seams, a nail at each end of a length.
const planks: Paint = (px, rng) => {
  const shades = ['#8a5c38', '#7d5231', '#94643e', '#845735'];
  for (let plank = 0; plank < TEXELS / 4; plank++) {
    const color = pick(rng, shades);
    const end = Math.floor(rng() * TEXELS);
    for (let j = 0; j < 4; j++)
      for (let x = 0; x < TEXELS; x++) {
        const y = plank * 4 + j;
        const along = (x - end + TEXELS) % TEXELS;
        if (j === 3 || along === 0) px(x, y, '#3d2716');
        else if (j === 1 && (along === 2 || along === TEXELS - 2)) px(x, y, '#2b1b0f');
        else px(x, y, rng() < 0.1 ? '#6a4326' : j === 0 ? '#a07048' : color);
      }
  }
};

// The desert's: pale rock, mottled, split by cracks that wander across it and fork.
const rock: Paint = (px, rng) => {
  const shades = ['#c9a878', '#c2a070', '#d0b083', '#bc9a6b'];
  for (let y = 0; y < TEXELS; y++)
    for (let x = 0; x < TEXELS; x++) px(x, y, rng() < 0.08 ? '#a9895c' : pick(rng, shades));
  const crack = (x: number, y: number, steps: number, dx: number, dy: number) => {
    for (let k = 0; k < steps; k++) {
      px(((x % TEXELS) + TEXELS) % TEXELS, ((y % TEXELS) + TEXELS) % TEXELS, '#5e4630');
      if (rng() < 0.6) x += dx;
      else y += dy;
      if (rng() < 0.25) y += rng() < 0.5 ? 1 : -1;
      if (steps > 8 && rng() < 0.08) crack(x, y, Math.floor(steps / 3), dy || 1, -dx || 1);
    }
  };
  for (let n = 0; n < 5; n++)
    crack(Math.floor(rng() * TEXELS), Math.floor(rng() * TEXELS), TEXELS, 1, rng() < 0.5 ? 1 : -1);
};

// Tundra's: blocks of ice a metre long in offset courses, lit along their tops, as an igloo's are.
const ice: Paint = (px, rng) => {
  const shades = ['#a9d3ee', '#9ecbea', '#b6dbf2', '#a3cfec'];
  for (let row = 0; row < TEXELS / 4; row++) {
    const offset = row % 2 ? 4 : 0;
    for (let b = 0; b < TEXELS / 8; b++) {
      const color = pick(rng, shades);
      for (let i = 0; i < 8; i++)
        for (let j = 0; j < 4; j++) {
          const x = (b * 8 + i + offset) % TEXELS;
          const y = row * 4 + j;
          if (j === 3 || i === 7) px(x, y, '#5f93c4');
          else if (j === 0) px(x, y, '#e6f5fd');
          else px(x, y, rng() < 0.07 ? '#d3ecfa' : color);
        }
    }
  }
};

// Night's: plates of black obsidian a metre square, each bevelled, lit along its top and left and
// dark along the others, with a glint slanting across it.
const obsidian: Paint = (px, rng) => {
  const shades = ['#121019', '#0e0c14', '#16131f'];
  const plate = TEXELS / 4;
  for (let row = 0; row < TEXELS / plate; row++)
    for (let col = 0; col < TEXELS / plate; col++) {
      const color = pick(rng, shades);
      const glint = 3 + Math.floor(rng() * 6);
      for (let j = 0; j < plate; j++)
        for (let i = 0; i < plate; i++) {
          const [x, y] = [col * plate + i, row * plate + j];
          if (j === plate - 1 || i === plate - 1) px(x, y, '#060509');
          else if (j === 0 || i === 0) px(x, y, '#2b2740');
          else if (i + j === glint) px(x, y, '#423c66');
          else if (i + j === glint + 1) px(x, y, '#221f33');
          else px(x, y, color);
        }
    }
};

// A scenery's look: what the blocks are painted in, and the colour of the rails along their edges
// (null: none).
const LOOKS: Record<SceneryKind, { paint: Paint; rails: string | null }> = {
  night: { paint: obsidian, rails: '#aab2c8' },
  grassland: { paint: planks, rails: null },
  tundra: { paint: ice, rails: null },
  desert: { paint: rock, rails: null },
};

// The marks, each a picture GLYPH texels square in one strip: `#` its figure, on a plate of its own
// colour with a darker rim.
const GLYPH = 16;
const MARKS: Record<PodiumMark, { plate: string; rim: string; ink: string; rows: string[] }> = {
  '1': {
    plate: '#f2c230',
    rim: '#a87a12',
    ink: '#3a2a08',
    rows: ['  ##  ', ' ###  ', '  ##  ', '  ##  ', '  ##  ', '  ##  ', '  ##  ', ' #### '],
  },
  '2': {
    plate: '#d5dae2',
    rim: '#8b93a1',
    ink: '#2c3038',
    rows: [' #### ', '##  ##', '    ##', '   ## ', '  ##  ', ' ##   ', '##    ', '######'],
  },
  '3': {
    plate: '#d08a4a',
    rim: '#8a5424',
    ink: '#3a2110',
    rows: [' #### ', '##  ##', '    ##', '  ### ', '    ##', '    ##', '##  ##', ' #### '],
  },
  crown: {
    plate: '#7b2334',
    rim: '#4a121d',
    ink: '#f6cf3e',
    rows: [
      '#   ##   #',
      '#   ##   #',
      '##  ##  ##',
      '### ## ###',
      '##########',
      '##########',
      '          ',
      '##########',
    ],
  },
};
const MARK_ORDER = Object.keys(MARKS) as PodiumMark[];
const PLATE = { most: 1.2, margin: 0.15, proud: 0.03 }; // metres: a plate's side at most, clear of its block's edges, off its face

function paintMarks(ctx: CanvasRenderingContext2D): void {
  MARK_ORDER.forEach((mark, n) => {
    const { plate, rim, ink, rows } = MARKS[mark];
    const left = n * GLYPH;
    ctx.fillStyle = rim;
    ctx.fillRect(left, 0, GLYPH, GLYPH);
    ctx.fillStyle = plate;
    ctx.fillRect(left + 1, 1, GLYPH - 2, GLYPH - 2);
    ctx.fillStyle = ink;
    const [x0, y0] = [left + Math.floor((GLYPH - rows[0].length) / 2), Math.floor((GLYPH - rows.length) / 2)];
    rows.forEach((row, j) => [...row].forEach((c, i) => c === '#' && ctx.fillRect(x0 + i, y0 + j, 1, 1)));
  });
}

// A podium's plates as one mesh's vertices: a square in the middle of each block's face toward the
// crowd.
function plates(podium: Podium): VertexData {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (const block of podium.blocks) {
    const side = Math.min(PLATE.most, block.h - 2 * PLATE.margin);
    const along = block.along - block.d / 2 - PLATE.proud;
    const top = (block.h + side) / 2;
    const n = MARK_ORDER.indexOf(block.mark);
    const first = positions.length / 3;
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      const p = onPodium(podium, block.across + (u - 0.5) * side, along, top - v * side);
      positions.push(p.x, p.y, p.z);
      uvs.push((n + u) / MARK_ORDER.length, 1 - v);
    }
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const data = new VertexData();
  data.positions = positions;
  data.uvs = uvs;
  data.indices = indices;
  return data;
}

const RAIL = { wide: 0.12, proud: 0.03 }; // metres: a rail's side, and how far it stands off the faces it runs along

// A podium's rails as one mesh's vertices: one along every edge of every block.
function rails(podium: Podium): VertexData {
  const { wide, proud } = RAIL;
  const parts: VertexData[] = [];
  for (const block of podium.blocks) {
    const rail = (across: number, along: number, up: number, w: number, h: number, d: number) => {
      const { x, y, z } = onPodium(podium, block.across + across, block.along + along, up);
      parts.push(placed({ kind: 'box', x, y, z, w, h, d, yaw: podium.faces }));
    };
    // A rail's middle, out from the block's.
    const [x, z] = [block.w / 2 + proud - wide / 2, block.d / 2 + proud - wide / 2];
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) rail(side * x, end * z, 0, wide, block.h + proud, wide);
      for (const up of [0, block.h + proud - wide]) {
        rail(0, side * z, up, block.w + 2 * proud, wide, wide);
        rail(side * x, 0, up, wide, wide, block.d + 2 * proud);
      }
    }
  }
  const [first, ...rest] = parts;
  return first.merge(rest, true);
}

// A look's materials: the blocks', and the rails' where it has them.
interface Look {
  blocks: StandardMaterial;
  rails: StandardMaterial | null;
}

// A podium's blocks and rails, to be drawn in one look.
interface Dressed {
  blocks: Mesh;
  rails: Mesh;
}

// A podium as it's drawn: in night's look, and over that in the day's.
interface Drawn {
  night: Dressed;
  day: Dressed;
}

export class PodiumsView {
  private readonly scene: Scene;
  private readonly looks = new Map<SceneryKind, Look>();
  private readonly drawn = new Set<Drawn>();
  private day: DayId = 'grassland';
  private shown = 0; // how much of the day's look shows over night's, 0 to 1

  constructor(engine: Engine, loader: Loader) {
    this.scene = engine.scene;
    let marks: StandardMaterial | null = null;
    const marked = () => (marks ??= this.marksMaterial());
    for (const podium of PODIUMS) {
      const boxes = PODIUM_BLOCKS.filter((box) => Math.hypot(box.x - podium.x, box.z - podium.z) < PODIUM.r);
      let meshes: Mesh[] = [];
      let drawn: Drawn | null = null;
      loader.add({
        x: podium.x,
        z: podium.z,
        r: PODIUM.r,
        load: function* (this: PodiumsView) {
          const [first, ...rest] = boxes.map((box) => placed(box));
          const blocks = new Mesh('podium', this.scene);
          first.merge(rest, true).applyToMesh(blocks);
          yield;
          const railed = new Mesh('podium-rails', this.scene);
          rails(podium).applyToMesh(railed);
          yield;
          const plated = new Mesh('podium-marks', this.scene);
          plates(podium).applyToMesh(plated);
          plated.material = marked();
          const night = { blocks, rails: railed };
          const day = { blocks: blocks.clone('podium-day'), rails: railed.clone('podium-day-rails') };
          meshes = [blocks, railed, day.blocks, day.rails, plated];
          drawn = { night, day };
          this.drawn.add(drawn);
          this.dress(drawn);
          for (const mesh of meshes) {
            mesh.isPickable = false;
            mesh.freezeWorldMatrix();
          }
        }.bind(this),
        unload: () => {
          if (drawn) this.drawn.delete(drawn);
          for (const mesh of meshes) mesh.dispose();
          meshes = [];
          drawn = null;
        },
      });
    }
  }

  // Draws the blocks in the look of the scenery the world is drawn in: `day`'s, `shown` of the way
  // there from night's (0: night's alone).
  show(day: DayId, shown: number): void {
    if (day === this.day && shown === this.shown) return;
    this.day = day;
    this.shown = shown;
    for (const drawn of this.drawn) this.dress(drawn);
  }

  // Night's blocks stand whole under the day's until those are, and its rails, proud of both, go as
  // the day's come.
  private dress({ night, day }: Drawn): void {
    this.wear(night, 'night', this.shown < 1 ? 1 : 0, 1 - this.shown);
    this.wear(day, this.day, this.shown, this.shown);
  }

  // Draws a podium's meshes in a look, each as much there as given (0: not drawn).
  private wear(dressed: Dressed, kind: SceneryKind, blocks: number, rails: number): void {
    const look = this.lookOf(kind);
    const worn = [
      [dressed.blocks, look.blocks, blocks],
      [dressed.rails, look.rails, rails],
    ] as const;
    for (const [mesh, material, there] of worn) {
      mesh.material = material;
      mesh.visibility = there;
      mesh.setEnabled(material !== null && there > 0);
    }
  }

  private lookOf(kind: SceneryKind): Look {
    let look = this.looks.get(kind);
    if (!look) {
      const { paint, rails } = LOOKS[kind];
      look = {
        blocks: this.painted(`podium-${kind}`, (ctx) => paintPixels(ctx, `podium-${kind}`, paint)),
        rails:
          rails === null
            ? null
            : this.painted(`podium-${kind}-rails`, (ctx) => {
                ctx.fillStyle = rails;
                ctx.fillRect(0, 0, TEXELS, TEXELS);
              }),
      };
      this.looks.set(kind, look);
    }
    return look;
  }

  // A material as a structure's is, but not frozen: a frozen one ignores its mesh's `visibility`.
  private painted(name: string, paint: (ctx: CanvasRenderingContext2D) => void): StandardMaterial {
    const material = paintedMaterial(this.scene, name, paint);
    material.unfreeze();
    return material;
  }

  private marksMaterial(): StandardMaterial {
    const mat = new StandardMaterial('podium-marks', this.scene);
    const tex = new DynamicTexture(
      'podium-marks',
      { width: GLYPH * MARK_ORDER.length, height: GLYPH },
      this.scene,
      false,
      Texture.NEAREST_SAMPLINGMODE,
    );
    paintMarks(tex.getContext() as CanvasRenderingContext2D);
    tex.update();
    mat.diffuseTexture = tex;
    mat.emissiveColor = Color3.White();
    mat.disableLighting = true;
    mat.specularColor = Color3.Black();
    mat.backFaceCulling = false;
    mat.freeze();
    return mat;
  }
}
