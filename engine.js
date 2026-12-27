'use strict';

'use strict';

// ============================================================
// CONFIG & SAFE STORAGE
// ============================================================
const CFG = {
  speed: 1.6,
  runMult: 3.0,
  jumpVel: 8.8,
  gravity: -24,
  camDist: 7.0,
  camSens: 0.0045,
  worldSize: 900,
  gridSpacing: 50,
  cityHalf: 150,
  fogDensity: 0.0016,
  playerRadius: 0.38,
};

const safeStorage = {
  get(k) {
    try {
      return (typeof window.localStorage !== 'undefined' && window.localStorage)
        ? window.localStorage.getItem(k)
        : null;
    } catch (e) { return null; }
  },
  set(k, v) {
    try {
      if (typeof window.localStorage !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(k, v);
      }
    } catch (e) {}
  }
};

const SETTINGS = {
  sens: 1, gfx: 'high', haptics: true, audio: true,
  load(){
    try {
      Object.assign(this, JSON.parse(safeStorage.get('rogue_city_settings') || '{}'));
    } catch(e){}
  },
  save(){
    safeStorage.set('rogue_city_settings', JSON.stringify({
      sens: this.sens, gfx: this.gfx,
      haptics: this.haptics, audio: this.audio
    }));
  }
};
SETTINGS.load();

function showError(msg){
  const el = document.getElementById('error');
  if (!el) return;
  el.hidden = false;
  el.textContent = msg;
}
window.addEventListener('error', e => {
  showError('Error: ' + (e.message || e.error));
});

// ============================================================
// MATH
// ============================================================
const V = {
  sub:(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],
  add:(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],
  scale:(a,s)=>[a[0]*s,a[1]*s,a[2]*s],
  dot:(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],
  cross:(a,b)=>[a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]],
  len:a=>Math.hypot(a[0],a[1],a[2]),
  norm:a=>{const l=Math.hypot(a[0],a[1],a[2])||1;return [a[0]/l,a[1]/l,a[2]/l];}
};

const M = {
  identity: ()=>new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]),
  multiply:(a,b)=>{
    const o=new Float32Array(16);
    for(let c=0;c<4;c++) for(let r=0;r<4;r++){
      let s=0;
      for(let k=0;k<4;k++) s += a[k*4+r] * b[c*4+k];
      o[c*4+r]=s;
    }
    return o;
  },
  perspective:(fov,aspect,near,far)=>{
    const f=1/Math.tan(fov/2);
    return new Float32Array([
      f/aspect,0,0,0,
      0,f,0,0,
      0,0,(far+near)/(near-far),-1,
      0,0,(2*far*near)/(near-far),0
    ]);
  },
  ortho:(l,r,b,t,n,f)=>{
    const lr=1/(l-r), bt=1/(b-t), nf=1/(n-f);
    return new Float32Array([
      2*lr,0,0,0,
      0,2*bt,0,0,
      0,0,2*nf,0,
      (l+r)*lr,(t+b)*bt,(f+n)*nf,1
    ]);
  },
  lookAt:(eye,target,up)=>{
    const z=V.norm(V.sub(eye,target));
    const x=V.norm(V.cross(up,z));
    const y=V.cross(z,x);
    return new Float32Array([
      x[0],y[0],z[0],0,
      x[1],y[1],z[1],0,
      x[2],y[2],z[2],0,
      -V.dot(x,eye),-V.dot(y,eye),-V.dot(z,eye),1
    ]);
  },
  translate:t=>new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, t[0],t[1],t[2],1]),
  scale:s=>new Float32Array([s[0],0,0,0, 0,s[1],0,0, 0,0,s[2],0, 0,0,0,1]),
  rotateX:a=>{
    const c=Math.cos(a),s=Math.sin(a);
    return new Float32Array([1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]);
  },
  rotateY:a=>{
    const c=Math.cos(a),s=Math.sin(a);
    return new Float32Array([c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]);
  },
};

// ============================================================
// WEBGL SETUP
// ============================================================
const canvas = document.getElementById('view');
const gl = canvas.getContext('webgl', {
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: false
});

if (!gl) {
  showError('WebGL is not supported on this browser/device.');
  throw new Error('no WebGL');
}

function compile(type, src){
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    console.error('Shader error:', log, '\n', src);
    throw new Error('Shader compile failed: ' + log);
  }
  return s;
}

function link(vsSrc, fsSrc, attribs){
  const vs = compile(gl.VERTEX_SHADER, vsSrc);
  const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
  const p = gl.createProgram();
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  for (const a of attribs) gl.bindAttribLocation(p, a.loc, a.name);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error('Program link failed: ' + gl.getProgramInfoLog(p));
  }
  return p;
}

