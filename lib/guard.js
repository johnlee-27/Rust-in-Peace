import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { read, change } from './store.js';

const COOKIE = '__Host-rip', HOURS = 2, TRIES = 5, LOCK = 15 * 60e3, DAY = 24 * 60 * 60e3;
const same = (a, b) => a.length === b.length && timingSafeEqual(a, b);

export const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
export const goodPin = pin => typeof pin === 'string' && /^\d{6,12}$/.test(pin);

// Only our own page may talk to the owner endpoints.
export function fromHere(request) {
  const origin = request.headers.get('origin'), host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  try { return !!origin && new URL(origin).host === host; } catch { return false; }
}

// The setup link carries a long key. The server knows only its fingerprint.
export function goodKey(key) {
  const want = Buffer.from(process.env.OWNER_KEY_SHA256 || '', 'hex');
  return typeof key === 'string' && key.length >= 24 && want.length === 32 && same(createHash('sha256').update(key).digest(), want);
}

// While locked, guesses are turned away from memory for ten seconds at a time, without touching the store.
let shut = { until: 0, seen: 0 };

export function setPin(state, pin) {
  const salt = randomBytes(16).toString('hex');
  state.pin = { salt, hash: scryptSync(pin, salt, 32).toString('hex') };
  state.session = randomBytes(32).toString('hex');      // signs everyone out
  state.tries = { n: 0, rounds: 0, until: 0 };
  shut = { until: 0, seen: 0 };
}

// Counts the try before looking at the PIN, so a burst of guesses cannot slip past the counter.
export async function tryPin(pin) {
  if (shut.until > Date.now() && Date.now() - shut.seen < 10e3) return { ok: false, until: shut.until };
  let out = null;
  const state = await change(s => {
    const t = s.tries;
    if (!s.pin) { out = { ok: false, unset: true }; return false; }
    if (t.until > Date.now()) { shut = { until: t.until, seen: Date.now() }; out = { ok: false, until: t.until }; return false; }
    out = null; t.n++;
    if (t.n >= TRIES) { t.until = Date.now() + Math.min(DAY, LOCK * 2 ** t.rounds); t.rounds++; t.n = 0; }
  });
  if (out) return out;
  if (same(scryptSync(pin, state.pin.salt, 32), Buffer.from(state.pin.hash, 'hex'))) {
    await change(s => { s.tries = { n: 0, rounds: 0, until: 0 }; }); shut = { until: 0, seen: 0 };
    return { ok: true, state };
  }
  if (state.tries.until) shut = { until: state.tries.until, seen: Date.now() };
  return state.tries.until ? { ok: false, until: state.tries.until } : { ok: false, left: TRIES - state.tries.n };
}

const sign = (state, exp) => createHmac('sha256', state.session).update(String(exp)).digest();
export function pass(state) {
  const exp = Date.now() + HOURS * 60 * 60e3;
  return { 'Set-Cookie': `${COOKIE}=${exp}.${sign(state, exp).toString('hex')}; Path=/; Max-Age=${HOURS * 3600}; HttpOnly; Secure; SameSite=Strict` };
}
export const noPass = { 'Set-Cookie': `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict` };

export async function owner(request) {
  const [, exp, sig] = (request.headers.get('cookie') || '').match(/(?:^|;\s*)__Host-rip=(\d{13})\.([0-9a-f]{64})(?:;|$)/) || [];
  if (!exp || +exp < Date.now()) return null;
  const { state } = await read();
  return state.session && same(sign(state, exp), Buffer.from(sig, 'hex')) ? state : null;
}
