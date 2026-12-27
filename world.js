'use strict';
const VILLAGE = (() => {
// Vertex format: position(3) normal(3) color(3)
class Mesh {
  constructor() { this.v = []; }
  tri(a, b, c, col) {
    const u = [b[0]-a[0], b[1]-a[1], b[2]-a[2]], w = [c[0]-a[0], c[1]-a[1], c[2]-a[2]];
    const n = [u[1]*w[2]-u[2]*w[1], u[2]*w[0]-u[0]*w[2], u[0]*w[1]-u[1]*w[0]];
    const l = Math.hypot(...n) || 1;
    for (const p of [a, b, c]) this.v.push(p[0], p[1], p[2], n[0]/l, n[1]/l, n[2]/l, col[0], col[1], col[2]);
  }
  quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col); }
  // centre x,y,z and full size
  box(x, y, z, w, h, d, col) {
    const x0=x-w/2, x1=x+w/2, y0=y-h/2, y1=y+h/2, z0=z-d/2, z1=z+d/2;
    this.quad([x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1],col);
    this.quad([x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0],col);
    this.quad([x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],col);
    this.quad([x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0],col);
    this.quad([x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0],col);
    this.quad([x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],col);
  }
  // tapered prism standing on y; top radius 0 gives a cone
  frustum(x, y, z, rb, rt, h, sides, col, turn = 0) {
    for (let i = 0; i < sides; i++) {
      const a = turn + i/sides*Math.PI*2, b = turn + (i+1)/sides*Math.PI*2;
      const p = (ang, r, yy) => [x + Math.sin(ang)*r, yy, z + Math.cos(ang)*r];
      if (rt > 0) { this.quad(p(a,rb,y), p(b,rb,y), p(b,rt,y+h), p(a,rt,y+h), col);
                    this.tri([x,y+h,z], p(a,rt,y+h), p(b,rt,y+h), col); }
      else this.tri(p(a,rb,y), p(b,rb,y), [x,y+h,z], col);
    }
  }
}
const rgb = h => [(h>>16&255)/255, (h>>8&255)/255, (h&255)/255];
// A small coastal village by day. +x = east (sea), -z = north
const WORLD = { minX: -38, maxX: 42, minZ: -38, maxZ: 38, shore: 27 };
function buildWorld() {
  const m = new Mesh(), f = new Mesh(), colliders = [];
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const solid = (x, z, w, d, h) => colliders.push({ x0:x-w/2, x1:x+w/2, z0:z-d/2, z1:z+d/2, h });
  const box = (x,y,z,w,h,d,c) => m.box(x,y,z,w,h,d,rgb(c));
  const flat = (x0,x1,z0,z1,y,c) => m.quad([x0,y,z1],[x1,y,z1],[x1,y,z0],[x0,y,z0], rgb(c));
  // thin beam between two points
  const beam = (mesh, a, b, r, col) => {
    const d = [b[0]-a[0], b[1]-a[1], b[2]-a[2]], l = Math.hypot(d[0], d[2]) || 1;
    const s = [-d[2]/l*r, 0, d[0]/l*r], at = (p, k, y) => [p[0]+s[0]*k, p[1]+y, p[2]+s[2]*k];
    mesh.quad(at(a,1,0), at(b,1,0), at(b,0,r), at(a,0,r), col);
    mesh.quad(at(a,0,r), at(b,0,r), at(b,-1,0), at(a,-1,0), col);
    mesh.quad(at(a,-1,0), at(b,-1,0), at(b,1,0), at(a,1,0), col);
  };

  // ground, beach and dirt paths
  for (let x = -64; x < 20; x += 4) for (let z = -64; z < 64; z += 4)
    flat(x, x+4, z, z+4, 0, pick([0x5f8f36,0x689838,0x578634]));
  for (let z = -64; z < 64; z += 4) {
    flat(20, WORLD.shore, z, z+4, 0, 0xe3c88f);
    m.quad([27,0,z+4],[49,-2,z+4],[49,-2,z],[27,0,z], rgb(0xd2b57c));
  }
  for (let z = -38; z < 38; z += 2) flat(-3+Math.sin(z*.12)*2, 1+Math.sin(z*.12)*2, z, z+2, .02, pick([0xa97f50,0xb08656]));
  for (let x = -30; x < 24; x += 2) flat(x, x+2, 6.6+Math.sin(x*.2), 9.4+Math.sin(x*.2), .025, pick([0xa97f50,0xb08656]));

  // wooden houses on posts with thatched roofs; the door faces the path
  const hut = (x, z, w, d, face) => {
    for (const a of [-1,1]) for (const b of [-1,0,1]) box(x+a*(w/2-.2), .4, z+b*(d/2-.2), .25, .8, .25, 0x4a2f1c);
    box(x, .85, z, w+.5, .18, d+.5, 0x7a5433);
    box(x, 2.25, z, w, 2.65, d, pick([0x9a7047,0x8d6540,0xa87d52]));
    for (let o = -w/2+.3; o < w/2; o += .5) for (const s of [-1,1]) box(x+o, 2.25, z+s*(d/2+.02), .07, 2.65, .05, 0x5e3e26);
    for (let o = -d/2+.3; o < d/2; o += .5) for (const s of [-1,1]) box(x+s*(w/2+.02), 2.25, z+o, .05, 2.65, .07, 0x5e3e26);
    const fx = x + face*(w/2+.07);
    box(fx, 1.95, z, .08, 2, 1.1, 0x3b2415);
    for (const o of [-d/2+.9, d/2-.9]) { box(fx, 2.4, z+o, .08, .9, .9, 0x2c4652); box(fx+face*.04, 2.4, z+o, .06, .9, .08, 0xd9b77c); box(fx+face*.25, 1.88, z+o, .4, .12, 1.1, 0x7a5433); }
    for (let i = 0; i < 3; i++) box(x+face*(w/2+.45+i*.3), .7-i*.28, z, .32, .14, 1.4, 0x7a5433);
    // two layers of thatch with a fringe
    const top = 3.55, peak = top+2.3, ex = w/2+1, ez = d/2+1.1;
    const c1 = rgb(0xb4914d), c2 = rgb(0x9c7a3c);
    for (const s of [-1,1]) {
      for (let k = 0; k < 6; k++) {
        const t0 = k/6, t1 = (k+1)/6, y0 = top+(peak-top)*t0, y1 = top+(peak-top)*t1;
        const a = [x+s*ex*(1-t0), y0-.12, z+ez], b = [x+s*ex*(1-t0), y0-.12, z-ez];
        const c = [x+s*ex*(1-t1), y1, z-ez], e = [x+s*ex*(1-t1), y1, z+ez];
        s > 0 ? m.quad(a,b,c,e, k%2 ? c1 : c2) : m.quad(b,a,e,c, k%2 ? c1 : c2);
      }
      for (let o = -ez; o < ez; o += .3) m.tri([x+s*ex, top-.1, z+o], [x+s*(ex+.05), top-.5-rnd()*.2, z+o+.15], [x+s*ex, top-.1, z+o+.3], c2);
      const g = z+s*(d/2), l = [x-w/2, top, g], r = [x+w/2, top, g], p = [x, peak-.25, g];
      s > 0 ? m.tri(l,r,p, rgb(0x76502f)) : m.tri(r,l,p, rgb(0x76502f));
    }
    beam(m, [x, peak, z-ez], [x, peak, z+ez], .16, rgb(0x6b4a2a));
    solid(x, z, w+.5, d+.5, 6);
  };
  hut(-11,-4,6,7,1); hut(-12,-18,7,6,1); hut(-11,18,6,6,1); hut(-24,0,6,6,1);
  hut(10,-8,6,6,-1); hut(11,-23,6,7,-1); hut(10,20,7,7,-1); hut(-24,22,6,6,1);

  // lantern strings across the paths
  const lanterns = (a, b, n) => {
    for (const p of [a, b]) { box(p[0], 2.3, p[2], .18, 4.6, .18, 0x5e3e26); solid(p[0], p[2], .3, .3, 9); }
    let prev = a;
    for (let i = 1; i <= n+1; i++) {
      const t = i/(n+1), p = [a[0]+(b[0]-a[0])*t, a[1]-Math.sin(t*Math.PI)*.8, a[2]+(b[2]-a[2])*t];
      beam(f, prev, p, .025, rgb(0x2a1c14)); prev = p;
      if (i > n) continue;
      f.frustum(p[0], p[1]-.62, p[2], .16, .32, .24, 8, rgb(0xc92f22));
      f.frustum(p[0], p[1]-.38, p[2], .32, .14, .24, 8, rgb(0xf0492f));
      f.box(p[0], p[1]-.78, p[2], .05, .3, .05, rgb(0xe8b23a));
    }
  };
  lanterns([-6,4.6,2], [5,4.6,2], 6); lanterns([-6,4.6,-13], [5,4.6,-13], 6);
  lanterns([-6,4.6,13], [4,4.6,15], 5);

  // market stalls, crates, clay pots, bamboo fences
  for (const [x,z,c] of [[9,3,0xc8402f],[14,3,0x2e8b77],[9,12.5,0xd99a25]]) {
    box(x, .55, z, 3, 1.1, 1.4, 0x8a623f); solid(x, z, 3, 1.4, 1.1);
    colliders.push({ x0:x-1.8, x1:x+1.8, z0:z-.9, z1:z+1.3, h:3.2, camOnly:true });
    for (const o of [-1.4,1.4]) box(x+o, 1.5, z, .12, 3, .12, 0x5e3e26);
    m.quad([x-1.8,2.7,z+1.3],[x+1.8,2.7,z+1.3],[x+1.8,3.2,z-.9],[x-1.8,3.2,z-.9], rgb(c));
    m.quad([x-1.8,3.2,z-.9],[x+1.8,3.2,z-.9],[x+1.8,2.7,z+1.3],[x-1.8,2.7,z+1.3], rgb(c));
    for (let i = 0; i < 14; i++) m.frustum(x-1.2+rnd()*2.4, 1.1, z-.4+rnd()*.8, .18, .08, .26, 6, rgb(pick([0xf08a1d,0x8fc63f,0xd93a2b,0xf2c530])));
  }
  for (const [x,z,h] of [[4,5,.9],[5.6,5,1.6],[-6,-9,.9]]) { box(x,h/2,z,1.4,h,1.4,0xa9793f); box(x,h+.02,z,1.5,.08,1.5,0x8a5f30); solid(x,z,1.4,1.4,h); }
  for (const [x,z] of [[-7,1],[-7,2],[6.4,-10],[-7,21],[6,23]]) { m.frustum(x,0,z,.25,.45,.45,8,rgb(0xa9502f)); m.frustum(x,.45,z,.45,.2,.45,8,rgb(0xa9502f)); solid(x,z,.8,.8,.9); }
  const fence = (x, z0, z1) => { for (let z = z0; z <= z1; z += .6) box(x, .55, z, .11, 1.1+rnd()*.15, .11, 0xc4a25c);
    beam(m, [x,.8,z0], [x,.8,z1], .06, rgb(0x9c7a3c)); solid(x, (z0+z1)/2, .2, z1-z0, 1.2); };
  fence(-18,-22,-6); fence(17,-26,-12); fence(-18,6,24);
  // vegetable garden
  for (let x = 4; x < 16; x += 2) { flat(x-.5, x+.5, 28, 37, .04, 0x7a5232);
    for (let z = 28.5; z < 37; z += .9) f.frustum(x, 0, z, .35, 0, .5+rnd()*.2, 6, rgb(pick([0x6fae34,0x8cc63f]))); }

  // pier and boats
  for (let x = 25; x < 40; x += .7) box(x+.3, .04, 8, .62, .14, 2.6, pick([0x8a623f,0x7a5433]));
  for (let x = 28; x <= 40; x += 3) for (const s of [-1,1]) box(x, -.6, 8+s*1.3, .22, 2, .22, 0x4a2f1c);
  colliders.push({ x0:25, x1:40, z0:6.7, z1:9.3, h:.11 });
  const boat = (x, z, c) => {
    const hull = rgb(c), y = -.05, p = (a,b,h) => [x+a, y+h, z+b];
    for (const s of [-1,1]) {
      m.quad(p(s*.9,-2,.35), p(s*.9,2,.35), p(s*.45,1.6,-.4), p(s*.45,-1.6,-.4), hull);
      m.quad(p(s*.45,-1.6,-.4), p(s*.45,1.6,-.4), p(s*.9,2,.35), p(s*.9,-2,.35), hull);
      m.tri(p(-.9,s*2,.35), p(.9,s*2,.35), p(0,s*3.3,.6), hull); m.tri(p(.9,s*2,.35), p(-.9,s*2,.35), p(0,s*3.3,.6), hull);
    }
    box(x, -.1, z, 1.2, .2, 3.4, 0x8a623f); box(x, .25, z, 1.6, .1, .4, 0xd9b77c);
  };
  boat(34, 13, 0xb9452f); boat(36, -14, 0x1f6f8b); boat(47, 26, 0xd99a25);

  // palms with leaning trunks and drooping leaves
  const palm = (x, z, h) => {
    const lx = (rnd()-.3)*1.8, lz = (rnd()-.5)*1.4;
    const at = t => [x+lx*t*t, h*t, z+lz*t*t];
    for (let i = 0; i < 7; i++) {
      const a = at(i/7), b = at((i+1)/7), r = .3-i*.022;
      for (let k = 0; k < 6; k++) {
        const q = k/6*Math.PI*2, n = (k+1)/6*Math.PI*2, ring = (c, ang, rad) => [c[0]+Math.sin(ang)*rad, c[1], c[2]+Math.cos(ang)*rad];
        m.quad(ring(a,q,r), ring(a,n,r), ring(b,n,r*.8), ring(b,q,r*.8), rgb(i%2 ? 0x8a6a45 : 0x755536));
      }
    }
    const top = at(1);
    for (let k = 0; k < 9; k++) {
      const q = k/9*Math.PI*2 + rnd()*.4, dx = Math.sin(q), dz = Math.cos(q), len = 2.8+rnd()*1.2, lift = .5+rnd();
      const col = rgb(pick([0x3f8f2f,0x56a334,0x2f7a33,0x6fae34]));
      const spine = t => [top[0]+dx*len*t, top[1]+lift*Math.sin(t*2.4)-1.5*t*t, top[2]+dz*len*t];
      for (let i = 0; i < 9; i++) {
        const a = spine(i/9), b = spine((i+1.1)/9), w = Math.sin((i+.6)/10*Math.PI)*.85;
        for (const s of [-1,1]) {
          const tip = [a[0]+dz*s*w+dx*.35, a[1]-.28, a[2]-dx*s*w+dz*.35];
          f.tri(a, b, tip, col); f.tri(b, a, tip, col);
        }
      }
    }
    for (let i = 0; i < 4; i++) f.frustum(top[0]+Math.sin(i*1.6)*.25, top[1]-.5, top[2]+Math.cos(i*1.6)*.25, .17, .12, .3, 6, rgb(0x6d5a24));
    solid(x, z, .6, .6, 9);
  };
  for (const [x,z] of [[-6,-27],[6,-32],[-18,-10],[-17,28],[-5,29],[17,26],[19,-6],[22,-19],[23,17],[21,34],[22,-34],[-30,-14],[-31,12],[-18,-32],[18,13],[-3,-36],[-34,30],[-33,-30]])
    palm(x, z, 5+rnd()*2.5);

  // leafy trees, bushes, grass, flowers and rocks
  const blob = (x, y, z, r, c) => { const col = rgb(c); f.frustum(x, y, z, r, r*.55, r*.7, 7, col, rnd()); f.frustum(x, y+r*.7, z, r*.55, 0, r*.45, 7, col, rnd()); f.frustum(x, y-r*.3, z, r*.5, r, r*.3, 7, col, rnd()); };
  const clear = (x, z) => Math.abs(x+1-Math.sin(z*.12)*2) > 3.2 && Math.abs(z-8-Math.sin(x*.2)) > 2.4 &&
    !colliders.some(c => x > c.x0-1.2 && x < c.x1+1.2 && z > c.z0-1.2 && z < c.z1+1.2);
  for (let i = 0, n = 0; i < 900 && n < 70; i++) {
    const edge = n % 2, x = edge ? -52+rnd()*22 : -44+rnd()*62, z = edge ? -52+rnd()*104 : (rnd()<.5?-1:1)*(33+rnd()*20);
    if (!clear(x, z) || x > 18) continue;
    const s = 1.3+rnd();
    m.frustum(x, 0, z, .3, .2, s*1.6, 6, rgb(0x6a4a2e));
    for (let k = 0; k < 4; k++) blob(x+(rnd()-.5)*s*1.6, s*1.3+rnd()*s, z+(rnd()-.5)*s*1.6, s*(.8+rnd()*.5), pick([0x2f6b2a,0x3f7f2e,0x4f8f32,0x285d2c]));
    solid(x, z, .6, .6, 9); n++;
  }
  for (let i = 0, n = 0; i < 2000 && n < 500; i++) {
    const x = -38+rnd()*58, z = -38+rnd()*76;
    if (!clear(x, z)) continue; n++;
    if (n % 14 === 0) blob(x, .15, z, .45+rnd()*.3, pick([0x3f7f2e,0x57962f]));
    else if (n % 9 === 0) f.frustum(x, .1, z, .06, .14, .22, 5, rgb(pick([0xf2d33b,0xf06aa0,0xf4f4f4,0xe8502f])));
    else { const g = rgb(pick([0x6fa838,0x84b83c,0x558a2c]));
      for (let k = 0; k < 3; k++) { const ox = (rnd()-.5)*.4, oz = (rnd()-.5)*.4, tip = [x+ox*2, .35+rnd()*.25, z+oz*2];
        f.tri([x+ox-.07,0,z+oz], [x+ox+.07,0,z+oz], tip, g); f.tri([x+ox+.07,0,z+oz], [x+ox-.07,0,z+oz], tip, g); } }
  }
  const rock = (x, z, r, y = 0) => { m.frustum(x, y-.1, z, r, r*.75, r*.6, 6, rgb(0x8b8a80), rnd()); m.frustum(x, y+r*.5-.1, z, r*.75, 0, r*.45, 6, rgb(0x9a998e), rnd()); };
  for (let i = 0; i < 26; i++) { const z = -44+rnd()*88; if (Math.abs(z-8) > 4) rock(26+rnd()*4, z, .3+rnd()*.7, -.2); }

  // rugged green mountains and offshore islands
  const hills = (cx, cz, rx, rz, h, n) => {
    const P = (i, j) => {
      const u = i/n*2-1, v = j/n*2-1, x = cx+u*rx, z = cz+v*rz, k = Math.max(0, 1-u*u) * Math.max(0, 1-v*v);
      const bump = Math.sin(x*.17+z*.09)*.22 + Math.sin(x*.071-z*.13)*.3 + Math.sin(x*.41+z*.37)*.08;
      return [x, k*h*(.75+bump)-.6, z];
    };
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const a = P(i,j), b = P(i,j+1), c = P(i+1,j+1), d = P(i+1,j);
      for (const t of [[a,b,c],[a,c,d]]) {
        const ys = t.map(p => p[1]), steep = Math.max(...ys)-Math.min(...ys) > Math.min(rx,rz)*2/n*1.15;
        m.tri(...t, rgb(steep ? pick([0x8a7a63,0x76695a]) : pick([0x3f7a33,0x4b8838,0x356b30])));
        if (!steep && rnd() < .35 && ys[0] > 2) { const p = t[0]; m.frustum(p[0], p[1]-.3, p[2], 1.3+rnd(), 0, 2.4+rnd()*1.5, 5, rgb(pick([0x2b5e2a,0x376d2d]))); }
      }
    }
  };
  hills(-40,-105, 75,50, 46, 22); hills(-112,0, 55,95, 38, 22); hills(-45,108, 70,48, 30, 20);
  hills(150,-90, 34,30, 24, 14); hills(125,70, 24,20, 13, 10); hills(220,10, 45,50, 34, 14);

  return { mesh: m, foliage: f, colliders };
}
function areaName(x, z) { return x > 24 ? (x > 29 && Math.abs(z-8) < 1.6 ? 'Pier' : 'Beach') : 'Village'; }
return { buildWorld };
})();
const buildWorld = VILLAGE.buildWorld;
// The daytime village, turned round so that its beach faces the Pacific, placed north-west of the city
const DISTRICT = (() => {
  const OX = -573, OZ = -260;
  const toWorld = (x, z) => [OX - x, OZ - z];
  function build(addCollider) {
    const village = buildWorld(), out = [], seen = new Set();
    for (const src of [village.mesh.v, village.foliage.v]) {
      for (let i = 0; i < src.length; i += 27) {
        const p = [0, 9, 18].map(o => src.slice(i+o, i+o+9));
        const cx = (p[0][0]+p[1][0]+p[2][0])/3, cz = (p[0][2]+p[1][2]+p[2][2])/3;
        if (p.some(v => v[0] < -28) || cx > 49 || Math.abs(cz) > 40) continue;          // no far hills or outer ground
        if (cx > 27 && p.every(v => v[1] <= 0) && p.some(v => v[1] < -1)) continue;   // LA has its own sea bed
        const key = p.map(v => v.slice(0,3).map(n => n.toFixed(3)).join()).sort().join('|');
        if (seen.has(key)) continue; seen.add(key);
        for (const [order, flip] of [[[0,1,2], 1], [[0,2,1], -1]]) for (const k of order) {
          const v = p[k], w = toWorld(v[0], v[2]);
          out.push(w[0], v[1] + .03, w[1], -v[3]*flip, v[4]*flip, -v[5]*flip, v[6], v[7], v[8], 10.0);
        }
      }
    }
    for (const c of village.colliders) {
      if (c.camOnly || c.h < .3) continue;
      const w = toWorld((c.x0+c.x1)/2, (c.z0+c.z1)/2);
      addCollider(w[0], w[1], c.x1-c.x0, c.z1-c.z0, 0, c.h, c.h === 6 ? 'building' : 'prop');
    }
    return new Float32Array(out);
  }
  const onPier = (x, z) => { const lx = OX - x, lz = OZ - z; return lx >= 25 && lx <= 40 && lz >= 6.7 && lz <= 9.3; };
  const inside = (x, z) => { const lx = OX - x, lz = OZ - z; return lx > -28 && lx < 40 && Math.abs(lz) < 40; };
  const onGrass = (x, z) => { const lx = OX - x, lz = OZ - z; return lx >= -28 && lx <= 27 && Math.abs(lz) < 38; };
  return { build, onPier, onGrass, inside, spawn: toWorld(-1, 17), center: [OX, OZ] };
})();