// ============================================================
// PROCEDURAL TEXTURES
// ============================================================
function createTextureFromCanvas(cv, repeat){
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  if (repeat) {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  } else {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  gl.generateMipmap(gl.TEXTURE_2D);
  return tex;
}

function makeRoadTexture(){
  const S = 1024;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');

  ctx.fillStyle = '#1c1e22';
  ctx.fillRect(0, 0, S, S);

  const img = ctx.getImageData(0, 0, S, S);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4){
    const n = (Math.random() - 0.5) * 14;
    d[i]   = Math.max(0, Math.min(255, d[i] + n));
    d[i+1] = Math.max(0, Math.min(255, d[i+1] + n));
    d[i+2] = Math.max(0, Math.min(255, d[i+2] + n));
  }
  ctx.putImageData(img, 0, 0);

  ctx.strokeStyle = 'rgba(10,10,12,0.45)';
  ctx.lineWidth = 2;
  for (let i=0;i<24;i++){
    ctx.beginPath();
    let x = Math.random()*S, y = Math.random()*S;
    ctx.moveTo(x, y);
    for (let j=0;j<5;j++){
      x += (Math.random()-0.5)*80;
      y += (Math.random()-0.5)*80;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const pxPerM = S / 50;
  const roadHalf = 6.0 * pxPerM;

  ctx.fillStyle = '#595d63';
  ctx.fillRect(roadHalf, roadHalf, S - roadHalf*2, S - roadHalf*2);

  ctx.fillStyle = '#d9c13a';
  const lineW = 0.22 * pxPerM;
  const dashM = 2.2 * pxPerM;
  const gapM  = 2.2 * pxPerM;

  for (const cx of [0, S]){
    for (let y=0; y<S; y += dashM + gapM){
      ctx.fillRect(cx - lineW/2, y, lineW, dashM);
      if (cx === 0) ctx.fillRect(S - lineW/2, y, lineW, dashM);
    }
  }
  for (const cy of [0, S]){
    for (let x=0; x<S; x += dashM + gapM){
      ctx.fillRect(x, cy - lineW/2, dashM, lineW);
      if (cy === 0) ctx.fillRect(x, S - lineW/2, dashM, lineW);
    }
  }

  ctx.fillStyle = '#c9cdd2';
  const edgeW = 0.14 * pxPerM;
  const edgeOff = 5.2 * pxPerM;

  for (const cx of [0, S]){
    ctx.fillRect(cx + edgeOff, 0, edgeW, S);
    ctx.fillRect(cx - edgeOff, 0, edgeW, S);
    if (cx === 0) ctx.fillRect(S - edgeOff, 0, edgeW, S);
  }
  for (const cy of [0, S]){
    ctx.fillRect(0, cy + edgeOff, S, edgeW);
    ctx.fillRect(0, cy - edgeOff, S, edgeW);
    if (cy === 0) ctx.fillRect(0, S - edgeOff, S, edgeW);
  }

  ctx.fillStyle = '#d5d8dc';
  const cwStart = 3.0 * pxPerM;
  const cwEnd   = 4.8 * pxPerM;
  const cwCount = 7;
  const cwW = 0.42 * pxPerM;
  const cwGap = (cwEnd - cwStart) / cwCount;
  for (const baseX of [0, S]){
    for (const baseZ of [0, S]){
      for (let k=0;k<cwCount;k++){
        const y = cwStart + k*cwGap;
        ctx.fillRect(baseX - cwEnd, (baseZ + y) % S, cwEnd*2, cwW);
        ctx.fillRect(baseX - cwEnd, (baseZ - y - cwW + S) % S, cwEnd*2, cwW);
      }
      for (let k=0;k<cwCount;k++){
        const x = cwStart + k*cwGap;
        ctx.fillRect((baseX + x) % S, baseZ - cwEnd, cwW, cwEnd*2);
        ctx.fillRect((baseX - x - cwW + S) % S, baseZ - cwEnd, cwW, cwEnd*2);
      }
    }
  }

  return createTextureFromCanvas(cv, true);
}

function makeSidewalkTexture(){
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');

  ctx.fillStyle = '#8f949b';
  ctx.fillRect(0, 0, S, S);

  const img = ctx.getImageData(0,0,S,S);
  const d = img.data;
  for (let i=0;i<d.length;i+=4){
    const n = (Math.random()-0.5)*16;
    d[i] = Math.max(0,Math.min(255,d[i]+n));
    d[i+1] = Math.max(0,Math.min(255,d[i+1]+n));
    d[i+2] = Math.max(0,Math.min(255,d[i+2]+n));
  }
  ctx.putImageData(img, 0, 0);

  ctx.strokeStyle = 'rgba(50,52,58,0.55)';
  ctx.lineWidth = 5;
  for (let i=0;i<=4;i++){
    const p = i * (S/4);
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, S); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(S, p); ctx.stroke();
  }

  for (let i=0;i<14;i++){
    ctx.fillStyle = `rgba(40,42,45,${0.05 + Math.random()*0.08})`;
    ctx.beginPath();
    ctx.arc(Math.random()*S, Math.random()*S, 20+Math.random()*50, 0, Math.PI*2);
    ctx.fill();
  }

  return createTextureFromCanvas(cv, true);
}

function makeWallTexture(){
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');

  ctx.fillStyle = '#d8d8d8';
  ctx.fillRect(0, 0, S, S);

  const img = ctx.getImageData(0,0,S,S);
  const d = img.data;
  for (let i=0;i<d.length;i+=4){
    const n = (Math.random()-0.5)*22;
    d[i] = Math.max(160,Math.min(255,d[i]+n));
    d[i+1] = d[i];
    d[i+2] = d[i];
  }
  ctx.putImageData(img, 0, 0);

  for (let i=0;i<30;i++){
    const x = Math.random()*S;
    ctx.fillStyle = `rgba(80,80,85,${0.04+Math.random()*0.06})`;
    ctx.fillRect(x, 0, 4+Math.random()*14, S);
  }

  return createTextureFromCanvas(cv, true);
}

function makeSandTexture(){
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#c9b68a';
  ctx.fillRect(0,0,S,S);
  const img = ctx.getImageData(0,0,S,S);
  const d = img.data;
  for (let i=0;i<d.length;i+=4){
    const n = (Math.random()-0.5)*28;
    d[i] = Math.max(0,Math.min(255,d[i]+n));
    d[i+1] = Math.max(0,Math.min(255,d[i+1]+n*0.9));
    d[i+2] = Math.max(0,Math.min(255,d[i+2]+n*0.7));
  }
  ctx.putImageData(img,0,0);
  ctx.strokeStyle = 'rgba(120,100,70,0.18)';
  ctx.lineWidth = 3;
  for (let i=0;i<20;i++){
    ctx.beginPath();
    const y = Math.random()*S;
    ctx.moveTo(0, y);
    for (let x=0;x<=S;x+=64){
      ctx.lineTo(x, y + Math.sin(x*0.03 + i)*10);
    }
    ctx.stroke();
  }
  return createTextureFromCanvas(cv, true);
}

const roadTex = makeRoadTexture();
const sideTex = makeSidewalkTexture();
const wallTex = makeWallTexture();
const sandTex = photoTexture(GROUND.sand, plainCanvas('#c9b48a'));
function makeNoiseTexture(base, spots, blades){
  const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const c = cv.getContext('2d'); c.fillStyle = base; c.fillRect(0, 0, S, S);
  for (let i = 0; i < 5200; i++){
    const x = Math.random()*S, y = Math.random()*S, r = 2 + Math.random()*(blades ? 5 : 16);
    c.fillStyle = spots[i % spots.length];
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]){
      if (x+ox < -20 || x+ox > S+20 || y+oy < -20 || y+oy > S+20) continue;
      c.beginPath();
      if (blades) c.fillRect(x+ox, y+oy, 2, r*2); else { c.ellipse(x+ox, y+oy, r, r*.6, i, 0, 7); c.fill(); }
    }
  }
  return createTextureFromCanvas(cv, true);
}
function photoTexture(src, fallback){
  const tex = createTextureFromCanvas(fallback, true), img = new Image();
  img.onload = () => {
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D);
  };
  img.src = src; return tex;
}
function plainCanvas(c){ const cv = document.createElement('canvas'); cv.width = cv.height = 4; const x = cv.getContext('2d'); x.fillStyle = c; x.fillRect(0,0,4,4); return cv; }
const grassTex = photoTexture(GROUND.grass, plainCanvas('#5c7d33'));
const rockTex = photoTexture(GROUND.rock, plainCanvas('#8a8277'));
const soilTex = photoTexture(GROUND.sand, plainCanvas('#b29a70'));

