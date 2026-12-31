// The title is steel, and it rusts. It starts on load, spreads as you scroll, and goes faster where the cursor rubs it.
const Title = (() => {
  const VS = 'attribute vec2 p;varying vec2 u;void main(){u=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
  const FS = `precision highp float;varying vec2 u;uniform sampler2D word,noise,wet;uniform vec2 size;uniform float level,scale;
  vec3 ramp(float t){vec3 a=vec3(.816,.541,.243),b=vec3(.737,.384,.145),c=vec3(.588,.259,.102),d=vec3(.42,.165,.071),e=vec3(.227,.086,.043);
    return t<.18?mix(a,b,t/.18):t<.42?mix(b,c,(t-.18)/.24):t<.7?mix(c,d,(t-.42)/.28):mix(d,e,(t-.7)/.3);}
  float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  void main(){
    float m=texture2D(word,u).a; if(m<.004)discard;
    vec2 q=vec2(u.x*size.x,(1.-u.y)*size.y)/scale; vec4 n=texture2D(noise,q); vec4 nx=texture2D(noise,q+vec2(1.2/1024.,0.)),ny=texture2D(noise,q+vec2(0.,1.2/512.));
    float fine=(n.b-.5)*6.,mid=(n.g-.5)*6.;
    float w=texture2D(wet,u).r; float low=(1.-u.y);
    float d=(level*1.25+w*.75)-(n.r*.82+(1.-low)*.42)-.02*fine;
    float cov=smoothstep(-.012,.012,d),depth=clamp(d/.6,0.,1.);
    float y=q.y*512.; float br=mix(hash(vec2(floor(y*1.6),floor(q.x*5.))),hash(vec2(floor(y*1.6),floor(q.x*5.)+1.)),fract(q.x*5.));
    vec3 st=mix(vec3(.86,.895,.93),vec3(.50,.555,.62),smoothstep(.05,.95,low))*(.93+.11*br);
    float halo=pow(clamp(1.+d/.09,0.,1.),2.)*(1.-cov); st=mix(st,vec3(.72,.53,.33),halo*.5);
    float lit=1.+2.6*((nx.g-n.g)*-1.+(ny.g-n.g)*-1.)+1.4*((nx.b-n.b)*-1.+(ny.b-n.b)*-1.);
    vec3 ru=ramp(clamp(depth*.72+.07*mid+.05*fine+.10,0.,1.))*clamp(lit,.5,1.6);
    ru*=1.-.55*clamp((fine*.6+mid*.7-1.25)*2.,0.,1.)*clamp(depth*2.,0.,1.);
    vec3 c=mix(st,ru*1.12,cov); c*=1.-.35*(1.-smoothstep(0.,.012,abs(d)));
    gl_FragColor=vec4(c,1.)*m;}`;
  let gl, cv, prog, loc = {}, tex = {}, wetCv, wetG, level = 0, want = 0, born = 0, on = true, dpr, need = true;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const shader = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw gl.getShaderInfoLog(o); return o; };
  function texture(unit, wrap) {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap); return t;
  }
  const put = (unit, src) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, unit !== 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); };

  function layout() {
    const box = cv.parentElement.clientWidth, tall = innerWidth < 760, lines = tall ? ['Rust', 'In', 'Peace'] : ['Rust In Peace'];
    dpr = Math.min(devicePixelRatio || 1, 2);
    const m = document.createElement('canvas').getContext('2d'), font = s => `700 ${s}px Unbounded, "Arial Black", sans-serif`;
    m.font = font(100); const widest = Math.max(...lines.map(l => { const k = m.measureText(l); return k.actualBoundingBoxRight + k.actualBoundingBoxLeft; }));
    let size = box / widest * 100; if (tall) size = Math.min(size, innerHeight * .135);
    const lh = size * .93, H = Math.ceil(size * .80 + lh * (lines.length - 1) + size * .06);
    cv.style.height = H + 'px'; cv.width = Math.round(box * dpr); cv.height = Math.round(H * dpr);
    const w = document.createElement('canvas'); w.width = cv.width; w.height = cv.height; const g = w.getContext('2d'); g.scale(dpr, dpr); g.font = font(size); g.fillStyle = '#fff';
    lines.forEach((l, i) => { const k = g.measureText(l); g.fillText(l, k.actualBoundingBoxLeft, size * .765 + lh * i); });
    gl.viewport(0, 0, cv.width, cv.height); put(0, w); gl.uniform2f(loc.size, box, H); gl.uniform1f(loc.scale, tall ? 420 : 760);
    wetCv.width = 256; wetCv.height = Math.max(24, Math.round(256 * H / box)); wetG.fillStyle = '#000'; wetG.fillRect(0, 0, wetCv.width, wetCv.height); put(2, wetCv); need = true;
  }
  function rub(e) {
    const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * wetCv.width, y = (e.clientY - r.top) / r.height * wetCv.height, R = wetCv.width * (innerWidth < 760 ? .13 : .055);
    const g = wetG.createRadialGradient(x, y, 0, x, y, R); g.addColorStop(0, 'rgba(255,255,255,.11)'); g.addColorStop(1, 'rgba(255,255,255,0)'); wetG.fillStyle = g; wetG.fillRect(x - R, y - R, R * 2, R * 2); put(2, wetCv); need = true;
  }
  function frame(t) {
    requestAnimationFrame(frame); if (!on) return; if (!born) born = t;
    const age = calm ? 1 : Math.min(1, (t - born - 500) / 9000), grow = .10 + .34 * (1 - (1 - Math.max(0, age)) ** 2.2), l = Math.min(1.25, grow + want);
    if (Math.abs(l - level) > .0006 || need) { level += (l - level) * (need || calm ? 1 : .12); gl.uniform1f(loc.level, level); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3); need = false; }
  }
  return {
    mount(canvas) {
      cv = canvas; gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false }); if (!gl) return Promise.resolve(false);
      return new Promise(ok => {
        const im = new Image(); im.onerror = () => ok(false);
        im.onload = async () => {
          try {
            await Promise.race([document.fonts.load('700 100px Unbounded', 'Rust In Peace'), new Promise(r => setTimeout(r, 2500))]);
            prog = gl.createProgram(); gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
            gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const p = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
            ['word', 'noise', 'wet', 'size', 'level', 'scale'].forEach(k => loc[k] = gl.getUniformLocation(prog, k)); gl.uniform1i(loc.word, 0); gl.uniform1i(loc.noise, 1); gl.uniform1i(loc.wet, 2);
            tex.w = texture(0, gl.CLAMP_TO_EDGE); tex.n = texture(1, gl.REPEAT); tex.t = texture(2, gl.CLAMP_TO_EDGE); put(1, im);
            wetCv = document.createElement('canvas'); wetG = wetCv.getContext('2d'); layout();
            let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(layout, 120); }); addEventListener('pointermove', e => { if (on && e.target === cv) rub(e); }, { passive: true });
            requestAnimationFrame(frame); ok(true);
          } catch (e) { console.warn(e); ok(false); }
        };
        im.src = 'img/noise.webp';
      });
    },
    scroll(v) { want = v * .85; }, show(v) { on = v; }
  };
})();
