import { Matrix, Vector3, type Camera } from '@babylonjs/core';

// Where `at` falls on a `w` by `h` canvas, through the camera as it is now: the scene's own
// transform is the last frame's until it renders.
export function project(at: Vector3, camera: Camera, w: number, h: number): Vector3 {
  const transform = camera.getViewMatrix().multiply(camera.getProjectionMatrix());
  return Vector3.Project(at, Matrix.Identity(), transform, camera.viewport.toGlobal(w, h));
}
