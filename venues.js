'use strict';
// Stylised 3D grounds. Angles are measured from the middle of the pitch:
// 0 is behind the bowler, PI is behind the striker, -PI/2 is the far side from the side camera.
const VENUES = {
  maidan:  { name: 'Dusty maidan', sky: '#f4a261', grass: '#6f7a3a', around: '#b88a4d', pitch: '#c9a472', tall: 90, roof: null, seats: ['#7a4b3a', '#dcd5c7'] },
  club:    { name: 'Club oval', sky: '#8ecae6', grass: '#2d6a3e', around: '#7a9e6a', pitch: '#d6c28f', tall: 70, roof: null, seats: ['#f4f1ea', '#e4e0d6'] },
  rooftop: { name: 'Rooftop nets', sky: '#6d4c7d', grass: '#1d7874', around: '#222629', pitch: '#2b2d42', tall: 260, roof: null, seats: ['#222629', '#393e46'], nets: true },
  night:   { name: 'Floodlit stadium', sky: '#16233d', grass: '#1f5e32', around: '#10141c', pitch: '#cfc2a5', tall: 300, roof: '#778da9', seats: ['#1b263b', '#415a77'], lights: true },
  lords:   { name: "Lord's", sky: '#a9d6f5', grass: '#3b7d34', around: '#8d8f8a', pitch: '#cdb887', tall: 250, roof: '#eef0f2', seats: ['#d9dde0', '#c3c9ce'], lights: true, lords: true },
  chepauk: { name: 'Chepauk', sky: '#bfe0f2', grass: '#4f9a2f', around: '#9a9a8e', pitch: '#c8a96e', tall: 290, roof: '#ffffff', seats: ['#e9a52b', '#2f6690'], lights: true, chepauk: true }
};
let venue = VENUES.maidan, aerial = false, spin3 = 0;

// Boundary distance in metres. Lord's is a longer, squarer ground; others differ a little by side.
function ropeAt(a) {
  const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  if (venue.lords) return Math.min(72, 1 / Math.pow(Math.pow(c / 72, 4) + Math.pow(s / 59, 4), 0.25));
  if (venue.chepauk) return 65;
  return 65 + 5 * Math.cos(a) - 4 * Math.sin(a);
}
const around = (a, grow = 1, y = 0) => {
  const r = ropeAt(a) * M * grow;
  return [CENTRE.x * M + Math.cos(a) * r, y, Math.sin(a) * r];
};
const ringPoints = (grow, y = 0, n = 48) => Array.from({ length: n }, (_, i) => around(i / n * Math.PI * 2, grow, y));
const depth = p => toCam(p)[2];
const near3 = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

function box(x0, x1, y0, y1, z0, z1, side, top) {
  const faces = [
    [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
    [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]],
    [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]
  ];
  faces.map((f, i) => ({ f, d: f.reduce((s, p) => s + depth(p), 0), c: i === 4 ? top : side }))
    .sort((a, b) => b.d - a.d).forEach(o => poly(o.f, o.c));
}

// One slice of seating: wall, sloping tiers with a crowd, and a roof
function stand(a0, a1, i) {
  const h = venue.tall, lo0 = around(a0, 1.08, 20), lo1 = around(a1, 1.08, 20), hi0 = around(a0, 1.3, h), hi1 = around(a1, 1.3, h);
  const mix = (p, q, t) => p.map((v, k) => v + (q[k] - v) * t);
  poly([around(a0, 1.08), around(a1, 1.08), lo1, lo0], '#263042');
  if (venue.nets) {
    for (let k = 0; k <= 4; k++) limb(mix(lo0, hi0, 0).map((v, j) => j === 1 ? k * h / 4 : v), mix(lo1, hi1, 0).map((v, j) => j === 1 ? k * h / 4 : v), 2, '#7d8597');
    limb(around(a0, 1.08), around(a0, 1.08, h), 5, '#454b57');
    if (i % 2) { const b = around(a0, 1.5); box(b[0] - 50, b[0] + 50, 0, 200 + (i * 97) % 260, b[2] - 50, b[2] + 50, '#1a1b41', '#2b2d5c'); }
    return;
  }
  const yellow = venue.chepauk && near3((a0 + a1) / 2, -0.9) < 1;
  const seat = venue.chepauk ? venue.seats[yellow ? 0 : 1] : venue.seats[i % 2];
  poly([lo0, lo1, hi1, hi0], seat);
  poly([mix(lo0, hi0, 0.48), mix(lo1, hi1, 0.48), mix(lo1, hi1, 0.56), mix(lo0, hi0, 0.56)], venue.lords ? '#2a9d9f' : '#555b66');
  const crowd = ['#e63946', '#f1faee', '#457b9d', '#ffb703', '#2b2d42'];
  for (let k = 0; k < 8; k++) {
    const p = project(mix(mix(lo0, lo1, ((k * 37 + i * 11) % 100) / 100), mix(hi0, hi1, ((k * 37 + i * 11) % 100) / 100), ((k * 53 + i * 29) % 100) / 100));
    if (p) { g.fillStyle = crowd[(k + i) % 5]; g.fillRect(p.x, p.y, Math.max(2, 7 * p.s), Math.max(2, 7 * p.s)); }
  }
  if (!venue.roof) return;
  const top0 = around(a0, 1.36, h + 55), top1 = around(a1, 1.36, h + 55), lip0 = around(a0, 1.2, h + 40), lip1 = around(a1, 1.2, h + 40);
  limb(around(a0, 1.31), around(a0, 1.31, h + 50), 6, '#8d99ae');
  if (venue.chepauk) {                       // peaked tensile fabric
    const peak = around((a0 + a1) / 2, 1.28, h + 135);
    poly([lip0, peak, top0], '#d7dde3'); poly([top0, peak, top1], '#c4ccd4'); poly([lip0, lip1, peak], '#ffffff'); poly([lip1, top1, peak], '#e8edf1');
  } else poly([lip0, lip1, top1, top0], venue.roof);
}

