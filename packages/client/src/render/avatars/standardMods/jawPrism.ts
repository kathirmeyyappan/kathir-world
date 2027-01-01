// Crop the corners to keep the smile at its original width.
import { VertexData, type Vector4 } from '@babylonjs/core';

export function jawPrism(face: Vector4, back: Vector4, side: Vector4, hair: Vector4, skin: Vector4): VertexData {
  const cheek = 0.69;
  const inset = 0.24;
  // Clockwise from the top, in fractions of the head's width and height.
  const outline = [
    [0, 0],
    [1, 0],
    [1, cheek],
    [1 - inset, 1],
    [inset, 1],
    [0, cheek],
  ];
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  function vertex(i: number, z: number, patch: Vector4, u: number) {
    const [x, y] = outline[i];
    positions.push(x - 0.5, 0.5 - y, z);
    uvs.push(patch.x + u * (patch.z - patch.x), patch.w + y * (patch.y - patch.w));
  }

  // The walker faces +Z, so +X is the viewer's left.
  outline.forEach(([x], i) => vertex(i, 0.5, face, 1 - x));
  outline.forEach(([x], i) => vertex(i, -0.5, back, x));
  const n = outline.length;
  for (let i = 1; i < n - 1; i++) {
    indices.push(0, i, i + 1, n, n + i + 1, n + i);
  }

  // Each strip has its own vertices for a sharp crease and a continuous side texture.
  [hair, side, side, skin, side, side].forEach((patch, i) => {
    const j = (i + 1) % n;
    const start = positions.length / 3;
    vertex(i, 0.5, patch, 1);
    vertex(i, -0.5, patch, 0);
    vertex(j, -0.5, patch, 0);
    vertex(j, 0.5, patch, 1);
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  });

  const data = new VertexData();
  data.positions = positions;
  data.uvs = uvs;
  data.indices = indices;
  data.normals = [];
  VertexData.ComputeNormals(positions, indices, data.normals);
  return data;
}
