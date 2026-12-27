'use strict';

// ============================================================
// AUDIO & HAPTICS
// ============================================================
const AudioFX = {
  ctx: null,
  ensure(){
    if (!this.ctx){
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch(e){}
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },
  tone(freq, dur, type, gain){
    if (!SETTINGS.audio || !this.ctx) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type || 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(gain || 0.08, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + dur);
    o.connect(g).connect(this.ctx.destination);
    o.start();
    o.stop(this.ctx.currentTime + dur);
  },
  footstep(){ this.tone(110 + Math.random()*40, 0.07, 'triangle', 0.05); },
  jump(){ this.tone(380, 0.12, 'square', 0.06); },
  land(){ this.tone(75, 0.16, 'sawtooth', 0.08); },
};

function haptic(ms){
  if (SETTINGS.haptics && navigator.vibrate) navigator.vibrate(ms);
}

function firstInteract(){
  AudioFX.ensure();
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen){
      document.documentElement.requestFullscreen().catch(()=>{});
    }
  } catch(e){}
  try {
    if (screen.orientation && screen.orientation.lock){
      screen.orientation.lock('landscape').catch(()=>{});
    }
  } catch(e){}
  window.removeEventListener('touchend', firstInteract);
  window.removeEventListener('click', firstInteract);
}
window.addEventListener('touchend', firstInteract, {once:true});
window.addEventListener('click', firstInteract, {once:true});

// ============================================================
// DAY / NIGHT
// ============================================================
const dayState = { time: 0.38 };
let worldTime = 0;

function updateDayNight(dt){
  worldTime += dt;
  dayState.time += dt * 0.0028;
  if (dayState.time > 1) dayState.time -= 1;
}

function getSun(){
  const t = dayState.time;
  const ang = t * Math.PI * 2;
  const sunDir = V.norm([Math.sin(ang), -Math.cos(ang), 0.38]);
  const elev = sunDir[1];
  const night = Math.max(0, Math.min(1, -elev * 3 + 0.45));
  return { sunDir, elev, night };
}

// ============================================================
// UPDATE
// ============================================================
let lastTime = performance.now();

