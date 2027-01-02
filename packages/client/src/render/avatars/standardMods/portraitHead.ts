import { VertexData, type Vector4 } from '@babylonjs/core';

const halfWidth = 0.41;
// Distance from the crown, half-width, front Z and rear Z.
const profile = [
  [0, 0.29, 0.29, -0.26],
  [0.14, halfWidth, 0.42, -0.42],
  [0.59, 0.4, 0.46, -0.41],
  [0.82, 0.33, 0.43, -0.27],
  [1, 0.19, 0.355, 0.06],
];

// From one temple across the face to the other, then around the back.
const outline = [
  [-1, 0.28],
  [-0.88, 0.085],
  [-0.62, 0],
  [0.62, 0],
  [0.88, 0.085],
  [1, 0.28],
  [1, 0.81],
  [0.68, 1],
  [-0.68, 1],
  [-1, 0.81],
];

export function portraitHead(face: Vector4, back: Vector4, side: Vector4, hair: Vector4, skin: Vector4): VertexData {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  function vertex(row: number, column: number, patch: Vector4, u: number, v: number) {
    const [y, width, front, rear] = profile[row];
    const [x, depth] = outline[column % outline.length];
    positions.push(x * width, 0.5 - y, front + depth * (rear - front));
    uvs.push(patch.x + u * (patch.z - patch.x), patch.w + v * (patch.y - patch.w));
  }

  function strip(start: number, patch: Vector4, columns: number[]) {
    const stride = columns.length;
    profile.forEach(([y, width], row) => {
      columns.forEach((u, i) => {
        const n = positions.length / 3;
        // Crop the portrait as the jaw narrows so the smile keeps its width.
        const sample = patch === face ? 0.5 + (u - 0.5) * (width / halfWidth) : u;
        vertex(row, start + i, patch, sample, y);
        if (row && i) indices.push(n - stride - 1, n - stride, n, n - stride - 1, n, n - 1);
      });
    });
  }

  strip(0, face, [1, 0.91, 0.8, 0.2, 0.09, 0]);
  strip(5, side, [0.82, 0.21, 0]);
  strip(7, back, [1, 0]);
  strip(8, side, [0, 0.21, 0.82]);

  function cap(row: number, patch: Vector4) {
    const start = positions.length / 3;
    outline.forEach(([x, depth], i) => {
      vertex(row, i, patch, (x + 1) / 2, depth);
      if (i < 2) return;
      if (row === 0) indices.push(start, start + i, start + i - 1);
      else indices.push(start, start + i - 1, start + i);
    });
  }

  cap(0, hair);
  cap(profile.length - 1, skin);
  const data = new VertexData();
  data.positions = positions;
  data.uvs = uvs;
  data.indices = indices;
  data.normals = [];
  VertexData.ComputeNormals(positions, indices, data.normals);
  return data;
}
