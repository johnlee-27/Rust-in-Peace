import { randomBytes } from 'node:crypto';
import { change, savePhoto, dropPhoto } from '../lib/store.js';
import { json, fromHere, owner } from '../lib/guard.js';
import { fresh } from '../lib/fresh.js';

const MOST = 24, BYTES = 3e6;
const kind = b => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp'
  : b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'image/jpeg'
  : b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? 'image/png' : null;
const side = v => { const n = Math.round(+v); return n >= 1 && n <= 6000 ? n : null; };

export async function POST(request) {
  if (!fromHere(request)) return json({ error: 'elsewhere' }, 403);
  const me = await owner(request);
  if (!me) return json({ error: 'closed' }, 401);
  if (me.photos.length >= MOST) return json({ error: 'full' }, 409);
  if (+(request.headers.get('content-length') || 0) > BYTES) return json({ error: 'too big' }, 413);

  const q = new URL(request.url).searchParams, w = side(q.get('w')), h = side(q.get('h'));
  const bytes = Buffer.from(await request.arrayBuffer()), type = kind(bytes);
  if (!type || !w || !h) return json({ error: 'not a photo' }, 415);
  if (bytes.length > BYTES) return json({ error: 'too big' }, 413);

  const id = randomBytes(9).toString('base64url');
  await savePhoto(id, bytes, type);
  let full = false;
  const s = await change(s => { full = s.photos.length >= MOST; if (full) return false; s.photos.push({ id, w, h }); });
  if (full) { await dropPhoto(id); return json({ error: 'full' }, 409); }
  await fresh();
  return json({ caption: s.caption, photos: s.photos.map(({ id, w, h }) => ({ id, w, h })) });
}
