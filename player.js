'use strict';
const GAIT = (() => {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = (a, b, v) => { const t = clamp((v-a)/(b-a), 0, 1); return t*t*(3-2*t); };
  const mix = (a, b, t) => a + (b-a)*t;
  const runAmount = speed => ease(2.2, 4.4, speed);
  // metres covered in one full cycle (two steps)
  const stride = (speed, gender) => { const a = CHAR_DATA[gender].anims; return mix(a.walk.stride, a.run.stride, runAmount(speed)); };

  // a pose is 24 local quaternions followed by the hip position
  function blend(a, b, t) {
    const out = new Array(a.length);
    for (let i = 0; i < a.length - 3; i += 4) {
      const s = a[i]*b[i] + a[i+1]*b[i+1] + a[i+2]*b[i+2] + a[i+3]*b[i+3] < 0 ? -1 : 1;
      let n = 0;
      for (let k = 0; k < 4; k++) { out[i+k] = a[i+k]*(1-t) + s*b[i+k]*t; n += out[i+k]**2; }
      n = Math.sqrt(n); for (let k = 0; k < 4; k++) out[i+k] /= n;
    }
    for (let i = a.length - 3; i < a.length; i++) out[i] = mix(a[i], b[i], t);
    return out;
  }
  const sample = (clip, phase) => {
    const n = clip.frames.length, x = ((phase % 1) + 1) % 1 * n, i = Math.floor(x) % n;
    return blend(clip.frames[i], clip.frames[(i+1) % n], x - Math.floor(x));
  };
  const mat = (x, y, z, w) => [1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w), 2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w), 2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)];
  const mul = (a, b) => [0,1,2,3,4,5,6,7,8].map(i => a[i-i%3]*b[i%3] + a[i-i%3+1]*b[i%3+3] + a[i-i%3+2]*b[i%3+6]);
  const apply = (R, v) => [R[0]*v[0]+R[1]*v[1]+R[2]*v[2], R[3]*v[0]+R[4]*v[1]+R[5]*v[2], R[6]*v[0]+R[7]*v[1]+R[8]*v[2]];
  const rx = a => [1,0,0, 0,Math.cos(a),-Math.sin(a), 0,Math.sin(a),Math.cos(a)];
  // extra bend while in the air
  const JUMP = { LeftUpLeg: -.8, LeftLeg: 1.25, RightUpLeg: -.2, RightLeg: .6, LeftArm: -.5, RightArm: -.5, LeftForeArm: -.6, RightForeArm: -.6 };   // each child adds to its parent's bend

  function pose(model, gender, speed, phase, air, idle) {
    const data = CHAR_DATA[gender], J = model.bones;
    let p = data.idle;
    const move = ease(.05, .7, speed);
    if (move > 0) {
      const g = runAmount(speed);
      const gait = g <= 0 ? sample(data.anims.walk, phase) : g >= 1 ? sample(data.anims.run, phase) : blend(sample(data.anims.walk, phase), sample(data.anims.run, phase), g);
      p = blend(p, gait, move);
    }
    if (air > 0) p = blend(p, data.idle, air);
    const breath = Math.sin(idle*1.7)*.012*(1-move), hip = p.length - 3;
    const world = [], pos = [];
    J.forEach((joint, i) => {
      const par = model.parent[i];
      let R = mat(p[i*4], p[i*4+1], p[i*4+2], p[i*4+3]);
      if (breath && data.names[i] === 'Spine01') R = mul(rx(breath), R);
      world[i] = par < 0 ? R : mul(world[par], R);
      // the jump bend is applied around the body's side-to-side axis
      const bend = air*(JUMP[data.names[i]] || 0);
      if (bend) world[i] = mul(rx(bend), world[i]);
      if (par < 0) pos[i] = [p[hip], mix(p[hip+1], joint[1], air), p[hip+2]];
      else { const d = apply(world[par], joint.map((v, k) => v - J[par][k])); pos[i] = d.map((v, k) => v + pos[par][k]); }
    });
    const out = new Float32Array(16*J.length);
    J.forEach((joint, i) => {
      const R = world[i], m = apply(R, joint);
      out.set([R[0],R[3],R[6],0, R[1],R[4],R[7],0, R[2],R[5],R[8],0, pos[i][0]-m[0], pos[i][1]-m[1], pos[i][2]-m[2], 1], i*16);
    });
    return { matrices: out, joints: pos };
  }
  return { pose, stride, ease };
})();
// Skinned, textured characters drawn inside the LA renderer (WebGL 1)

