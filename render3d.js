'use strict';
// 3D view: cameras and what goes in the scene. gl.js does the drawing with WebGL.
// World units match the swing plane: x along the pitch, y up, z towards the camera.
const FOCAL = 850, NEAR = 20;
const M = 585 / PITCH;                       // world units per field metre
let cam = null;

const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const d = Math.hypot(...a) || 1; return a.map(v => v / d); };

function look(eye, target) {
  const f = unit(sub3(target, eye)), r = unit(cross(f, [0, 1, 0])), u = cross(r, f);
  cam = { eye, f, r, u, target };
}
const toCam = p => { const d = sub3(p, cam.eye); return [dot3(d, cam.r), dot3(d, cam.u), dot3(d, cam.f)]; };
const screen = c => ({ x: W / 2 + c[0] / c[2] * FOCAL, y: H / 2 - c[1] / c[2] * FOCAL, s: FOCAL / c[2], z: c[2] });
const project = p => { const c = toCam(p); return c[2] > NEAR ? screen(c) : null; };

// People, bat, stumps and ball are drawn at SIZE, so the pitch and ground look properly big.
// The batting physics keeps its own coordinates; these two convert to and from the world.
const SIZE = 0.55, ANCHOR = 89;               // everything shrinks towards the striker's stumps
const sizedX = x => ANCHOR + (x - ANCHOR) * SIZE;
const sized = p => [sizedX(p[0]), p[1] * SIZE, p[2] * SIZE];
// A bowled ball: true to the bat up close, then stretched out to the bowler's hand
function deliveryAt(b) {
  const x = b.x < 240 ? sizedX(b.x) : sizedX(240) + (b.x - 240) * (560 - sizedX(240)) / 400;
  return [x, (GROUND - b.y) * SIZE, (b.z || 0) * SIZE];
}
// A point in the old side view (px, py), before shrinking
const P = (px, py, z = 0) => [px, GROUND - py, z];

// Where the pointer ray meets the swing plane (z = 0), in side-view pixels
function planePoint(sx, sy) {
  const a = (sx - W / 2) / FOCAL, b = (H / 2 - sy) / FOCAL;
  const dir = [0, 1, 2].map(i => cam.f[i] + cam.r[i] * a + cam.u[i] * b);
  const t = -cam.eye[2] / dir[2];
  return t > 0 ? { x: ANCHOR + (cam.eye[0] + dir[0] * t - ANCHOR) / SIZE, y: GROUND - (cam.eye[1] + dir[1] * t) / SIZE } : null;
}

// ---------- sharp overlay canvas ----------
// The 3D picture is made by WebGL, then names and scores are written over it on this canvas.
const SHARP = 2;
cv.width = W * SHARP; cv.height = H * SHARP;
g.setTransform(SHARP, 0, 0, SHARP, 0, 0);

// ---------- people and props ----------
let labels = [];
function label3(text_, at, size = 15) { labels.push([text_, at, size]); }

function wickets3(x) { GL.scaled(SIZE, x, () => {
  // a broken wicket: stumps topple away and the bails fly
  const t = FX.broke && Math.abs(FX.broke.x - x) < 20 ? Math.min(FX.now - FX.broke.t, 1.5) : null;
  const away = x < 300 ? -1 : 1;
  [-11, 0, 11].forEach((z, i) => {
    const tip = t === null ? 0 : ease(t * 3.2) * [0.55, 1.35, 0.3][i];
    GL.limb([x, 0, z], [x + Math.sin(tip) * 70 * away, Math.cos(tip) * 70, z + tip * (i - 1) * 14], 4.5, '#e3b778');
  });
  [-5.5, 5.5].forEach((z, i) => {
    const y = t === null ? 72 : Math.max(2, 72 + 190 * t - 420 * t * t), dx = t === null ? 0 : away * (50 + i * 40) * Math.min(t, 0.8);
    const spin = t === null ? 0 : Math.min(t, 0.8) * (9 + i * 5);
    GL.limb([x + dx - Math.sin(spin) * 5, y - Math.sin(spin) * 3, z - Math.cos(spin) * 5], [x + dx + Math.sin(spin) * 5, y + Math.sin(spin) * 3, z + Math.cos(spin) * 5], 3, '#f4d35e');
  });
}); }

