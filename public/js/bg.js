/* Procedural pixel background: a slow swirling paint field, quantized and Bayer-dithered.
   WebGL when available, otherwise a static Canvas2D dither. Rendered at low resolution and upscaled. */
(function (G) {
  const TT = G.TT;
  const THEMES = {
    menu: [[0.06, 0.16, 0.14], [0.08, 0.27, 0.24], [0.13, 0.40, 0.33], [0.95, 0.71, 0.20]],
    cc: [[0.05, 0.07, 0.18], [0.10, 0.14, 0.34], [0.20, 0.17, 0.45], [0.23, 0.47, 0.93]],
    bc: [[0.12, 0.05, 0.05], [0.25, 0.08, 0.07], [0.43, 0.15, 0.08], [0.98, 0.48, 0.18]],
    felt: [[0.04, 0.13, 0.10], [0.07, 0.22, 0.16], [0.11, 0.33, 0.22], [0.91, 0.77, 0.42]],
    dusk: [[0.10, 0.06, 0.16], [0.19, 0.10, 0.27], [0.33, 0.16, 0.38], [0.96, 0.56, 0.66]],
    arcade: [[0.02, 0.06, 0.10], [0.03, 0.15, 0.22], [0.05, 0.27, 0.35], [0.37, 0.83, 0.91]],
  };
  const FS = `precision mediump float;
uniform vec2 R; uniform float T; uniform vec3 C0; uniform vec3 C1; uniform vec3 C2; uniform vec3 C3; uniform float PX;
float bayer(vec2 p){ vec2 q=mod(floor(p),4.0); float b=0.0;
  int i=int(q.x)+int(q.y)*4;
  if(i==0)b=0.;else if(i==1)b=8.;else if(i==2)b=2.;else if(i==3)b=10.;else if(i==4)b=12.;else if(i==5)b=4.;else if(i==6)b=14.;else if(i==7)b=6.;
  else if(i==8)b=3.;else if(i==9)b=11.;else if(i==10)b=1.;else if(i==11)b=9.;else if(i==12)b=15.;else if(i==13)b=7.;else if(i==14)b=13.;else b=5.;
  return b/16.0; }
void main(){
  vec2 frag=floor(gl_FragCoord.xy);
  vec2 uv=(frag-0.5*R)/min(R.x,R.y);
  float t=T*0.06;
  float r=length(uv); float a=atan(uv.y,uv.x);
  a+= 1.6*sin(t*0.7+r*2.4) - r*1.8 + t*0.35;
  vec2 p=vec2(cos(a),sin(a))*r*3.0;
  for(int i=0;i<4;i++){ p+=0.55*vec2(sin(p.y*1.3+t*1.1+float(i)), cos(p.x*1.2-t*0.9+float(i)*1.7)); }
  float v=0.5+0.5*sin(p.x*0.9+p.y*0.7+t);
  v=v*0.85+0.15*(0.5+0.5*sin(r*9.0-t*2.0));
  v*=1.0-0.55*smoothstep(0.35,1.15,r);
  float d=bayer(frag)-0.5;
  float q=clamp(v*3.2+d*0.9,0.0,3.0);
  vec3 col = q<1.0?C0: q<2.0?C1: q<2.85?C2:mix(C2,C3,0.35);
  gl_FragColor=vec4(col,1.0);
}`;
  const VS = 'attribute vec2 p; void main(){ gl_Position=vec4(p,0.,1.); }';
  const B = { cv: null, gl: null, prog: null, theme: 'menu', target: null, cur: null, anim: true, t0: performance.now(), scale: 4, raf: 0, frozenT: 7 };
  function init(cv) {
    B.cv = cv;
    // modern look: the page background is a CSS felt (gradient, texture, vignette) keyed by theme; no canvas work at all
    if (TT.modern) { cv.hidden = true; B.modern = true; setTheme('menu'); return; }
    try {
      const gl = cv.getContext('webgl', { antialias: false, preserveDrawingBuffer: false, alpha: false });
      if (gl) {
        const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
        const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
        if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error('link');
        gl.useProgram(pr);
        const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        B.gl = gl; B.prog = pr;
        B.u = {}; for (const n of ['R', 'T', 'C0', 'C1', 'C2', 'C3', 'PX']) B.u[n] = gl.getUniformLocation(pr, n);
      }
    } catch (e) { B.gl = null; }
    B.cur = JSON.parse(JSON.stringify(THEMES.menu)); B.target = THEMES.menu;
    resize(); loop();
    G.addEventListener('resize', resize);
  }
  function resize() {
    if (!B.cv) return;
    const w = Math.max(80, Math.ceil(G.innerWidth / B.scale)); const h = Math.max(60, Math.ceil(G.innerHeight / B.scale));
    B.cv.width = w; B.cv.height = h;
    if (B.gl) B.gl.viewport(0, 0, w, h); else draw2d();
  }
  function setTheme(name) {
    B.theme = name; B.target = THEMES[name] || THEMES.menu;
    if (B.modern) { if (typeof document !== 'undefined') document.documentElement.setAttribute('data-bg', THEMES[name] ? name : 'menu'); return; }
    if (!B.gl && B.cv) draw2d();
  }
  function setAnimated(on) { B.anim = on; }
  function draw2d() {
    const g = B.cv.getContext('2d'); const w = B.cv.width; const h = B.cv.height; const C = B.target;
    const img = g.createImageData(w, h); const BA = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = (x - w / 2) / Math.min(w, h); const v = (y - h / 2) / Math.min(w, h); const r = Math.sqrt(u * u + v * v);
      let val = 0.5 + 0.5 * Math.sin(Math.atan2(v, u) * 2 + r * 6); val *= 1 - 0.55 * Math.min(1, Math.max(0, (r - 0.35) / 0.8));
      const q = Math.max(0, Math.min(3, val * 3.2 + (BA[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * 0.9));
      const c = q < 1 ? C[0] : q < 2 ? C[1] : C[2];
      const o = (y * w + x) * 4; img.data[o] = c[0] * 255; img.data[o + 1] = c[1] * 255; img.data[o + 2] = c[2] * 255; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }
  function loop() {
    B.raf = requestAnimationFrame(loop);
    if (!B.gl) return;
    // ease theme colours
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) B.cur[i][j] += (B.target[i][j] - B.cur[i][j]) * 0.04;
    const gl = B.gl; const t = B.anim ? (performance.now() - B.t0) / 1000 : B.frozenT;
    gl.uniform2f(B.u.R, B.cv.width, B.cv.height); gl.uniform1f(B.u.T, t); gl.uniform1f(B.u.PX, B.scale);
    gl.uniform3fv(B.u.C0, B.cur[0]); gl.uniform3fv(B.u.C1, B.cur[1]); gl.uniform3fv(B.u.C2, B.cur[2]); gl.uniform3fv(B.u.C3, B.cur[3]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  TT.bg = { init, setTheme, setAnimated, THEMES, state: B };
})(typeof window !== 'undefined' ? window : globalThis);
