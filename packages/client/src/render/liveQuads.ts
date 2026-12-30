// A mesh of quads that are laid, moved and taken up one at a time. Its buffers are its owner's to write
// (a quad with all its corners in one spot is nothing to see), and `send` hands the GPU only the quads
// that changed, so a change costs what it touched and not the mesh.
import { Mesh, VertexBuffer, VertexData, type Scene } from '@babylonjs/core';

export interface QuadBuffers {
  positions: Float32Array;
  uvs: Float32Array;
  normals?: Float32Array;
  colors?: Float32Array;
}

// The numbers a quad's four corners have in each.
export const PER_QUAD = { positions: 12, uvs: 8, normals: 12, colors: 16 } as const;

const KINDS = {
  positions: VertexBuffer.PositionKind,
  uvs: VertexBuffer.UVKind,
  normals: VertexBuffer.NormalKind,
  colors: VertexBuffer.ColorKind,
} as const;

export function quadMesh(name: string, buffers: QuadBuffers, scene: Scene): Mesh {
  const indices: number[] = [];
  for (let k = 0; k < buffers.positions.length / 3; k += 4) indices.push(k, k + 1, k + 2, k, k + 2, k + 3);
  const mesh = new Mesh(name, scene);
  Object.assign(new VertexData(), { ...buffers, indices }).applyToMesh(mesh, true);
  mesh.isPickable = false;
  return mesh;
}

// Sends one buffer's numbers for the quad `first`, or for `count` of them from it.
export function send(mesh: Mesh, buffers: QuadBuffers, of: keyof QuadBuffers, first: number, count = 1): void {
  const each = PER_QUAD[of];
  mesh
    .getVertexBuffer(KINDS[of])
    ?.updateDirectly(buffers[of]!.subarray(first * each, (first + count) * each), first * each);
}