function update(dt){
  const selecting = document.body.classList.contains('selecting');
  const before = [character.pos[0], character.pos[2]];
  let jx = touchState.joyX;
  let jy = touchState.joyY;
  if (keys['KeyA'] || keys['ArrowLeft']) jx = -1;
  if (keys['KeyD'] || keys['ArrowRight']) jx = 1;
  if (keys['KeyW'] || keys['ArrowUp']) jy = 1;
  if (keys['KeyS'] || keys['ArrowDown']) jy = -1;
  if (selecting) { jx = 0; jy = 0; touchState.jumpQueued = false; }

  const cfx = -Math.sin(camera.yaw);
  const cfz = -Math.cos(camera.yaw);
  const crx =  Math.cos(camera.yaw);
  const crz = -Math.sin(camera.yaw);
  const moveX = crx * jx + cfx * jy;
  const moveZ = crz * jx + cfz * jy;
  const mag = Math.hypot(moveX, moveZ);
  const speed = CFG.speed * (touchState.running ? CFG.runMult : 1);

  if (mag > 0.05){
    const nx = moveX / mag;
    const nz = moveZ / mag;
    const targetYaw = Math.atan2(nx, nz);
    let dy = targetYaw - character.yaw;
    while (dy > Math.PI) dy -= Math.PI*2;
    while (dy < -Math.PI) dy += Math.PI*2;
    character.yaw += dy * Math.min(1, dt * 12);

    const sf = Math.max(0.55, Math.min(mag, 1));
    const dx = nx * speed * sf * dt;
    const dz = nz * speed * sf * dt;

    const resolved = collideWorld(
      character.pos[0] + dx,
      character.pos[2] + dz,
      character.pos[1],
      CFG.playerRadius
    );
    character.pos[0] = resolved[0];
    character.pos[2] = resolved[1];

    character.vel[0] = nx * speed * sf;
    character.vel[2] = nz * speed * sf;
  } else {
    // Even while idle, push out if a car drives into player
    const resolved = collideWorld(character.pos[0], character.pos[2], character.pos[1], CFG.playerRadius);
    character.pos[0] = resolved[0];
    character.pos[2] = resolved[1];
    character.vel[0] = 0;
    character.vel[2] = 0;
  }

  if (touchState.jumpQueued && character.onGround){
    character.vel[1] = CFG.jumpVel;
    character.onGround = false;
    AudioFX.jump();
  }
  touchState.jumpQueued = false;

  const groundY = getGroundY(character.pos[0], character.pos[2]);
  character.vel[1] += CFG.gravity * dt;
  character.pos[1] += character.vel[1] * dt;
  if (character.pos[1] <= groundY){
    if (!character.onGround && character.vel[1] < -3){
      AudioFX.land();
      haptic(35);
    }
    character.pos[1] = groundY;
    character.vel[1] = 0;
    character.onGround = true;
  } else {
    character.onGround = false;
  }

  const moved = dt > 0 ? Math.hypot(character.pos[0]-before[0], character.pos[2]-before[1]) / dt : 0;
  const curSpeed = mag > 0.05 ? Math.min(moved, speed) : 0;
  character.vis += (curSpeed - character.vis) * Math.min(1, dt * 10);
  character.air += ((character.onGround ? 0 : 1) - character.air) * Math.min(1, dt * 12);
  character.idle += dt;
  if (character.onGround && character.vis > 0.05){
    const last = Math.floor(character.animPhase * 2);
    character.animPhase += character.vis * dt / GAIT.stride(character.vis, character.gender);
    if (Math.floor(character.animPhase * 2) !== last && character.vis > 0.8) AudioFX.footstep();
  }

  camera.target[0] = character.pos[0];
  camera.target[1] = character.pos[1] + (selecting ? 0.82 : 1.25);
  camera.target[2] = character.pos[2];
  if (selecting) { camera.yaw = character.yaw; camera.pitch = 0.0; camera.dist = 3.2; }
  else camera.dist = 3.9;
  updateCamera(dt);

  updateCars(dt);
  updateDayNight(dt);

  // Dynamic area label
  const areaEl = document.getElementById('area');
  if (areaEl){
    const px = character.pos[0], pz = character.pos[2];
    const zone = MAP.zones.find(q => px >= q.x0 && px <= q.x1 && pz >= q.z0 && pz <= q.z1);
    let label = zone ? zone.name : 'Rogue Island';
    if (DISTRICT.onPier(px, pz)) label = 'Village Pier';
    if (!document.body.classList.contains('selecting')) MAPVIEW.track(px, pz, character.yaw);
    areaEl.textContent = label;
  }
}

// ============================================================
// RENDER HELPERS
// ============================================================
function applyQuality(){
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const scale = SETTINGS.gfx === 'low' ? 0.55 : SETTINGS.gfx === 'medium' ? 0.78 : 1.0;
  const w = Math.max(1, Math.floor(window.innerWidth * dpr * scale));
  const h = Math.max(1, Math.floor(window.innerHeight * dpr * scale));
  if (canvas.width !== w || canvas.height !== h){
    canvas.width = w;
    canvas.height = h;
  }
  gl.viewport(0, 0, w, h);

  const desiredShadow = SETTINGS.gfx === 'high' ? 2048 : 1024;
  if (desiredShadow !== shadowRes){
    initShadowMap(desiredShadow);
  }
}

function bindMeshBuffer(buffer){
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  const stride = 10 * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 24);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 36);
}