// ============================================================
// TERRAIN HEIGHT & COASTLINE (LA BASIN)
// ============================================================
// ROGUE CITY island, 1.5 km x 1.5 km. -z = north, -x = west.
const CITY_LIMIT = 255;
const MAP = {
  half: 750, coast: -600, south: 620, east: 650, north: -690,
  downtown: { x0: -250, x1: 250, z0: -300, z1: 200 },
  zones: [
    { id: 'downtown', name: 'Downtown',       x0: -255, x1: 255, z0: -305, z1: 210, go: [3, -22],    color: '#8b95a5' },
    { id: 'village',  name: 'Beach Village',  x0: -602, x1: -390, z0: -390, z1: -150, go: null,       color: '#b5793f' },
    { id: 'beach',    name: 'Beach + Pier',   x0: -640, x1: -520, z0: -150, z1: 360, go: [-570, -110], color: '#e5cd8e' },
    { id: 'mountains',name: 'Mountains',      x0: -600, x1: 650, z0: -690, z1: -405, go: [0, -415],   color: '#7d7466' },
    { id: 'forest',   name: 'Forest',         x0: 290, x1: 650, z0: -430, z1: -110, go: [330, -150],  color: '#2f6b3c' },
    { id: 'homes',    name: 'Homes',          x0: 280, x1: 620, z0: -100, z1: 350, go: [300, 160],    color: '#c9604a' },
    { id: 'market',   name: 'Market + Park',  x0: -255, x1: 255, z0: 215, z1: 350, go: [-103, 232],   color: '#d9a328' },
    { id: 'airport',  name: 'Airport',        x0: 325, x1: 650, z0: 356, z1: 620, go: [470, 478],   color: '#8a8a86' },
    { id: 'port',     name: 'Port + Factory', x0: -560, x1: 320, z0: 365, z1: 620, go: [-150, 405],   color: '#5f7d8c' },
  ],
};
const smooth01 = t => { t = Math.max(0, Math.min(1, t)); return t*t*(3-2*t); };
// west coast: gentle wiggle, straight in front of the village and the piers
function getCoastX(z){
  return MAP.coast + Math.sin(z*.021)*14*smooth01((Math.abs(z + 260) - 60)/80)*smooth01((Math.abs(z + 80) - 20)/60);
}
function eastCoast(z){ return MAP.east + Math.sin(z*.017)*16*smooth01((320 - z)/100); }
const PEAKS = [];
(function(){
  let s = 5; const r = () => (s = (s*16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 10; i++) PEAKS.push([-500 + i*112 + r()*40, -585 + r()*45, 100 + r()*45, 75 + r()*75]);
  for (let i = 0; i < 9; i++) PEAKS.push([-470 + i*125 + r()*50, -505 + r()*30, 60 + r()*35, 22 + r()*30]);
})();
function getTerrainHeight(x, z){
  // sea all around the island
  const d = Math.max(getCoastX(z) - x, x - eastCoast(z), z - MAP.south, MAP.north - z);
  if (d > 0) return z > MAP.south && x < 340 ? -3.5 : d < 28 ? -(d/28)*0.75 : -3.5;
  if (z > -430) return 0;
  let h = 0;
  for (const p of PEAKS){
    const dx = x - p[0], dz = z - p[1], a = Math.atan2(dz, dx);
    const k = 1 - Math.hypot(dx, dz)/(p[2]*(1 + .22*Math.sin(a*3 + p[0]) + .12*Math.sin(a*7 + p[1])));
    if (k > 0) h = Math.max(h, p[3]*Math.pow(k, 1.2)*(1 + .2*(1-k)*Math.sin(a*5 + k*9) + .1*Math.sin(x*.11)*Math.cos(z*.13)));
  }
  const foot = smooth01((-430 - z)/45), edge = smooth01(Math.min(x + 590, 640 - x, z + 690)/40);
  h += foot*(3 + Math.sin(x*.047)*2.2 + Math.cos(z*.071 + x*.019)*2.2);
  return Math.max(0, h)*foot*edge;
}
const inDowntown = (x, z) => x > MAP.downtown.x0 && x < MAP.downtown.x1 && z > MAP.downtown.z0 && z < MAP.downtown.z1;
function getGroundY(x, z){
  if (DISTRICT.onPier(x, z)) return 0.11;
  if (DISTRICT.onGrass(x, z)) return 0.055;
  if (x > -706 && x < -590 && Math.abs(z + 80) < 4) return 0.45;                 // big pier
  if (x > -692 && x < -668 && Math.abs(z + 80) < 24) return 0.45;                // pier head
  if (inDowntown(x, z)) {
    const lx = ((x % 50) + 50) % 50, lz = ((z % 50) + 50) % 50;
    return (lx > 6 && lx < 44 && lz > 6 && lz < 44) ? 0.12 : 0.0;
  }
  return getTerrainHeight(x, z);
}

// ============================================================
// COLLIDERS
// ============================================================
const staticColliders = [];
const buildings = [];

function addCollider(x, z, w, d, minY, maxY, kind){
  addToGrid({
    minX: x - w/2,
    maxX: x + w/2,
    minZ: z - d/2,
    maxZ: z + d/2,
    minY: minY,
    maxY: maxY,
    kind: kind
  });
}
const GRID = new Map(), GCELL = 16;
function addToGrid(b){
  staticColliders.push(b);
  for (let i = Math.floor((b.minX-1)/GCELL); i <= Math.floor((b.maxX+1)/GCELL); i++)
    for (let j = Math.floor((b.minZ-1)/GCELL); j <= Math.floor((b.maxZ+1)/GCELL); j++){
      const k = i*1000+j; let c = GRID.get(k);
      if (!c) GRID.set(k, c = []);
      c.push(b);
    }
}
const nearColliders = (x, z) => GRID.get(Math.floor(x/GCELL)*1000 + Math.floor(z/GCELL)) || [];

function randomBuildingColor(){
  const pal = [
    [0.58,0.54,0.49],[0.66,0.62,0.56],[0.48,0.52,0.58],
    [0.56,0.50,0.45],[0.46,0.48,0.54],[0.70,0.64,0.57],
    [0.52,0.50,0.47],[0.62,0.58,0.54],[0.50,0.55,0.50],
  ];
  return pal[Math.floor(Math.random()*pal.length)];
}

// ============================================================
// WORLD GENERATION (1.5 km island, drawn in 125 m chunks)
// ============================================================
const CHUNK = 125;
const chunkData = new Map();
let seedW = 91;
const rw = () => (seedW = (seedW*16807) % 2147483647) / 2147483647;
const pickW = a => a[Math.floor(rw()*a.length)];
function bucket(x, z){
  const k = Math.floor(x/CHUNK) + ',' + Math.floor(z/CHUNK);
  let c = chunkData.get(k);
  if (!c) chunkData.set(k, c = []);
  return c;
}
const BOX = (x, y, z, w, h, d, col, mat, rot) => pushBoxVerts(bucket(x, z), x, y, z, w, h, d, col, mat || 0.55, rot || 0);
function quad(a, b, c, d, col, mat){     // corners counter-clockwise seen from the front
  const u = [b[0]-a[0], b[1]-a[1], b[2]-a[2]], v = [c[0]-a[0], c[1]-a[1], c[2]-a[2]];
  const n = V.norm([u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]);
  pushQuad(bucket((a[0]+c[0])/2, (a[2]+c[2])/2), a, b, c, d, n, col, mat);
}
// flat patch, cut into pieces so every piece lands in its own chunk
function flat(x0, x1, z0, z1, y, col, mat){
  const nx = Math.ceil((x1-x0)/25), nz = Math.ceil((z1-z0)/25);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++){
    const a = x0 + (x1-x0)*i/nx, b = x0 + (x1-x0)*(i+1)/nx, c = z0 + (z1-z0)*j/nz, d = z0 + (z1-z0)*(j+1)/nz;
    quad([a,y,d], [b,y,d], [b,y,c], [a,y,c], col, mat);
  }
}
function cone(x, y, z, r, h, col, mat, sides){
  const out = bucket(x, z), n = sides || 6;
  for (let i = 0; i < n; i++){
    const a = i/n*Math.PI*2, b = (i+1)/n*Math.PI*2, m = (a+b)/2;
    const p = [x + Math.cos(a)*r, y, z + Math.sin(a)*r], q = [x + Math.cos(b)*r, y, z + Math.sin(b)*r];
    const nn = V.norm([Math.cos(m)*h, r, Math.sin(m)*h]);
    for (const v of [p, [x, y+h, z], q]) out.push(v[0], v[1], v[2], nn[0], nn[1], nn[2], col[0], col[1], col[2], mat);
  }
}
const GREEN = [[.20,.42,.16],[.24,.47,.17],[.16,.36,.15]];
function putModel(name, x, z, yaw, scale, kind, solid){
  const y = getGroundY(x, z), s = PROPDATA[name].size, k = scale || 1;
  PROPS.place(name, x, y, z, yaw || 0, k);
  if (solid === false) return;
  const side = Math.abs(Math.sin(yaw || 0)) > .7, w = (side ? s[2] : s[0])*k, d = (side ? s[0] : s[2])*k;
  const f = solid || .92;
  addCollider(x, z, w*f, d*f, y, y + s[1]*k, kind || 'building');
}
function tree(x, z, s){
  const y = getTerrainHeight(x, z), name = z < -405 ? 'pine-tree' : 'oak-tree', k = s*(name === 'pine-tree' ? 1.25 : .9);
  PROPS.place(name, x, y - .1, z, rw()*6.28, k);
  addCollider(x, z, .55*s, .55*s, y, y + 4*s, 'tree');
}
function palm(x, z){
  const y = getTerrainHeight(x, z);
  PROPS.place('palm-tree', x, y - .05, z, rw()*6.28, 1.1 + rw()*.5);
  addCollider(x, z, .45, .45, y, y + 4, 'tree');
}
// pitched roof house
function house(x, z, w, d, wall, roof, rot){
  const y = getTerrainHeight(x, z), h = 3.2;
  BOX(x, y + h/2, z, w, h, d, wall, 14);
  const hw = w/2 + .5, hd = d/2 + .5, t = y + h, p = t + 2.2;
  quad([x-hw,t,z+hd], [x+hw,t,z+hd], [x+hw,p,z], [x-hw,p,z], roof, 13);
  quad([x+hw,t,z-hd], [x-hw,t,z-hd], [x-hw,p,z], [x+hw,p,z], roof, 13);
  quad([x+w/2,t,z+d/2], [x+w/2,t,z-d/2], [x+w/2,p,z], [x+w/2,p,z], wall, 14);
  quad([x-w/2,t,z-d/2], [x-w/2,t,z+d/2], [x-w/2,p,z], [x-w/2,p,z], wall, 14);
  BOX(x, y + 1.05, z + d/2 + .04, 1.1, 2.1, .1, [.28,.18,.1], 16);
  addCollider(x, z, w, d, y, y + 6, 'building');
}
const ASPHALT = [.17,.18,.2], PAVE = [.56,.56,.55], SAND = [.70,.62,.45], GRASS = [.33,.47,.18];
// straight road along x or z with kerbs and a dashed centre line
function road(x0, z0, x1, z1, w){
  const alongX = Math.abs(x1-x0) > Math.abs(z1-z0), h = w/2;
  if (alongX){
    flat(x0, x1, z0-h-1.6, z0-h, .045, PAVE, 12); flat(x0, x1, z0+h, z0+h+1.6, .045, PAVE, 12);
    flat(x0, x1, z0-h, z0+h, .06, ASPHALT, 19);
    for (let x = x0+2; x < x1-4; x += 9) quad([x,.075,z0+.15], [x+4,.075,z0+.15], [x+4,.075,z0-.15], [x,.075,z0-.15], [.85,.72,.2], 0.55);
  } else {
    flat(x0-h-1.6, x0-h, z0, z1, .05, PAVE, 12); flat(x0+h, x0+h+1.6, z0, z1, .05, PAVE, 12);
    flat(x0-h, x0+h, z0, z1, .065, ASPHALT, 19);
    for (let z = z0+2; z < z1-4; z += 9) quad([x0-.15,.08,z+4], [x0+.15,.08,z+4], [x0+.15,.08,z], [x0-.15,.08,z], [.85,.72,.2], 0.55);
  }
}
function lamp(x, z){
  const y = getGroundY(x, z);
  BOX(x, y+2.3, z, .16, 4.6, .16, [.18,.2,.22]);
  BOX(x, y+4.65, z, .62, .22, .62, [1,.88,.62], 2.0);
  addCollider(x, z, .4, .4, y, y+4.8, 'lamp');
}

