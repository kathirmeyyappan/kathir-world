// The gallery (world.kathirm.com/gallery/): the guide's gallery tab on a page of its own.
import { reloadOnStaleChunks } from '../staleBuild';
import { el, galleryWall, Lightbox } from '../guide/photos';

function main(): void {
  const header = el('header');
  const back = el('a', 'back', '← back to kathir world');
  back.href = '/';
  header.append(back, el('h1', '', 'KATHIR WORLD GALLERY'));
  document.getElementById('guide')!.append(header, galleryWall(new Lightbox()));
}

reloadOnStaleChunks();
main();
