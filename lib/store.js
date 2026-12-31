import { get, put, del } from '@vercel/blob';
import { BENCH } from './bench.js';

// Everything the site remembers lives in one private file: the scrambled PIN, the wrong-try counter,
// and the list of photos. Nobody can open it from outside.
const FILE = 'state.json';
const EMPTY = { pin: null, session: null, tries: { n: 0, rounds: 0, until: 0 }, caption: 'On the bench.', photos: [], bench: false };

// The photos that came with the site go in once. After that the list is the owner's.
const stock = s => s.bench ? s : { ...s, bench: true, photos: [...BENCH.map(({ id, w, h }) => ({ id, w, h })), ...s.photos] };

export async function read() {
  const r = await get(FILE, { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200) return { state: stock(structuredClone(EMPTY)), etag: null };
  return { state: stock({ ...structuredClone(EMPTY), ...JSON.parse(await new Response(r.stream).text()) }), etag: r.blob.etag };
}

// Reads, changes and writes back. If someone else wrote in between, it starts again from their version.
export async function change(edit) {
  for (let go = 0; ; go++) {
    const { state, etag } = await read();
    if (edit(state) === false) return state;
    try {
      await put(FILE, JSON.stringify(state), { access: 'private', contentType: 'application/json', cacheControlMaxAge: 60, ...(etag ? { allowOverwrite: true, ifMatch: etag } : { allowOverwrite: false }) });
      return state;
    } catch (e) {
      if (go === 4) throw e;
      await new Promise(r => setTimeout(r, 60 + Math.random() * 200 * (go + 1)));
    }
  }
}

export const photoPath = id => `photos/${id}`;
export const savePhoto = (id, bytes, type) => put(photoPath(id), bytes, { access: 'private', contentType: type, allowOverwrite: false });
// useCache: false, so a deleted photo is gone at once. The CDN in front of /api/photo keeps this cheap.
export const loadPhoto = id => get(photoPath(id), { access: 'private', useCache: false });
export const dropPhoto = id => del(photoPath(id));