// ============================================================
// SHADERS
// ============================================================
const MAIN_VS = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec3 aColor;
attribute float aMaterial;

uniform mat4 uProj;
uniform mat4 uView;
uniform mat4 uModel;
uniform mat4 uLightMatrix;

varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vColor;
varying float vMaterial;
varying vec4 vShadowCoord;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vNormal = mat3(uModel) * aNormal;
  vColor = aColor;
  vMaterial = aMaterial;
  vShadowCoord = uLightMatrix * wp;
  gl_Position = uProj * uView * wp;
}
`;

const MAIN_FS = `
precision highp float;

varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vColor;
varying float vMaterial;
varying vec4 vShadowCoord;

uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uCameraPos;
uniform float uNight;
uniform float uTime;
uniform sampler2D uShadowMap;
uniform float uShadowTexel;
uniform sampler2D uRoadTex;
uniform sampler2D uSideTex;
uniform sampler2D uWallTex;
uniform sampler2D uSandTex;
uniform sampler2D uGrassTex;
uniform sampler2D uRockTex;

const vec4 bitUnshift = vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0);
float unpackDepth(vec4 rgba) {
  return dot(rgba, bitUnshift);
}

float getShadow(vec3 N, vec3 L) {
  vec3 sc = vShadowCoord.xyz * 0.5 + 0.5;
  if (sc.x < 0.01 || sc.x > 0.99 || sc.y < 0.01 || sc.y > 0.99 || sc.z > 1.0) return 0.0;
  float ndl = max(dot(N, L), 0.0);
  float bias = max(0.007 * (1.0 - ndl), 0.0026);
  float cur = sc.z - bias;
  float s = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      vec2 uv = sc.xy + vec2(float(x), float(y)) * uShadowTexel;
      float d = unpackDepth(texture2D(uShadowMap, uv));
      s += (cur > d) ? 1.0 : 0.0;
    }
  }
  return s / 9.0;
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 L = normalize(uSunDir);
  vec3 Vv = normalize(uCameraPos - vWorldPos);
  vec3 H = normalize(L + Vv);

  float ndotl = max(dot(N, L), 0.0);
  float shadow = getShadow(N, L);
  float sunVis = (1.0 - shadow * 0.78) * (1.0 - uNight * 0.65);

  float specPow = 36.0;
  float specStr = 0.14;
  vec3 baseColor = vColor;

  // Car paint (4)
  if (abs(vMaterial - 4.0) < 0.3) {
    specPow = 96.0;
    specStr = 0.68;
  }

  // Building facade (1) and Glass tower (9)
  if (abs(vMaterial - 1.0) < 0.3 || abs(vMaterial - 9.0) < 0.3) {
    float isGlassTower = step(8.5, vMaterial);
    float isWall = step(abs(N.y), 0.5);
    vec2 wp = abs(N.x) > 0.5 ? vec2(vWorldPos.z, vWorldPos.y) : vec2(vWorldPos.x, vWorldPos.y);

    vec3 wallNoise = texture2D(uWallTex, wp * 0.12).rgb;
    vec3 wallCol = mix(baseColor * wallNoise, vec3(0.16, 0.22, 0.30), isGlassTower * 0.65);

    vec2 g = wp * (isGlassTower > 0.5 ? vec2(0.32, 0.28) : vec2(0.24, 0.30));
    vec2 cell = fract(g);
    vec2 id = floor(g);

    float winX = step(isGlassTower > 0.5 ? 0.06 : 0.16, cell.x) * step(cell.x, isGlassTower > 0.5 ? 0.94 : 0.84);
    float winY = step(isGlassTower > 0.5 ? 0.08 : 0.20, cell.y) * step(cell.y, isGlassTower > 0.5 ? 0.92 : 0.78);
    float aboveGround = step(2.2, vWorldPos.y);
    float window = winX * winY * isWall * aboveGround;

    float shop = isWall * step(0.4, vWorldPos.y) * step(vWorldPos.y, 2.2) *
                 step(0.08, cell.x) * step(cell.x, 0.92) *
                 step(0.25, fract(vWorldPos.y * 0.45));

    float rnd = fract(sin(dot(id, vec2(127.1, 311.7))) * 43758.5453);
    float lit = step(0.42, rnd);

    vec3 dayGlass = isGlassTower > 0.5
      ? mix(vec3(0.10,0.22,0.36), vec3(0.45,0.68,0.88), 0.5 + 0.5 * N.y)
      : mix(vec3(0.10,0.16,0.22), vec3(0.34,0.48,0.62), N.y * 0.5 + 0.5);

    vec3 nightGlass = vec3(1.0, 0.84, 0.48) * (0.65 + 0.45 * lit);
    vec3 winCol = mix(dayGlass, nightGlass, uNight);

    float skyRefl = pow(max(dot(reflect(-Vv, N), L), 0.0), 18.0) * 0.6 * (1.0 - uNight);
    winCol += vec3(0.8, 0.9, 1.0) * skyRefl;

    baseColor = mix(wallCol, winCol, clamp(window * 0.92 + shop * 0.78, 0.0, 1.0));
    if (uNight > 0.1) {
      float glow = window * lit + shop * 0.85;
      baseColor += nightGlass * glow * uNight * 0.85;
    }
    specPow = isGlassTower > 0.5 ? 128.0 : 64.0;
    specStr = isGlassTower > 0.5 ? 0.65 : 0.28;
  }

  // Sidewalk concrete (0.25)
  if (abs(vMaterial - 0.25) < 0.12) {
    vec2 suv = vWorldPos.xz / 4.0;
    vec3 sc = texture2D(uSideTex, suv).rgb;
    baseColor = sc * mix(vec3(1.0), vColor * 2.1, 0.35);
  }

  // Road / Ground (0)
  if (vMaterial < 0.1) {
    vec2 ruv = vWorldPos.xz / 50.0;
    baseColor = texture2D(uRoadTex, ruv).rgb;
  }

  // Emissive warm (2)
  if (abs(vMaterial - 2.0) < 0.3) {
    baseColor = vec3(1.0, 0.90, 0.65) * (0.85 + 1.8 * uNight);
    ndotl = 1.0;
    shadow = 0.0;
    sunVis = 1.0;
  }

  // Emissive red (3)
  if (abs(vMaterial - 3.0) < 0.3) {
    baseColor = vec3(1.0, 0.15, 0.10) * (0.7 + 1.5 * uNight);
  }

  // Ocean water (6)
  if (abs(vMaterial - 6.0) < 0.3) {
    float w1 = sin(vWorldPos.x * 0.12 + uTime * 1.6) * 0.5 + 0.5;
    float w2 = sin(vWorldPos.z * 0.16 - uTime * 1.2 + w1 * 2.0) * 0.5 + 0.5;
    float w3 = sin((vWorldPos.x + vWorldPos.z) * 0.08 + uTime * 0.9) * 0.5 + 0.5;
    float wave = (w1 + w2 + w3) / 3.0;
    vec3 deep = vec3(0.02, 0.24, 0.36);
    vec3 shallow = vec3(0.05, 0.52, 0.62);
    vec3 foam = vec3(0.86, 0.94, 0.98);
    baseColor = mix(deep, shallow, wave);
    float crest = smoothstep(0.68, 0.92, w1 * w2 * 1.6);
    float near = exp(-length(uCameraPos - vWorldPos) * 0.006);
    baseColor = mix(vec3(0.03, 0.36, 0.48), baseColor, 0.25 + 0.75 * near);
    baseColor = mix(baseColor, foam, crest * 0.45 * near * near);
    // Approximate normal perturbation for specular shimmer
    N = normalize(vec3(cos(vWorldPos.x * 0.12 + uTime * 1.6) * 0.12, 1.0, cos(vWorldPos.z * 0.16 - uTime * 1.2) * 0.12));
    specPow = 128.0;
    specStr = 0.9 * exp(-length(uCameraPos - vWorldPos) * 0.008);
  }

  // Beach sand (7)
  if (abs(vMaterial - 7.0) < 0.3) {
    vec3 s = texture2D(uSandTex, vWorldPos.xz / 8.0).rgb;
    baseColor = s * 0.86;
  }

  // Mountain terrain (8)
  if (abs(vMaterial - 8.0) < 0.3) {
    float slope = 1.0 - clamp(N.y, 0.0, 1.0);
    float noise = fract(sin(dot(floor(vWorldPos.xz * 0.5), vec2(41.3, 289.1))) * 43758.5453);
    float micro = texture2D(uSandTex, vWorldPos.xz / 14.0).r;
    vec3 grass = vec3(0.14, 0.28, 0.12) * (0.75 + 0.4 * noise) * (0.8 + 0.4 * micro);
    vec3 rock  = vec3(0.36, 0.33, 0.28) * (0.75 + 0.3 * noise);
    grass = texture2D(uGrassTex, vWorldPos.xz / 9.0).rgb * 0.92;
    rock = texture2D(uRockTex, vec2(vWorldPos.x + vWorldPos.z, vWorldPos.y * 2.0) / 19.0).rgb * 0.85;
    baseColor = mix(grass, rock, max(smoothstep(0.16, 0.42, slope), smoothstep(24.0, 58.0, vWorldPos.y)));
    baseColor = mix(baseColor, vec3(0.9, 0.93, 0.96), smoothstep(98.0, 125.0, vWorldPos.y));
  }

  // Grass (11)
  if (abs(vMaterial - 11.0) < 0.3) {
    vec3 g = texture2D(uGrassTex, vWorldPos.xz / 4.5).rgb;
    float big = texture2D(uGrassTex, vWorldPos.xz / 97.0).g;
    baseColor = g * vec3(0.78, 0.98, 0.72) * (0.74 + big * 0.8); specStr = 0.02;
  }
  // Paving and concrete (12)
  if (abs(vMaterial - 12.0) < 0.3) {
    vec3 s = texture2D(uSideTex, vWorldPos.xz / 6.0).rgb;
    baseColor = vec3(dot(s, vec3(0.333))) * vColor * 1.2; specStr = 0.05;
  }
  // wall coordinates shared by the patterns below
  vec2 sideP = abs(N.y) > 0.9 ? vWorldPos.xz : vec2(abs(N.x) > abs(N.z) ? vWorldPos.z : vWorldPos.x, vWorldPos.y);
  // Roof tiles (13)
  if (abs(vMaterial - 13.0) < 0.3) {
    vec2 g = vec2(vWorldPos.x * 2.2 + step(0.5, fract(vWorldPos.y * 2.6)) * 0.5, vWorldPos.y * 5.2);
    baseColor = vColor * (0.78 + 0.34 * fract(g.y)) * (0.86 + 0.14 * step(0.1, fract(g.x)));
  }
  // House walls with windows (14)
  if (abs(vMaterial - 14.0) < 0.3) {
    vec3 n = texture2D(uWallTex, sideP * 0.35).rgb;
    baseColor = vColor * n * 1.1;
    vec2 g = fract(vec2(sideP.x / 3.1, sideP.y / 3.2));
    float win = step(0.3, g.x) * step(g.x, 0.7) * step(0.34, g.y) * step(g.y, 0.75) * step(abs(N.y), 0.5);
    float frame = step(0.27, g.x) * step(g.x, 0.73) * step(0.31, g.y) * step(g.y, 0.78) * step(abs(N.y), 0.5) - win;
    baseColor = mix(baseColor, vec3(0.93), frame);
    baseColor = mix(baseColor, mix(vec3(0.14,0.24,0.34), vec3(1.0,0.82,0.45), uNight), win);
  }
  // Corrugated metal (15)
  if (abs(vMaterial - 15.0) < 0.3) {
    float rib = abs(fract(sideP.x * 1.6) - 0.5) * 2.0;
    baseColor = vColor * (0.78 + 0.3 * rib) * texture2D(uWallTex, sideP * 0.09).rgb * 1.12;
    specPow = 48.0; specStr = 0.3;
  }
  // Wooden planks (16)
  if (abs(vMaterial - 16.0) < 0.3) {
    float board = floor(sideP.x * 3.0);
    float tone = fract(sin(board * 91.7) * 437.5);
    float gap = step(0.07, fract(sideP.x * 3.0));
    float grain = texture2D(uWallTex, vec2(sideP.x * 0.9, sideP.y * 0.08)).r;
    baseColor = vColor * (0.72 + 0.34 * tone) * (0.55 + 0.45 * gap) * (0.4 + 0.72 * grain);
  }
  // Rock and thatch (17)
  if (abs(vMaterial - 17.0) < 0.3) {
    vec3 r = texture2D(uRockTex, sideP * 0.22).rgb;
    baseColor = vColor * (0.45 + r.r * 1.15);
  }
  // Leaves (18)
  if (abs(vMaterial - 18.0) < 0.3) {
    vec3 g = texture2D(uGrassTex, (vWorldPos.xz + vWorldPos.y) * 0.45).rgb;
    baseColor = vColor * (0.35 + g.g * 1.6); specStr = 0.03;
  }
  // Asphalt (19)
  if (abs(vMaterial - 19.0) < 0.3) {
    float g = texture2D(uRockTex, vWorldPos.xz / 3.0).r;
    float patchy = texture2D(uRockTex, vWorldPos.xz / 41.0).r;
    baseColor = vec3(0.105, 0.11, 0.12) * (0.7 + g * 0.6) * (0.8 + patchy * 0.4);
  }

  // Character / misc (5)
  if (abs(vMaterial - 5.0) < 0.3) {
    float n = fract(sin(dot(floor(vWorldPos.xz * 10.0 + vWorldPos.y * 10.0), vec2(12.9898,78.233))) * 43758.5453);
    baseColor *= 0.95 + 0.08 * n;
  }

  float spec = pow(max(dot(N, H), 0.0), specPow) * specStr * sunVis;
  float hemi = N.y * 0.5 + 0.5;
  vec3 amb = uAmbient * (0.65 + 0.55 * hemi);

  vec3 color = baseColor * (amb + uSunColor * ndotl * sunVis) + uSunColor * spec;

  if (vMaterial < 0.1 && uNight > 0.05) {
    float lx = abs(mod(vWorldPos.x + 25.0, 50.0) - 25.0);
    float lz = abs(mod(vWorldPos.z + 25.0, 50.0) - 25.0);
    float d1 = length(vec2(lx - 6.4, mod(vWorldPos.z, 50.0) - 25.0));
    float d2 = length(vec2(mod(vWorldPos.x, 50.0) - 25.0, lz - 6.4));
    float glow = exp(-d1 * 0.16) + exp(-d2 * 0.16);
    color += vec3(1.0, 0.78, 0.42) * glow * 0.42 * uNight;
  }

  float dist = length(uCameraPos - vWorldPos);
  float fog = 1.0 - exp(-dist * uFogDensity);
  color = mix(color, uFogColor, clamp(fog, 0.0, 1.0));

  gl_FragColor = vec4(color, 1.0);
}
`;

const SHADOW_DEPTH_VS = `
attribute vec3 aPos;
uniform mat4 uLightMatrix;
uniform mat4 uModel;
void main() {
  gl_Position = uLightMatrix * uModel * vec4(aPos, 1.0);
}
`;

const SHADOW_DEPTH_FS = `
precision highp float;
void main() {
  const vec4 bitShift = vec4(1.0, 255.0, 65025.0, 16581375.0);
  const vec4 bitMask  = vec4(1.0/255.0, 1.0/255.0, 1.0/255.0, 0.0);
  vec4 enc = fract(gl_FragCoord.z * bitShift);
  enc -= enc.yzww * bitMask;
  gl_FragColor = enc;
}
`;

const SKY_VS = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos;
  gl_Position = vec4(aPos, 1.0, 1.0);
}
`;

