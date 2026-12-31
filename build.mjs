// Adds a short fingerprint to every file the pages load (js/site.js?v=1a2b3c), so browsers can keep
// files for a year and still pick up a change the moment it goes live.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const root = new URL('./public/', import.meta.url);
const list = dir => readdirSync(new URL(dir + '/', root)).map(f => `${dir}/${f}`);
const seal = new Map();
const mark = f => seal.set(f, createHash('sha1').update(readFileSync(new URL(f, root))).digest('hex').slice(0, 8));
const stamp = f => {
  const url = new URL(f, root), text = readFileSync(url, 'utf8');
  writeFileSync(url, text.replace(/(["'(])((?:\.\.\/)?)((?:js|css|img|fonts|vendor)\/[\w.-]+)(?=["')])/g, (all, open, up, file) => seal.has(file) ? `${open}${up}${file}?v=${seal.get(file)}` : all));
};

[...list('img'), ...list('fonts'), ...list('vendor')].forEach(mark);
[...list('css'), ...list('js')].forEach(f => { stamp(f); mark(f); });
['index.html', 'owner.html'].forEach(stamp);