// The ragdoll batter and bat. He stands side-on: feet along the pitch, chest to the camera side.
function batter3(outfit) {
  const b = body, dz = mode === 'duo' ? swingZ : 0, at = (p, z = 0) => P(p.x, p.y, z + dz), skin = SKINS[0];
  const F = [0, 0, 1], along = [1, 0, 0];
  const hip = at(b.hip), neck = at(b.neck);
  for (const [knee, foot, side] of [[b.kneeL, b.footL, -1], [b.kneeR, b.footR, 1]]) {
    const top = [hip[0] + 6 * side, hip[1], hip[2]], k = at(knee, 3), f = at(foot, 3);
    f[1] = Math.max(f[1], 5);
    tube(top, k, 8.5, 6.5, outfit.trousers);
    tube(k, f, 6.5, 5, outfit.trousers);
    pad(k, f, F, along, 1, outfit.pads, true);
    shoe(f, F, 1, true);
  }
  torso(hip, neck, along, F, 1.05, outfit, true);
  const bat_ = batLine(), hands = P(bat_.hx, bat_.hy, 6 + dz);
  for (const side of [-1, 1]) {
    const shoulder = [neck[0] + 15 * side, neck[1] - 5, neck[2]];
    const elbow = [(shoulder[0] + hands[0]) / 2, (shoulder[1] + hands[1]) / 2 - 10, 17 + dz];
    tube(shoulder, elbow, 6.5, 4.8, outfit.shirt);
    tube(elbow, hands, 4.5, 3.4, skin);
    GL.limb([elbow[0] * 0.3 + hands[0] * 0.7, elbow[1] * 0.3 + hands[1] * 0.7, elbow[2] * 0.3 + hands[2] * 0.7], hands, 7.6, outfit.band);
    glove([hands[0], hands[1] + 3 * side, 6 + 3 * side + dz], 1, true);
  }
  GL.limb(hands, P(bat_.ax, bat_.ay, 2 + dz), 5, '#222222');
  GL.blade(P(bat_.ax, bat_.ay, dz), P(bat_.bx, bat_.by, dz), BAT.width * 2, 9, '#e9c46a');
  const head = at(b.head);
  head[1] += 2;
  tube(neck, head, 4.5, 4.5, skin, 8);
  head3(head, [0.82, 0, 0.57], [-0.57, 0, 0.82], skin, 1.1, true);       // eyes on the bowler
}

// A player at (x, z), with a name tag if given
function person(x, z, outfit, name, swing = 0, scale = 1, options = {}) {
  character(x, z, outfit, { swing, ...options, scale: scale * SIZE });
  if (name) label3(name, [x, 163 * scale * SIZE, z]);
}

function ball3(at, radius = R) {
  GL.sphere(at, radius, '#c1121f');
  GL.sphere(at, radius * 1.04, '#f8f9fa', [1, 0.12, 1]);   // seam
}

// ---------- the ground ----------
const mix3 = (p, q, t) => p.map((v, k) => v + (q[k] - v) * t);
const CROWD = ['#e63946', '#f1faee', '#457b9d', '#ffb703', '#2b2d42', '#80b918'];

