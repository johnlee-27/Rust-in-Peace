{
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;

  // ---------------------------------------------------------------- title and bench
  const h1 = $('.word'); Title.mount($('#title')).then(ok => { if (ok) h1.classList.add('steel'); });

  const shots = $$('[data-shot]'), order = shots.map(e => e.dataset.shot), bench = $('#bench');
  let live = false;
  const start = () => { live = !!(Bench && Bench.mount(bench, order, $('#names'), $('#tip'))); root.classList.toggle('no3d', !live); if (live) { wire(); onScroll(); bench.classList.add('lit'); } };
  const soon = window.requestIdleCallback || (f => setTimeout(f, 60));
  Promise.race([document.fonts.load('700 46px Manrope', 'White paper'), new Promise(r => setTimeout(r, 1500))]).catch(() => 0).then(() => soon(start, { timeout: 600 }));

  // each shot is "reached" when its section fills the screen; between two the camera travels
  function onScroll() {
    const H = innerHeight, y = scrollY;
    Title.scroll(clamp(y / (H * .9))); Title.show(y < H * 1.1);
    if (!live) return;
    const at = shots.map((e, i) => i ? e.getBoundingClientRect().top + y + (e.offsetHeight - H) / 2 : 0);
    at[at.length - 1] = shots[shots.length - 1].getBoundingClientRect().top + y;
    let p = 0;
    for (let i = 0; i < at.length - 1; i++) if (y >= at[i]) { const t = clamp((y - at[i]) / Math.max(1, at[i + 1] - at[i])); p = i + clamp((t - .16) / .68); }
    // the first leg happens while the page in between is covering the bench
    if (p > 0 && p < 1) { const a = $('#instrument').getBoundingClientRect().top; p = a < H * 1.15 ? 1 : 0; }
    Bench.scrollTo(p);
    const seen = [$('.hero'), $('#instrument')].some(e => { const r = e.getBoundingClientRect(); return r.bottom > -40 && r.top < H + 40; });
    Bench.show(seen); bench.style.visibility = seen ? '' : 'hidden';
    if (p !== lastP && (Math.abs(p - lastP) > 1.2 || p + lastP === 1 && p * lastP === 0)) Bench.jump(p); lastP = p;
  }
  let lastP = 0, tick = 0;
  addEventListener('scroll', () => { if (!tick) tick = requestAnimationFrame(() => { tick = 0; onScroll(); }); }, { passive: true });
  addEventListener('resize', onScroll); onScroll();

  // ---------------------------------------------------------------- taking the bench apart
  function wire() {
    const pull = $('#pull'), panel = $('.panel');
    const press = (b, v) => b.setAttribute('aria-pressed', v);
    pull.addEventListener('input', () => Bench.explode(pull.value / 100));
    $$('[data-sample]').forEach(b => b.onclick = () => { Bench.sample(b.dataset.sample); $$('[data-sample]').forEach(x => press(x, x === b)); });
    $$('[data-net]').forEach(b => b.onclick = () => { const v = b.getAttribute('aria-pressed') !== 'true'; $$('[data-net]').forEach(x => press(x, x === b && v)); Bench.net(v ? b.dataset.net : null); });
    [['#tNames', 'names'], ['#tCut', 'cut'], ['#tCup', 'cup']].forEach(([id, f]) => { const b = $(id); b.onclick = () => { const v = b.getAttribute('aria-pressed') !== 'true'; press(b, v); Bench[f](v); if (f === 'cut' && v && pull.value > 5) { pull.value = 0; Bench.explode(0); } }; });
    $('#zin').onclick = () => Bench.zoom(.82); $('#zout').onclick = () => Bench.zoom(1.22);
    bench.addEventListener('keydown', e => { const k = { ArrowLeft: [-.15, 0], ArrowRight: [.15, 0], ArrowUp: [0, -.1], ArrowDown: [0, .1] }[e.key]; if (k) { Bench.turn(...k); e.preventDefault(); } });
    Bench.onFree = v => {
      panel.classList.toggle('on', v); bench.tabIndex = v ? 0 : -1;
      if (v) { pull.value = 100; $$('[data-sample]').forEach(x => press(x, x.dataset.sample === 'medium')); Bench.names($('#tNames').getAttribute('aria-pressed') === 'true'); press($('#tCut'), false); press($('#tCup'), false); $$('[data-net]').forEach(x => press(x, false)); }
    };
  }

  // ---------------------------------------------------------------- the trick question
  const quiz = $('.quiz');
  $$('.quiz button').forEach(b => b.onclick = () => {
    const again = quiz.classList.contains('told'); quiz.classList.toggle('told', !again);
    $('#verdict').textContent = again ? '' : b.dataset.said + ' They are the same colour, down to the last digit. Your eye was judging what sat around them, which is what it does to rust every time the light changes.';
    $$('.quiz button').forEach((x, i) => x.textContent = again ? ['The left one', 'The right one'][i] : ['Show me again', 'Show me again'][i]); $$('.quiz button')[1].hidden = !again;
  });

  // ---------------------------------------------------------------- 48 inspectors
  $('#dots').innerHTML = [0, 0, 0, 0, 1, 16, 24, 7, 0, 0].map((n, r) => `<div class="${r === 6 ? 'ref' : ''}"><i>${'<b></b>'.repeat(n)}</i><span>${n || ''}</span><em>${r}</em></div>`).join('');

  // ---------------------------------------------------------------- drag the probe
  const map = (() => { const s = atob(STRIP_MAP.d), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; })();
  const strip = $('#strip'), probe = $('#probe'), spec = $('#spectrum'), out = { eq: $('#eq'), word: $('#word'), mark: $('#mark'), lcd: $('#lcd'), scale: $('.scale') };
  const STEEL = [.65, .62, .60], GONE = [.27, .173, .127];
  let pos = .1, shown = -1;
  function look(x) { // share of the window that has rusted, weighted by how deep
    const w = strip.clientWidth, half = probe.offsetWidth / 2 / w * .72, a = Math.floor(clamp(x - half) * STRIP_MAP.w), b = Math.max(a + 1, Math.ceil(clamp(x + half) * STRIP_MAP.w)); let s = 0, n = 0;
    for (let j = STRIP_MAP.h * .22 | 0; j < STRIP_MAP.h * .78; j++) for (let i = a; i < b; i++) { s += map[j * STRIP_MAP.w + i]; n++; }
    return n ? s / n / 255 * 1.05 : 0;
  }
  function read() {
    const c = look(pos), [r, g, b] = STEEL.map((v, i) => mix(v, GONE[i], c)), ri = r / b, br = (r + g + b) / 3, lv = ri < 1.25 ? 0 : ri < 1.7 ? 1 : 2, name = ['LOW', 'MEDIUM', 'HIGH'][lv];
    probe.style.left = pos * 100 + '%'; probe.setAttribute('aria-valuenow', Math.round(pos * 100)); probe.setAttribute('aria-valuetext', `Rust ${name.toLowerCase()}, index ${ri.toFixed(2)}`);
    out.eq.innerHTML = `<span class="r">${r.toFixed(2)}</span> ÷ <span class="b">${b.toFixed(2)}</span> = <strong>${ri.toFixed(2)}</strong>`;
    out.scale.dataset.level = lv; out.mark.style.left = clamp((ri - .9) / (2.3 - .9)) * 100 + '%';
    LCD.draw(out.lcd, 'Rust: ' + name, `RI=${ri.toFixed(2)} Br=${br.toFixed(2)}`);
    if (Math.abs(c - shown) > .002) { shown = c; drawSpectrum(c); }
  }
  // what comes back, colour by colour
  const HUES = [[400, '#2A1470'], [430, '#4A3BE0'], [470, '#4C8DFF'], [505, '#1FB9C4'], [535, '#2EE59D'], [568, '#CFE257'], [592, '#FFB547'], [618, '#FF6A2B'], [655, '#FF4B55'], [700, '#7A1626']];
  const steelAt = l => .60 + .055 * (l - 400) / 300, rustAt = l => .115 + .245 / (1 + Math.exp((588 - l) / 21));
  function drawSpectrum(c) {
    const dpr = Math.min(devicePixelRatio || 1, 2), W = spec.clientWidth, H = spec.clientHeight; if (!W) return; if (spec.width !== Math.round(W * dpr)) { spec.width = W * dpr; spec.height = H * dpr; }
    const g = spec.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const X = l => (l - 400) / 300 * W, Y = v => H - v / .72 * H, grad = g.createLinearGradient(0, 0, W, 0); HUES.forEach(([l, c]) => grad.addColorStop((l - 400) / 300, c));
    const line = f => { g.beginPath(); for (let l = 400; l <= 700; l += 3) g.lineTo(X(l), Y(f(l))); }, area = f => { line(f); g.lineTo(W, H); g.lineTo(0, H); g.closePath(); };
    area(steelAt); g.fillStyle = grad; g.globalAlpha = .09; g.fill(); g.globalAlpha = 1;
    const now = l => mix(steelAt(l), rustAt(l), c); area(now); g.fillStyle = grad; g.fill();
    line(steelAt); g.setLineDash([2, 7]); g.lineCap = 'round'; g.strokeStyle = 'rgba(242,239,233,.55)'; g.lineWidth = 2; g.stroke(); g.setLineDash([]);
  }
  const drag = e => { const r = strip.getBoundingClientRect(), h = probe.offsetWidth / 2 / r.width; pos = clamp((e.clientX - r.left) / r.width, h, 1 - h); read(); strip.classList.add('used'); };
  strip.addEventListener('pointerdown', e => { strip.setPointerCapture(e.pointerId); drag(e); }); strip.addEventListener('pointermove', e => { if (strip.hasPointerCapture(e.pointerId)) drag(e); });
  probe.addEventListener('keydown', e => { const k = { ArrowLeft: -.02, ArrowRight: .02, ArrowDown: -.02, ArrowUp: .02, PageDown: -.1, PageUp: .1, Home: -1, End: 1 }[e.key]; if (k) { const h = probe.offsetWidth / 2 / strip.clientWidth; pos = clamp(pos + k, h, 1 - h); read(); strip.classList.add('used'); e.preventDefault(); } });
  new ResizeObserver(() => { shown = -1; read(); }).observe(spec);
  // one slow pass along the plate the first time it comes into view
  const rest = .64; new IntersectionObserver((en, io) => { if (!en[0].isIntersecting) return; io.disconnect(); if (calm) { pos = rest; read(); return; } const t0 = performance.now(); (function go(t) { if (strip.classList.contains('used')) return; const k = clamp((t - t0) / 3200), e = 1 - (1 - k) ** 3; pos = mix(.1, rest, e); read(); if (k < 1) requestAnimationFrame(go); })(t0); }, { threshold: .55 }).observe(strip);

  // ---------------------------------------------------------------- circuit: point at a wire
  const circ = $('#circuit'), nets = n => circ.dataset.on = n || '';
  circ.querySelectorAll('[data-n]').forEach(e => { e.addEventListener('pointerenter', () => nets(e.dataset.n)); e.addEventListener('pointerleave', () => nets('')); });
  $$('.nets button').forEach(b => { const on = () => nets(b.dataset.n); b.addEventListener('pointerenter', on); b.addEventListener('focus', on); b.addEventListener('click', on); b.addEventListener('pointerleave', () => nets('')); b.addEventListener('blur', () => nets('')); });

  // ---------------------------------------------------------------- code
  const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const RX = /(\/\*[\s\S]*?\*\/|\/\/[^\n]*)|("(?:[^"\\\n]|\\.)*")|(^#\w+[^\n]*)|\b(const|int|float|long|bool|char|void|struct|return|if|else|while|for|uint8_t|uint16_t|true|false|nullptr|new|break|continue)\b|\b(\d[\d.]*(?:[eE]\d+)?[Lf]?|0x[\da-fA-F]+)\b/gm;
  const paint = s => { let o = '', i = 0; s.replace(RX, (m, c, q, p, k, n, at) => { o += esc(s.slice(i, at)); const t = c ? 'c' : q ? 's' : p ? 'p' : k ? 'k' : 'n'; o += m.split('\n').map(x => `<i class="${t}">${esc(x)}</i>`).join('\n'); i = at + m.length; return m; }); return o + esc(s.slice(i)); };
  $('#src').innerHTML = paint(SKETCH.trimEnd()).split('\n').map((l, i) => `<span id="L${i + 1}">${l.replace(/<[^>]*>/g, '') ? l : ' '}</span>`).join('');
  const lines = SKETCH.split('\n'), find = t => lines.findIndex(l => l.includes(t)) + 1, pre = $('.code pre');
  $$('[data-find]').forEach(b => { const a = find(b.dataset.find), n = +b.dataset.lines; b.onclick = () => { $$('#src .hot').forEach(e => e.classList.remove('hot')); for (let i = a; i < a + n; i++) $('#L' + i)?.classList.add('hot'); pre.scrollTo({ top: $('#L' + a).offsetTop - 70, behavior: calm ? 'auto' : 'smooth' }); $$('[data-find]').forEach(x => x.setAttribute('aria-pressed', x === b)); }; });
  $('#copy').onclick = async e => { const b = e.currentTarget; try { await navigator.clipboard.writeText(SKETCH); b.textContent = 'Copied'; } catch { const r = document.createRange(); r.selectNodeContents($('#src')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent = 'Selected, press Ctrl C'; } setTimeout(() => b.textContent = 'Copy the sketch', 2200); };

  // ---------------------------------------------------------------- photos, added from the owner page
  fetch('/api/photos').then(r => r.ok ? r.json() : null).then(d => {
    if (!d || !d.photos.length) return;
    const box = $('#photos'), row = box.querySelector('.row');
    const big = $('#big'), pic = big.querySelector('img'), line = big.querySelector('p'), many = d.photos.length; let at = 0;
    const name = i => d.photos[i].note || `Photo of the build, ${i + 1} of ${many}`;
    const show = i => { at = (i + many) % many; const p = d.photos[at]; pic.width = p.w; pic.height = p.h; pic.src = p.src; pic.alt = name(at); line.textContent = p.note; if (!big.open) big.showModal(); };
    d.photos.forEach((p, i) => { const b = document.createElement('button'), m = new Image(p.w, p.h); m.loading = 'lazy'; m.decoding = 'async'; m.alt = name(i); m.src = p.src; b.append(m); b.onclick = () => show(i); row.append(b); });
    big.onclick = e => { const by = e.target.dataset.by; if (e.target === big || by === '0') big.close(); else if (by) show(at + +by); };
    big.onkeydown = e => { const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (by) show(at + by); };
    big.classList.toggle('one', many < 2);
    box.querySelector('.small').textContent = d.caption; box.hidden = false;
    if (location.hash === '#photos') box.scrollIntoView();
  }).catch(() => {});
}
