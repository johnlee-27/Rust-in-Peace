import { change, dropPhoto } from '../lib/store.js';
import { json, fromHere, goodKey, goodPin, setPin, tryPin, pass, noPass, owner } from '../lib/guard.js';
import { fresh } from '../lib/fresh.js';

const view = s => ({ caption: s.caption, photos: s.photos.map(({ id, w, h }) => ({ id, w, h })) });

export async function POST(request) {
  if (!fromHere(request)) return json({ error: 'elsewhere' }, 403);
  if (+(request.headers.get('content-length') || 0) > 4096) return json({ error: 'too big' }, 413);
  let q; try { q = await request.json(); } catch { return json({ error: 'unreadable' }, 400); }
  if (!q || typeof q !== 'object') return json({ error: 'unreadable' }, 400);

  if (q.do === 'set-pin') {
    if (!goodKey(q.key)) return json({ error: 'key' }, 403);
    if (!goodPin(q.pin)) return json({ error: 'pin' }, 400);
    const s = await change(s => setPin(s, q.pin));
    return json(view(s), 200, pass(s));
  }
  if (q.do === 'open') {
    if (!goodPin(q.pin)) return json({ error: 'pin' }, 400);
    const t = await tryPin(q.pin);
    if (t.ok) return json(view(t.state), 200, pass(t.state));
    return json({ error: t.unset ? 'unset' : t.until ? 'locked' : 'wrong', left: t.left, until: t.until }, t.until ? 429 : 401);
  }
  if (q.do === 'lock') return json({}, 200, noPass);

  const me = await owner(request);
  if (!me) return json({ error: 'closed' }, 401);

  if (q.do === 'look') return json(view(me));
  if (q.do === 'caption') {
    const text = String(q.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 160);
    const s = await change(s => { s.caption = text; }); await fresh(); return json(view(s));
  }
  if (q.do === 'move') {
    const s = await change(s => {
      const i = s.photos.findIndex(p => p.id === q.id), j = i + (q.by < 0 ? -1 : 1);
      if (i < 0 || j < 0 || j >= s.photos.length) return false;
      [s.photos[i], s.photos[j]] = [s.photos[j], s.photos[i]];
    });
    await fresh(); return json(view(s));
  }
  if (q.do === 'delete') {
    let had = false;
    const s = await change(s => { const n = s.photos.length; s.photos = s.photos.filter(p => p.id !== q.id); had = s.photos.length < n; return had; });
    if (had) { await dropPhoto(q.id).catch(e => console.warn('photo file left behind', e?.message)); await fresh(`photo-${q.id}`); }
    return json(view(s));
  }
  return json({ error: 'unknown' }, 400);
}
