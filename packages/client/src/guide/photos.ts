// The guide's photos, and the lightbox they open in: shared by the guide and the gallery page.
// A photo of the guide's, or a clip.
export interface Photo {
  file: string;
  caption: string;
  video?: boolean; // a clip, `<file>.mp4` (scripts/gallery.py), with its `.jpg` the still it opens on
}
// A drawing shown among them, made each time it's shown.
export interface Drawing {
  draw: () => HTMLElement;
  caption: string;
}
export type Picture = Photo | Drawing;

// The gallery's photos, on the guide's tab and the gallery page (public/assets/guide/gallery/, on the `gallery` release, as all the guide's photos are), which the README shows too.
export const GALLERY: Photo[] = [
  { file: 'trailer', caption: 'Kathir World Trailer 1', video: true },
  { file: 'trailer2', caption: 'Kathir World Trailer 2', video: true },
  { file: 'day-off', caption: 'Squidward’s day off in the YAML Mines', video: true },
  { file: 'mines-dawn', caption: 'First light at the YAML Mines' },
  { file: 'mines-hall', caption: 'The meeting room under the green crystals' },
  { file: 'mines-deep', caption: 'The Deep beneath the YAML Mines' },
  { file: 'sky-bridge-mario', caption: 'Mario and Luigi’s duel on the sky bridge' },
  { file: 'race-oncoming', caption: 'The pack coming down the straight' },
  { file: 'living-room-wario', caption: 'Wario in SpongeBob’s living room' },
  { file: 'race-clip', caption: 'The whole cast racing into the chicanes', video: true },
  { file: 'krusty-krab-order', caption: 'Lunch rush at the Krusty Krab' },
  { file: 'sky-bridge-side', caption: 'Fire meets ice over the sky bridge' },
  { file: 'sky-bridge-luigi', caption: 'Luigi’s side of the duel' },
  { file: 'race-above', caption: 'The pack from above' },
  { file: 'sahur-spree', caption: 'Tung Tung Tung Sahur’s spree', video: true },
  { file: 'war-mario-crew', caption: 'War: the Mario crew gathers at the tower', video: true },
  { file: 'war-charge', caption: 'War: the charge', video: true },
  { file: 'war-puff-flame', caption: 'War: Mrs. Puff, and Mario’s flamethrower', video: true },
  { file: 'war-jets-pound', caption: 'War: a jetpack duel and Wario’s ground pound', video: true },
  { file: 'war-end', caption: 'War: the standoff and Tung’s shot', video: true },
  { file: 'pineapple-desert-dusk', caption: 'SpongeBob’s house at dusk on a desert day' },
  { file: 'mines-retro', caption: 'The YAML Mines in Retro' },
  { file: 'home-night', caption: 'The buildings in Retro' },
  { file: 'home-tundra', caption: 'The buildings on a tundra day' },
  { file: 'sunrise', caption: 'Sunrise over the buildings' },
  { file: 'gang-night', caption: 'The whole cast in karts in Retro' },
  { file: 'desert-dusk', caption: 'Dusk in Desert, fading into Retro', video: true },
];

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  return e;
}

// Where the guide's photos are, a folder to an album: each photo full size, with a `-thumb` for its gallery.
const PHOTOS = '/assets/guide';
export type Album = 'places' | 'gallery' | 'modes';

// One photo at a time over the page, big, with its caption: arrows (or the keys) step through the
// gallery it came from, and Esc, the X or a click beside it closes it.
export class Lightbox {
  private readonly el = el('div', 'lightbox hidden');
  private readonly img = el('img');
  private readonly video = el('video');
  private readonly drawing = el('div', 'drawing');
  private readonly caption = el('p', 'caption');
  private album: Album = 'places';
  private photos: Picture[] = [];
  private at = 0;

  constructor() {
    const close = el('button', 'close', '✕');
    const prev = el('button', 'step prev', '‹');
    const next = el('button', 'step next', '›');
    close.addEventListener('click', () => this.close());
    prev.addEventListener('click', () => this.step(-1));
    next.addEventListener('click', () => this.step(1));
    this.el.addEventListener('click', (e) => e.target === this.el && this.close());
    Object.assign(this.video, { controls: true, loop: true, muted: true, playsInline: true });
    const frame = el('figure');
    frame.append(this.img, this.video, this.drawing, this.caption);
    this.el.append(frame, prev, next, close);
    document.body.append(this.el);
    window.addEventListener('keydown', (e) => {
      if (this.el.classList.contains('hidden')) return;
      if (e.key === 'Escape') this.close();
      else if (e.key === 'ArrowLeft') this.step(-1);
      else if (e.key === 'ArrowRight') this.step(1);
    });
  }

  open(album: Album, photos: Picture[], at: number): void {
    this.album = album;
    this.photos = photos;
    this.at = at;
    this.show();
    this.el.classList.remove('hidden');
  }

  private step(by: number): void {
    this.at = (this.at + by + this.photos.length) % this.photos.length;
    this.show();
  }

  private show(): void {
    const photo = this.photos[this.at];
    const kind = 'draw' in photo ? 'drawing' : photo.video ? 'video' : 'photo';
    this.img.classList.toggle('hidden', kind !== 'photo');
    this.video.classList.toggle('hidden', kind !== 'video');
    this.drawing.replaceChildren(...('draw' in photo ? [photo.draw()] : []));
    if (kind !== 'video') {
      this.video.removeAttribute('src');
      this.video.load();
    }
    if (!('draw' in photo)) {
      const file = `${PHOTOS}/${this.album}/${photo.file}`;
      if (photo.video) {
        this.video.poster = `${file}.jpg`;
        this.video.src = `${file}.mp4`;
        void this.video.play().catch(() => {});
      } else {
        this.img.src = `${file}.jpg`;
        this.img.alt = photo.caption;
      }
    }
    this.caption.textContent = `${photo.caption} (${this.at + 1} of ${this.photos.length})`;
    this.el.classList.toggle('single', this.photos.length < 2);
  }

  private close(): void {
    this.el.classList.add('hidden');
    this.video.pause();
  }
}

// A row of photos, each opening big at a click; with `lead`, the first of them big across the row.
export function gallery(album: Album, photos: Picture[], lightbox: Lightbox, { lead = false } = {}): HTMLElement {
  const row = el('div', lead ? 'gallery lead' : 'gallery');
  photos.forEach((photo, i) => {
    const b = el('button');
    b.title = photo.caption;
    if ('draw' in photo) b.append(photo.draw());
    else {
      const img = el('img');
      img.src = `${PHOTOS}/${album}/${photo.file}${lead && i === 0 ? '' : '-thumb'}.jpg`;
      img.alt = photo.caption;
      img.loading = 'lazy';
      b.classList.toggle('video', !!photo.video);
      b.append(img);
    }
    b.addEventListener('click', () => lightbox.open(album, photos, i));
    row.append(b);
  });
  return row;
}

// The photo gallery: the game as it's played, three to a row.
export function galleryWall(lightbox: Lightbox): HTMLElement {
  const wall = gallery('gallery', GALLERY, lightbox);
  wall.classList.add('wall');
  return wall;
}
