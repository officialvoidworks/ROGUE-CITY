'use strict';
// Models made in 3D tools (houses, cars, trees, village pieces), drawn as instances with two levels of detail
const PROPS = (() => {
  const VS = `
attribute vec3 aPos; attribute vec3 aNrm; attribute vec2 aUv; attribute vec4 aCol; attribute vec4 iPos; attribute float iScale;
uniform mat4 uProj, uView; varying vec3 vN, vW; varying vec2 vUv; varying vec4 vC;
vec3 turn(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(c*p.x + s*p.z, p.y, -s*p.x + c*p.z); }
void main(){ vec3 w = turn(aPos*iScale, iPos.w) + iPos.xyz; vW = w; vN = turn(aNrm, iPos.w); vUv = aUv; vC = aCol; gl_Position = uProj*uView*vec4(w,1.0); }`;
  const FS = `precision mediump float; varying vec3 vN, vW; varying vec2 vUv; varying vec4 vC;
uniform sampler2D uTex; uniform vec3 uSunDir, uSunColor, uAmbient, uFogColor, uCameraPos; uniform float uFogDensity, uNight;
void main(){ vec3 N = normalize(vN); vec3 base = vC.a > 0.5 ? texture2D(uTex, vUv).rgb * vC.rgb : vC.rgb;
  if (!gl_FrontFacing) N = -N;
  float sun = max(dot(N, normalize(uSunDir)), 0.0)*(1.0 - uNight*0.75);
  vec3 c = base*(uAmbient*(0.9 + 0.4*N.y) + uSunColor*sun*0.72);
  c = max(c, base*0.22);
  c = mix(c, uFogColor, clamp(1.0 - exp(-length(uCameraPos - vW)*uFogDensity), 0.0, 1.0));
  gl_FragColor = vec4(c, 1.0); }`;
  const SVS = `
attribute vec3 aPos; attribute vec3 aNrm; attribute vec2 aUv; attribute vec4 aCol; attribute vec4 iPos; attribute float iScale;
uniform mat4 uLightMatrix;
void main(){ float c = cos(iPos.w), s = sin(iPos.w); vec3 p = aPos*iScale;
  gl_Position = uLightMatrix*vec4(vec3(c*p.x + s*p.z, p.y, -s*p.x + c*p.z) + iPos.xyz, 1.0); }`;
  const ATTR = ['aPos','aNrm','aUv','aCol','iPos','iScale'].map((name, loc) => ({ loc, name }));
  const UNIT = 5, CELL = 60;
  let gl, ext, main, shadow, instanceBuf;
  const models = {}, grid = new Map(), U = (p, n) => p.u[n] !== undefined ? p.u[n] : (p.u[n] = gl.getUniformLocation(p.p, n));
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const stats = { instances: 0, drawn: 0, triangles: 0 };

  function upload(l){
    const vb = gl.createBuffer(), ib = gl.createBuffer(), index = new Uint16Array(bytes(l.i).buffer);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, bytes(l.v), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    return { vb, ib, count: index.length };
  }
  function init(context, link, depthFS){
    gl = context; ext = gl.getExtension('ANGLE_instanced_arrays');
    main = { p: link(VS, FS, ATTR), u: {} }; shadow = { p: link(SVS, depthFS, ATTR), u: {} };
    instanceBuf = gl.createBuffer();
    const ready = [];
    for (const [name, d] of Object.entries(PROPDATA)){
      const m = models[name] = { size: d.size, lod: [upload(d.lod0), upload(d.lod1)], tex: gl.createTexture() };
      gl.activeTexture(gl.TEXTURE0 + UNIT); gl.bindTexture(gl.TEXTURE_2D, m.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([180,180,180]));
      if (d.tex) ready.push(new Promise(done => {
        const img = new Image();
        img.onload = () => {
          gl.activeTexture(gl.TEXTURE0 + UNIT); gl.bindTexture(gl.TEXTURE_2D, m.tex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST); gl.activeTexture(gl.TEXTURE0); done();
        };
        img.onerror = done; img.src = d.tex;
      }));
    }
    gl.activeTexture(gl.TEXTURE0);
    return Promise.all(ready);
  }
  function place(name, x, y, z, yaw = 0, scale = 1){
    const i = Math.floor(x/CELL), j = Math.floor(z/CELL), k = i + ',' + j;
    let c = grid.get(k); if (!c) grid.set(k, c = { x: (i+.5)*CELL, z: (j+.5)*CELL, items: [] });
    c.items.push({ name, x, y, z, yaw, scale }); stats.instances++;
  }
  // how far each detail level reaches, by kind of model
  const range = (name, high) => {
    const s = models[name].size, big = Math.max(s[0], s[1], s[2]);
    return { near: big > 8 ? (high ? 120 : 70) : big > 3 ? (high ? 42 : 28) : 30, far: big > 8 ? 2000 : big > 3 ? 190 : 90 };
  };
  function group(list, name, x, y, z, yaw, scale){ (list[name] || (list[name] = [])).push(x, y, z, yaw, scale); }

  // collects what is visible from the camera into one list per model and detail level
  function select(cam, fwd, radius, high, only){
    const lists = [{}, {}, {}];
    for (const c of grid.values()){
      const dx = c.x - cam[0], dz = c.z - cam[2], d = Math.hypot(dx, dz);
      if (d > radius + CELL) continue;
      if (fwd && d > 75 && (dx*fwd[0] + dz*fwd[1])/d < .25) continue;           // behind the camera
      for (const it of c.items){
        const r = Math.hypot(it.x - cam[0], it.z - cam[2]);
        if (r > radius) continue;
        if (only && r > only) continue;
        const lim = range(it.name, high);
        if (r > lim.far) { if (it.name.endsWith('-tree')) group(lists[2], it.name, it.x, it.y, it.z, it.yaw, it.scale); continue; }
        group(lists[r < lim.near ? 0 : 1], it.name, it.x, it.y, it.z, it.yaw, it.scale);
      }
    }
    return lists;
  }
  function bindMesh(l){
    gl.bindBuffer(gl.ARRAY_BUFFER, l.vb);
    for (let i = 0; i < 4; i++) gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 24, 12);
    gl.vertexAttribPointer(2, 2, gl.UNSIGNED_SHORT, true, 24, 16); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, 24, 20);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, l.ib);
  }
  function drawList(l, data){
    const n = data.length/5;
    bindMesh(l);
    if (ext){
      gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STREAM_DRAW);
      gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 20, 0); ext.vertexAttribDivisorANGLE(4, 1);
      gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 1, gl.FLOAT, false, 20, 16); ext.vertexAttribDivisorANGLE(5, 1);
      ext.drawElementsInstancedANGLE(gl.TRIANGLES, l.count, gl.UNSIGNED_SHORT, 0, n);
    } else for (let i = 0; i < n; i++){
      gl.disableVertexAttribArray(4); gl.disableVertexAttribArray(5);
      gl.vertexAttrib4f(4, data[i*5], data[i*5+1], data[i*5+2], data[i*5+3]); gl.vertexAttrib1f(5, data[i*5+4]);
      gl.drawElements(gl.TRIANGLES, l.count, gl.UNSIGNED_SHORT, 0);
    }
    stats.drawn += n; stats.triangles += n*l.count/3;
  }
  function done(){
    if (ext){ ext.vertexAttribDivisorANGLE(4, 0); ext.vertexAttribDivisorANGLE(5, 0); }
    for (let i = 1; i < 6; i++) gl.disableVertexAttribArray(i);
  }
  function begin(prog, s){
    gl.useProgram(prog.p);
    gl.uniformMatrix4fv(U(prog, 'uProj'), false, s.proj); gl.uniformMatrix4fv(U(prog, 'uView'), false, s.view);
    for (const k of ['uSunDir','uSunColor','uAmbient','uFogColor','uCameraPos']) gl.uniform3fv(U(prog, k), s[k]);
    gl.uniform1f(U(prog, 'uFogDensity'), s.uFogDensity); gl.uniform1f(U(prog, 'uNight'), s.uNight);
    gl.uniform1i(U(prog, 'uTex'), UNIT);
    gl.activeTexture(gl.TEXTURE0 + UNIT);
  }
  // cars move, so their instances are passed in every frame
  const carLists = cars => {
    const lists = [{}, {}];
    for (const c of cars) group(lists[c.far ? 1 : 0], c.name, c.x, c.y, c.z, c.yaw, 1);
    return lists;
  };
  function draw(s, fwd, radius, high, cars){
    stats.drawn = 0; stats.triangles = 0;
    begin(main, s);
    gl.disable(gl.CULL_FACE);
    const lists = select(s.uCameraPos, fwd, radius, high), moving = carLists(cars);
    // level 2 is the cheapest model again: distant trees
    [[lists[0], 0], [lists[1], 1], [lists[2], 1], [moving[0], 0], [moving[1], 1]].forEach(([set, lod]) => {
      for (const name in set){ gl.bindTexture(gl.TEXTURE_2D, models[name].tex); drawList(models[name].lod[lod], set[name]); }
    });
    done(); gl.activeTexture(gl.TEXTURE0); gl.enable(gl.CULL_FACE);
  }
  function drawShadow(light, cx, cz, extent, cars){
    gl.useProgram(shadow.p); gl.uniformMatrix4fv(U(shadow, 'uLightMatrix'), false, light);
    gl.disable(gl.CULL_FACE);
    const lists = select([cx, 0, cz], null, extent + 25, false), moving = carLists(cars);
    [lists[0], lists[1], moving[0], moving[1]].forEach(set => { for (const name in set) drawList(models[name].lod[1], set[name]); });
    done(); gl.enable(gl.CULL_FACE);
  }
  return { init, place, draw, drawShadow, models, stats };
})();