const SKY_FS = `
precision highp float;
varying vec2 vUv;

uniform vec3 uCamForward;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform float uFov;
uniform float uAspect;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform float uTime;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  float a = hash(i);
  float b = hash(i + vec2(1,0));
  float c = hash(i + vec2(0,1));
  float d = hash(i + vec2(1,1));
  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
}

void main() {
  float th = tan(uFov * 0.5);
  vec3 dir = normalize(uCamForward + vUv.x * uAspect * th * uCamRight + vUv.y * th * uCamUp);
  float up = max(dir.y, 0.0);
  vec3 col = mix(uHorizon, uZenith, pow(up, 0.52));

  // Procedural clouds
  if (dir.y > 0.02) {
    vec2 cuv = dir.xz / (dir.y + 0.18) * 1.4 + vec2(uTime * 0.012, 0.0);
    float c = noise(cuv) * 0.6 + noise(cuv * 2.3 + 1.7) * 0.4;
    float cloud = smoothstep(0.52, 0.85, c) * smoothstep(0.02, 0.25, dir.y);
    vec3 cloudCol = mix(vec3(0.95,0.96,0.98), vec3(1.0,0.75,0.55), max(0.0, 0.35 - abs(dir.y)));
    col = mix(col, cloudCol, cloud * 0.55);
  }

  float sd = max(dot(dir, normalize(uSunDir)), 0.0);
  float sun = pow(sd, 600.0) * 3.5 + pow(sd, 10.0) * 0.28;
  col += uSunColor * sun;

  gl_FragColor = vec4(col, 1.0);
}
`;