// One slice of seating: wall, stepped rows with people in them, and a roof
function stand(a0, a1, i) {
  const v = venue, h = v.tall, mid = (a0 + a1) / 2;
  GL.face([around(a0, 1.08), around(a1, 1.08), around(a1, 1.08, 24), around(a0, 1.08, 24)], '#263042');
  const BOARDS = ['#1750c4', '#d81e28', '#12652f', '#5b1fae', '#0d8fa8', '#e8a200'];
  for (let k = 0; k < 3; k++) {                       // plain boards inside the fence
    const b0 = a0 + (a1 - a0) * (k + 0.04) / 3, b1 = a0 + (a1 - a0) * (k + 0.96) / 3;
    GL.face([around(b0, 1.045, 3), around(b1, 1.045, 3), around(b1, 1.045, 30), around(b0, 1.045, 30)], BOARDS[(i * 3 + k) % BOARDS.length]);
    GL.face([around(b0, 1.044, 14), around(b1, 1.044, 14), around(b1, 1.044, 20), around(b0, 1.044, 20)], '#f4f5f7');
  }
  if (v.nets) {
    for (let k = 1; k <= 4; k++) GL.limb(around(a0, 1.08, k * h / 4), around(a1, 1.08, k * h / 4), 3, '#adb5bd', false);
    for (let k = 0; k < 4; k++) { const a = a0 + (a1 - a0) * k / 4; GL.limb(around(a, 1.08), around(a, 1.08, h), k ? 2 : 7, k ? '#adb5bd' : '#454b57', false); }
    if (i % 2) {
      const b = around(a0, 1.5), top = 200 + (i * 97) % 260;
      GL.box(b[0] - 55, b[0] + 55, 0, top, b[2] - 55, b[2] + 55, '#2b2d5c', '#454b7a');
      for (let y = 40; y < top - 20; y += 45) for (const d of [-30, 0, 30]) if ((i + y + d) % 4) GL.box(b[0] + d - 8, b[0] + d + 8, y, y + 18, b[2] - 57, b[2] + 57, '#ffd166');
    }
    return;
  }
  const yellow = v.chepauk && near3(mid, -0.9) < 1;
  const seat = v.chepauk ? v.seats[yellow ? 0 : 1] : v.seats[i % 2];
  const ROWS = 6;
  for (let k = 0; k < ROWS; k++) {
    const g0 = 1.08 + 0.22 * k / ROWS, g1 = 1.08 + 0.22 * (k + 1) / ROWS, y0 = 20 + (h - 20) * k / ROWS, y1 = 20 + (h - 20) * (k + 1) / ROWS;
    const aisle = v.lords && k === 3;
    GL.face([around(a0, g0, y0), around(a1, g0, y0), around(a1, g0, y1), around(a0, g0, y1)], aisle ? '#2a9d9f' : '#555b66');
    GL.face([around(a0, g0, y1), around(a1, g0, y1), around(a1, g1, y1), around(a0, g1, y1)], seat);
    for (let n = 0; n < 7; n++) {
      if ((n * 5 + k * 3 + i) % 6 === 0) continue;                      // a few empty seats
      const p = mix3(around(a0, (g0 + g1) / 2, y1), around(a1, (g0 + g1) / 2, y1), (n + 0.5) / 7);
      const colour = CROWD[(n * 3 + k * 5 + i * 7) % CROWD.length];
      GL.box(p[0] - 7, p[0] + 7, p[1], p[1] + 17, p[2] - 7, p[2] + 7, colour);
      GL.box(p[0] - 5, p[0] + 5, p[1] + 18, p[1] + 28, p[2] - 5, p[2] + 5, '#c68642');
    }
  }
  GL.face([around(a0, 1.3, 0), around(a1, 1.3, 0), around(a1, 1.3, h), around(a0, 1.3, h)], '#3d4658');
  if (!v.roof) return;
  GL.limb(around(a0, 1.31, h), around(a0, 1.31, h + 55), 7, '#8d99ae', false);
  const top0 = around(a0, 1.36, h + 60), top1 = around(a1, 1.36, h + 60), lip0 = around(a0, 1.2, h + 45), lip1 = around(a1, 1.2, h + 45);
  if (v.chepauk) {                       // peaked tensile fabric
    const peak = around(mid, 1.28, h + 140);
    GL.face([lip0, peak, top0], '#d7dde3'); GL.face([top0, peak, top1], '#c4ccd4'); GL.face([lip0, lip1, peak], '#ffffff'); GL.face([lip1, top1, peak], '#e8edf1');
  } else {
    GL.face([lip0, lip1, top1, top0], v.roof);
    GL.limb(lip0, lip1, 7, v.roof, false);
  }
}

// The red-brick pavilion with its two turrets, behind the striker
function pavilion() {
  const x = CENTRE.x * M - ropeAt(Math.PI) * M * 1.16;
  GL.box(x - 120, x, 0, 270, -330, 330, '#a4472f', '#6c7078');
  for (let level = 0; level < 3; level++) {
    const y = 55 + level * 75;
    for (let z = -285; z <= 285; z += 57) GL.box(x - 2, x + 3, y, y + 45, z - 14, z + 14, '#2b2f38');
    GL.box(x - 2, x + 16, y - 13, y - 4, -335, 335, '#f1ede4');         // balconies
  }
  GL.face([[x + 25, 270, -300], [x + 25, 270, 300], [x - 50, 340, 300], [x - 50, 340, -300]], '#7d838c');
  for (const z of [-300, 300]) {
    GL.box(x - 100, x + 20, 0, 350, z - 62, z + 62, '#b5523a', '#6c7078');
    GL.box(x - 75, x - 5, 350, 392, z - 38, z + 38, '#f1ede4', '#d8d4ca');
    GL.sphere([x - 40, 392, z], 40, '#8d939c', [1, 0.8, 1]);
    GL.limb([x - 40, 420, z], [x - 40, 480, z], 5, '#d8d4ca');
  }
}

