// The bench in 3D, to scale: 1 unit = 1 mm.
// Page scroll moves the camera between "shots"; the last shot hands the model over to the visitor.
const Bench = (() => {
  if (!window.THREE || !THREE.OrbitControls) return null;
  const T = THREE, V = (x, y, z) => new T.Vector3(x, y, z);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

  let renderer, scene, camera, controls, cv;
  const pick = [], api = { ready: false };

  // ------------------------------------------------------------ helpers
  const ink = c => new T.Color(c).convertSRGBToLinear();
  const std = (c, r = .6, m = 0, o = {}) => new T.MeshStandardMaterial(Object.assign({ color: ink(c), roughness: r, metalness: m }, o));
  const flat = (c, o = {}) => new T.MeshBasicMaterial(Object.assign({ color: ink(c), toneMapped: false }, o));
  const add = (o, parent, name, note) => {
    o.castShadow = o.receiveShadow = true;
    if (name) { o.userData = { name, note }; pick.push(o); }
    parent.add(o); return o;
  };
  const box = (w, h, d, mat, x, y, z, parent, name, note) => {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat); m.position.set(x, y, z);
    return add(m, parent, name, note);
  };
  const cyl = (r1, r2, h, mat, x, y, z, parent, name, note, seg = 24) => {
    const m = new T.Mesh(new T.CylinderGeometry(r1, r2, h, seg), mat); m.position.set(x, y, z);
    return add(m, parent, name, note);
  };
  // board with rounded corners and a soft edge; y is the underside
  function slab(w, h, d, r, mat, x, y, z, parent, name, note, bevel = .35) {
    const a = w / 2 - bevel, b = d / 2 - bevel, s = new T.Shape();
    s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.quadraticCurveTo(a, -b, a, -b + r); s.lineTo(a, b - r); s.quadraticCurveTo(a, b, a - r, b);
    s.lineTo(-a + r, b); s.quadraticCurveTo(-a, b, -a, b - r); s.lineTo(-a, -b + r); s.quadraticCurveTo(-a, -b, -a + r, -b);
    const g = new T.ExtrudeGeometry(s, { depth: h - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 8 });
    g.rotateX(-Math.PI / 2); g.translate(0, bevel, 0);
    const m = new T.Mesh(g, mat); m.position.set(x, y, z);
    return add(m, parent, name, note);
  }
  function face(w, d, tex, x, y, z, parent, o = {}) {
    const m = new T.Mesh(new T.PlaneGeometry(w, d), std(0xffffff, .55, .05, Object.assign({ map: tex }, o)));
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; parent.add(m); return m;
  }
  function ctex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t;
  }
  const glowTex = () => ctex(128, 128, g => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.42)'); r.addColorStop(.6, 'rgba(255,255,255,.09)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  });
  let glowMap;
  const glow = (color, size, op, parent, x, y, z) => {
    const s = new T.Sprite(new T.SpriteMaterial({ map: glowMap, color: ink(color), toneMapped: false, transparent: true, opacity: op, blending: T.AdditiveBlending, depthWrite: false }));
    s.scale.set(size, size, 1); s.position.set(x, y, z); parent.add(s); return s;
  };

  // ------------------------------------------------------------ data
  const WIRES = [
    ['a5v', '#d8343b', 'Arduino 5V', '+ rail', '5V'], ['agnd', '#23262b', 'Arduino GND', '− rail', 'GND'],
    ['asda', '#2f6fe4', 'Arduino A4', 'SDA column', 'SDA'], ['ascl', '#e2b007', 'Arduino A5', 'SCL column', 'SCL'],
    ['lgnd', '#23262b', 'LCD GND', '− rail', 'GND'], ['lvcc', '#d8343b', 'LCD VCC', '+ rail', '5V'],
    ['lsda', '#2f6fe4', 'LCD SDA', 'SDA column', 'SDA'], ['lscl', '#e2b007', 'LCD SCL', 'SCL column', 'SCL'],
    ['svin', '#d8343b', 'Sensor VIN', '+ rail', '5V'], ['sgnd', '#23262b', 'Sensor GND', '− rail', 'GND'],
    ['ssda', '#2f6fe4', 'Sensor SDA', 'SDA column', 'SDA'], ['sscl', '#e2b007', 'Sensor SCL', 'SCL column', 'SCL'],
    ['sled', '#f07d18', 'Sensor LED', 'Arduino D9', 'Lamp'],
    ['rr', '#ff5c66', 'Arduino D10', '220 Ω, then the red leg', 'Verdict'], ['rg', '#2fbf71', 'Arduino D11', '220 Ω, then the green leg', 'Verdict'],
    ['rb', '#8a6be0', 'Arduino D12', '220 Ω, then the blue leg', 'Verdict'], ['rk', '#23262b', 'Longest LED leg', '− rail', 'GND']
  ];
  const SURF = { // what comes back, compared with white paper: r, g, b
    white: { x: -50, h: .6, rgb: [1, 1, 1], lcd: ['Calibrating...', 'Hold still'], led: null },
    clean: { x: -18, h: 3, rgb: [.65, .62, .60], lcd: ['Rust: LOW', 'RI=1.08 Br=0.62'], led: 0x2ee59d },
    medium: { x: 12, h: 3, rgb: [.42, .31, .288], lcd: ['Rust: MEDIUM', 'RI=1.46 Br=0.34'], led: 0x4c8dff },
    heavy: { x: 42, h: 3, rgb: [.27, .173, .127], lcd: ['Rust: HIGH', 'RI=2.12 Br=0.19'], led: 0xff4b55 }
  };
  const BASE = { ard: V(-58, 0, 0), bb: V(24, 0, 0), lcd: V(-8, 27, -72), card: V(35, 0, 78) };
  const EXP = { ard: V(-34, 26, -4), bb: V(20, 0, 0), lcd: V(0, 34, -44), card: V(4, 0, 46) };

  // shots: camera, target, where the probe is, how high it hovers, exploded, cut open
  const SHOTS = {
    hero: { c: [70, 104, 300], t: [14, 30, 10], s: 'heavy', hover: 34, ex: 0, cut: 0, led: 1 },
    box: { c: [118, 24, 134], t: [77, 6, 74], s: 'heavy', hover: 0, ex: 0, cut: 1, led: 0 },
    white: { c: [16, 27, 134], t: [-15, 5, 74], s: 'white', hover: 0, ex: 0, cut: 1, led: 0 },
    metal: { c: [82, 27, 134], t: [47, 6, 74], s: 'medium', hover: 0, ex: 0, cut: 1, led: 0 },
    verdict: { c: [30, 66, 96], t: [2, 18, -40], s: 'medium', hover: 0, ex: 0, cut: 0, led: 1 },
    apart: { c: [150, 176, 356], t: [6, 24, 16], s: 'medium', hover: 0, ex: 1, cut: 0, led: 1 }
  };
  const PHONE = { // a tall screen needs to stand further back
    hero: { c: [104, 214, 520], t: [34, 22, 14] }, box: { c: [140, 40, 170], t: [77, -8, 74] }, white: { c: [30, 44, 168], t: [-15, -8, 74] },
    metal: { c: [98, 44, 168], t: [47, -8, 74] }, verdict: { c: [6, 134, 158], t: [-8, 6, -56] }, apart: { c: [214, 300, 640], t: [4, 26, 22] }
  };

  // ------------------------------------------------------------ state
  const st = { p: 0, want: 0, order: [], ex: 0, cut: 0, hover: 30, cup: false, names: false, net: null, free: false, touched: false, sample: 'heavy', exWant: null, blend: 1 };
  let probePos = V(0, 0, 0), dirty = true, lcdNow = '', visible = true, hopT = 1, hopFrom = null;

  // ------------------------------------------------------------ build
  let ard, bb, lcd, probe, pcb, lid, spacer, cardG, cup, walls, rays, cone, spot, sprite, lcdCv, lcdTex, wires, rgb, sun;

  function build() {
    scene = new T.Scene();
    glowMap = glowTex();

    // light: a cool window behind, a dim room, and the instrument's own lamps
    const envScene = new T.Scene();
    [[0x8fb2d8, 1.5, 60, 26, 0, 30, -60], [0xffffff, 1.0, 26, 60, -60, 14, 10], [0xffb487, .8, 26, 30, 60, 6, 20], [0x1a2230, .6, 200, 200, 0, 80, 0]].forEach(([c, k, w, h, x, y, z]) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k * 2.2), side: T.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); envScene.add(m);
    });
    const pm = new T.PMREMGenerator(renderer); scene.environment = pm.fromScene(envScene, .04).texture; pm.dispose();
    scene.add(new T.HemisphereLight(0xaec4e0, 0x141a24, .5));
    sun = new T.DirectionalLight(0xdfeaff, 1.15); sun.position.set(-130, 230, 40); sun.castShadow = true;
    sun.shadow.mapSize.setScalar(innerWidth < 700 ? 1024 : 2048); sun.shadow.bias = -.0005; sun.shadow.normalBias = .4; sun.shadow.radius = 5;
    Object.assign(sun.shadow.camera, { left: -230, right: 230, top: 220, bottom: -220, near: 20, far: 620 }); scene.add(sun);
    const rim = new T.DirectionalLight(0x6fa0ff, .8); rim.position.set(80, 70, -220); scene.add(rim);
    const warm = new T.DirectionalLight(0xff9a62, .32); warm.position.set(200, 60, 160); scene.add(warm);

    // cutting mat, 10 mm grid, fading into the dark
    const mat = ctex(2048, 1536, (g, W, H) => {
      g.fillStyle = '#0f141c'; g.fillRect(0, 0, W, H);
      const s = W / 100;
      for (let i = 0; i <= 100; i++) { g.fillStyle = i % 5 ? 'rgba(150,180,215,.055)' : 'rgba(150,180,215,.13)'; g.fillRect(i * s, 0, 1.6, H); g.fillRect(0, i * s, W, 1.6); }
    });
    const fade = ctex(512, 384, (g, W, H) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.translate(W / 2, H / 2); g.scale(1, H / W);
      const r = g.createRadialGradient(0, 0, W * .10, 0, 0, W * .5); r.addColorStop(0, '#fff'); r.addColorStop(.5, '#777'); r.addColorStop(1, '#000');
      g.fillStyle = r; g.beginPath(); g.arc(0, 0, W / 2, 0, 7); g.fill();
    });
    const desk = new T.Mesh(new T.PlaneGeometry(1000, 750), std(0x9aa2ad, .9, 0, { map: mat, alphaMap: fade, transparent: true, envMapIntensity: .12 }));
    desk.rotation.x = -Math.PI / 2; desk.position.set(5, 0, 10); desk.receiveShadow = true; desk.renderOrder = -1; scene.add(desk);

    buildArduino(); buildBreadboard(); buildLCD(); buildProbe(); buildCard(); buildWires();
    fuse([ard, bb, api._led, lcd, probe, spacer, pcb, lid, cardG]);
  }

  const PIN = { D12: [31.5, 50.8], D11: [34.04, 50.8], D10: [36.58, 50.8], D9: [39.12, 50.8], '5V': [35.56, 2.54], GND: [38.1, 2.54], A4: [60.96, 2.54], A5: [63.5, 2.54] };
  const AU = (u, w) => [u - 34.29, 26.67 - w];

  function headerTex(n) {
    const t = ctex(32, 32, g => { g.fillStyle = '#17191d'; g.fillRect(0, 0, 32, 32); g.fillStyle = '#000'; g.fillRect(9, 9, 14, 14); g.fillStyle = '#5b4d28'; g.fillRect(12, 12, 8, 8); });
    t.wrapS = T.RepeatWrapping; t.repeat.set(n, 1); return t;
  }
  function buildArduino() {
    ard = new T.Group(); scene.add(ard);
    const tex = ctex(1372, 1068, (g, W, H) => {
      g.scale(2, 2); W /= 2; H /= 2;
      g.fillStyle = '#0a6b78'; g.fillRect(0, 0, W, H);
      g.strokeStyle = 'rgba(140,220,226,.16)'; g.lineWidth = 2;
      for (let i = 0; i < 16; i++) { g.beginPath(); g.moveTo(150 + i * 25, 62); g.lineTo(150 + i * 25, 120 + i * 9); g.lineTo(230 + i * 19, 210 + i * 9); g.lineTo(230 + i * 19, 330); g.stroke(); }
      for (let i = 0; i < 90; i++) { g.fillStyle = 'rgba(214,190,120,.5)'; g.beginPath(); g.arc(90 + (i * 97) % 560, 90 + (i * 53) % 370, 2.2, 0, 7); g.fill(); }
      const t = (s, u, w, size, bold) => { g.font = `${bold ? '700 ' : '600 '}${size}px Manrope, Arial`; g.textAlign = 'center'; g.fillStyle = '#eaf6f6'; g.fillText(s, u * 10, (53.34 - w) * 10); };
      t('UNO', 43, 29, 54, 1); t('DIGITAL (PWM~)', 47, 44, 19);
      ['', '', 'AREF', 'GND', '13', '12', '~11', '~10', '~9', '8'].forEach((s, i) => t(s, 18.8 + i * 2.54, 46.6, 13));
      ['7', '~6', '~5', '4', '~3', '2', 'TX', 'RX'].forEach((s, i) => t(s, 45.72 + i * 2.54, 46.6, 13));
      ['IOREF', 'RESET', '3.3V', '5V', 'GND', 'GND', 'VIN'].forEach((s, i) => t(s, 27.94 + i * 2.54, 6.6, 10.5));
      ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'].forEach((s, i) => t(s, 50.8 + i * 2.54, 6.6, 13));
      t('POWER', 33, 9.6, 16); t('ANALOG IN', 57, 9.6, 16);
    });
    slab(68.58, 1.7, 53.34, 2.2, std(0x0a6b78, .5, .1), 0, 2, 0, ard, 'Arduino Uno', 'Reads the sensor, works out the Rust Index, drives the display. 68.6 × 53.4 mm.', .25);
    face(68, 52.8, tex, 0, 3.74, 0, ard, { roughness: .42, metalness: .12 });
    [[14, 2.6], [15.2, 50.7], [66, 7.6], [66, 35.5]].forEach(([u, w]) => { const [x, z] = AU(u, w); cyl(2, 2, 2, std(0x1b1f25, .8), x, 1, z, ard); });
    const hd = (n, u0, w, note) => {
      const [x, z] = AU(u0 + (n - 1) * 1.27, w), k = std(0x17191d, .55), top = std(0xffffff, .7, 0, { map: headerTex(n) });
      const m = new T.Mesh(new T.BoxGeometry(n * 2.54, 8.5, 2.54), [k, k, top, k, k, k]); m.position.set(x, 7.95, z); add(m, ard, 'Pin header', note);
    };
    hd(10, 18.8, 50.8, 'D9 powers the sensor’s lamp. D10, D11 and D12 drive the verdict light.'); hd(8, 45.72, 50.8, 'D0 to D7, not used.');
    hd(8, 25.4, 2.54, '5V and GND feed the breadboard rails.'); hd(6, 50.8, 2.54, 'A4 is SDA and A5 is SCL: the two data wires.');
    const metal = std(0xc9d0d7, .28, 1), blk = std(0x15171b, .42);
    let [x, z] = AU(1.7, 38.1); box(16, 10.8, 12, metal, x, 9.1, z, ard, 'USB socket', 'Power and code both arrive through one cable.');
    box(.4, 7.6, 8.6, std(0x0a0b0d, .9), x - 8.05, 9.1, z, ard);
    [x, z] = AU(4.6, 7.6); box(14, 10.6, 9, blk, x, 9, z, ard, 'DC jack', 'Not used. USB is enough.');
    [x, z] = AU(47, 17); box(35.6, 3.6, 7.4, blk, x, 7.1, z, ard, 'ATmega328P', 'The chip that runs the sketch.'); box(37.6, 1.6, 9.2, std(0x25282e, .6), x, 4.5, z, ard);
    for (let i = 0; i < 14; i++) [-1, 1].forEach(s => box(.6, 3, .4, metal, x - 16.5 + i * 2.54, 5.6, z + s * 4, ard));
    [x, z] = AU(18.5, 30); box(7, 1.4, 7, blk, x, 4.4, z, ard);
    [x, z] = AU(6.3, 49); box(6, 3.4, 6, metal, x, 5.4, z, ard, 'Reset', 'One press runs one test.'); cyl(1.6, 1.6, 1.6, std(0xa52222, .5), x, 7.6, z, ard);
    [[12.5, 14], [17, 14]].forEach(([u, w]) => { const [a, b] = AU(u, w); cyl(3.1, 3.1, 6.6, std(0xb9c0c8, .3, .9), a, 7.2, b, ard); cyl(3.12, 3.12, 1.2, blk, a, 4.3, b, ard); });
    [x, z] = AU(27.5, 38); const xt = slab(11, 3.4, 4.4, 2, metal, x, 3.7, z, ard);
    [[24, 42.5, 0xffd9a0], [28, 42.5, 0x3a3f46], [60, 40, 0x6dffb0]].forEach(([u, w, c]) => { const [a, b] = AU(u, w); box(1.7, .8, 1, flat(c), a, 4.1, b, ard); });
    { const [a, b] = AU(60, 40); glow(0x4dffa0, 9, .5, ard, a, 5.2, b); }
    [x, z] = AU(64.6, 27.9); box(5, 2.4, 7.6, blk, x, 5, z, ard); for (let i = 0; i < 6; i++) box(.64, 6, .64, std(0xd8b75c, .3, 1), x - 1.27 + (i % 2) * 2.54, 8, z - 2.54 + (i / 2 | 0) * 2.54, ard);
    // cable
    [x, z] = AU(-6.3, 38.1); box(20, 9.4, 11, std(0x1d3f7d, .5), x - 9, 9.1, z, ard, 'USB cable', 'To any laptop or 5 V supply.');
    const c = new T.CatmullRomCurve3([V(x - 18, 9, z), V(x - 38, 9, z - 3), V(x - 80, 3.4, z - 34), V(x - 190, 2.6, z - 80), V(x - 330, 2.6, z - 96)]);
    add(new T.Mesh(new T.TubeGeometry(c, 80, 2.3, 10), std(0x1d3f7d, .45)), ard);
  }

  const ROWS = 'abcdefghij', ROWZ = [-14, -11.46, -8.92, -6.38, -3.84, 3.84, 6.38, 8.92, 11.46, 14];
  const colX = c => -36.83 + (c - 1) * 2.54, railX = k => -33.02 + k * 2.54 + Math.floor(k / 5) * 2.54, RAILZ = { '+': 19.5, '-': 22.04 };
  function buildBreadboard() {
    bb = new T.Group(); scene.add(bb);
    const tex = ctex(1652, 1092, (g, W, H) => {
      g.scale(2, 2); W /= 2;
      g.fillStyle = '#ccd1d5'; g.fillRect(0, 0, W, 546);
      const P = (x, z) => [(x + 41.27) * 10, (z + 27.3) * 10];
      g.fillStyle = '#b4babf'; g.fillRect(0, 257, W, 32);
      const hole = (x, z) => { const [a, b] = P(x, z); g.fillStyle = '#a3aab0'; g.fillRect(a - 7, b - 7, 14, 14); g.fillStyle = '#23272c'; g.fillRect(a - 4.5, b - 4.5, 9, 9); };
      for (let c = 1; c <= 30; c++) ROWZ.forEach(z => hole(colX(c), z));
      for (let k = 0; k < 25; k++) [19.5, 22.04, -19.5, -22.04].forEach(z => hole(railX(k), z));
      const line = (z, col) => { g.fillStyle = col; g.fillRect(40, P(0, z)[1] - 2, W - 80, 4); };
      line(17.6, '#d8343b'); line(24, '#2f6fe4'); line(-17.6, '#2f6fe4'); line(-24, '#d8343b');
      g.font = '600 13px Manrope, Arial'; g.textAlign = 'center'; g.fillStyle = '#6a727a';
      [1, 5, 10, 15, 20, 25, 30].forEach(c => { const a = P(colX(c), 0)[0]; g.fillText(c, a, P(0, -15.6)[1]); g.fillText(c, a, P(0, 16.5)[1]); });
      ROWZ.forEach((z, i) => { g.fillText(ROWS[i], 26, P(0, z)[1] + 4); g.fillText(ROWS[i], W - 26, P(0, z)[1] + 4); });
    });
    slab(82.55, 8.6, 54.6, 1.2, std(0xc3c9ce, .55), 0, 0, 0, bb, 'Breadboard', 'Column 18 joins the three SDA wires, column 22 the three SCL wires. No soldering.', .4);
    face(81.6, 53.7, tex, 0, 8.63, 0, bb, { roughness: .6 });

    // verdict light: one RGB LED and three resistors
    const leg = std(0xcfd4d9, .3, 1), led = new T.Group(); bb.add(led); api._led = led;
    [[10, -1.9], [11, -.63], [12, .63], [13, 1.9]].forEach(([c, dx], i) => {
      const a = V(colX(c), 8.2, ROWZ[9]), b = V(colX(11.5) + dx * .72, 17.4, ROWZ[9]);
      const m = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([a, V(a.x, 11, a.z), V(b.x, 14.5, b.z), b]), 16, .26, 6), leg); add(m, led);
    });
    const lens = new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: .08, transparent: true, opacity: .8, envMapIntensity: .35, emissive: 0x000000 });
    const cx = colX(11.5), cz = ROWZ[9];
    cyl(2.9, 2.9, 1, lens, cx, 17.9, cz, led); cyl(2.5, 2.5, 5, lens, cx, 20.8, cz, led, 'Verdict light', 'One RGB LED. Green for low, blue for medium, red for high.');
    const dome = new T.Mesh(new T.SphereGeometry(2.5, 24, 12, 0, 7, 0, Math.PI / 2), lens); dome.position.set(cx, 23.3, cz); add(dome, led);
    const core = new T.Mesh(new T.SphereGeometry(1.1, 12, 10), flat(0x333a44)); core.position.set(cx, 20.6, cz); led.add(core);
    const pl = new T.PointLight(0xffffff, 0, 90, 2); pl.position.set(cx, 25, cz + 4); led.add(pl);
    rgb = { lens, core, pl, halo: glow(0xffffff, 64, 0, led, cx, 21.5, cz) };
    const bands = [0xc23b2e, 0xc23b2e, 0x6b3a1b, 0xc9a13b];
    [10, 12, 13].forEach(c => {
      const g = new T.Group(); g.position.set(colX(c), 11.4, 0); bb.add(g);
      const b = cyl(1.1, 1.1, 5.4, std(0x7fb2c4, .5), 0, 0, 0, g, '220 Ω resistor', 'Keeps each colour of the LED at a safe current.'); b.rotation.x = Math.PI / 2;
      bands.forEach((k, i) => { const r = cyl(1.14, 1.14, .5, std(k, .5), 0, 0, -1.7 + i * 1.05, g); r.rotation.x = Math.PI / 2; });
      const w = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([V(0, -3.2, -3.84), V(0, -.3, -3.7), V(0, 0, -2.6), V(0, 0, 2.6), V(0, -.3, 3.7), V(0, -3.2, 3.84)]), 40, .26, 6), leg); add(w, g);
    });
  }

  const LCDPINS = ['GND', 'VCC', 'SDA', 'SCL'], lcdPinY = i => 7.5 + 3.81 - i * 2.54;
  function buildLCD() {
    lcd = new T.Group(); lcd.rotation.x = -.34; scene.add(lcd);
    lcdCv = document.createElement('canvas'); lcdCv.width = 1032; lcdCv.height = 256;
    lcdTex = new T.CanvasTexture(lcdCv); lcdTex.encoding = T.sRGBEncoding; lcdTex.anisotropy = 8;
    const pcb = slab(80, 1.6, 36, .8, std(0x1f6b3a, .5, .1), 0, 0, 0, lcd, '16×2 LCD', 'Line one gives the verdict. Line two gives the Rust Index and the brightness.', .2); pcb.rotation.x = Math.PI / 2; pcb.position.set(0, 0, -.8);
    const bez = slab(71.2, 6.6, 24.4, 1, std(0x0c0d10, .35, .2), 0, 0, 0, lcd, null, null, .5); bez.rotation.x = Math.PI / 2; bez.position.set(0, 0, .8);
    const glass = new T.Mesh(new T.PlaneGeometry(64.5, 16), new T.MeshBasicMaterial({ map: lcdTex, toneMapped: false })); glass.position.set(0, 0, 7.48); lcd.add(glass);
    const gl = new T.PointLight(0x3f7bff, 1.1, 120, 2); gl.position.set(0, -2, 26); lcd.add(gl);
    const h = glow(0x2f6bff, 1, .34, lcd, 0, 0, 10); h.scale.set(150, 76, 1);
    [[-37, 15], [37, 15], [-37, -15], [37, -15]].forEach(([x, y]) => { const c = cyl(1.6, 1.6, .5, std(0xd8b75c, .3, 1), x, y, .85, lcd); c.rotation.x = Math.PI / 2; });
    box(41.6, 19.3, 1.6, std(0x121417, .5), -18, 7.5, -10, lcd, 'I²C backpack', 'Shrinks the display’s sixteen pins down to four wires.');
    box(40, 2.5, 8, std(0x0e0f12), -18, 15.5, -5, lcd); box(10, 4, 1.6, std(0x0b0c0e, .4), -14, 6, -11.6, lcd);
    box(6.5, 6.5, 4.5, std(0x1f5fbf, .4), -2, 4, -13, lcd, 'Contrast screw', 'Turn it if the screen is lit but empty.');
    box(2.5, 10.2, 2.5, std(0x0e0f12), -40.1, 7.5, -10, lcd);
    LCDPINS.forEach((p, i) => box(7, .64, .64, std(0xd8b75c, .3, 1), -44, lcdPinY(i), -10, lcd));
    const st1 = box(3, 47, 22, std(0x1a2029, .8), -30, -8, -17, lcd); st1.rotation.x = .34; const st2 = box(3, 47, 22, std(0x1a2029, .8), 30, -8, -17, lcd); st2.rotation.x = .34;
  }

  const pinNames = ['VIN', 'GND', '3V3', 'SCL', 'SDA', 'INT', 'LED'], pinX = i => -7.62 + i * 2.54;
  function buildProbe() {
    probe = new T.Group(); scene.add(probe);
    spacer = new T.Group(); probe.add(spacer);
    const card = std(0x16181c, .92), note = 'Black card, 7 mm tall. It fixes the distance and keeps the room out.';
    walls = [box(24, 7, 1.6, card, 0, 3.5, 11.2, spacer, 'Spacer tube', note), box(24, 7, 1.6, card, 0, 3.5, -11.2, spacer, 'Spacer tube', note),
      box(1.6, 7, 20.8, card, -11.2, 3.5, 0, spacer, 'Spacer tube', note), box(1.6, 7, 20.8, card, 11.2, 3.5, 0, spacer, 'Spacer tube', note)];
    pcb = new T.Group(); probe.add(pcb);
    slab(20.6, 1.6, 20.6, 1, std(0x4a2378, .45, .1), 0, 7.05, 0, pcb, 'TCS34725 board', 'Mounted face down, so the chip and its lamp look straight at the metal.', .2);
    box(2.6, .9, 2.6, std(0x0b0b0d, .2), 0, 6.55, -2.4, pcb, 'Colour sensor chip', 'Separate red, green, blue and clear light detectors.');
    box(1.3, .3, 1.3, flat(0x9aa4b2), 0, 6.05, -2.4, pcb);
    box(3.2, 1.1, 3.2, flat(0xfff4dc), 0, 6.45, 4.2, pcb, 'White lamp', 'The only light the sensor should ever see.');
    box(17.8, 2.5, 2.5, std(0x0e0f12), 0, 9.85, -8.4, pcb);
    pinNames.forEach((p, i) => box(.64, 11, .64, std(0xd8b75c, .3, 1), pinX(i), 14.1, -8.4, pcb));
    lid = new T.Group(); probe.add(lid); slab(24, 1.1, 17.6, .8, std(0x101216, .85), 0, 8.75, 3.2, lid, 'Lid', 'Hold the probe here.', .2);

    // lamp light and what comes back
    spot = new T.SpotLight(0xfff0d6, 0, 120, .5, .65, 1.2); spot.position.set(0, 7, 1); spot.target.position.set(0, -40, 1); probe.add(spot, spot.target);
    const cg = ctex(4, 128, (g, W, H) => { const l = g.createLinearGradient(0, 0, 0, H); l.addColorStop(0, 'rgba(255,255,255,.95)'); l.addColorStop(1, 'rgba(255,255,255,.12)'); g.fillStyle = l; g.fillRect(0, 0, W, H); });
    cone = new T.Mesh(new T.CylinderGeometry(3, 13, 1, 48, 1, true), new T.MeshBasicMaterial({ map: cg, color: ink(0xffd69a), toneMapped: false, transparent: true, opacity: .3, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); probe.add(cone);
    sprite = glow(0xffe2b0, 40, .7, probe, 0, 3, 2);
    rays = [0xff4b55, 0x2ee59d, 0x4c8dff].map((c, i) => {
      const x = (i - 1) * 4.6, g = new T.Group(); probe.add(g);
      const ray = (a, b, col, r) => { const d = b.clone().sub(a), m = new T.Mesh(new T.CylinderGeometry(r, r, d.length(), 10, 1, true), flat(col, { transparent: true, opacity: 1, depthWrite: false })); m.position.copy(a).addScaledVector(d, .5); m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); g.add(m); return m; };
      const hit = V(x, .1, 1);
      ray(V(0, 5.9, 4.2), hit, c, .2).material.opacity = .9;
      return { g, back: ray(hit, V(0, 5.9, -2.4), c, .34), halo: ray(hit, V(0, 5.9, -2.4), c, .8) };
    });

    const cm = new T.MeshPhysicalMaterial({ color: ink(0x9fb0c4), roughness: .35, transparent: true, opacity: .22, side: T.DoubleSide, depthWrite: false });
    cup = new T.Mesh(new T.CylinderGeometry(26, 35, 75, 56, 1, true), cm); const top = new T.Mesh(new T.CircleGeometry(26, 56), cm); top.rotation.x = -Math.PI / 2; top.position.y = 37.5; cup.add(top); cup.visible = false; scene.add(cup);
  }

  function buildCard() {
    cardG = new T.Group(); scene.add(cardG);
    slab(150, .8, 70, 3, std(0x15181d, .9), 0, 0, 0, cardG, 'Sample card', 'White paper first, then three pieces of steel.', .15);
    const names = { white: 'White paper', clean: 'Clean', medium: 'Mild rust', heavy: 'Heavy rust' };
    const lt = ctex(1500, 160, g => { g.font = '700 46px Manrope, Arial'; g.textAlign = 'center'; g.fillStyle = '#aab4c0'; Object.entries(SURF).forEach(([k, s]) => g.fillText(names[k], (s.x + 75) * 10, 90)); });
    const lm = face(150, 16, lt, 0, .86, 24.5, cardG, { transparent: true });
    const load = new T.TextureLoader(), side = std(0x7f8890, .4, .9), rsd = std(0x5a2a16, .9);
    Object.entries(SURF).forEach(([k, s]) => {
      if (k === 'white') { slab(33, s.h, 33, .6, std(0xe9e9e4, .95), s.x, .8, -4, cardG, 'White paper', 'Every reading is compared with this. It counts as 1.00.', .1); return; }
      const sd = k === 'heavy' ? rsd : side;
      slab(25, s.h, 30, .5, sd, s.x, .8, -4, cardG, names[k], k === 'clean' ? 'Mild steel, sanded bright.' : k === 'medium' ? 'Mild steel after a day or two in salt water.' : 'Mild steel after about a week in salt water and vinegar.', .2);
      const t = load.load({ clean: 'img/plate-clean.webp', medium: 'img/plate-medium.webp', heavy: 'img/plate-heavy.webp' }[k], () => { dirty = true; }); t.encoding = T.sRGBEncoding; t.anisotropy = 8;
      const f = face(24.5, 29.5, t, s.x, .84 + s.h, -4, cardG, { roughness: k === 'clean' ? .34 : k === 'medium' ? .62 : .95, metalness: k === 'clean' ? .75 : k === 'medium' ? .3 : 0, bumpMap: t, bumpScale: k === 'clean' ? .02 : .35 });
    });
  }

  // ------------------------------------------------------------ wires
  const UP = V(0, 1, 0), SEG = 56, RND = 7, COS = [], SIN = [];
  for (let j = 0; j <= RND; j++) { COS.push(Math.cos(j / RND * Math.PI * 2)); SIN.push(-Math.sin(j / RND * Math.PI * 2)); }
  let plugs;
  function buildWires() {
    const E = {
      ard: n => ({ o: ard, p: V(PIN[n][0] - 34.29, 12.2, 26.67 - PIN[n][1]), d: UP }), hole: (c, r) => ({ o: bb, p: V(colX(c), 8.6, ROWZ[ROWS.indexOf(r)]), d: UP }),
      rail: (s, k) => ({ o: bb, p: V(railX(k), 8.6, RAILZ[s]), d: UP }), lcd: i => ({ o: lcd, p: V(-40.5, lcdPinY(i), -10), d: V(-1, 0, 0) }), pr: n => ({ o: pcb, p: V(pinX(pinNames.indexOf(n)), 11.1, -8.4), d: UP })
    };
    const ENDS = {
      a5v: [E.ard('5V'), E.rail('+', 0), 0], agnd: [E.ard('GND'), E.rail('-', 1), 3], asda: [E.ard('A4'), E.hole(18, 'f'), [[.3, 17, 6], [.7, 17, 4]]], ascl: [E.ard('A5'), E.hole(22, 'f'), [[.3, 19, 10], [.7, 19, 8]]],
      lgnd: [E.lcd(0), E.rail('-', 5), [[.12, 0, 6], [.55, 9, 6]]], lvcc: [E.lcd(1), E.rail('+', 6), [[.12, -2, 5], [.55, 7, 3]]], lsda: [E.lcd(2), E.hole(18, 'g'), [[.12, -4, 4], [.6, 8, -4]]], lscl: [E.lcd(3), E.hole(22, 'g'), [[.12, -5, 3], [.6, 10, -7]]],
      svin: [E.pr('VIN'), E.rail('+', 22), 2], sgnd: [E.pr('GND'), E.rail('-', 23), 4], ssda: [E.pr('SDA'), E.hole(18, 'h'), 5], sscl: [E.pr('SCL'), E.hole(22, 'h'), 7], sled: [E.pr('LED'), E.ard('D9'), [[.3, 10, -58], [.65, 2, -46], [.9, 14, -16]]],
      rr: [E.ard('D10'), E.hole(10, 'b'), [[.5, 24, 1]]], rg: [E.ard('D11'), E.hole(12, 'b'), [[.5, 25.5, -1]]], rb: [E.ard('D12'), E.hole(13, 'b'), [[.5, 27, -3]]], rk: [E.hole(11, 'g'), E.rail('-', 12), [[.5, 22, 0]]]
    };
    plugs = new T.InstancedMesh(new T.BoxGeometry(2.5, 14, 2.5), std(0x121417, .45), WIRES.length * 2); plugs.castShadow = plugs.receiveShadow = true; plugs.frustumCulled = false; scene.add(plugs);
    const index = []; for (let i = 0; i < SEG; i++) for (let j = 0; j < RND; j++) { const a = i * (RND + 1) + j, b = a + RND + 1; index.push(a, b, a + 1, b, b + 1, a + 1); }
    wires = WIRES.map(([id, c, a, b, net], n) => {
      const mat = std(c, .42, 0, { transparent: true, envMapIntensity: .8 }), geo = new T.BufferGeometry(), mesh = add(new T.Mesh(geo, mat), scene, `${a} to ${b}`, net === 'Verdict' ? 'Verdict light' : net === 'Lamp' ? 'Switches the lamp' : `${net} wire`);
      mesh.receiveShadow = false; mesh.userData.net = net;
      geo.setIndex(index); ['position', 'normal'].forEach(k => geo.setAttribute(k, new T.BufferAttribute(new Float32Array((SEG + 1) * (RND + 1) * 3), 3).setUsage(T.DynamicDrawUsage)));
      mesh.frustumCulled = false;
      return { id, n, net, mat, mesh, on: true, P: [V(1e9, 0, 0), V(1e9, 0, 0)], ends: ENDS[id] };
    });
  }
  // a tube along the curve, written straight into the wire's own buffers
  const tp = V(0, 0, 0), tq = V(0, 0, 0), tt = V(0, 0, 0), tn = V(0, 0, 0), tb = V(0, 0, 0);
  function tube(geo, curve, rad) {
    const pos = geo.attributes.position.array, nor = geo.attributes.normal.array; let k = 0; curve.getPoint(0, tp);
    for (let i = 0; i <= SEG; i++) {
      curve.getPoint(Math.min(1, (i + 1) / SEG), tq); if (i < SEG) tt.subVectors(tq, tp).normalize();
      if (!i) tn.set(1, 0, 0).addScaledVector(tt, -tt.x).normalize(); else tn.addScaledVector(tt, -tn.dot(tt)).normalize();
      tb.crossVectors(tt, tn);
      for (let j = 0; j <= RND; j++) { const c = COS[j], s = SIN[j]; for (const a of ['x', 'y', 'z']) { const n = tn[a] * c + tb[a] * s; nor[k] = n; pos[k++] = tp[a] + n * rad; } }
      tp.copy(tq);
    }
    geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true; geo.boundingSphere = null;
  }
  const one = V(1, 1, 1), none = V(0, 0, 0), pm4 = new T.Matrix4(), pq = new T.Quaternion();
  function plug(w) { w.E.forEach((e, i) => plugs.setMatrixAt(w.n * 2 + i, pm4.compose(tp.copy(e.P).addScaledVector(e.D, 7), pq.setFromUnitVectors(UP, e.D), w.on ? one : none))); plugs.instanceMatrix.needsUpdate = true; }
  function layWires() {
    scene.updateMatrixWorld();
    wires.forEach(w => {
      const [ea, eb, lift] = w.ends, end = e => ({ P: e.o.localToWorld(e.p.clone()), D: e.d.clone().transformDirection(e.o.matrixWorld) }), A = end(ea), B = end(eb);
      if (A.P.distanceToSquared(w.P[0]) + B.P.distanceToSquared(w.P[1]) < 1e-6) return;   // neither end moved
      w.P = [A.P, B.P]; w.E = [A, B]; plug(w);
      const a1 = A.P.clone().addScaledVector(A.D, 13.6), b1 = B.P.clone().addScaledVector(B.D, 13.6), a2 = a1.clone().addScaledVector(A.D, 4), b2 = b1.clone().addScaledVector(B.D, 4);
      let path;
      if (Array.isArray(lift)) path = lift.map(([u, y, dz]) => { const v = a2.clone().lerp(b2, u); v.y = y + mix(A.P.y, B.P.y, u) * .35; v.z += dz; return v; });
      else { const mid = a1.clone().lerp(b1, .5); mid.y = Math.max(a2.y, b2.y) + 1 + a1.distanceTo(b1) * .05 + lift; path = [mid]; }
      tube(w.mesh.geometry, new T.CatmullRomCurve3([a1, a2, ...path, b2, b1], false, 'centripetal'), .72);
    });
  }
  function traceNet(net) {
    st.net = net;
    wires.forEach(w => { const on = !net || w.net === net; w.mat.opacity = on ? 1 : .07; w.mesh.castShadow = on; w.mat.emissive.set(net && on ? w.mat.color : 0).multiplyScalar(net && on ? .45 : 0); w.on = on; if (w.E) plug(w); });
    renderer.shadowMap.needsUpdate = true; dirty = true;
  }

  // small parts nobody points at (chip legs, pins, resistor bands) become one mesh per material
  function fuse(movers) {
    scene.updateMatrixWorld(true);
    movers.forEach(root => {
      const sets = {}, inv = root.matrixWorld.clone().invert();
      (function walk(o) { o.children.forEach(c => { if (movers.includes(c)) return; const m = c.material; if (c.isMesh && !c.userData.name && m.type === 'MeshStandardMaterial' && !m.map && !m.transparent && c.castShadow) { const k = [m.color.getHex(), m.roughness, m.metalness].join(); (sets[k] = sets[k] || []).push(c); } walk(c); }); })(root);
      Object.values(sets).forEach(list => {
        if (list.length < 2) return;
        const parts = list.map(c => { const g = c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone(); return g.applyMatrix4(inv.clone().multiply(c.matrixWorld)); });
        const g = new T.BufferGeometry(); ['position', 'normal'].forEach(k => { const a = new Float32Array(parts.reduce((n, p) => n + p.attributes[k].array.length, 0)); let at = 0; parts.forEach(p => { a.set(p.attributes[k].array, at); at += p.attributes[k].array.length; }); g.setAttribute(k, new T.BufferAttribute(a, 3)); });
        const mesh = new T.Mesh(g, list[0].material); mesh.castShadow = mesh.receiveShadow = true; root.add(mesh); list.forEach(c => c.parent.remove(c));
      });
    });
  }

  // ------------------------------------------------------------ pose
  const surfY = k => .84 + SURF[k].h;
  const probeAt = k => V(BASE.card.x + SURF[k].x, surfY(k), BASE.card.z - 4);
  function setLCD(k) { const [a, b] = SURF[k].lcd; if (lcdNow === a + b) return; lcdNow = a + b; LCD.draw(lcdCv, a, b); lcdTex.needsUpdate = true; }
  let ledAmt = 0;
  function pose(a, b, t) {
    const A = SHOTS[a], B = SHOTS[b], e = ease(t);
    let ex = mix(A.ex, B.ex, e), cut = mix(A.cut, B.cut, e), hover = mix(A.hover, B.hover, e), s, pp;
    if (st.free) {
      ex = st.exWant ?? 1; cut = st.cut; hover = 0; s = st.sample;
      const to = probeAt(s); pp = hopT < 1 ? hopFrom.clone().lerp(to, ease(hopT)) : to; if (hopT < 1) pp.y += Math.sin(Math.PI * hopT) * 20;
    } else {
      s = e < .5 ? A.s : B.s; pp = probeAt(A.s).lerp(probeAt(B.s), e); if (A.s !== B.s) pp.y += Math.sin(Math.PI * e) * 24;
    }
    ard.position.copy(BASE.ard).addScaledVector(EXP.ard, ex); bb.position.copy(BASE.bb).addScaledVector(EXP.bb, ex);
    lcd.position.copy(BASE.lcd).addScaledVector(EXP.lcd, ex); cardG.position.copy(BASE.card).addScaledVector(EXP.card, ex);
    api._led.position.y = 16 * ex;
    probe.position.copy(pp).addScaledVector(EXP.card, ex); probe.position.y += hover + 40 * ex; probePos.copy(probe.position);
    pcb.position.y = 15 * ex; lid.position.y = 27 * ex;
    walls[0].visible = cut < .5; walls[3].visible = cut < .5 || st.free;
    cup.visible = st.free && st.cup; cup.position.set(probe.position.x, .8 + 37.5 + 40 * ex, probe.position.z);
    const lift = hover + 40 * ex, open = clamp((lift - 1) / 8);
    cone.visible = open > .01; if (cone.visible) { const L = 6 + lift + 15 * ex * .6; cone.scale.set(1, L, 1); cone.position.set(0, 6.4 - L / 2 + 15 * ex * .6, 1.6); cone.material.opacity = .42 * open * (1 - ex * .55); }
    spot.intensity = 2.1 * open * (1 - ex * .5); spot.position.y = 7 + 15 * ex;
    const inside = cut >= .5 && ex < .5; sprite.position.set(0, inside ? 3 : 5, 2.6); sprite.material.opacity = inside ? .34 : .62 * open; sprite.scale.setScalar(inside ? 24 : 38);
    rays.forEach((r, i) => { r.g.visible = inside; const v = SURF[s].rgb[i]; r.back.material.opacity = clamp(v * 1.05, .05, 1); r.halo.material.opacity = v * .3; });
    setLCD(s);
    const want = st.free ? 1 : mix(A.led, B.led, e); ledAmt = SURF[s].led ? want : 0;
    const col = ink(SURF[s].led || 0x2a3038);
    rgb.core.material.color.copy(ledAmt > .3 ? col : ink(0x3a424d)); rgb.lens.emissive.copy(col).multiplyScalar(ledAmt * .75); rgb.lens.color.copy(ledAmt > .3 ? col : ink(0xdfe6ee)).lerp(new T.Color(0xffffff), ledAmt > .3 ? .06 : .35);
    rgb.pl.color.copy(col); rgb.pl.intensity = ledAmt * .3; rgb.halo.material.color.copy(col); rgb.halo.material.opacity = ledAmt * .6;
    layWires(); renderer.shadowMap.needsUpdate = true;
    return s;
  }
  function shotCam(k) { const tall = camera.aspect < .8, s = SHOTS[k], p = tall ? PHONE[k] : null; let c = V(...(p ? p.c : s.c)), t = V(...(p ? p.t : s.t)); if (!tall && camera.aspect < 1.45) { const f = clamp(1.5 / camera.aspect, 1, 1.7); c = t.clone().add(c.sub(t).multiplyScalar(f)); } return { c, t }; }

  // ------------------------------------------------------------ names on parts
  const NAMES = [
    ['Arduino Uno', () => ard.localToWorld(V(4, 15, -6))], ['Breadboard', () => bb.localToWorld(V(30, 10, 20))], ['16×2 LCD', () => lcd.localToWorld(V(24, 21, 4))],
    ['Sensor probe', () => probe.localToWorld(V(6, 44, 0))], ['Verdict light', () => bb.localToWorld(V(colX(11.5), 27 + api._led.position.y, 14))]
  ];
  let nameEls = [];
  function placeNames() {
    const W = cv.clientWidth, H = cv.clientHeight;
    NAMES.forEach(([, f], i) => {
      const el = nameEls[i]; if (!el) return; const on = st.free && st.names; el.hidden = !on; if (!on) return;
      const p = f().project(camera); el.style.transform = `translate(${((p.x + 1) / 2 * W).toFixed(1)}px,${((1 - p.y) / 2 * H).toFixed(1)}px) translate(-50%,-100%)`;
    });
  }

  // ------------------------------------------------------------ loop
  const SHIFT = { hero: [.055, .035], box: [.17, 0], white: [.17, 0], metal: [.17, 0], verdict: [.17, 0], apart: [.15, -.05] };
  const SHIFT_PHONE = { hero: [0, .25], box: [0, -.05], white: [0, -.05], metal: [0, -.05], verdict: [0, -.1], apart: [0, -.06] };
  let shiftNow = [0, 0];
  const camNow = { c: V(0, 0, 0), t: V(0, 0, 0) }; let last = 0, first = true, onSample = null, drift = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (!visible || !st.order.length) { last = now; return; }
    const gap = now - last, dt = Math.min(gap / 1000, .05); last = now;
    const k = first || calm ? 1 : 1 - Math.exp(-dt * 6.5), before = st.p; st.p += (st.want - st.p) * k; if (Math.abs(st.want - st.p) < .0004) st.p = st.want;
    const n = st.order.length - 1, i = Math.min(n - 1, Math.floor(st.p)), t = clamp(st.p - i), end = n;
    if (st.free && st.want < end - .12) leave();
    if (hopT < 1) { hopT = calm ? 1 : Math.min(1, hopT + dt * 1.5); dirty = true; }
    if (st.free && st.exWant !== null && st.exT !== undefined && Math.abs(st.exT - st.exWant) > .001) { st.exWant += (st.exT - st.exWant) * (calm ? 1 : 1 - Math.exp(-dt * 9)); dirty = true; }
    let busy = dirty || before !== st.p || first;
    if (busy) { const s = pose(st.order[i], st.order[i + 1], t); if (onSample) onSample(s); dirty = false; }
    const A = shotCam(st.order[i]), B = shotCam(st.order[i + 1]), e = ease(t);
    if (st.free) controls.update();
    else {
      const c = A.c.lerp(B.c, e), tt = A.t.lerp(B.t, e);
      if (i === 0 && !calm) { drift += dt; const w = 1 - e; c.x += Math.sin(drift * .22) * 9 * w; c.y += Math.sin(drift * .17) * 3 * w; }
      st.blend = Math.min(1, st.blend + dt * 1.4); const b = ease(st.blend);
      camera.position.copy(camNow.c).lerp(c, first ? 1 : b); controls.target.copy(camNow.t).lerp(tt, first ? 1 : b); if (st.blend >= 1) { camNow.c.copy(c); camNow.t.copy(tt); }
      camera.lookAt(controls.target);
      const S = camera.aspect < .8 ? SHIFT_PHONE : SHIFT, a = S[st.order[i]], z = S[st.order[i + 1]], W = cv.clientWidth, H = cv.clientHeight;
      shiftNow = [mix(a[0], z[0], e), mix(a[1], z[1], e)]; camera.setViewOffset(W, H, -shiftNow[0] * W, -shiftNow[1] * H, W, H);
    }
    if (!st.free && st.want > end - .04 && Math.abs(st.p - end) < .012 && st.blend >= 1) enter();
    if (!camera.position.equals(seen.p) || !camera.quaternion.equals(seen.q)) { if (st.p > 0 || st.free || st.blend < 1 || (skip = !skip)) busy = true; }
    if (!busy) return;
    seen.p.copy(camera.position); seen.q.copy(camera.quaternion);
    renderer.render(scene, camera); placeNames(); first = false; pace(gap);
  }
  const seen = { p: V(1e9, 0, 0), q: new T.Quaternion() }; let skip = false;
  const tempo = { gaps: [], ratio: 1, floor: 0, was: 0, done: false };
  function pace(gap) {
    if (tempo.done || gap > 1500 || st.p === 0) return; tempo.gaps.push(gap); if (tempo.gaps.length < 28) return;
    const mid = tempo.gaps.sort((a, b) => a - b)[14]; tempo.gaps = [];
    if (tempo.was && mid > tempo.was * .9) { tempo.done = true; tempo.ratio /= .74; }        // fewer pixels did not help: put them back
    else if (mid > 21 && tempo.ratio * tempo.base > .85) { tempo.was = mid; tempo.ratio *= .74; }
    else { tempo.was = 0; if (mid <= 21) return; tempo.done = true; return; }
    renderer.setPixelRatio(tempo.base * tempo.ratio); renderer.setSize(cv.clientWidth, cv.clientHeight, false); dirty = true;
  }
  function enter() { st.free = true; st.sample = SHOTS[st.order[st.order.length - 1]].s; st.exWant = st.exT = 1; st.cut = 0; controls.enabled = true; cv.classList.add('live'); dirty = true; api.onFree && api.onFree(true); }
  function leave() { st.free = false; controls.enabled = false; cv.classList.remove('live'); camNow.c.copy(camera.position); camNow.t.copy(controls.target); st.blend = 0; if (st.net) traceNet(null); st.cup = false; dirty = true; api.onFree && api.onFree(false); }

  // ------------------------------------------------------------ public
  api.mount = (canvas, order, names, tip) => {
    cv = canvas; st.order = order;
    try { renderer = new T.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: 'high-performance' }); } catch (e) { return false; }
    tempo.base = Math.min(devicePixelRatio, innerWidth < 700 ? 1.75 : 2); renderer.setPixelRatio(tempo.base); renderer.outputEncoding = T.sRGBEncoding; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; renderer.setClearColor(0, 0);
    camera = new T.PerspectiveCamera(30, 1, 5, 3000); controls = new T.OrbitControls(camera, cv); controls.enableZoom = false; controls.enablePan = false; controls.enableDamping = true; controls.dampingFactor = .07; controls.maxPolarAngle = Math.PI * .49; controls.minPolarAngle = .12; controls.enabled = false; cv.style.touchAction = 'pan-y';
    build();
    const fit = () => { const w = cv.clientWidth, h = cv.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; if (st.free) camera.setViewOffset(w, h, -shiftNow[0] * w, -shiftNow[1] * h, w, h); camera.updateProjectionMatrix(); first = !st.free; dirty = true; };
    new ResizeObserver(fit).observe(cv); fit();
    nameEls = NAMES.map(([s]) => { const d = document.createElement('span'); d.textContent = s; d.hidden = true; names.appendChild(d); return d; });

    const ray = new T.Raycaster(), m = new T.Vector2(); let down = null;
    const hit = e => { const r = cv.getBoundingClientRect(); m.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(m, camera); const h = ray.intersectObjects(pick.filter(o => o.visible && !(o.userData.net && st.net && o.userData.net !== st.net)), false)[0]; return h && h.object; };
    const say = (e, o) => { if (!o) { tip.hidden = true; return; } tip.innerHTML = ''; const b = document.createElement('b'); b.textContent = o.userData.name; tip.append(b, o.userData.note || ''); tip.hidden = false; const w = tip.offsetWidth, h = tip.offsetHeight; tip.style.transform = `translate(${clamp(e.clientX + 16, 8, innerWidth - w - 8)}px,${clamp(e.clientY + 18, 8, innerHeight - h - 8)}px)`; };
    cv.addEventListener('pointermove', e => { if (!st.free || e.buttons || e.pointerType === 'touch') return; say(e, hit(e)); });
    cv.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; tip.hidden = true; });
    cv.addEventListener('pointerup', e => { if (st.free && down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) say(e, hit(e)); });
    cv.addEventListener('pointerleave', () => tip.hidden = true); addEventListener('scroll', () => tip.hidden = true, { passive: true });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { dirty = true; });
    api.ready = true; requestAnimationFrame(t => { last = t; frame(t); }); return true;
  };
  api.scrollTo = p => { st.want = p; };
  api.jump = p => { st.want = st.p = p; first = true; };
  api.show = v => { visible = v; };
  api.sample = k => { if (k === st.sample) return; hopFrom = probeAt(st.sample); st.sample = k; hopT = 0; dirty = true; };
  api.explode = v => { st.exT = v; if (st.exWant === null) st.exWant = v; dirty = true; };
  api.cut = v => { st.cut = v ? 1 : 0; dirty = true; };
  api.cup = v => { st.cup = v; dirty = true; };
  api.names = v => { st.names = v; dirty = true; };
  api.net = traceNet;
  api.zoom = f => { const d = camera.position.clone().sub(controls.target).multiplyScalar(f); if (d.length() > 60 && d.length() < 900) camera.position.copy(controls.target).add(d); };
  api.turn = (x, y) => { const s = new T.Spherical().setFromVector3(camera.position.clone().sub(controls.target)); s.theta += x; s.phi = clamp(s.phi + y, .15, 1.5); camera.position.copy(controls.target).add(V(0, 0, 0).setFromSpherical(s)); };
  api.onSample = f => { onSample = f; };
  api.wires = WIRES;
  api._debug = { SHOTS, PHONE, st };
  return api;
})();
