import { read } from '../lib/store.js';
import { view } from '../lib/bench.js';

// What the public page shows: the owner's photos and the line under them. Nothing else leaves the store.
export async function GET() {
  const { state } = await read();
  return Response.json(view(state), {
    headers: { 'Cache-Control': 'public, max-age=0, must-revalidate', 'Vercel-CDN-Cache-Control': 'public, max-age=600', 'Vercel-Cache-Tag': 'photos' }
  });
}