// ---------- ground of the whole island ----------
function buildLand(){
  const step = 10, inside = (x0,x1,z0,z1,r) => x0 >= r[0] && x1 <= r[1] && z0 >= r[2] && z1 <= r[3];
  for (let x0 = -662.5; x0 < 687; x0 += step) for (let z0 = -725; z0 < 625; z0 += step){
    const x1 = x0+step, z1 = Math.min(z0+step, MAP.south);
    if (z0 >= MAP.south) continue;
    if (inside(x0,x1,z0,z1,[-250,250,-300,200])) continue;           // downtown has its own ground
    const h = [getTerrainHeight(x0,z0), getTerrainHeight(x1,z0), getTerrainHeight(x1,z1), getTerrainHeight(x0,z1)];
    const hi = Math.max(...h), lo = Math.min(...h);
    if (hi < -2) continue;                                            // open sea
    const cx = x0+step/2, cz = z0+step/2;
    let mat = 11, col = GRASS;
    if (cx < getCoastX(cz) + 42 || cx > eastCoast(cz) - 22 || lo < -.05) { mat = 7; col = SAND; }
    else if (hi > 1) { mat = 8; col = GRASS; }
    if (cz > 362 && cx > -562 && cx < 322) { mat = 12; col = [.55,.55,.53]; if (lo < -.05) continue; }
    else if (cz > 214 && cz < 352 && cx > -250 && cx < 50) { mat = 12; col = [.62,.6,.55]; }
    const n = V.norm([(h[0]-h[1])*step, step*step, (h[0]-h[3])*step]);
    pushQuad(bucket(cx, cz), [x0,h[0]-.04,z0], [x0,h[3]-.04,z1], [x1,h[2]-.04,z1], [x1,h[1]-.04,z0], n, col, mat);
  }
}
// the sea is one large sheet of its own, always drawn
function buildSea(out){
  const e = 1500, n = 20;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++){
    const x0 = -e + i*e*2/n, x1 = x0 + e*2/n, z0 = -e + j*e*2/n, z1 = z0 + e*2/n;
    if (x0 >= -450 && x1 <= 450 && z0 >= -450 && z1 <= 450) continue;
    pushQuad(out, [x0,-.45,z0], [x0,-.45,z1], [x1,-.45,z1], [x1,-.45,z0], [0,1,0], [.05,.22,.35], 6.0);
  }
}