// The red-brick pavilion with its two turrets, behind the striker
function pavilion() {
  const x = CENTRE.x * M - ropeAt(Math.PI) * M * 1.16;
  box(x - 110, x, 0, 270, -330, 330, '#a4472f', '#6c7078');
  for (let level = 0; level < 3; level++) {
    for (let z = -285; z <= 285; z += 57) poly([[x + 1, 55 + level * 75, z - 14], [x + 1, 55 + level * 75, z + 14], [x + 1, 100 + level * 75, z + 14], [x + 1, 100 + level * 75, z - 14]], '#2b2f38');
    poly([[x + 2, 42 + level * 75, -330], [x + 2, 42 + level * 75, 330], [x + 2, 52 + level * 75, 330], [x + 2, 52 + level * 75, -330]], '#f1ede4');
  }
  poly([[x + 25, 270, -300], [x + 25, 270, 300], [x - 40, 330, 300], [x - 40, 330, -300]], '#7d838c');
  for (const z of [-300, 300]) {
    box(x - 100, x + 20, 0, 350, z - 62, z + 62, '#b5523a', '#6c7078');
    box(x - 75, x - 5, 350, 392, z - 38, z + 38, '#f1ede4', '#d8d4ca');
    limb([x - 40, 392, z], [x - 40, 470, z], 5, '#d8d4ca');
  }
}

// The white pod on stilts behind the bowler
function mediaCentre() {
  const x = CENTRE.x * M + ropeAt(0) * M * 1.2;
  for (const z of [-120, 120]) limb([x, 0, z], [x, 220, z], 34, '#e8ebee');
  const pod = (grow, y, colour, push) => poly(Array.from({ length: 32 }, (_, i) => {
    const t = i / 32 * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    return [x - push, y + Math.sign(s) * Math.pow(Math.abs(s), 0.6) * 85 * grow, Math.sign(c) * Math.pow(Math.abs(c), 0.6) * 300 * grow];
  }), colour);
  for (let k = -8; k <= 0; k++) pod(1 - k * k / 400, 300, k % 2 ? '#e3e7ea' : '#f5f7f8', k * 14);   // k < 0 is farther out
  pod(0.78, 300, '#2f6f73', 4);
  for (let z = -180; z <= 180; z += 45) limb([x - 6, 250, z], [x - 6, 350, z], 3, '#a8d5d8');
}

function floodlight(a) {
  const base = around(a, 1.45), top = [base[0], 720, base[2]];
  limb(base, top, 12, '#c9ced6');
  const p = project(top);
  if (p) add(p.z, () => { const w = 130 * p.s, h = 75 * p.s; g.fillStyle = '#5c677d'; g.fillRect(p.x - w / 2, p.y - h, w, h); for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) dot(p.x - w / 2 + (c + 0.5) * w / 6, p.y - h + (r + 0.5) * h / 3, Math.max(1, w / 18), '#fffbe0'); });
}

