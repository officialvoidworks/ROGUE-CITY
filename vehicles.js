'use strict';

// ============================================================
// CARS
// ============================================================
function buildCarMesh(color){
  const out = [];
  const c = color;
  pushBoxVerts(out, 0, 0.55, 0, 1.85, 0.55, 4.1, c, 4.0, 0);
  pushBoxVerts(out, 0, 1.05, -0.15, 1.55, 0.52, 2.0, [0.12,0.16,0.20], 4.0, 0);
  pushBoxVerts(out, 0, 1.33, -0.15, 1.45, 0.08, 1.8, c, 4.0, 0);
  const wheels = [
    [-0.95,0.32, 1.25],[0.95,0.32, 1.25],
    [-0.95,0.32,-1.25],[0.95,0.32,-1.25],
  ];
  for (const w of wheels){
    pushBoxVerts(out, w[0], w[1], w[2], 0.26, 0.62, 0.62, [0.06,0.06,0.07], 0.0, 0);
  }
  // Headlights
  pushBoxVerts(out, -0.62, 0.58, 2.06, 0.34, 0.18, 0.08, [1,0.95,0.8], 2.0, 0);
  pushBoxVerts(out,  0.62, 0.58, 2.06, 0.34, 0.18, 0.08, [1,0.95,0.8], 2.0, 0);
  // Taillights
  pushBoxVerts(out, -0.62, 0.58, -2.06, 0.34, 0.16, 0.08, [1,0.15,0.1], 3.0, 0);
  pushBoxVerts(out,  0.62, 0.58, -2.06, 0.34, 0.16, 0.08, [1,0.15,0.1], 3.0, 0);
  return new Float32Array(out);
}

const carColors = [
  [0.68,0.12,0.12],[0.14,0.32,0.62],[0.78,0.78,0.82],
  [0.16,0.16,0.18],[0.15,0.48,0.28],[0.75,0.52,0.12]
];
const carMeshes = ['convertible','minivan','classic-car','police-car-cozy','limousine','rally-car','muscle-car','convertible','minivan','classic-car','muscle-car','rally-car'];
const cars = [];
(function(){
  const lanes = [];                                   // [along x?, lane, from, to]
  for (let k = -5; k <= 5; k++) lanes.push([false, k*50, -300, 200]);
  for (let k = -6; k <= 4; k++) lanes.push([true, k*50, -250, 250]);
  lanes.push([false,-268,-355,350], [false,268,-355,350], [true,355,-560,315], [true,208,-560,-262], [true,-360,-260,260]);
  for (const z of [-20,70,160,250]) lanes.push([true, z, 278, 585]);
  for (let i = 0; i < 60; i++){
    const [alongX, mid, from, to] = lanes[(i*7) % lanes.length], off = i % 2 ? 2.4 : -2.4;
    cars.push({ mesh: i % carMeshes.length, alongX, lane: mid + off, pos: from + Math.random()*(to-from), from, to,
      speedBase: (off > 0 ? 1 : -1)*(6 + Math.random()*4),
      yaw: alongX ? (off > 0 ? Math.PI/2 : -Math.PI/2) : (off > 0 ? 0 : Math.PI), waitTimer: 0 });
  }
})();

function updateCars(dt){
  for (const c of cars){
    if (c.waitTimer > 0){ c.waitTimer -= dt; continue; }
    c.pos += c.speedBase*dt;
    if (c.pos > c.to) c.pos = c.from;
    if (c.pos < c.from) c.pos = c.to;
  }
}

function getCarPos(c){
  if (c.alongX) return [c.pos, 0, c.lane];
  return [c.lane, 0, c.pos];
}

function carInstances(x, z, radius){
  const out = [];
  for (const c of cars){
    const p = getCarPos(c), d = Math.hypot(p[0]-x, p[2]-z);
    if (d < radius) out.push({ name: carMeshes[c.mesh], x: p[0], y: .07, z: p[2], yaw: c.yaw, far: d > 45 });
  }
  return out;
}
function getCarAABB(c){
  const p = getCarPos(c);
  if (c.alongX) {
    return { minX: p[0] - 2.1, maxX: p[0] + 2.1, minZ: p[2] - 1.0, maxZ: p[2] + 1.0 };
  } else {
    return { minX: p[0] - 1.0, maxX: p[0] + 1.0, minZ: p[2] - 2.1, maxZ: p[2] + 2.1 };
  }
}