const mainProg = link(MAIN_VS, MAIN_FS, [
  {loc:0, name:'aPos'},
  {loc:1, name:'aNormal'},
  {loc:2, name:'aColor'},
  {loc:3, name:'aMaterial'},
]);
const mainU = {
  uProj: gl.getUniformLocation(mainProg, 'uProj'),
  uView: gl.getUniformLocation(mainProg, 'uView'),
  uModel: gl.getUniformLocation(mainProg, 'uModel'),
  uLightMatrix: gl.getUniformLocation(mainProg, 'uLightMatrix'),
  uSunDir: gl.getUniformLocation(mainProg, 'uSunDir'),
  uSunColor: gl.getUniformLocation(mainProg, 'uSunColor'),
  uAmbient: gl.getUniformLocation(mainProg, 'uAmbient'),
  uFogColor: gl.getUniformLocation(mainProg, 'uFogColor'),
  uFogDensity: gl.getUniformLocation(mainProg, 'uFogDensity'),
  uCameraPos: gl.getUniformLocation(mainProg, 'uCameraPos'),
  uNight: gl.getUniformLocation(mainProg, 'uNight'),
  uTime: gl.getUniformLocation(mainProg, 'uTime'),
  uShadowMap: gl.getUniformLocation(mainProg, 'uShadowMap'),
  uShadowTexel: gl.getUniformLocation(mainProg, 'uShadowTexel'),
  uRoadTex: gl.getUniformLocation(mainProg, 'uRoadTex'),
  uSideTex: gl.getUniformLocation(mainProg, 'uSideTex'),
  uWallTex: gl.getUniformLocation(mainProg, 'uWallTex'),
  uSandTex: gl.getUniformLocation(mainProg, 'uSandTex'),
  uGrassTex: gl.getUniformLocation(mainProg, 'uGrassTex'),
  uRockTex: gl.getUniformLocation(mainProg, 'uRockTex'),
};

