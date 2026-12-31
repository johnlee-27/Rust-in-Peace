// The 5x7 dot shapes a real 16x2 character LCD uses, so the screens on this page read like the one on the bench.
const LCD = (() => {
  const F = {
    ' ': '0000000000', '!': '00005F0000', '.': '0060600000', ',': '0050300000', ':': '0036360000', '=': '1414141414', '-': '0808080808', '?': '0201510906',
    0: '3E5149453E', 1: '00427F4000', 2: '4261514946', 3: '2141454B31', 4: '1814127F10', 5: '2745454539', 6: '3C4A494930', 7: '0171090503', 8: '3649494936', 9: '064949291E',
    A: '7E1111117E', B: '7F49494936', C: '3E41414122', D: '7F4141221C', E: '7F49494941', F: '7F09090901', G: '3E4149497A', H: '7F0808087F', I: '00417F4100', K: '7F08142241',
    L: '7F40404040', M: '7F020C027F', N: '7F0408107F', O: '3E4141413E', P: '7F09090906', R: '7F09192946', S: '4649494931', T: '01017F0101', U: '3F4040403F', W: '3F4038403F',
    a: '2054545478', b: '7F48444438', c: '3844444420', d: '384444487F', e: '3854545418', f: '087E090102', g: '0C5252523E', h: '7F08040478', i: '00447D4000', k: '7F10284400',
    l: '00417F4000', m: '7C04180478', n: '7C08040478', o: '3844444438', p: '7C14141408', r: '7C08040408', s: '4854545420', t: '043F444020', u: '3C4040207C', v: '1C2040201C', w: '3C4030403C', y: '0C5050503C'
  };
  // draws two lines of 16 characters into a canvas of any size
  function draw(cv, a, b) {
    const g = cv.getContext('2d'), W = cv.width, H = cv.height;
    const bg = g.createLinearGradient(0, 0, W * .25, H);
    bg.addColorStop(0, '#3B78F5'); bg.addColorStop(1, '#1B4CC6');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const px = Math.min(W / (16 * 6 + 5), H / (2 * 9 + 3)), s = px * .86;
    const x0 = (W - (16 * 6 - 1) * px) / 2, y0 = (H - 17 * px) / 2;
    [a, b].forEach((line, r) => {
      for (let c = 0; c < 16; c++) {
        const bits = F[(line || '')[c]] || F[' '];
        for (let i = 0; i < 5; i++) {
          const col = parseInt(bits.substr(i * 2, 2), 16);
          for (let j = 0; j < 8; j++) {
            g.fillStyle = col >> j & 1 ? '#F4F8FF' : 'rgba(8,24,90,.13)';
            g.fillRect(x0 + (c * 6 + i) * px, y0 + (r * 9 + j) * px, s, s);
          }
        }
      }
    });
  }
  return { draw };
})();