// The white pod on stilts behind the bowler
function mediaCentre() {
  const x = CENTRE.x * M + ropeAt(0) * M * 1.2;
  for (const z of [-120, 120]) GL.limb([x, 0, z], [x, 240, z], 42, '#e8ebee', false);
  GL.sphere([x, 310, 0], 95, '#f5f7f8', [1.05, 1, 3.3]);
  GL.sphere([x - 42, 310, 0], 72, '#2f6f73', [1, 0.86, 3.9]);
  for (let z = -200; z <= 200; z += 50) GL.limb([x - 114, 275, z], [x - 114, 345, z], 4, '#a8d5d8', false);
}

function floodlight(a) {
  const base = around(a, 1.45), top = [base[0], 720, base[2]];
  GL.limb(base, top, 18, '#c9ced6', false);
  // a lamp bank that faces the middle
  const toward = unit([CENTRE.x * M - base[0], 0, -base[2]]), side = [-toward[2], 0, toward[0]];
  const at = (s, y, f = 0) => [top[0] + side[0] * s + toward[0] * f, y, top[2] + side[2] * s + toward[2] * f];
  GL.face([at(-75, 700), at(75, 700), at(75, 790), at(-75, 790)], '#5c677d');
  for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
    const s = -62 + c * 25, y = 716 + r * 28;
    GL.face([at(s - 8, y - 9, 4), at(s + 8, y - 9, 4), at(s + 8, y + 9, 4), at(s - 8, y + 9, 4)], '#fffbe0', true);
  }
}

function railway() {                          // Chepauk's station roof and track
  for (let k = -9; k < 9; k++) {
    const z = 2900, x = k * 190;
    GL.box(x, x + 188, 60, 90, z - 40, z + 40, '#8a817c', '#6d6875');
    if (k > -6 && k < 5) {
      const arch = j => [90 + Math.sin(j / 6 * Math.PI) * 110, z - 95 + j * 190 / 6];
      for (let j = 0; j < 6; j++) { const [y0, z0] = arch(j), [y1, z1] = arch(j + 1); GL.face([[x, y0, z0], [x + 188, y0, z0], [x + 188, y1, z1], [x, y1, z1]], j % 2 ? '#c3c8cd' : '#aeb4ba'); }
    }
  }
}