function drawSky(sun){
  gl.useProgram(skyProg);
  gl.disable(gl.DEPTH_TEST);
  gl.depthMask(false);

  gl.bindBuffer(gl.ARRAY_BUFFER, skyQuad);
  gl.enableVertexAttribArray(0);
  gl.disableVertexAttribArray(1);
  gl.disableVertexAttribArray(2);
  gl.disableVertexAttribArray(3);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const fov = 1.05;
  const aspect = canvas.width / canvas.height;

  gl.uniform3f(skyU.uCamForward, camera.forward[0], camera.forward[1], camera.forward[2]);
  gl.uniform3f(skyU.uCamRight,   camera.right[0],   camera.right[1],   camera.right[2]);
  gl.uniform3f(skyU.uCamUp,      camera.up[0],      camera.up[1],      camera.up[2]);
  gl.uniform1f(skyU.uFov, fov);
  gl.uniform1f(skyU.uAspect, aspect);
  gl.uniform3f(skyU.uSunDir, sun.sunDir[0], sun.sunDir[1], sun.sunDir[2]);
  gl.uniform1f(skyU.uTime, worldTime);

  const e = sun.elev;
  let zenith, horizon, sunCol;
  if (e > 0.35){
    zenith = [0.16, 0.40, 0.80];
    horizon = [0.70, 0.84, 0.98];
    sunCol = [1.0, 0.96, 0.86];
  } else if (e > 0.05){
    const k = (e - 0.05) / 0.30;
    zenith = [0.26, 0.28, 0.58];
    horizon = [0.98 - 0.22*k, 0.58 - 0.05*k, 0.34 + 0.25*k];
    sunCol = [1.0, 0.72, 0.42];
  } else if (e > -0.15){
    const k = (e + 0.15) / 0.20;
    zenith = [0.09 + 0.17*k, 0.10 + 0.18*k, 0.24 + 0.34*k];
    horizon = [0.85 - 0.15*k, 0.42, 0.26 + 0.08*k];
    sunCol = [1.0, 0.52, 0.32];
  } else {
    zenith = [0.02, 0.03, 0.09];
    horizon = [0.09, 0.12, 0.19];
    sunCol = [0.32, 0.42, 0.62];
  }

  gl.uniform3f(skyU.uZenith, zenith[0], zenith[1], zenith[2]);
  gl.uniform3f(skyU.uHorizon, horizon[0], horizon[1], horizon[2]);
  gl.uniform3f(skyU.uSunColor, sunCol[0], sunCol[1], sunCol[2]);

  gl.drawArrays(gl.TRIANGLES, 0, 6);

  gl.enable(gl.DEPTH_TEST);
  gl.depthMask(true);
}

function renderShadowPass(sun){
  const extent = 30;
  const texel = (extent * 2) / shadowRes;
  const cx = Math.round(camera.target[0] / texel) * texel;
  const cz = Math.round(camera.target[2] / texel) * texel;
  const cy = 0;

  const lDir = V.norm(sun.sunDir);
  const lightPos = [cx + lDir[0]*90, cy + Math.max(28, lDir[1]*90), cz + lDir[2]*90];
  const up = Math.abs(lDir[1]) > 0.95 ? [0,0,1] : [0,1,0];
  const lightView = M.lookAt(lightPos, [cx, cy, cz], up);
  const lightProj = M.ortho(-extent, extent, -extent, extent, 1, 190);
  const lightMatrix = M.multiply(lightProj, lightView);

  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFBO);
  gl.viewport(0, 0, shadowRes, shadowRes);
  gl.clearColor(1, 1, 1, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);

  gl.useProgram(shadowDepthProg);
  gl.uniformMatrix4fv(shadowDepthU.uLightMatrix, false, lightMatrix);
  gl.uniformMatrix4fv(shadowDepthU.uModel, false, M.identity());

  drawChunks(cx, cz, extent + 100);

  if (Math.hypot(cx - DISTRICT.center[0], cz - DISTRICT.center[1]) < 110) {
    bindMeshBuffer(villageBuffer);
    gl.drawArrays(gl.TRIANGLES, 0, villageVerts.length / 10);
  }
  lastAvatar = avatarState();
  const avatar = lastAvatar;
  AVATAR.drawShadow(character.gender, avatar.model, avatar.matrices, lightMatrix);
  gl.useProgram(shadowDepthProg);

  PROPS.drawShadow(lightMatrix, cx, cz, extent, carInstances(cx, cz, extent + 15));

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, canvas.width, canvas.height);

  return lightMatrix;
}

