import { read } from '../lib/store.js';

// What the public page shows: the owner's photos and the line under them. Nothing else leaves the store.
export async function GET() {
  const { state } = await read();
  return Response.json({ caption: state.caption, photos: state.photos.map(({ id, w, h }) => ({ id, w, h })) }, {
    headers: { 'Cache-Control': 'public, max-age=0, must-revalidate', 'Vercel-CDN-Cache-Control': 'public, max-age=600', 'Vercel-Cache-Tag': 'photos' }
  });
}