const shade = (hex, k) => '#' + [1, 3, 5].map(i => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join('');

function buildGround(part) {
  const v = venue, always = () => true, cx = CENTRE.x * M;
  // scenery between the camera and the pitch is hidden so it never blocks the view
  const behind = (a, grow) => { const at = around(a, grow, 80); return () => aerial || depth(at) > depth([cx, 0, 0]) + 200; };
  part(always, () => {
    GL.face([[cx - 14000, -3, -14000], [cx + 14000, -3, -14000], [cx + 14000, -3, 14000], [cx - 14000, -3, 14000]], v.around);
    // mown grass in alternating rings
    const bands = [0, 0.2, 0.36, 0.52, 0.68, 0.84, 1, 1.07], N = 72;
    for (let b = 0; b < bands.length - 1; b++) for (let i = 0; i < N; i++) {
      const a0 = i / N * Math.PI * 2, a1 = (i + 1) / N * Math.PI * 2;
      const tone = (b % 2 ? 1.12 : 1) * (Math.floor(i / 3) % 2 ? 1.055 : 0.97);
      GL.face([around(a0, bands[b]), around(a0, bands[b + 1]), around(a1, bands[b + 1]), around(a1, bands[b])], shade(v.grass, tone));
    }
    // boundary rope: a raised padded roll
    for (let i = 0; i < 96; i++) GL.limb(around(i / 96 * Math.PI * 2, 1, 8), around((i + 1) / 96 * Math.PI * 2, 1, 8), 15, i % 4 < 2 ? '#ffffff' : '#d62828', false);
    // 30-yard circle
    const ring = (i, r) => [cx + Math.cos(i / 96 * Math.PI * 2) * r, 1, Math.sin(i / 96 * Math.PI * 2) * r];
    for (let i = 0; i < 96; i += 2) GL.face([ring(i, 27.4 * M), ring(i + 1, 27.4 * M), ring(i + 1, 27.4 * M + 7), ring(i, 27.4 * M + 7)], '#e9efe9');
    // pitch, worn patches and creases
    GL.face([[-60, 1.5, -52], [645, 1.5, -52], [645, 1.5, 52], [-60, 1.5, 52]], v.pitch);
    for (const [x, w] of [[150, 90], [330, 70], [470, 50]]) GL.face([[x, 2.2, -26], [x + w, 2.2, -18], [x + w, 2.2, 22], [x, 2.2, 28]], shade(v.pitch, 0.86));
    for (const x of [70, 515]) GL.face([[x - 3, 3, -52], [x + 3, 3, -52], [x + 3, 3, 52], [x - 3, 3, 52]], '#ffffff');
  });
  const count = 40, step = Math.PI * 2 / count;
  for (let i = 0; i < count; i++) {
    const a = i * step, mid = a + step / 2;
    if (v.lords && (near3(mid, Math.PI) < 0.22 || near3(mid, 0) < 0.2)) continue;
    part(behind(mid, 1.2), () => stand(a, a + step * (v.chepauk && i % 5 === 4 ? 0.8 : 1), i));
  }
  if (v.lords) { part(behind(Math.PI, 1.16), pavilion); part(behind(0, 1.2), mediaCentre); }
  else part(behind(0, 1.04), () => { const x = cx + ropeAt(0) * M * 1.04; GL.box(x, x + 12, 0, 190, -170, 170, v.nets ? '#16191d' : '#f1f3f5'); });   // sight screen
  if (v.chepauk) part(() => aerial, railway);
  if (v.lights) for (const a of [0.75, 2.4, -0.75, -2.4]) part(behind(a, 1.45), () => floodlight(a));
}

function lighting() {
  const night = venue.name === 'Floodlit stadium', dusk = venue.name === 'Rooftop nets' || venue.name === 'Dusty maidan';
  const dull = opts.weather === 'Overcast';
  return {
    sun: night ? [0.62, 0.66, 0.72] : dull ? [0.32, 0.33, 0.36] : dusk ? [0.72, 0.58, 0.44] : [0.66, 0.62, 0.55],
    sky: night ? [0.5, 0.56, 0.7] : dull ? [0.72, 0.75, 0.8] : [0.62, 0.68, 0.76],
    ground: night ? [0.34, 0.36, 0.4] : [0.42, 0.4, 0.36],
    haze: venue.sky
  };
}

// Sky, then the 3D scene, then the name tags
function present(focus = [CENTRE.x * M, 0, 0]) {
  const horizon = H / 2 + (cam.f[1] / Math.hypot(cam.f[0], cam.f[2])) * FOCAL;
  const fade = g.createLinearGradient(0, 0, 0, Math.max(horizon, 1));
  fade.addColorStop(0, opts.weather === 'Overcast' ? '#7d8a99' : '#1d3f6e'); fade.addColorStop(1, venue.sky);
  g.fillStyle = fade; g.fillRect(0, 0, W, H);
  if (!aerial) skyDetail(horizon);
  if (!GL.ok) return text('This browser cannot show 3D (WebGL 2 is needed)', W / 2, H / 2, 22);
  GL.render(GL.scenery(venue.name, buildGround), lighting(), focus);
  g.drawImage(GL.canvas, 0, 0, W, H);
  for (const [name, at, size] of aerial ? [] : labels) {
    const p = project(at);
    if (!p) continue;
    g.font = `bold ${size}px system-ui,sans-serif`;
    g.fillStyle = 'rgba(255,255,255,.82)';
    g.fillRect(p.x - g.measureText(name).width / 2 - 5, p.y - size, g.measureText(name).width + 10, size + 6);
    text(name, p.x, p.y, size, '#14213d');
  }
}
function newFrame() { labels = []; GL.begin(); }

// ---------- 1 player ----------
const soloCamera = () => battingCamera([-215, 235, 500], [295, 55, -20]);
function battingCamera(eye, target) {
  if (aerial) return aerialCamera();
  if (play3.camera === 'batter') return look([-270, 175, 95], [300, 30, -15]);
  if (play3.camera === 'broadcast') return look([930, 230, 90], [120, 25, -5]);
  look(eye, target);
}
draw = function () {
  watchMatch();
  soloCamera();
  newFrame();
  wickets3(STUMP.x + 9);
  const them = opposition();
  fielders.forEach((f, i) => {          // fielders leap to the height they guard
    const at = P(f.x, f.y);
    GL.scaled(SIZE, ANCHOR, () => {
      GL.limb([at[0], 0, 0], [at[0], at[1] - f.r * 0.6, 0], 2, '#dee2e6', false);   // shows where on the pitch they hover
      GL.sphere(at, f.r, 'rgba(230,57,70,.24)');
    });
    character(sizedX(at[0]), 0, them, { y: (at[1] - f.r * 0.85) * SIZE, scale: f.r / 85 * SIZE, face: Math.PI * 0.8, skin: SKINS[(i + 1) % 4] });
  });
  GL.scaled(SIZE, ANCHOR, () => batter3(KITS[wearing[0]]));
  person(sizedX(850), 0, them, '', 0, 1, { skin: SKINS[1] });
  if (ball) GL.scaled(SIZE, ANCHOR, () => ball3(P(ball.x, ball.y)));
  present([300, 0, 0]);
  finishPicture();
  if (aerial) return text(venue.name, W / 2, 40, 30);
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(12, 12, 230, 36);
  text(`Runs ${score}    Best ${best}`, 127, 37, 18);
  if (state === 'title') text('Click to play', W / 2, 140, 40, '#fff');
  else if (msg) text(msg, W / 2, 110, 44, '#fff');
  if (state === 'over') text('Click to bat again', W / 2, 160, 24, '#fff');
};

// ---------- 2 players and career ----------
function duoCamera() {
  if (aerial || !duo || duo.phase !== 'live' || !duo.map) return battingCamera([-230, 250, 550], [310, 55, -20]);
  const m = duo.map, at = [m.x * M, m.z * M + 7, m.y * M], mid = [(at[0] + 292) / 2, at[1] / 2, at[2] / 2];
  const dir = unit({ side: [-0.35, 0.5, 1], batter: [-1, 0.5, 0.15], broadcast: [1, 0.5, 0.15] }[play3.camera]);
  const keep = [at, [0, 0, 0], [585, 0, 0]];
  for (let d = 800; d < 14000; d *= 1.06) {
    look([mid[0] + dir[0] * d, mid[1] + dir[1] * d, mid[2] + dir[2] * d], mid);
    if (keep.every(p => { const q = project(p); return q && q.x > 30 && q.x < W - 30 && q.y > 55 && q.y < H - 30; })) return;
  }
}

duoDraw = function () {
  watchMatch();
  duoCamera();
  glide();
  newFrame();
  wickets3(STUMP.x + 9); wickets3(585);
  if (!duo) { present(); finishPicture(); if (aerial) return text(venue.name, W / 2, 40, 30); text('2 players: click to start', W / 2, 140, 36); return; }
  drawBatters();
  drawBowler();
  drawFielders();
  if (duo.phase === 'live') {
    const m = duo.map, at = [m.x * M, m.z * M + R, m.y * M];
    const gold = duo.shot && duo.shot.label === 'Sweet spot';
    const trail = duo.trail.slice(-70);
    trail.forEach((p, i) => { if (i % 4 === 0) GL.sphere([p.x * M, 5, p.y * M], 1 + 5 * i / trail.length, gold ? '#ffd000' : '#ffffff', [1, 1, 1], GL.COARSE); });
    if (!m.held) ball3(at, 9);
  }
  if (ball) ball3(deliveryAt(ball), R * 0.75);
  drawBits();
  present(duo.phase === 'live' && duo.map ? [(duo.map.x * M + 292) / 2, 0, duo.map.y * M / 2] : [300, 0, 0]);
  finishPicture();
  if (aerial) return text(venue.name, W / 2, 40, 30);
  const colour = dangerColour();
  for (const b of document.querySelectorAll('#runs button')) if (b.style.background !== colour) b.style.background = colour;
  hud(duo.striker);
  announce();
};

function drawBatters() {
  const on = duo.striker, off = 1 - on;
  const kitted = i => ({ pads: true, gloves: true, skin: SKINS[i ? 2 : 0] });
  const name = i => duo.cfg.solo ? (i === on ? 'You' : 'Partner') : `P${i + 1}`;
  const moved = duo.running || (['live', 'result', 'over'].includes(duo.phase) && (duo.done || duo.progress));
  const since = FX.now - FX.ended, happy = (duo.phase === 'result' || duo.phase === 'over') && /^(SIX|FOUR)/.test(duo.msg);
  const hop = happy ? Math.abs(Math.sin(since * 8)) * 9 : 0;
  if (moved) {
    // the two batters run in separate lanes so they do not overlap
    const p = duo.progress, going = duo.running, swing = going ? Math.sin(p * 26) : 0;
    const dive = going && duo.dived ? 1.08 : 0, lean = dive || (going ? 0.24 : 0);
    const forward = duo.returning ? Math.PI : 0, bob = going && !dive ? Math.abs(Math.cos(p * 26)) * 3 : 0;
    const run = { swing: dive ? 0.3 : swing, lean, y: bob + hop, cheer: happy };
    person(NEAR_X + 30 + (FAR_X - NEAR_X - 130) * p, 38, KITS[wearing[on]], name(on), run.swing, 1, { ...kitted(on), ...run, face: forward });
    person(FAR_X - 100 - (FAR_X - NEAR_X - 130) * p, -38, KITS[wearing[off]], name(off), -run.swing, 1, { ...kitted(off), ...run, face: Math.PI - forward });
    return;
  }
  GL.scaled(SIZE, ANCHOR, () => batter3(KITS[wearing[on]]));
  label3(name(on), sized(P(body.head.x, body.head.y - 34)));
  // the partner backs up as the bowler lets go, and punches the air after a boundary
  const backing = duo.phase === 'bowl' ? Math.min((FX.now - FX.released) * 60, 34) : 0;
  person(540 - backing, -38, KITS[wearing[off]], name(off), backing && backing < 34 ? Math.sin(backing / 4) * 0.6 : 0, 1,
    { ...kitted(off), y: hop || Math.sin(FX.now * 2.4) * 0.6, cheer: happy });
}

// Run-up, the over-arm action with the ball in hand, then the follow-through
function drawBowler() {
  const d = duo.delivery, them = opposition(), skin = SKINS[1], CREASE = 566;
  const tag = d ? d.kind : '';
  if (d && duo.phase === 'runup') {
    const left = Math.max(duo.t / duo.runup, 0), pace = d.kind === 'Pacer';
    const x = CREASE + left * (pace ? 380 : 160);
    const winding = Math.max(0, 1 - duo.t / 0.55);
    const arm = winding ? winding * 3.45 : null;
    person(x, 22, them, tag, Math.sin(left * (pace ? 34 : 20)) * (1 - winding * 0.5), 1, { skin, arm, lean: 0.12 + 0.1 * winding, y: Math.sin(winding * Math.PI) * 12 });
    ball3(handAt(x, 22, Math.PI, arm ?? 0.5, SIZE), R * 0.6);
    return;
  }
  const t = FX.now - FX.released;
  if (duo.phase === 'bowl' && t < 0.45) {
    person(CREASE - ease(t / 0.45) * 34, 22, them, tag, Math.sin(t * 14) * 0.7, 1, { skin, arm: 3.45 + ease(t / 0.3) * 2.2, lean: 0.34 * Math.sin(ease(t / 0.45) * 2.2) });
    return;
  }
  const out = (duo.phase === 'result' || duo.phase === 'over') && /^(Bowled|Caught|Run out)/.test(duo.msg);
  person(duo.phase === 'ready' || duo.phase === 'runup' ? 640 : 534, 40, them, tag, 0, 1,
    { skin, cheer: out, y: out ? Math.abs(Math.sin((FX.now - FX.ended) * 9)) * 12 : 0 });
}

function drawFielders() {
  const them = opposition(), live = duo.phase === 'live', m = duo.map;
  const out = (duo.phase === 'result' || duo.phase === 'over') && /^(Bowled|Caught|Run out)/.test(duo.msg);
  duo.field.forEach((f, i) => {
    const keeper = f.role === 'keeper';
    if (f.role === 'bowler' && !live) return;              // he is the one bowling
    const s = strideOf(f), running = s.moving > 0;
    const look_ = live && m ? Math.atan2(m.y - f.y, m.x - f.x) : Math.atan2(-f.y, -f.x);
    const o = { face: running ? s.face : look_, skin: SKINS[i % 4], pads: keeper, gloves: keeper };
    if (running) o.lean = 0.28;
    else if (out) { o.cheer = true; o.y = Math.abs(Math.sin((FX.now - FX.ended) * 8 + i)) * 11; }
    else if (keeper && !live) o.crouch = duo.phase === 'ready' ? 0.5 : 1;
    else if (!live) o.crouch = duo.phase === 'ready' ? 0 : 0.5;          // on their toes as the bowler comes in
    if (live && m && m.held === f) {                       // gathers, then winds up to throw
      o.face = Math.atan2(-f.y, (f.x > PITCH / 2 ? PITCH : 0) - f.x);
      o.arm = 0.4 + ease(1 - m.hold / 0.7) * 2.9; o.lean = m.hold > 0.45 ? 0.6 : 0.1;
      ball3(handAt(f.x * M, f.y * M, o.face, o.arm, 1.2 * SIZE), 6);
    }
    person(f.x * M, f.y * M, them, '', running ? Math.sin(s.phase) : 0, 1.2, o);
  });
}

// Broadcast-style graphics
function plate(x, y, w, h, colour) { g.fillStyle = colour; g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, 6) : g.rect(x, y, w, h); g.fill(); }
function words(s, x, y, size, colour = '#fff', align = 'left', weight = 800) { g.fillStyle = colour; g.font = `${weight} ${size}px system-ui,sans-serif`; g.textAlign = align; g.fillText(s, x, y); }
function chip(s, x, y, colour) {
  g.font = '700 14px system-ui,sans-serif';
  plate(x, y, g.measureText(s).width + 20, 22, 'rgba(10,18,38,.78)');
  words(s, x + 10, y + 16, 14, colour, 'left', 700);
}
function scorebug(c) {
  const kitNow = KITS[wearing[duo.striker]];
  plate(12, 12, 430, 44, 'rgba(10,18,38,.9)');
  plate(12, 12, 8, 44, kitNow.slash || kitNow.shirt);
  words(`${duo.score}-${duo.wickets}`, 32, 43, 28, '#ffffff');
  words(c.target ? `Target ${c.target}` : 'Score', 130, 30, 13, '#9fb4d8'); words(`Wickets ${duo.wickets} of ${c.wickets}`, 130, 49, 13, '#9fb4d8');
  words(`Overs ${Math.floor(duo.balls / 6)}.${duo.balls % 6}${c.overs ? '/' + c.overs : ''}`, 245, 30, 13, '#ffd166');
  if (duo.bonus) words(`Bonus ${duo.bonus}`, 245, 49, 13, '#9fb4d8');
  // the balls of this over
  const done = duo.balls % 6 || (duo.balls && duo.phase !== 'ready' ? 6 : 0);
  const over = done ? duo.recent.slice(-done) : [];
  for (let i = 0; i < 6; i++) {
    const x = 340 + i * 17, run = over[i];
    g.fillStyle = run === undefined ? 'rgba(255,255,255,.16)' : run >= 4 ? '#ffd000' : '#e9ecef';
    g.beginPath(); g.arc(x, 34, 7, 0, 7); g.fill();
    if (run !== undefined) words(String(run), x, 38, 10, '#14213d', 'center');
  }
}

