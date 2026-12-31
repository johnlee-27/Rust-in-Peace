{
  const $ = s => document.querySelector(s);
  const say = (el, t) => { $(el).textContent = t; };
  const key = new URLSearchParams(location.hash.slice(1)).get('setup');
  if (key) history.replaceState(null, '', location.pathname);      // keep the key out of the address bar

  async function ask(body) {
    const r = await fetch('/api/owner', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: r.ok, status: r.status, ...(await r.json().catch(() => ({}))) };
  }
  const clock = t => new Date(t).toLocaleString([], { hour: 'numeric', minute: '2-digit', ...(t - Date.now() > 12 * 36e5 ? { weekday: 'short' } : {}) });

  // ---------------------------------------------------------------- the door
  function door(note) {
    $('#room').hidden = true; $('#door').hidden = false; $('#pin').value = $('#pin2').value = '';
    if (key) { say('#door h1', 'Choose your PIN.'); say('#doorNote', 'Six digits or more. Nobody else sees it. If you forget it, open this same link again.'); say('#go', 'Save PIN'); $('#twice').hidden = false; }
    say('#oops', note || ''); $('#pin').focus();
  }
  async function enter() {
    const pin = $('#pin').value.trim();
    if (!/^\d{6,12}$/.test(pin)) return say('#oops', 'A PIN is 6 to 12 digits, numbers only.');
    if (key && pin !== $('#pin2').value.trim()) return say('#oops', 'The two PINs don’t match.');
    $('#go').disabled = true; say('#oops', key ? 'Saving' : 'Checking');
    try {
      const r = await ask(key ? { do: 'set-pin', key, pin } : { do: 'open', pin });
      if (r.ok) { say('#oops', ''); return room(r); }
      $('#pin').value = $('#pin2').value = ''; $('#pin').focus();
      say('#oops', { wrong: `Wrong PIN. ${r.left} ${r.left === 1 ? 'try' : 'tries'} left.`, locked: `Too many wrong tries. Try again after ${clock(r.until)}, or open your setup link to choose a new PIN.`, unset: 'No PIN has been chosen yet. Open your setup link first.', key: 'This setup link is not valid.' }[r.error] || 'Something went wrong. Try again.');
    } catch { say('#oops', 'No connection. Try again.'); } finally { $('#go').disabled = false; }
  }
  $('#go').onclick = enter;
  ['#pin', '#pin2'].forEach(s => $(s).addEventListener('keydown', e => { if (e.key === 'Enter') enter(); }));

  // ---------------------------------------------------------------- the photos
  let busy = false;
  function room(d) { $('#door').hidden = true; $('#room').hidden = false; draw(d); $('#caption').value = d.caption; if (key) say('#news', 'PIN saved. From now on, open this page and type it.'); }
  function draw(d) {
    $('#list').replaceChildren(...d.photos.map((p, i) => {
      const li = document.createElement('li'), im = new Image(), bar = document.createElement('div');
      im.src = '/api/photo?id=' + encodeURIComponent(p.id); im.alt = `Photo ${i + 1}`; im.loading = 'lazy';
      const b = (t, f, off) => { const x = document.createElement('button'); x.textContent = t; x.disabled = !!off; x.onclick = () => f(x); bar.append(x); return x; };
      b('Earlier', () => act({ do: 'move', id: p.id, by: -1 }), !i); b('Later', () => act({ do: 'move', id: p.id, by: 1 }), i === d.photos.length - 1);
      const bin = b('Delete', x => { if (x.classList.contains('sure')) return act({ do: 'delete', id: p.id }, 'Deleted.'); x.classList.add('sure'); x.textContent = 'Really delete?'; setTimeout(() => { x.classList.remove('sure'); x.textContent = 'Delete'; }, 4000); }); bin.classList.add('bin');
      li.append(im, bar); return li;
    }));
    if (!d.photos.length && !busy) say('#news', 'No photos yet. The photo row stays hidden on the site until you add one.');
  }
  async function act(body, done = '') {
    if (busy) return; busy = true; say('#news', 'Saving');
    try { const r = await ask(body); busy = false; if (r.status === 401) return door('That took a while, so the page locked itself. Enter your PIN again.'); if (!r.ok) return say('#news', 'That didn’t work. Try again.'); say('#news', done); draw(r); } catch { say('#news', 'No connection. Try again.'); } finally { busy = false; }
  }
  $('#save').onclick = () => act({ do: 'caption', text: $('#caption').value }, 'Line saved.');
  $('#lock').onclick = async () => { await ask({ do: 'lock' }).catch(() => 0); location.reload(); };

  // shrinks the photo in the browser first: quick to upload, and location data in the file is left behind
  async function shrink(file) {
    const im = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, 1400 / Math.max(im.width, im.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); im.close();
    const out = t => new Promise(r => c.toBlob(r, t, .84)); let b = await out('image/webp'); if (!b || b.type !== 'image/webp') b = await out('image/jpeg');
    return { b, w: c.width, h: c.height };
  }
  async function add(files) {
    files = [...files]; if (busy || !files.length) return; busy = true; let good = 0; const bad = []; let last = null;
    for (const [i, f] of files.entries()) {
      say('#news', files.length > 1 ? `Uploading ${i + 1} of ${files.length}` : 'Uploading');
      let s; try { s = await shrink(f); } catch { bad.push(`${f.name} can’t be opened here. Save it as a JPG and try again.`); continue; }
      try {
        const r = await fetch(`/api/upload?w=${s.w}&h=${s.h}`, { method: 'POST', headers: { 'Content-Type': s.b.type }, body: s.b }), d = await r.json().catch(() => ({}));
        if (r.status === 401) { busy = false; return door('That took a while, so the page locked itself. Enter your PIN again.'); }
        if (d.error === 'full') { bad.push('24 photos is the most it holds. Delete one first.'); break; }
        if (!r.ok) { bad.push(`${f.name} didn’t upload. Try it again.`); continue; }
        good++; last = d; draw(d);
      } catch { bad.push(`${f.name} didn’t upload. Check the connection.`); }
    }
    busy = false; $('#files').value = ''; if (last) draw(last);
    say('#news', [good ? `${good === 1 ? 'Photo is' : good + ' photos are'} live on the site.` : '', ...bad].filter(Boolean).join(' '));
  }
  $('#files').onchange = e => add(e.target.files);
  const drop = $('#drop');
  addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); }); addEventListener('dragleave', e => { if (!e.relatedTarget) drop.classList.remove('over'); });
  addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); if (!$('#room').hidden) add(e.dataTransfer.files); });

  if (key) door(); else ask({ do: 'look' }).then(r => r.ok ? room(r) : door(), () => door('No connection. Try again.'));
}