// ---------- 1 downtown ----------
function buildDowntown(){
  flat(-256, 256, -306, 206, 0, ASPHALT, 0.0);
  const FACADE = [[.62,.56,.48],[.72,.68,.6],[.55,.38,.3],[.5,.55,.62],[.8,.78,.74],[.44,.46,.52]];
  for (let bx = -5; bx < 5; bx++) for (let bz = -6; bz < 4; bz++){
    const cx = bx*50+25, cz = bz*50+25;
    BOX(cx, .06, cz, 38, .12, 38, [.42,.42,.44], 0.25);
    if ((bx === -1 || bx === 0) && bz === -1) {                        // central park
      flat(cx-16, cx+16, cz-16, cz+16, .13, GRASS, 11);
      for (let t = 0; t < 7; t++) tree(cx-13+rw()*26, cz-13+rw()*26, .8+rw()*.4);
      continue;
    }
    if (bx === 0 && bz === 1) { putModel('bank', cx, cz, Math.PI, 1.6); for (let k = -1; k <= 1; k += 2) tree(cx + k*17, cz - 17, .7); continue; }
    const core = Math.abs(cx) <= 130 && cz > -210 && cz < 110;
    for (let i = 0; i < 4; i++){
      const px = cx + (i%2 ? 8.6 : -8.6) + (rw()-.5), pz = cz + (i > 1 ? 8.6 : -8.6) + (rw()-.5);
      if (!core && rw() < .15) { tree(px, pz, 1); continue; }
      const w = 11+rw()*4, d = 11+rw()*4, h = core ? 26+rw()*46 : 9+rw()*18;
      const glass = core && rw() < .55, col = glass ? [.28,.36,.46] : pickW(FACADE);
      if (Math.hypot(px-3, pz+22) < 12) continue;
      BOX(px, .12+h/2, pz, w, h, d, col, glass ? 9.0 : 1.0);
      BOX(px, h+.42, pz, w+.5, .6, d+.5, [col[0]*.7, col[1]*.7, col[2]*.7], 12);
      if (rw() < .7) BOX(px+(rw()-.5)*w*.4, h+1.4, pz+(rw()-.5)*d*.4, 2.4, 1.6, 2.4, [.3,.32,.35], 15);
      addCollider(px, pz, w+.2, d+.2, 0, h+.9, 'building');
    }
    for (let t = 0; t < 3; t++){
      const tx = cx + (rw()<.5?-1:1)*18, tz = cz - 14 + t*13 + rw()*3;
      tree(tx, tz, .62);
    }
  }
  for (let k = -5; k <= 5; k++) for (let j = -6; j < 4; j++) lamp(k*50+6.4, j*50+25);
  for (let k = -6; k <= 4; k++) for (let j = -5; j < 5; j++) lamp(j*50+25, k*50+6.4);
}