// ============================================================
// CHARACTER
// ============================================================
const CHAR_MATERIAL = 5.0;

const character = {
  pos: [DISTRICT.spawn[0], 0, DISTRICT.spawn[1]],
  vel: [0, 0, 0],
  yaw: 0,
  onGround: true,
  gender: 'men',
  vis: 0, air: 0, idle: 0,
  animPhase: 0,
  legAngle: 0,
  kneeAngle: 0,
  armAngle: 0,
  elbowAngle: 0.08,
  lean: 0,
  _stepAcc: 0,
};

let lastAvatar = null;
const avatarReady = AVATAR.init(gl, link, SHADOW_DEPTH_FS);
const propsReady = PROPS.init(gl, link, SHADOW_DEPTH_FS);
function avatarState(){
  const pose = GAIT.pose(AVATAR.models[character.gender], character.gender, character.vis, character.animPhase, character.air, character.idle);
  return { matrices: pose.matrices, model: M.multiply(M.translate(character.pos), M.rotateY(character.yaw)) };
}

// ============================================================
// CAMERA
// ============================================================
const camera = {
  yaw: 0,
  pitch: 0.30,
  dist: CFG.camDist,
  target: [2.6, 1.15, 0],
  pos: [2.6, 3, 7],
  forward: [0,0,-1],
  right: [1,0,0],
  up: [0,1,0],
};

function rayBoxIntersect(ox, oy, oz, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ){
  let tmin = 0, tmax = 1;
  const axes = [
    [ox, dx, minX, maxX],
    [oy, dy, minY, maxY],
    [oz, dz, minZ, maxZ],
  ];
  for (const [o, d, mn, mx] of axes){
    if (Math.abs(d) < 1e-6){
      if (o < mn || o > mx) return 1;
    } else {
      let t1 = (mn - o) / d;
      let t2 = (mx - o) / d;
      if (t1 > t2){ const tmp = t1; t1 = t2; t2 = tmp; }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return 1;
    }
  }
  return tmin;
}

function updateCamera(dt){
  camera.pitch = Math.max(-0.25, Math.min(0.95, camera.pitch));
  const t = camera.target;
  const cp = Math.cos(camera.pitch);
  const sp = Math.sin(camera.pitch);
  const sy = Math.sin(camera.yaw);
  const cy = Math.cos(camera.yaw);

  const dx = sy * cp;
  const dy = sp + 0.16;
  const dz = cy * cp;

  let hitT = 1.0;
  for (let i=0; i<staticColliders.length; i++){
    const b = staticColliders[i];
    if (b.kind !== 'building') continue;
    if (Math.abs((b.minX+b.maxX)*0.5 - t[0]) > 30 || Math.abs((b.minZ+b.maxZ)*0.5 - t[2]) > 30) continue;
    const res = rayBoxIntersect(
      t[0], t[1], t[2], dx, dy, dz,
      b.minX - 0.3, 0.0, b.minZ - 0.3,
      b.maxX + 0.3, b.maxY + 0.5, b.maxZ + 0.3
    );
    if (res < hitT) hitT = res;
  }

  let finalDist = Math.max(1.4, camera.dist * hitT - 0.25);
  let cx = t[0] + dx * finalDist;
  let cy_ = t[1] + dy * finalDist;
  let cz = t[2] + dz * finalDist;

  const terrainY = getGroundY(cx, cz) + 0.38;
  if (cy_ < terrainY) cy_ = terrainY;

  camera.pos[0] = cx;
  camera.pos[1] = cy_;
  camera.pos[2] = cz;

  const f = V.norm(V.sub(t, camera.pos));
  const r = V.norm(V.cross(f, [0,1,0]));
  const u = V.cross(r, f);
  camera.forward = f;
  camera.right = r;
  camera.up = u;
}