function render(){
  const sun = getSun();
  const lightMatrix = renderShadowPass(sun);

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, canvas.width, canvas.height);

  gl.clearColor(0.05, 0.07, 0.12, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  drawSky(sun);

  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);

  const fov = 1.05;
  const aspect = canvas.width / canvas.height;
  const proj = M.perspective(fov, aspect, 0.5, 2600);
  const view = M.lookAt(camera.pos, camera.target, [0,1,0]);

  gl.useProgram(mainProg);
  gl.uniformMatrix4fv(mainU.uProj, false, proj);
  gl.uniformMatrix4fv(mainU.uView, false, view);
  gl.uniformMatrix4fv(mainU.uModel, false, M.identity());
  gl.uniformMatrix4fv(mainU.uLightMatrix, false, lightMatrix);
  gl.uniform3f(mainU.uSunDir, sun.sunDir[0], sun.sunDir[1], sun.sunDir[2]);

  const e = sun.elev;
  const dayFactor = Math.max(0, Math.min(1, e * 3 + 0.3));
  const sunColor = [
    1.0 * dayFactor + 0.12,
    0.93 * dayFactor + 0.16,
    0.80 * dayFactor + 0.28,
  ];
  const ambient = [
    0.06 + 0.28 * dayFactor,
    0.08 + 0.30 * dayFactor,
    0.13 + 0.34 * dayFactor,
  ];
  gl.uniform3f(mainU.uSunColor, sunColor[0], sunColor[1], sunColor[2]);
  gl.uniform3f(mainU.uAmbient, ambient[0], ambient[1], ambient[2]);

  let fogC;
  if (e > 0.35) fogC = [0.70,0.84,0.98];
  else if (e > 0.05) fogC = [0.88,0.68,0.52];
  else if (e > -0.15) fogC = [0.68,0.44,0.34];
  else fogC = [0.09,0.12,0.19];

  gl.uniform3f(mainU.uFogColor, fogC[0], fogC[1], fogC[2]);
  gl.uniform1f(mainU.uFogDensity, CFG.fogDensity);
  gl.uniform3f(mainU.uCameraPos, camera.pos[0], camera.pos[1], camera.pos[2]);
  gl.uniform1f(mainU.uNight, sun.night);
  gl.uniform1f(mainU.uTime, worldTime);

  // Bind shadow map + procedural textures
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, shadowTex);
  gl.uniform1i(mainU.uShadowMap, 0);
  gl.uniform1f(mainU.uShadowTexel, 1.0 / shadowRes);

  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, roadTex);
  gl.uniform1i(mainU.uRoadTex, 1);

  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, sideTex);
  gl.uniform1i(mainU.uSideTex, 2);

  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D, wallTex);
  gl.uniform1i(mainU.uWallTex, 3);

  gl.activeTexture(gl.TEXTURE4);
  gl.bindTexture(gl.TEXTURE_2D, sandTex);
  gl.uniform1i(mainU.uSandTex, 4);
  gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, grassTex); gl.uniform1i(mainU.uGrassTex, 6);
  gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, rockTex); gl.uniform1i(mainU.uRockTex, 7);
  gl.activeTexture(gl.TEXTURE0);

  bindMeshBuffer(sea.buf);
  gl.drawArrays(gl.TRIANGLES, 0, sea.count);
  const view_r = SETTINGS.gfx === 'high' ? 620 : SETTINGS.gfx === 'medium' ? 480 : 350;
  worldStats.drawn = drawChunks(camera.pos[0], camera.pos[2], view_r);
  if (Math.hypot(camera.pos[0] - DISTRICT.center[0], camera.pos[2] - DISTRICT.center[1]) < view_r) {
    bindMeshBuffer(villageBuffer);
    gl.drawArrays(gl.TRIANGLES, 0, villageVerts.length / 10);
  }

  {
    const fx = camera.target[0] - camera.pos[0], fz = camera.target[2] - camera.pos[2], fl = Math.hypot(fx, fz) || 1;
    PROPS.draw({ proj, view, uSunDir: sun.sunDir, uSunColor: sunColor, uAmbient: ambient, uFogColor: fogC, uCameraPos: camera.pos, uFogDensity: CFG.fogDensity, uNight: sun.night },
      [fx/fl, fz/fl], view_r, SETTINGS.gfx === 'high', carInstances(camera.pos[0], camera.pos[2], 220));
  }
  AVATAR.draw(character.gender, lastAvatar.model, lastAvatar.matrices, { proj, view, uSunDir: sun.sunDir, uSunColor: sunColor,
    uAmbient: ambient, uFogColor: fogC, uCameraPos: camera.pos, uFogDensity: CFG.fogDensity, uNight: sun.night });
  gl.useProgram(mainProg);
  gl.uniformMatrix4fv(mainU.uModel, false, M.identity());
}