const shadowDepthProg = link(SHADOW_DEPTH_VS, SHADOW_DEPTH_FS, [{loc:0, name:'aPos'}]);
const shadowDepthU = {
  uLightMatrix: gl.getUniformLocation(shadowDepthProg, 'uLightMatrix'),
  uModel: gl.getUniformLocation(shadowDepthProg, 'uModel'),
};

const skyProg = link(SKY_VS, SKY_FS, [{loc:0, name:'aPos'}]);
const skyU = {
  uCamForward: gl.getUniformLocation(skyProg, 'uCamForward'),
  uCamRight: gl.getUniformLocation(skyProg, 'uCamRight'),
  uCamUp: gl.getUniformLocation(skyProg, 'uCamUp'),
  uFov: gl.getUniformLocation(skyProg, 'uFov'),
  uAspect: gl.getUniformLocation(skyProg, 'uAspect'),
  uSunDir: gl.getUniformLocation(skyProg, 'uSunDir'),
  uSunColor: gl.getUniformLocation(skyProg, 'uSunColor'),
  uZenith: gl.getUniformLocation(skyProg, 'uZenith'),
  uHorizon: gl.getUniformLocation(skyProg, 'uHorizon'),
  uTime: gl.getUniformLocation(skyProg, 'uTime'),
};