// ============================================================
// INPUT
// ============================================================
const touchState = {
  joyX: 0, joyY: 0,
  lookId: null,
  lookLastX: 0, lookLastY: 0,
  joyId: null,
  running: false,
  jumpQueued: false,
};

const joyEl = document.getElementById('joy');
const knobEl = document.getElementById('knob');
let joyCenterX = 0, joyCenterY = 0;
const JOY_RADIUS = 58;

function joyStart(e){
  e.preventDefault();
  const t = e.changedTouches[0];
  touchState.joyId = t.identifier;
  const rect = joyEl.getBoundingClientRect();
  joyCenterX = rect.left + rect.width/2;
  joyCenterY = rect.top + rect.height/2;
  joyMove(e);
}
function joyMove(e){
  e.preventDefault();
  for (const t of e.changedTouches){
    if (t.identifier !== touchState.joyId) continue;
    const dx = t.clientX - joyCenterX;
    const dy = t.clientY - joyCenterY;
    const dist = Math.hypot(dx, dy);
    const cd = Math.min(dist, JOY_RADIUS);
    const ang = Math.atan2(dy, dx);
    const kx = Math.cos(ang) * cd;
    const ky = Math.sin(ang) * cd;
    knobEl.style.transform = `translate(${kx}px, ${ky}px)`;
    touchState.joyX = kx / JOY_RADIUS;
    touchState.joyY = -ky / JOY_RADIUS;
  }
}
function joyEnd(e){
  e.preventDefault();
  for (const t of e.changedTouches){
    if (t.identifier !== touchState.joyId) continue;
    touchState.joyId = null;
    knobEl.style.transform = '';
    touchState.joyX = 0;
    touchState.joyY = 0;
  }
}
joyEl.addEventListener('touchstart', joyStart, {passive:false});
joyEl.addEventListener('touchmove', joyMove, {passive:false});
joyEl.addEventListener('touchend', joyEnd, {passive:false});
joyEl.addEventListener('touchcancel', joyEnd, {passive:false});

canvas.addEventListener('touchstart', e => {
  for (const t of e.changedTouches){
    if (touchState.lookId === null){
      touchState.lookId = t.identifier;
      touchState.lookLastX = t.clientX;
      touchState.lookLastY = t.clientY;
    }
  }
}, {passive:true});

canvas.addEventListener('touchmove', e => {
  for (const t of e.changedTouches){
    if (t.identifier === touchState.lookId){
      const dx = t.clientX - touchState.lookLastX;
      const dy = t.clientY - touchState.lookLastY;
      touchState.lookLastX = t.clientX;
      touchState.lookLastY = t.clientY;
      const s = CFG.camSens * SETTINGS.sens;
      camera.yaw   -= dx * s;
      camera.pitch -= dy * s;
    }
  }
}, {passive:true});

canvas.addEventListener('touchend', e => {
  for (const t of e.changedTouches){
    if (t.identifier === touchState.lookId) touchState.lookId = null;
  }
}, {passive:true});
canvas.addEventListener('touchcancel', e => {
  for (const t of e.changedTouches){
    if (t.identifier === touchState.lookId) touchState.lookId = null;
  }
}, {passive:true});

const runBtn = document.getElementById('run');
const jumpBtn = document.getElementById('jump');

runBtn.addEventListener('touchstart', e => {
  e.preventDefault();
  touchState.running = true;
  runBtn.classList.add('on');
  haptic(10);
}, {passive:false});
runBtn.addEventListener('touchend', e => {
  e.preventDefault();
  touchState.running = false;
  runBtn.classList.remove('on');
}, {passive:false});
runBtn.addEventListener('touchcancel', e => {
  e.preventDefault();
  touchState.running = false;
  runBtn.classList.remove('on');
}, {passive:false});

jumpBtn.addEventListener('touchstart', e => {
  e.preventDefault();
  touchState.jumpQueued = true;
  haptic(25);
}, {passive:false});

const keys = {};
window.addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'Space') touchState.jumpQueued = true;
  if (e.code === 'ShiftLeft') touchState.running = true;
});
window.addEventListener('keyup', e => {
  keys[e.code] = false;
  if (e.code === 'ShiftLeft') touchState.running = false;
});