// ============================================================
// LOOP
// ============================================================
function frame(now){
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  update(dt);
  render();
  requestAnimationFrame(frame);
}

function resize(){
  applyQuality();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));

// ============================================================
// UI WIRING
// ============================================================
const qualityBtn = document.getElementById('quality');
function updateQualityLabel(){
  qualityBtn.textContent = 'GFX: ' + SETTINGS.gfx.toUpperCase();
}
qualityBtn.addEventListener('click', () => {
  const order = ['high','medium','low'];
  const i = order.indexOf(SETTINGS.gfx);
  SETTINGS.gfx = order[(i+1) % order.length];
  SETTINGS.save();
  updateQualityLabel();
  applyQuality();
});
updateQualityLabel();

const MAPVIEW = (() => {
  const view = document.getElementById('mapview'), cv = document.getElementById('mapcv'), c = cv.getContext('2d');
  const S = 600, W = 1500, sx = x => (x + W/2)/W*S, sz = z => (z + W/2)/W*S;
  let at = [0, 0, 0];
  const base = document.createElement('canvas'); base.width = base.height = S;
  (function(){
    const b = base.getContext('2d'), img = b.createImageData(S, S);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++){
      const x = i/S*W - W/2, z = j/S*W - W/2, h = getTerrainHeight(x, z), k = (j*S+i)*4;
      let col = h < -.05 ? [30,120,150] : h > 70 ? [215,218,222] : h > 6 ? [125,116,100] : [96,132,62];
      if (h >= -.05 && x < getCoastX(z) + 42) col = [228,206,148];
      if (inDowntown(x, z)) col = [120,126,136];
      img.data.set([col[0], col[1], col[2], 255], k);
    }
    b.putImageData(img, 0, 0);
    b.strokeStyle = '#3d4148'; b.lineWidth = 4;
    const line = (x0,z0,x1,z1) => { b.beginPath(); b.moveTo(sx(x0), sz(z0)); b.lineTo(sx(x1), sz(z1)); b.stroke(); };
    line(-570,208,-256,208); line(-268,-360,-268,355); line(268,-360,268,355); line(-262,-360,262,-360); line(-570,355,320,355); line(274,-100,560,-100);
    for (const z of [-20,70,160,250,330]) line(274,z,590,z);
    line(268,355,480,355); line(335,576,645,576);
    b.font = 'bold 16px sans-serif'; b.textAlign = 'center';
    MAP.zones.forEach((q, n) => {
      const x = sx((q.x0+q.x1)/2), z = sz((q.z0+q.z1)/2), text = (n+1) + ' ' + q.name, w = b.measureText(text).width + 12;
      b.fillStyle = '#0a1726dd'; b.fillRect(x-w/2, z-11, w, 22); b.fillStyle = '#fff'; b.fillText(text, x, z+6);
    });
    b.strokeStyle = '#fff'; b.lineWidth = 2; b.strokeRect(S-170, S-24, 100/W*S*2, 1); b.fillStyle = '#fff'; b.fillText('200 m', S-170+40, S-32);
  })();
  function draw(){
    c.drawImage(base, 0, 0);
    c.save(); c.translate(sx(at[0]), sz(at[1])); c.rotate(Math.PI - at[2]);
    c.fillStyle = '#ff3b30'; c.strokeStyle = '#fff'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(0,-12); c.lineTo(8,9); c.lineTo(-8,9); c.closePath(); c.fill(); c.stroke(); c.restore();
  }
  function travel(q){
    const go = q.go || DISTRICT.spawn;
    character.pos = [go[0], getGroundY(go[0], go[1]), go[1]]; character.vel = [0,0,0];
    view.classList.remove('open');
  }
  MAP.zones.forEach((q, n) => {
    const b = document.createElement('button'); b.textContent = (n+1) + ' ' + q.name; b.dataset.zone = q.id;
    b.onclick = () => travel(q); document.getElementById('maplist').appendChild(b);
  });
  cv.addEventListener('click', e => {
    const r = cv.getBoundingClientRect(), x = (e.clientX-r.left)/r.width*W - W/2, z = (e.clientY-r.top)/r.height*W - W/2;
    const q = MAP.zones.find(q => x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1);
    if (q) travel(q);
  });
  document.getElementById('mapbtn').onclick = () => { view.classList.add('open'); draw(); };
  document.getElementById('mapclose').onclick = () => view.classList.remove('open');
  return { track(x, z, yaw){ at = [x, z, yaw]; if (view.classList.contains('open')) draw(); } };
})();
const changeBtn = document.getElementById('change');
const playBtn = document.getElementById('play');
const pickMen = document.getElementById('pick-men');
const pickWomen = document.getElementById('pick-women');