// ---------- roads between the areas ----------
function buildRoads(){
  road(-570, 208, -256, 208, 11); road(256, 208, 292, 208, 11);      // beach road
  road(-268, -360, -268, 355, 11); road(268, -360, 268, 355, 11);    // ring
  road(-262, -360, 262, -360, 11);
  road(-570, 355, 320, 355, 11);                                      // port road
  road(-385, -262, -274, -262, 8);                                    // village road
  road(0, -425, 0, -366, 9);                                          // mountain road
  road(274, -100, 560, -100, 9);
  for (const z of [-20, 70, 160, 250, 330]) road(274, z, 590, z, 8);
  for (const x of [380, 490, 590]) road(x, -14, x, 326, 8);
}

// ---------- 2 village: extra huts around the detailed centre ----------
function buildVillageEdge(){
  const HUTS = [[-548,-355],[-522,-372],[-490,-350],[-462,-368],[-430,-340],[-420,-305],[-450,-290],[-535,-185],[-505,-172],[-470,-190],[-440,-165],[-418,-205],[-452,-222]];
  HUTS.forEach(([x,z], i) => putModel(['kit-house-a','kit-house-b','kit-house-c'][i%3], x, z, z < -260 ? 0 : Math.PI, 1));
  for (const [n,x,z,a] of [['stall-red',-478,-312,0],['stall-green',-470,-312,0],['stall-red',-462,-312,0],['stall',-474,-298,0],['cart',-486,-302,.6],['cart',-452,-240,2.2],['fountain',-500,-300,0],['stall-green',-512,-318,1.57]])
    putModel(n, x, z, a, 1, 'prop');
  for (const x of [-540,-515,-490,-465,-440]) for (const z of [-322,-222]) putModel('lantern', x, z, 0, 1, 'prop', .5);
  for (const [x,z] of [[-398,-355],[-405,-240],[-520,-205],[-545,-335],[-395,-180]]) putModel(rw() < .5 ? 'rock-large' : 'rock-wide', x, z, rw()*6.28, 1, 'prop');
  for (let i = 0; i < 90; i++){
    const x = -555 + rw()*170, z = rw() < .5 ? -385 + rw()*70 : -200 + rw()*60;
    if (staticNear(x, z, 4)) continue;
    rw() < .55 ? palm(x, z) : tree(x, z, .8);
  }
}

