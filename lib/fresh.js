import { dangerouslyDeleteByTag } from '@vercel/functions';

// Clears the copies kept near visitors, so a change shows on the site straight away.
export async function fresh(...tags) {
  try { await dangerouslyDeleteByTag(['photos', ...tags]); } catch (e) { console.warn('cache not cleared', e?.message); }
}