function openSelect(){
  document.body.classList.add('selecting');
  character.yaw = 0;
}
function closeSelect(){
  document.body.classList.remove('selecting');
  camera.yaw = character.yaw + Math.PI;
  camera.pitch = 0.2;
}
function setGender(g){
  character.gender = g;
  pickMen.classList.toggle('on', g === 'men');
  pickWomen.classList.toggle('on', g === 'women');
  safeStorage.set('rogue_city_character', g);
  AudioFX.ensure();
  AudioFX.tone(500, 0.08, 'sine', 0.05);
}

changeBtn.addEventListener('click', () => {
  if (document.body.classList.contains('selecting')) closeSelect();
  else openSelect();
});
playBtn.addEventListener('click', () => {
  closeSelect();
  AudioFX.ensure();
});
pickMen.addEventListener('click', () => setGender('men'));
pickWomen.addEventListener('click', () => setGender('women'));

const panel = document.getElementById('panel');
document.getElementById('settings').addEventListener('click', () => panel.classList.add('open'));
document.getElementById('closePanel').addEventListener('click', () => panel.classList.remove('open'));
document.getElementById('sens').value = SETTINGS.sens;
document.getElementById('haptics').checked = SETTINGS.haptics;
document.getElementById('audio').checked = SETTINGS.audio;
document.getElementById('sens').addEventListener('input', e => { SETTINGS.sens = +e.target.value; SETTINGS.save(); });
document.getElementById('haptics').addEventListener('change', e => { SETTINGS.haptics = e.target.checked; SETTINGS.save(); });
document.getElementById('audio').addEventListener('change', e => { SETTINGS.audio = e.target.checked; SETTINGS.save(); });

(function autoQuality(){
  if (safeStorage.get('rogue_city_settings')) return;
  try {
    const ram = navigator.deviceMemory || 4;
    const cores = navigator.hardwareConcurrency || 4;
    let q = 'high';
    if (ram <= 2 || cores <= 2) q = 'low';
    else if (ram <= 4 || cores <= 4) q = 'medium';
    SETTINGS.gfx = q;
    SETTINGS.save();
    updateQualityLabel();
  } catch(e){}
})();

// ============================================================
// INIT
// ============================================================
gl.enable(gl.DEPTH_TEST);
gl.enable(gl.CULL_FACE);
gl.cullFace(gl.BACK);
gl.clearColor(0.05, 0.07, 0.12, 1);

character.pos[1] = getGroundY(character.pos[0], character.pos[2]);
resize();
for (const g of ['men','women']) if (g === (safeStorage.get('rogue_city_character') === 'women' ? 'women' : 'men')){
  character.gender = g; pickMen.classList.toggle('on', g === 'men'); pickWomen.classList.toggle('on', g === 'women');
}
openSelect();
avatarReady.then(() => {
  playBtn.disabled = false; playBtn.textContent = 'PLAY';
  requestAnimationFrame(frame);
}).catch(() => showError('Character texture could not be loaded. Reload the page.'));
window.RC = { PROPS, propsReady, camera2: 0, character, camera, CFG, avatarReady, gl, staticColliders, worldStats, getGroundY, MAP };
updateCamera(0);

setTimeout(() => {
  const h = document.getElementById('hint');
  if (h) h.style.opacity = '0';
}, 8000);