// ---------- 3 beach ----------
function buildBeach(){
  for (let z = -640; z < 340; z += 13){
    if (z > -310 && z < -205) continue;
    if (Math.abs(z+80) < 30) continue;
    const c = getCoastX(z);
    palm(c + 30 + rw()*26, z + rw()*8);
    if (rw() < .35) palm(c + 48 + rw()*20, z + rw()*8);
  }
  const COL = [[.91,.35,.05],[.94,.24,.24],[.98,.8,.2],[.1,.5,.85],[.9,.9,.92]];
  for (let i = 0; i < 70; i++){
    const z = -40 + rw()*360, x = getCoastX(z) + 7 + rw()*19, col = pickW(COL);
    BOX(x, .9, z, .1, 2.2, .1, [.85,.85,.85]);
    cone(x, 1.8, z, 1.7, .8, col, 0.55, 8);
    BOX(x+1.1, .08, z+.4, .9, .1, 2, pickW(COL));
  }
  putModel('lake-house', -548, 60, -Math.PI/2, 1);
  // big wooden pier with a wider head
  flat(-706, -588, -84, -76, .45, [.55,.4,.25], 16); flat(-692, -668, -104, -84, .45, [.55,.4,.25], 16); flat(-692, -668, -76, -56, .45, [.55,.4,.25], 16);
  for (let x = -700; x < -596; x += 9) for (const s of [-3.6, 3.6]) {
    BOX(x, -.8, -80+s, .5, 2.6, .5, [.34,.23,.14], 16); BOX(x, 1, -80+s, .2, 1.1, .2, [.4,.28,.17], 16);
    if (x < -692 || x > -668) addCollider(x+4.5, -80+s*1.1, 9, .35, 0, 1.8, 'prop');
  }
  for (const [x,z] of [[-690,-102],[-670,-102],[-690,-58],[-670,-58]]) BOX(x, -.8, z, .6, 2.6, .6, [.34,.23,.14], 16);
  for (const [x,z] of [[-650,-200],[-672,60],[-640,130],[-665,-380],[-655,250]]) boat(x, z, 8, pickW(COL));
}
function boat(x, z, l, col){
  BOX(x, -.1, z, l, 1, l*.34, col); BOX(x-l*.1, .8, z, l*.36, .9, l*.26, [.92,.92,.9]);
  BOX(x+l*.28, 1.7, z, .14, 2.8, .14, [.4,.3,.2], 16);
}