// ============================================================
// SHADOW MAP FBO
// ============================================================
const shadowFBO = gl.createFramebuffer();
const shadowTex = gl.createTexture();
let shadowRes = 1024;

function initShadowMap(size){
  shadowRes = size;
  gl.bindTexture(gl.TEXTURE_2D, shadowTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const depthRB = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, depthRB);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, size, size);

  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFBO);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shadowTex, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRB);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
initShadowMap(1024);

// ============================================================
// MESH BUILDER
// ============================================================
function pushQuad(out, v0, v1, v2, v3, n, c, m){
  const tris = [v0, v1, v2, v0, v2, v3];
  for (const p of tris){
    out.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], m);
  }
}

function pushBoxVerts(out, px, py, pz, sx, sy, sz, color, material, rotY){
  const hx=sx/2, hy=sy/2, hz=sz/2;
  let x0=-hx, x1=hx, y0=-hy, y1=hy, z0=-hz, z1=hz;
  const c = color, m = material;

  const rawFaces = [
    { n:[0,0,1],  v:[[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]] },
    { n:[0,0,-1], v:[[x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0]] },
    { n:[1,0,0],  v:[[x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1]] },
    { n:[-1,0,0], v:[[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]] },
    { n:[0,1,0],  v:[[x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0]] },
    { n:[0,-1,0], v:[[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1]] },
  ];

  const cy = Math.cos(rotY || 0), sy_ = Math.sin(rotY || 0);
  function xform(p){
    let rx = p[0]*cy + p[2]*sy_;
    let rz = -p[0]*sy_ + p[2]*cy;
    return [px + rx, py + p[1], pz + rz];
  }
  function xformN(n){
    let nx = n[0]*cy + n[2]*sy_;
    let nz = -n[0]*sy_ + n[2]*cy;
    return [nx, n[1], nz];
  }

  for (const f of rawFaces){
    const n = xformN(f.n);
    const pts = f.v.map(xform);
    pushQuad(out, pts[0], pts[1], pts[2], pts[3], n, c, m);
  }
}
