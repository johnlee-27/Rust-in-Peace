// The photos that came with the site. They sit in the same list as uploads, so the owner page can move or delete them.
export const BENCH = [
  { id: 'photo-nails', w: 800, h: 1062, note: 'The box, the probe and three nails: highly rusted, mildly rusted, low to none.' },
  { id: 'photo-setup', w: 800, h: 602, note: 'The full setup, between the 3D model and the slides.' },
  { id: 'photo-display', w: 480, h: 841, note: 'The display, showing a Medium verdict.' },
  { id: 'photo-posters', w: 602, h: 800, note: 'Both posters, up behind the box.' },
  { id: 'photo-team', w: 800, h: 600, note: 'The three of us with the finished build.' },
  { id: 'photo-board', w: 800, h: 1062, note: 'The board at Chemathon 2026.' }
];
const came = new Map(BENCH.map(p => [p.id, p]));
export const cameWithSite = id => came.has(id);

// What a page may know about the photos: where each one is, its size and its line.
export const view = s => ({
  caption: s.caption,
  photos: s.photos.map(({ id, w, h }) => ({ id, w, h, src: came.has(id) ? `/img/${id}.webp` : `/api/photo?id=${encodeURIComponent(id)}`, note: came.get(id)?.note || '' }))
});