// ---------- 4 mountains and 5 forest ----------
function buildWild(){
  for (let i = 0; i < 2300; i++){
    const x = -585 + rw()*1215, z = -680 + rw()*248, y = getTerrainHeight(x, z);
    if (y > 46 || (Math.abs(x) < 8 && z > -455)) continue;
    tree(x, z, .9 + rw()*.7);
  }
  for (let i = 0; i < 160; i++){
    const x = -580 + rw()*1200, z = -660 + rw()*230, y = getTerrainHeight(x, z), r = 1 + rw()*2.6;
    cone(x, y-.6, z, r*1.5, r*1.4, [.45,.43,.39], 17, 5);
    if (i % 2) PROPS.place(i % 4 === 1 ? 'rock-large' : 'rock-wide', x + r*1.8, getTerrainHeight(x + r*1.8, z) - .3, z, rw()*6.28, .6 + r*.35);
    addCollider(x, z, r*1.6, r*1.6, y, y+r, 'prop');
  }
  for (let x = 292; x < 632; x += 10.5) for (let z = -425; z < -112; z += 10.5){
    const px = x + rw()*7, pz = z + rw()*7;
    if (Math.hypot(px-330, pz+150) < 16 || Math.hypot(px-316, pz+166) < 11 || Math.abs(px - 330 - (pz+150)*-.6) < 4) continue;
    tree(px, pz, .9 + rw()*.8);
  }
  for (let i = 0; i < 230; i++){                                        // meadows west of downtown and around the ring
    const x = -548 + rw()*260, z = -415 + rw()*610;
    if ((x < -380 && z > -395 && z < -140) || Math.abs(z+262) < 12) continue;
    rw() < .3 ? palm(x, z) : tree(x, z, .8 + rw()*.5);
  }
  for (let i = 0; i < 110; i++){ const x = -370 + rw()*740, z = -425 + rw()*52; if (Math.abs(x) > 10) tree(x, z, .9+rw()*.6); }
  putModel('a-frame-cabin', 316, -166, .8, 1);   // camp
  cone(340, 0, -146, 2.2, 2.2, [.8,.45,.15], 0.55, 4);
}

// ---------- 6 homes ----------
function buildHomes(){
  const H = ['modern-house','ranch-house','mediterranean-villa','duplex-house','colonial-house','bungalow','glass-house'];
  let n = 0;
  for (const z of [-60, 24, 114, 204, 290]) for (let x = 296; x < 590; x += 25){
    if (Math.abs(x-380) < 13 || Math.abs(x-490) < 13 || x > 578) continue;
    if (Math.hypot(x-300, z-160) < 14) continue;
    for (const dz of [-15, 16]){
      const name = H[(n++*3) % H.length];
      putModel(name, x, z + dz, dz < 0 ? Math.PI : 0, name === 'ranch-house' ? .9 : 1);
      if (rw() < .4) tree(x + 12.5, z + dz, .6);
    }
  }
}

// ---------- 7 market and park ----------
function buildMarket(){
  for (let x = -228; x < 36; x += 14) for (const z of [238, 258, 290, 310, 334]){
    if (Math.abs(x+103) < 9) continue;
    putModel(pickW(['stall-red','stall-green','stall-red','stall-green']), x, z, rw() < .5 ? 0 : Math.PI, 1.25, 'prop');
    if (rw() < .25) putModel('cart', x + 5, z + 1, rw()*6.28, 1, 'prop');
  }
  flat(95, 215, 245, 325, .02, SAND, 7);
  for (let i = 0; i < 80; i++){
    const x = 55 + rw()*200, z = 218 + rw()*130;
    if (x > 90 && x < 220 && z > 240 && z < 330) continue;
    tree(x, z, .8 + rw()*.4);
  }
  BOX(155, .5, 285, 12, 1, 12, [.75,.75,.72], 12); BOX(155, 1.7, 285, 3, 3, 3, [.75,.75,.72], 12); addCollider(155, 285, 12, 12, 0, 3, 'prop');
}

// ---------- 8 port and factories ----------
function buildPort(){
  flat(-560, 320, MAP.south-1, MAP.south+22, .02, [.55,.55,.53], 12);
  for (let x = -550; x < 320; x += 14) BOX(x, -1, MAP.south+22, 1.4, 2.6, 1, [.25,.22,.2], 16);
  addCollider(-120, MAP.south+23, 884, 1, 0, 2, 'prop');
  const WALL = [[.66,.68,.72],[.72,.66,.58],[.56,.62,.66]];
  for (let x = -200; x < 290; x += 82) for (const z of [405, 470, 545]){
    const w = 46 + rw()*12, d = 30 + rw()*8, col = pickW(WALL);
    if (Math.abs(x+150) < 30 && z === 405) continue;
    BOX(x+20, 4, z, w, 8, d, col, 15);
    const hw = w/2+.8, hd = d/2+.8, cx = x+20;
    quad([cx-hw,8,z+hd], [cx+hw,8,z+hd], [cx+hw,11,z], [cx-hw,11,z], [.5,.42,.36], 15);
    quad([cx+hw,8,z-hd], [cx-hw,8,z-hd], [cx-hw,11,z], [cx+hw,11,z], [.5,.42,.36], 15);
    BOX(cx, 2.6, z+d/2+.1, 8, 5.2, .2, [.3,.34,.4], 15);
    addCollider(cx, z, w, d, 0, 11, 'building');
    if (z === 470 && rw() < .6) { BOX(cx+w*.3, 13, z-6, 3, 10, 3, [.62,.3,.24], 14); }
  }
  const CC = [[.85,.28,.06],[.1,.44,.76],[.17,.54,.24],[.78,.66,.12],[.6,.12,.14]];
  for (let x = -540; x < -290; x += 15) for (const z of [430, 448, 478, 496, 540, 558]){
    const n = 1 + Math.floor(rw()*3);
    for (let k = 0; k < n; k++) BOX(x, 1.3 + k*2.6, z, 12, 2.5, 4.4, pickW(CC), 15);
    addCollider(x, z, 12, 4.4, 0, n*2.6, 'building');
  }
  for (const x of [-500, -360, -120, 80]){                              // cranes at the quay
    for (const a of [-7,7]) for (const b of [-6,6]) { BOX(x+a, 11, 605+b, 1.1, 22, 1.1, [.85,.35,.1], 15); addCollider(x+a, 605+b, 1.2, 1.2, 0, 22, 'prop'); }
    BOX(x, 22.5, 605, 17, 1.6, 14, [.85,.35,.1], 15); BOX(x, 24, 622, 2, 1.6, 44, [.85,.35,.1], 15); BOX(x, 19, 634, .15, 9, .15, [.2,.2,.2]);
  }
  for (const [x,col] of [[-430,[.1,.2,.35]],[-40,[.45,.1,.08]],[210,[.1,.12,.14]]]){
    BOX(x, 1, 662, 70, 4.5, 16, col, 15); BOX(x-24, 6, 662, 12, 6, 12, [.9,.9,.88], 14);
    for (let i = 0; i < 5; i++) BOX(x-8+i*9, 4.6, 662, 8, 2.6, 11, pickW(CC), 15);
  }
}