function hud(on) {
  const d = duo.delivery, c = duo.cfg;
  // the field map, kept small in the corner
  g.save(); g.translate(895, 5); g.scale(0.72, 0.72); g.translate(-895, -5); drawMap(); g.restore();
  scorebug(c);
  if (d) chip(`${d.kind}: ${d.name}  ${d.speed} km/h`, 12, 62, '#ffffff');
  if (duo.shot) chip(`Timing: ${duo.shot.label} ${Math.round(duo.shot.quality * 100)}%`, 12, 90, duo.shot.label === 'Sweet spot' ? '#ffd000' : '#ffffff');
  chip(windText(duo.wind), 12, 466, '#ffffff');
  if (duo.rule) text(`Mystery over: ${duo.rule.name}`, 450, 485, 16, '#ffd166');
  if (duo.phase === 'ready') text(c.solo ? `${c.name || 'Your innings'}: click when ready` : `Player ${on + 1} on strike: click when ready`, 340, 140, 22);
  if (duo.phase === 'live') {
    const waiting = duo.calls[0] ? 'P1 says run. Player 2?' : duo.calls[1] ? 'P2 says run. Player 1?' : '';
    const danger = !duo.running ? 'Safe in the crease' : duo.map.throwTo ? 'DANGER: throw coming' : duo.map.held ? 'Careful: ball fielded' : 'Ball still loose';
    text(danger, 340, 170, 18);
    text(duo.running ? `Running! ${duo.done} done` : waiting || `Run? ${duo.done} done`, 340, 140, 28);
  }
  if (duo.msg && !/^(SIX|FOUR)!$/.test(duo.msg) && (duo.phase === 'result' || duo.phase === 'over')) text(duo.msg, 340, 140, 36);
  if (duo.comment && duo.phase !== 'live') text(duo.comment, 340, 180, 20);
  if (duo.phase !== 'live') text('Tap map to aim', 812, 200, 12);
  if (duo.phase === 'over') {
    g.fillStyle = 'rgba(10,20,40,.92)'; g.fillRect(180, 160, 540, 310);
    text(`${duo.verdict}. Click ${c.league ? 'for the league' : 'to play again'}`.replace('!.', '!'), 450, 192, 22);
    drawWagon();
    breakdown().forEach((t, i) => text(t, 450, 215 + i * 18, 14));
  }
}
soloCamera();