function railway() {                          // Chepauk's station roof and track
  for (let k = -9; k < 9; k++) {
    const z = 2900, x = k * 190;
    box(x, x + 188, 60, 90, z - 40, z + 40, '#8a817c', '#6d6875');
    if (k > -6 && k < 5) {
      const arch = j => [90 + Math.sin(j / 6 * Math.PI) * 110, z - 95 + j * 190 / 6];
      for (let j = 0; j < 6; j++) { const [y0, z0] = arch(j), [y1, z1] = arch(j + 1); poly([[x, y0, z0], [x + 188, y0, z0], [x + 188, y1, z1], [x, y1, z1]], j % 2 ? '#c3c8cd' : '#aeb4ba'); }
    }
  }
}

function drawGround() {
  const v = venue, horizon = H / 2 + (cam.f[1] / Math.hypot(cam.f[0], cam.f[2])) * FOCAL;
  const fade = g.createLinearGradient(0, 0, 0, Math.max(horizon, 1));
  fade.addColorStop(0, '#1d3f6e'); fade.addColorStop(1, v.sky);
  g.fillStyle = aerial ? v.around : fade; g.fillRect(0, 0, W, H);
  g.fillStyle = v.around; g.fillRect(0, Math.max(0, horizon), W, H);
  [1.07, 1, 0.84, 0.68, 0.52, 0.36, 0.2].forEach((k, i) => {
    poly(ringPoints(k), v.grass);
    if (i % 2) poly(ringPoints(k), 'rgba(255,255,255,.08)');
  });
  const rope = ringPoints(1, 3), middle = depth([CENTRE.x * M, 0, 0]);
  rope.forEach((p, i) => { const q = rope[(i + 1) % rope.length]; poly([p, q, [q[0], 14, q[2]], [p[0], 14, p[2]]], i % 4 < 2 ? '#fff' : '#e9ecef'); });
  // 30-yard circle
  const circle = Array.from({ length: 64 }, (_, i) => [CENTRE.x * M + Math.cos(i / 64 * Math.PI * 2) * 27.4 * M, 2, Math.sin(i / 64 * Math.PI * 2) * 27.4 * M]);
  circle.forEach((p, i) => { if (i % 2) poly([p, circle[(i + 1) % 64], [circle[(i + 1) % 64][0] + 7, 2, circle[(i + 1) % 64][2] + 7], [p[0] + 7, 2, p[2] + 7]], 'rgba(255,255,255,.7)'); });

  // Scenery, farthest first. Stands between the camera and the pitch are cut away unless viewing the ground.
  const items = [], count = 40, step = Math.PI * 2 / count;
  for (let i = 0; i < count; i++) {
    const a = i * step, mid = a + step / 2, at = around(mid, 1.2, 80);
    if (v.lords && (near3(mid, Math.PI) < 0.22 || near3(mid, 0) < 0.2)) continue;
    if (aerial || depth(at) > middle + 200) items.push({ d: depth(at), paint: () => stand(a, a + step * (v.chepauk && i % 5 === 4 ? 0.8 : 1), i) });
  }
  const feature = (a, grow, paint) => { const at = around(a, grow, 150); if (aerial || depth(at) > middle + 200) items.push({ d: depth(at), paint }); };
  if (v.lords) { feature(Math.PI, 1.16, pavilion); feature(0, 1.2, mediaCentre); }
  else feature(0, 1.04, () => { const x = CENTRE.x * M + ropeAt(0) * M * 1.04; poly([[x, 0, -170], [x, 0, 170], [x, 190, 170], [x, 190, -170]], v.name === 'Rooftop nets' ? '#16191d' : '#f1f3f5'); });
  if (v.chepauk && aerial) items.push({ d: depth([0, 0, 2900]), paint: railway });
  items.sort((a, b) => b.d - a.d).forEach(o => o.paint());
  if (v.lights) for (const a of [0.75, 2.4, -0.75, -2.4]) if (aerial || depth(around(a, 1.45, 150)) > middle + 200) floodlight(a);

  // pitch, worn patches and creases
  poly([[-50, 0, -50], [635, 0, -50], [635, 0, 50], [-50, 0, 50]], v.pitch);
  for (const [x, w] of [[150, 90], [330, 70], [470, 50]]) poly([[x, 1, -26], [x + w, 1, -18], [x + w, 1, 22], [x, 1, 28]], 'rgba(90,60,30,.18)');
  for (const x of [70, 515]) poly([[x - 3, 1, -50], [x + 3, 1, -50], [x + 3, 1, 50], [x - 3, 1, 50]], '#fff');
}

// A slow circle above the ground, to look at the whole model
function aerialCamera() {
  spin3 += 0.003;
  look([CENTRE.x * M + Math.cos(spin3) * 6800, 4600, Math.sin(spin3) * 6800], [CENTRE.x * M, -200, 0]);
}
