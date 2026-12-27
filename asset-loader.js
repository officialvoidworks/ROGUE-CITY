'use strict';
// Character registry and loader. The model and animation files add themselves to CHAR_DATA.
const CHAR_DATA = {};
const PROPDATA = {};
const AVATAR = (() => {
  const SKIN = `
attribute vec3 aPos; attribute vec3 aNormal; attribute vec2 aUv; attribute vec4 aJoint; attribute vec4 aWeight;
uniform mat4 uBones[24];
mat4 bone(float i){ return uBones[int(i + 0.5)]; }
mat4 skin(){ return bone(aJoint.x)*aWeight.x + bone(aJoint.y)*aWeight.y + bone(aJoint.z)*aWeight.z + bone(aJoint.w)*aWeight.w; }`;
  const VS = SKIN + `
uniform mat4 uProj, uView, uModel; varying vec3 vN, vW; varying vec2 vUv;
void main(){ mat4 S = skin(); vec4 w = uModel*(S*vec4(aPos,1.0)); vW = w.xyz; vN = mat3(uModel)*(mat3(S[0].xyz,S[1].xyz,S[2].xyz)*aNormal);
  vUv = aUv; gl_Position = uProj*uView*w; }`;
  const FS = `precision highp float; varying vec3 vN, vW; varying vec2 vUv;
uniform sampler2D uTex; uniform vec3 uSunDir, uSunColor, uAmbient, uFogColor, uCameraPos; uniform float uFogDensity, uNight;
void main(){ vec3 N = normalize(vN), L = normalize(uSunDir), V = normalize(uCameraPos - vW);
  vec3 base = texture2D(uTex, vUv).rgb;
  vec3 light = uAmbient*(0.85 + 0.35*N.y) + uSunColor*max(dot(N,L),0.0)*(1.0 - uNight*0.65)*0.62;
  light += vec3(0.12)*pow(1.0 - max(dot(N,V),0.0), 3.0);
  vec3 c = base*max(light, vec3(0.46));
  c = mix(c, uFogColor, clamp(1.0 - exp(-length(uCameraPos - vW)*uFogDensity), 0.0, 1.0));
  gl_FragColor = vec4(c, 1.0); }`;
  const SVS = SKIN + `
uniform mat4 uLightMatrix, uModel; void main(){ gl_Position = uLightMatrix*uModel*(skin()*vec4(aPos,1.0)); }`;
  const ATTR = ['aPos','aNormal','aUv','aJoint','aWeight'].map((name, loc) => ({ loc, name }));
  const UNIT = 5;
  let gl, main, shadow, models = {};
  const U = (p, n) => p.u[n] !== undefined ? p.u[n] : (p.u[n] = gl.getUniformLocation(p.p, n));
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

  function init(context, link, depthFS) {
    gl = context;
    main = { p: link(VS, FS, ATTR), u: {} }; shadow = { p: link(SVS, depthFS, ATTR), u: {} };
    const ready = [];
    for (const name of ['men', 'women']) {
      const d = CHAR_DATA[name], buf = data => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; };
      const index = new Uint16Array(bytes(d.index).buffer), ib = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
      const m = models[name] = { bones: d.bones, parent: d.parent, count: index.length, ib, tex: gl.createTexture(), attr: [
        [buf(Float32Array.from(new Int16Array(bytes(d.pos).buffer), v => v/10000)), 3, gl.FLOAT, false],
        [buf(bytes(d.nrm)), 3, gl.BYTE, true],
        [buf(bytes(d.uv)), 2, gl.UNSIGNED_SHORT, true],
        [buf(bytes(d.joints)), 4, gl.UNSIGNED_BYTE, false],
        [buf(bytes(d.weights)), 4, gl.UNSIGNED_BYTE, true]] };
      ready.push(new Promise((done, fail) => {
        const img = new Image();
        img.onload = () => {
          gl.activeTexture(gl.TEXTURE0 + UNIT); gl.bindTexture(gl.TEXTURE_2D, m.tex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.activeTexture(gl.TEXTURE0); done();
        };
        img.onerror = fail; img.src = d.tex;
      }));
    }
    return Promise.all(ready);
  }
  const bind = m => {
    m.attr.forEach(([b, size, type, norm], i) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, type, norm, 0, 0); });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
  };
  const draw = (prog, m, model, matrices) => {
    gl.uniformMatrix4fv(U(prog, 'uModel'), false, model); gl.uniformMatrix4fv(U(prog, 'uBones[0]'), false, matrices);
    bind(m); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0); gl.disableVertexAttribArray(4);
  };
  return {
    init, get models() { return models; },
    drawShadow(name, model, matrices, light) {
      gl.useProgram(shadow.p); gl.uniformMatrix4fv(U(shadow, 'uLightMatrix'), false, light);
      draw(shadow, models[name], model, matrices);
    },
    draw(name, model, matrices, s) {
      gl.useProgram(main.p);
      gl.uniformMatrix4fv(U(main, 'uProj'), false, s.proj); gl.uniformMatrix4fv(U(main, 'uView'), false, s.view);
      for (const k of ['uSunDir','uSunColor','uAmbient','uFogColor','uCameraPos']) gl.uniform3fv(U(main, k), s[k]);
      gl.uniform1f(U(main, 'uFogDensity'), s.uFogDensity); gl.uniform1f(U(main, 'uNight'), s.uNight);
      gl.activeTexture(gl.TEXTURE0 + UNIT); gl.bindTexture(gl.TEXTURE_2D, models[name].tex); gl.uniform1i(U(main, 'uTex'), UNIT); gl.activeTexture(gl.TEXTURE0);
      draw(main, models[name], model, matrices);
    }
  };
})();
