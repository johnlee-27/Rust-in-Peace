import { loadPhoto } from '../lib/store.js';

const TYPES = new Set(['image/webp', 'image/jpeg', 'image/png']);

export async function GET(request) {
  const id = new URL(request.url).searchParams.get('id') || '';
  const r = /^[\w-]{12}$/.test(id) ? await loadPhoto(id) : null;
  if (!r || r.statusCode !== 200 || !TYPES.has(r.blob.contentType)) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  return new Response(r.stream, {
    headers: { 'Content-Type': r.blob.contentType, 'Cache-Control': 'public, max-age=86400', 'Vercel-CDN-Cache-Control': 'public, max-age=2592000', 'Vercel-Cache-Tag': `photo-${id}` }
  });
}