function buildAirport(){
  flat(330, 645, 362, 540, .03, [.6,.6,.58], 12);
  road(268, 355, 480, 355, 10);
  flat(335, 645, 556, 596, .05, [.14,.15,.17], 19);                       // runway
  for (let x = 345; x < 635; x += 20) flat(x, x+10, 575.4, 576.6, .09, [.92,.92,.9], 0.55);
  for (const x of [338, 642]) for (let z = 560; z < 594; z += 6) flat(x-3, x+3, z, z+2, .09, [.92,.92,.9], 0.55);
  for (let x = 340; x <= 640; x += 30) for (const z of [553, 599]) BOX(x, .3, z, .4, .6, .4, [1,.8,.3], 2.0);
  putModel('airport-terminal', 470, 430, 0, 1.3, 'building', .8);
  for (const [n,x] of [['minivan',420],['limousine',520],['police-car-cozy',540]]) putModel(n, x, 500, 1.57, 1, 'prop');
}
function staticNear(x, z, r){
  return staticColliders.some(b => x > b.minX-r && x < b.maxX+r && z > b.minZ-r && z < b.maxZ+r);
}

// ---------- assemble ----------
const villageVerts = DISTRICT.build(addCollider);
const villageBuffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, villageBuffer);
gl.bufferData(gl.ARRAY_BUFFER, villageVerts, gl.STATIC_DRAW);

buildLand(); buildDowntown(); buildRoads(); buildVillageEdge(); buildBeach(); buildWild(); buildHomes(); buildMarket(); buildPort(); buildAirport();
PROPS.place('pedestrian-bridge', -268, 0, 208, 0, 1);
{ const raw = Uint8Array.from(atob(PROPDATA['pedestrian-bridge'].lod0.v), c => c.charCodeAt(0)), f = new DataView(raw.buffer), feet = new Set();
  for (let o = 0; o < raw.length; o += 24) if (f.getFloat32(o+4, true) < 1.2) feet.add(Math.floor(f.getFloat32(o, true)) + ',' + Math.floor(f.getFloat32(o+8, true)));
  for (const k of feet){ const [x, z] = k.split(',').map(Number); addCollider(-267.5 + x, 208.5 + z, 1, 1, 0, 1.6, 'prop'); } }

const makeBuffer = list => {
  const data = new Float32Array(list), buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  return { buf, count: data.length/10 };
};
const chunks = [...chunkData].map(([k, list]) => {
  const [i, j] = k.split(',').map(Number);
  return Object.assign(makeBuffer(list), { x: (i+.5)*CHUNK, z: (j+.5)*CHUNK });
});
chunkData.clear();
const seaList = []; buildSea(seaList);
const sea = makeBuffer(seaList);
// the middle of the sea sheet is left out above, so the piers and boats never z-fight with it
const worldStats = { chunks: chunks.length, verts: chunks.reduce((s,c) => s+c.count, 0), drawn: 0 };
function drawChunks(cx, cz, radius){
  let drawn = 0;
  for (const c of chunks){
    if (Math.hypot(c.x-cx, c.z-cz) > radius) continue;
    bindMeshBuffer(c.buf); gl.drawArrays(gl.TRIANGLES, 0, c.count); drawn += c.count;
  }
  return drawn;
}

// ============================================================
// SKY QUAD
// ============================================================
const skyQuad = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, skyQuad);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
  -1,-1, 1,-1, -1,1,
  -1, 1, 1,-1, 1, 1
]), gl.STATIC_DRAW);

// ============================================================
// COLLISION RESOLUTION (Circle vs AABB + Cars + Step-up)
// ============================================================
function resolveCircleAABB(px, pz, r, box){
  const cx = Math.max(box.minX, Math.min(px, box.maxX));
  const cz = Math.max(box.minZ, Math.min(pz, box.maxZ));
  let dx = px - cx;
  let dz = pz - cz;
  const d2 = dx*dx + dz*dz;
  if (d2 >= r*r) return null;

  let dist = Math.sqrt(d2);
  if (dist < 1e-6){
    // Center is inside box: push out along smallest penetration axis
    const dLeft = px - box.minX;
    const dRight = box.maxX - px;
    const dTop = pz - box.minZ;
    const dBot = box.maxZ - pz;
    const m = Math.min(dLeft, dRight, dTop, dBot);
    if (m === dLeft) return [box.minX - r, pz];
    if (m === dRight) return [box.maxX + r, pz];
    if (m === dTop) return [px, box.minZ - r];
    return [px, box.maxZ + r];
  }
  const push = (r - dist) / dist;
  return [px + dx * push, pz + dz * push];
}

function collideWorld(px, pz, py, radius){
  let rx = px, rz = pz;
  const currentGround = getGroundY(rx, rz);

  // 3 iterations for corners/wedges
  for (let iter=0; iter<3; iter++){
    let moved = false;
    const near = nearColliders(rx, rz);
    for (let i=0; i<near.length; i++){
      const b = near[i];
      // Fast broadphase
      if (rx < b.minX - radius - 2 || rx > b.maxX + radius + 2 ||
          rz < b.minZ - radius - 2 || rz > b.maxZ + radius + 2) continue;

      // Vertical check: can step over low curb (<= 0.35m)
      if (b.maxY < py + 0.35) continue;
      if (b.minY > py + 2.0) continue;

      // If collider is very tall mountain/terrain? staticColliders are only buildings/lamps/trees
      const res = resolveCircleAABB(rx, rz, radius, b);
      if (res){
        rx = res[0];
        rz = res[1];
        moved = true;
      }
    }
    // Moving cars collision
    for (let i=0; i<cars.length; i++){
      const c = cars[i];
      const box = getCarAABB(c);
      if (rx < box.minX - radius - 1 || rx > box.maxX + radius + 1 ||
          rz < box.minZ - radius - 1 || rz > box.maxZ + radius + 1) continue;
      const res = resolveCircleAABB(rx, rz, radius, box);
      if (res){
        rx = res[0];
        rz = res[1];
        c.waitTimer = 1.8; // car brakes!
        moved = true;
      }
    }
    if (!moved) break;
  }

  // Prevent walking into deep ocean or steep mountains
  const groundNew = getGroundY(rx, rz);
  if (groundNew < -0.55) {
    // Too deep in water -> stay where you were
    return [character.pos[0], character.pos[2]];
  }
  if (groundNew - Math.max(py, currentGround) > 1.1) {
    // Too steep wall -> block
    return [character.pos[0], character.pos[2]];
  }

  return [rx, rz];
}
