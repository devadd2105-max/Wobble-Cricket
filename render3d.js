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
// The 3D batting space (metres) in the picture: life-size near the batter, then stretched to the bowler's end
const UNIT = 50, NEAR_DEPTH = 2.5;
const alongPitch = z => z <= NEAR_DEPTH ? ANCHOR + z * UNIT : ANCHOR + NEAR_DEPTH * UNIT + (z - NEAR_DEPTH) * (585 - ANCHOR - NEAR_DEPTH * UNIT) / (PITCH - NEAR_DEPTH);
const depthAt = wx => wx <= ANCHOR + NEAR_DEPTH * UNIT ? (wx - ANCHOR) / UNIT : NEAR_DEPTH + (wx - ANCHOR - NEAR_DEPTH * UNIT) * (PITCH - NEAR_DEPTH) / (585 - ANCHOR - NEAR_DEPTH * UNIT);
const world3 = (x, y, z) => [alongPitch(z), y * UNIT, x * UNIT];
// A ball in the field, eased from the batting space into field distances as it travels away
function fieldWorld(m, lift = 0) {
  const from = duo.from, k = from ? Math.max(0, 1 - Math.hypot(m.x - from.x, m.y - from.y) / 7) : 0, s = M + (UNIT - M) * k;
  return [m.x * M + (from ? (alongPitch(from.x) - from.x * M) * k : 0), m.z * s + lift * (1 - k), m.y * s];
}

// A bowled ball: true to the bat up close, then stretched out to the bowler's hand
function deliveryAt(b) {
  if (b.three) return world3(b.x, b.y, b.z);
  const x = b.x < 240 ? sizedX(b.x) : sizedX(240) + (b.x - 240) * (560 - sizedX(240)) / 400;
  return [x, (GROUND - b.y) * SIZE, (b.z || 0) * SIZE];
}
// A point in the old side view (px, py), before shrinking
const P = (px, py, z = 0) => [px, GROUND - py, z];

// The ray from the camera through a point on the screen
function pointerRay(sx, sy) {
  const a = (sx - W / 2) / FOCAL, b = (H / 2 - sy) / FOCAL;
  return [0, 1, 2].map(i => cam.f[i] + cam.r[i] * a + cam.u[i] * b);
}
// Aim the bat: the point the pointer is over, on the upright plane where bat meets ball
function aim3(sx, sy) {
  if (buttonsOn() || !cam || !stance || !duo || (duo.phase === 'live') || (stance.swing && duo.phase === 'bowl')) return;
  const dir = pointerRay(sx, sy), plane = contactPlane(stance);
  let x, y;
  if (Math.abs(dir[0]) > 0.5) {                 // looking along the pitch: height and line
    const t = (alongPitch(plane) - cam.eye[0]) / dir[0];
    x = (cam.eye[2] + dir[2] * t) / UNIT; y = (cam.eye[1] + dir[1] * t) / UNIT;
  } else {                                      // looking from the side: height only, the line follows the ball
    x = duo.arrive ? duo.arrive.x : 0;
    const t = (x * UNIT - cam.eye[2]) / dir[2];
    y = (cam.eye[1] + dir[1] * t) / UNIT;
  }
  stance.aim = { x: Math.max(-0.9, Math.min(1, x)), y: Math.max(0.05, Math.min(1.9, y)) };
}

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

// The 3D batter: side-on, chest to the off side, hands and bat wherever the swing has them
function batter3d(outfit) {
  const s = stance, skin = SKINS[0], wide = rewards.stance === 'Wide base' ? 0.1 : 0, low = rewards.stance === 'Low crouch' ? 9 : 0;
  // build in the full-size figure's units, then shrink with the rest of the players
  const u = (x, y, z) => { const w = world3(x, y, z); return [ANCHOR + (w[0] - ANCHOR) / SIZE, w[1] / SIZE, w[2] / SIZE]; };
  const F = [0, 0, 1], along = [1, 0, 0];
  const p = s.pose || batPose(s), hands = p.hands;
  const reachX = Math.max(-0.14, Math.min(0.2, (hands[0] - s.x) * 0.4)), reachZ = Math.max(-0.15, Math.min(0.2, (hands[2] - s.z) * 0.4));
  const crouch = Math.max(0, 0.75 - p.at[1]) * 0.22;          // he bends his knees to low balls
  // how far through a front or back foot movement he is
  const foot_ = s.swing && play3.foot !== 'none' ? ease(Math.min(1, s.swing.t / 0.12)) : 0;
  const front = play3.foot === 'front' ? foot_ : 0, backward = play3.foot === 'back' ? foot_ : 0;
  const walking = Math.min(1, Math.hypot(s.vx || 0, s.vz || 0) / SIM.crease.speed);
  // shoulders and head turn towards where the ball is
  const seen = ball && ball.three && duo.phase === 'bowl' ? ball : null;
  const yaw = seen ? clamp(Math.atan2(seen.x - s.x, Math.max(2, seen.z - s.z)) * 1.8, -0.35, 0.45) : 0;
  const turn = v => [v[0] * Math.cos(yaw) - v[2] * Math.sin(yaw), v[1], v[0] * Math.sin(yaw) + v[2] * Math.cos(yaw)];
  const shoulders = turn(along), chest = turn(F);
  GL.scaled(SIZE, ANCHOR, () => {
    const hip = u(s.x + reachX * 0.4, 0.92 - crouch - low / 100, s.z + reachZ * 0.4);
    const neck = u(s.x + reachX, 1.47 - crouch * 1.5 - low / 100, s.z + reachZ);
    for (const side of [-1, 1]) {
      // side +1 is the leg nearer the bowler: it strides out on the front foot, the other steps back and across
      const lift = Math.max(0, Math.sin((s.walk || 0) + (side > 0 ? 0 : Math.PI))) * 0.11 * walking;
      const stepZ = side > 0 ? front * 0.34 : -backward * 0.3, stepX = side < 0 ? backward * 0.12 : front * 0.08;
      const bend = side > 0 ? front * 0.1 : backward * 0.04;
      const foot = u(s.x + stepX, 0.06 + lift, s.z + side * (0.25 + wide) + stepZ);
      const knee = u(s.x + 0.08 + stepX * 0.6, 0.5 - crouch * 0.5 + lift * 0.6 - bend, s.z + side * (0.19 + wide * 0.6) + reachZ * 0.2 + stepZ * 0.65);
      const top = [hip[0] + 7 * side, hip[1], hip[2]];
      tube(top, knee, 8.5, 6.5, outfit.trousers);
      tube(knee, foot, 6.5, 5, outfit.trousers);
      pad(knee, foot, F, along, 1, outfit.pads, true);
      shoe(foot, F, 1, true);
    }
    torso(hip, neck, shoulders, chest, 1.05, outfit, true);
    const grip = u(...hands), dir = batDir(p, s.phi);
    for (const side of [-1, 1]) {
      const shoulder = [neck[0] + 15 * side * shoulders[0], neck[1] - 5, neck[2] + 15 * side * shoulders[2]];
      const elbow = [(shoulder[0] + grip[0]) / 2, (shoulder[1] + grip[1]) / 2 - 10, (shoulder[2] + grip[2]) / 2 + 8];
      const hand = u(hands[0] + dir[0] * 0.05 * side, hands[1] + dir[1] * 0.05 * side, hands[2] + dir[2] * 0.05 * side);
      tube(shoulder, elbow, 6.5, 4.8, outfit.shirt);
      tube(elbow, hand, 4.5, 3.4, skin);
      GL.limb([0, 1, 2].map(i => elbow[i] * 0.3 + hand[i] * 0.7), hand, 7.6, outfit.band);
      glove(hand, 1, true, GLOVES[rewards.glove]);
    }
    const on = k => u(...v3.add(hands, v3.mul(dir, k)));
    GL.limb(on(-0.07), on(SIM.bat.from), 5, '#222222');
    const facing = batFace(p, s.phi);
    GL.blade(on(SIM.bat.from), on(SIM.bat.to), 12, 6, '#e9c46a', facing);
    if (guideOn()) {                    // the sweet spot, marked on the bat in practice
      const mid = SIM.bat.sweet;
      GL.blade(on(mid - 0.07), on(mid + 0.07), 12.6, 6.6, '#ef233c', facing);
    }
    const head = u(s.x + reachX * 1.1, 1.69 - crouch * 1.5 - low / 100, s.z + reachZ * 1.1);
    tube(neck, head, 4.5, 4.5, skin, 8);
    head3(head, turn([0.82, 0, 0.57]), turn([-0.57, 0, 0.82]), skin, 1.1, true);       // eyes on the ball
  });
}

// The flat ragdoll batter of the Classic game
function batter3(outfit) {
  const b = body, dz = 0, at = (p, z = 0) => P(p.x, p.y, z + dz), skin = SKINS[0];
  const F = [0, 0, 1], along = [1, 0, 0];
  const hip = at(b.hip), neck = at(b.neck);
  // an unlocked stance changes only how he looks, never how he hits
  const wide = rewards.stance === 'Wide base' ? 9 : 0, low = rewards.stance === 'Low crouch' ? 9 : 0;
  hip[1] -= low;
  for (const [knee, foot, side] of [[b.kneeL, b.footL, -1], [b.kneeR, b.footR, 1]]) {
    const top = [hip[0] + 6 * side, hip[1], hip[2]], k = at(knee, 3), f = at(foot, 3);
    k[0] += side * (wide * 0.6 + low * 0.4); f[0] += side * wide; k[1] -= low * 0.4;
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
    glove([hands[0], hands[1] + 3 * side, 6 + 3 * side + dz], 1, true, GLOVES[rewards.glove]);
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
  if (name) label3(name, [x, 163 * scale * SIZE, z], options.tag);
}

function ball3(at, radius = R) {
  const w = wearOf();
  GL.sphere(at, radius, hexMix('#c1121f', '#6e2a22', w));
  GL.sphere(at, radius * 1.04, hexMix('#f8f9fa', '#b9a98f', w), [1, 0.12, 1]);   // seam, greyer as the ball ages
  if (w > 0.5) GL.sphere([at[0] + radius * 0.2, at[1] + radius * 0.35, at[2]], radius * 0.62, '#8a5a44', [1, 0.7, 1]);   // a scuffed patch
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
      const colour = fanColour(n, k, i);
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
  part(behind(DUG.a, DUG.g), dugout);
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
let shownGround = '';
function present(focus = [CENTRE.x * M, 0, 0]) {
  const horizon = H / 2 + (cam.f[1] / Math.hypot(cam.f[0], cam.f[2])) * FOCAL;
  const fade = g.createLinearGradient(0, 0, 0, Math.max(horizon, 1));
  fade.addColorStop(0, opts.weather === 'Overcast' ? '#7d8a99' : '#1d3f6e'); fade.addColorStop(1, venue.sky);
  g.fillStyle = fade; g.fillRect(0, 0, W, H);
  if (!aerial) skyDetail(horizon);
  if (!GL.ok) return text('This browser cannot show 3D (WebGL 2 is needed)', W / 2, H / 2, 22);
  const key = venue.name + '|' + wearing.join();
  if (shownGround && shownGround !== key) GL.forget(shownGround);     // the crowd wears the two kits, so a kit change rebuilds it
  shownGround = key;
  GL.render(GL.scenery(key, buildGround), lighting(), focus);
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
const behindBowler = () => buttonsOn() ? look([1030, 315, 0], [200, 5, 0]) : look([930, 230, 90], [120, 25, -5]);
// over the striker's shoulder, a little to the off side, so he and the crease are the main thing and the ball grows as it arrives
const overShoulder = () => look([-185, 175, 28], [320, 58, 2]);
const soloCamera = () => aerial ? aerialCamera() : play3.camera === 'broadcast' && !buttonsOn() ? look([930, 230, 90], [120, 25, -5]) : look([-215, 235, 500], [295, 55, -20]);
function battingCamera(eye, target) {
  if (aerial) return aerialCamera();
  // with Move to aim this is the usual view and stays close; with the buttons it sits further back than over the shoulder
  if (play3.camera === 'batter') return buttonsOn() ? look([-340, 265, 0], [300, 30, 0]) : look([-190, 178, 40], [300, 30, 2]);
  if (play3.camera === 'shoulder') return overShoulder();
  if (play3.camera === 'broadcast') return behindBowler();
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
  if (state === 'title') text('Tap or click to play', W / 2, 140, 40, '#fff');
  else if (msg) text(msg, W / 2, 110, 44, '#fff');
  if (state === 'over') text('Tap or click to bat again', W / 2, 160, 24, '#fff');
};

// ---------- 2 players and career ----------
function duoCamera() {
  const wk = !aerial && walkState();
  if (wk) return walkCamera(wk);
  if (aerial || !duo || duo.phase !== 'live' || !duo.map) return battingCamera([-230, 250, 550], [310, 55, -20]);
  const m = duo.map, at = fieldWorld(m, 7), mid = [(at[0] + 292) / 2, at[1] / 2, at[2] / 2];
  const dir = unit({ side: [-0.35, 0.5, 1], batter: [-1, 0.5, 0.15], shoulder: [-1, 0.5, 0.15], broadcast: [1, 0.5, 0.15] }[play3.camera]);
  const keep = [at, [0, 0, 0], [585, 0, 0]];
  if (duo.running || duo.progress) { const [a, b] = runnerSpots(); keep.push([a, 90, 38], [b, 90, -38]); }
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
  if (!duo) { present(); finishPicture(); if (aerial) return text(venue.name, W / 2, 40, 30); text('2 players: tap or click to start', W / 2, 140, 36); return; }
  drawBatters();
  drawBowler();
  drawFielders();
  if (duo.phase === 'live') {
    const m = duo.map, at = fieldWorld(m, R);
    const gold = duo.shot && duo.shot.label === 'Sweet spot';
    const [keep, gap] = { off: [0, 1], short: [120, 5], long: [480, 14] }[prefs.trail];
    const trail = keep ? duo.trail.slice(-keep) : [];
    trail.forEach((p, i) => { if (i % gap === 0) GL.sphere([fieldWorld({ ...p, z: 0 })[0], 5, fieldWorld({ ...p, z: 0 })[2]], 1 + 5 * i / trail.length, gold ? '#ffd000' : '#ffffff', [1, 1, 1], GL.COARSE); });
    // the ball grows a little as it leaves the batter, so it can still be seen far away
    if (!m.held) { ball3(at, duo.from ? 5.25 + 3.75 * Math.min(1, Math.hypot(m.x - duo.from.x, m.y - duo.from.y) / 7) : 9); shadowDot(at); }
  }
  drawTail();
  if (ball) { const at = deliveryAt(ball); ball3(at, R * 0.75); shadowDot(at); }
  drawBits();
  sightBoard();
  present(duo.phase === 'live' && duo.map ? [(duo.map.x * M + 292) / 2, 0, duo.map.y * M / 2] : [300, 0, 0]);
  drawAim();
  if (buttonsOn() && !replay) pitchMarker();
  finishPicture();
  if (aerial) return text(venue.name, W / 2, 40, 30);
  const colour = replay ? '' : dangerColour();
  for (const b of document.querySelectorAll('#runs button')) if (b.style.background !== colour) b.style.background = colour;
  drawFlash();
  if (replay) return replayHud();
  hud(duo.striker);
  walkCard();
  announce();
  moments();
};

// a dark spot right under the ball shows how far down the pitch and how high it is
function shadowDot(at) {
  if (at[1] > 400) return;
  const r = 6 + at[1] * 0.03;
  GL.face(Array.from({ length: 10 }, (_, i) => [at[0] + Math.cos(i * 0.628) * r, 3.4, at[2] + Math.sin(i * 0.628) * r]), 'rgba(10,15,25,.5)', true);
}

// Where the bat is aimed, and in practice where the ball will pitch and arrive
function drawAim() {
  if (duo.cfg.fielding || !['ready', 'runup', 'bowl'].includes(duo.phase) || replay) return;
  const ring = (at, r, colour, width = 2) => {
    const p = project(at);
    if (!p) return;
    g.strokeStyle = colour; g.lineWidth = width; g.beginPath(); g.arc(p.x, p.y, r * p.s, 0, 7); g.stroke();
  };
  const plane = contactPlane(stance);
  if (!buttonsOn()) {                           // with buttons the bat finds the ball by itself
    ring(world3(stance.aim.x, stance.aim.y, plane), 7, 'rgba(255,255,255,.9)');
    ring(world3(stance.aim.x, stance.aim.y, plane), 1.5, 'rgba(255,255,255,.9)');
  }
  if (guideOn() && duo.phase === 'bowl' && duo.arrive) {
    const a = duo.arrive;
    ring(world3(a.x, a.y, a.z), 9, '#ffd000', 3);
    if (a.bounce && !ball.bounced) ring(world3(a.bounce.x, 0.02, a.bounce.z), 11, 'rgba(255,208,0,.7)', 2);
  }
}

// a short trail behind the ball on its way to the bat
const tail = [];
function drawTail() {
  if (!ball || duo.phase !== 'bowl' || prefs.trail === 'off') { tail.length = 0; return; }
  tail.push(deliveryAt(ball));
  const keep = prefs.trail === 'long' ? 22 : 10;
  while (tail.length > keep) tail.shift();
  tail.forEach((p, i) => { if (i < tail.length - 1) GL.sphere(p, 0.8 + 3 * i / tail.length, '#ffd6d6', [1, 1, 1], GL.COARSE); });
}

// a ring that bursts from the point of contact, coloured by how well it was hit
function drawFlash() {
  const h = FX.hit, age = h ? performance.now() / 1000 - h.t : 9;
  if (age > 0.45 || duo.phase !== 'live') return;
  const p = project(h.at);
  if (!p) return;
  const style = contactStyle(h.label);
  g.save();
  g.globalAlpha = 1 - age / 0.45;
  g.strokeStyle = style.colour; g.lineWidth = h.label === 'Sweet spot' ? 6 : 3;
  g.beginPath(); g.arc(p.x, p.y, 10 + age * (h.label === 'Sweet spot' ? 150 : 80), 0, 7); g.stroke();
  words(h.label.toUpperCase(), p.x, p.y - 34, 18, style.colour, 'center', 900);
  g.restore();
}

// Why the ball went where it did
function contactCard() {
  const c = duo.contact;
  if (!c || (duo.phase !== 'live' && duo.phase !== 'result')) return;
  const x = 674, y = buttonsOn() ? 64 : 382, style = contactStyle(c.label);
  plate(x, y, 214, 106, 'rgba(10,18,38,.86)');
  words(c.label, x + 10, y + 20, 15, style.colour);
  words(c.timing, x + 204, y + 20, 13, '#ffffff', 'right', 700);
  // a little bat, handle on the left, with a dot where the ball met it
  g.fillStyle = '#222'; g.fillRect(x + 12, y + 34, 34, 6);
  plate(x + 46, y + 29, 156, 16, '#e9c46a');
  g.fillStyle = 'rgba(239,35,60,.45)'; g.fillRect(x + 46 + 156 * 0.6, y + 29, 156 * 0.2, 16);
  dot(x + 46 + 156 * Math.max(0.03, Math.min(0.97, c.at)), y + 37, 6, '#c1121f');
  words(c.where, x + 10, y + 62, 12, '#9fb4d8', 'left', 600);
  words(c.line, x + 10, y + 80, 12, '#9fb4d8', 'left', 600);
  words(`Went ${c.way}`, x + 10, y + 98, 12, '#ffffff', 'left', 700);
}

function replayHud() {
  chip(`REPLAY  ${duo.delivery ? duo.delivery.name : ''}  (tap or click to skip, or switch replays off)`, 12, 12, '#ffd166');
  contactCard();
  if (replay && replay.i >= duo.last.frames.length) text(duo.last.why, 450, 140, 34);
}

// cue chips, the last-ball banner and big celebrations
function moments() {
  const now = performance.now() / 1000, q = duo.cue, party = duo.party;
  if (q && now < q.until) {
    g.font = '800 18px system-ui,sans-serif';
    const w = g.measureText(q.text).width + 28;
    plate(340 - w / 2, 190, w, 30, 'rgba(10,18,38,.88)');
    words(q.text, 340, 211, 18, q.colour, 'center');
  }
  const need = lastBall();
  if (need > 0 && duo.phase !== 'live') {
    const beat = 1 + Math.sin(now * 7) * 0.05;
    text(`LAST BALL  -  ${need} to win`, 450, 100, 30 * beat, '#ffd60a');
    if (duo.phase === 'runup') crowd(0.25 + 0.2 * (1 - Math.max(0, duo.t) / duo.runup));
  }
  if (party && now - party.t < 3) {
    const t = now - party.t, pop = t < 0.25 ? ease(t / 0.25) : 1;
    g.save(); g.globalAlpha = t > 2.5 ? (3 - t) * 2 : 1; g.translate(450, 385); g.scale(pop, pop);
    g.font = 'italic 900 52px system-ui,sans-serif'; g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = 10; g.strokeStyle = '#14213d';
    g.strokeText(party.word, 0, 0); g.fillStyle = '#ffd60a'; g.fillText(party.word, 0, 0); g.restore();
  }
}

// where the two batters are along the pitch while they run
function runnerSpots() {
  const span = FAR_X - NEAR_X - 130, at = k => Math.min(1, duo.progress + duo.heads[k]);
  return [NEAR_X + 30 + span * at(0), FAR_X - 100 - span * at(1)];
}

function drawBatters() {
  const on = duo.striker, off = 1 - on;
  const kitted = i => ({ pads: true, gloves: true, skin: SKINS[i ? 2 : 0], tag: buttonsOn() ? 11 : 15 });
  const name = i => batterName(i, duo.cfg.solo ? (i === on ? 'You' : 'Partner') : `P${i + 1}`);
  const moved = duo.running || (['live', 'result', 'over'].includes(duo.phase) && (duo.done || duo.progress));
  const since = FX.now - FX.ended, happy = (duo.phase === 'result' || duo.phase === 'over') && /^(SIX|FOUR)/.test(duo.msg);
  const hop = happy ? Math.abs(Math.sin(since * 8)) * 9 : 0;
  const wk = walkState();
  if (wk) {
    const p = walkPose(wk), other = 1 - wk.who;
    if (other === on) batter3d(KITS[wearing[on]]);
    else person(540, -38, KITS[wearing[other]], name(other), 0, 1, { ...kitted(other), y: 0 });
    person(p.x, p.z, KITS[wearing[wk.who]], name(wk.who), p.moving ? Math.sin(wk.f * 80) * 0.7 : 0, 1,
      { ...kitted(wk.who), face: p.face, lean: 0.12, y: p.moving ? Math.abs(Math.cos(wk.f * 80)) * 1.5 : 0 });
    return;
  }
  if (moved) {
    // the two batters run in separate lanes so they do not overlap
    const p = duo.progress, going = duo.running, swing = going ? Math.sin(p * 26) : 0;
    const [onX, offX] = runnerSpots();
    const dive = going && duo.dived ? 1.08 : 0, lean = dive || (going ? 0.24 : 0);
    const forward = duo.returning ? Math.PI : 0, bob = going && !dive ? Math.abs(Math.cos(p * 26)) * 3 : 0;
    const run = { swing: dive ? 0.3 : swing, lean, y: bob + hop, cheer: happy };
    person(onX, 38, KITS[wearing[on]], name(on), run.swing, 1, { ...kitted(on), ...run, face: forward });
    person(offX, -38, KITS[wearing[off]], name(off), -run.swing, 1, { ...kitted(off), ...run, face: Math.PI - forward });
    return;
  }
  batter3d(KITS[wearing[on]]);
  // the partner backs up as the bowler lets go, and punches the air after a boundary
  const backing = duo.phase === 'bowl' ? Math.min((FX.now - FX.released) * 60, 34) : 0;
  person(540 - backing, -38, KITS[wearing[off]], name(off), backing && backing < 34 ? Math.sin(backing / 4) * 0.6 : 0, 1,
    { ...kitted(off), y: hop || Math.sin(FX.now * 2.4) * 0.6, cheer: happy });
}

// Run-up, the over-arm action with the ball in hand, then the follow-through
function drawBowler() {
  const d = duo.delivery, them = opposition(), skin = SKINS[1], CREASE = 566;
  const tag = d ? names.bowler || d.kind : '';
  if (duo.cfg.fielding) return;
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
  if (duo.phase === 'live') return;                     // from here he is drawn as one of the fielders
  const out = (duo.phase === 'result' || duo.phase === 'over') && /^(Bowled|Caught|Run out)/.test(duo.msg);
  person(duo.phase === 'ready' || duo.phase === 'runup' ? 640 : 534, 40, them, tag, 0, 1,
    { skin, cheer: out, y: out ? Math.abs(Math.sin((FX.now - FX.ended) * 9)) * 12 : 0 });
}

const guideOn = () => !!(prefs.guide && duo && (duo.cfg.practice || duo.cfg.tutorial));

function drawFielders() {
  const them = opposition(), live = duo.phase === 'live', m = duo.map;
  const out = (duo.phase === 'result' || duo.phase === 'over') && /^(Bowled|Caught|Run out)/.test(duo.msg);
  duo.field.forEach((f, i) => {
    const keeper = f.role === 'keeper';
    if (f.role === 'bowler' && !live) return;              // he is the one bowling
    if (keeper && !live && (play3.camera === 'shoulder' || (play3.camera === 'batter' && buttonsOn())) && !replay) return;   // he would stand right in front of the camera
    const s = strideOf(f), running = s.moving > 0;
    const look_ = live && m ? Math.atan2(m.y - f.y, m.x - f.x) : Math.atan2(-f.y, -f.x);
    const o = { face: running ? s.face : look_, skin: SKINS[i % 4], pads: keeper, gloves: keeper };
    if (running) o.lean = 0.28;
    else if (out) { o.cheer = true; o.y = Math.abs(Math.sin((FX.now - FX.ended) * 8 + i)) * 11; }
    else if (keeper && !live) o.crouch = duo.phase === 'ready' ? 0.5 : 1;
    else if (!live) o.crouch = duo.phase === 'ready' ? 0 : 0.5;          // on their toes as the bowler comes in
    if (live && m && m.held === f && !duo.cfg.fielding) {  // gathers, then winds up to throw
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
  const head = c.fielding ? 'Run outs' : c.practice ? 'Practice' : c.tutorial ? 'Tutorial' : c.target ? `Target ${c.target}` : 'Score';
  const sub_ = c.fielding ? `Chance ${Math.min(duo.balls + 1, CHANCES)} of ${CHANCES}` : c.practice || c.tutorial ? `Out ${duo.wickets} time${duo.wickets === 1 ? '' : 's'}` : `Wickets ${duo.wickets} of ${c.wickets}`;
  words(head, 130, 30, 13, '#9fb4d8'); words(sub_, 130, 49, 13, '#9fb4d8');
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
  const d = duo.delivery, c = duo.cfg, pads = buttonsOn();
  const mid = pads ? 450 : 340, top = pads ? 26 : 140, ready = pads ? 'tap the pitch to bowl' : 'tap or click when ready';
  if (pads) padHud(c);
  else {
    // the field map, kept small in the corner
    g.save(); g.translate(895, 5); g.scale(0.72, 0.72); g.translate(-895, -5); drawMap(); g.restore();
    scorebug(c);
    if (d) chip(`${names.bowler || d.kind}: ${d.name}  ${d.speed} km/h`, 12, 62, '#ffffff');
    if (duo.shot) chip(`Timing: ${duo.shot.label} ${Math.round(duo.shot.quality * 100)}%`, 12, 90, duo.shot.label === 'Sweet spot' ? '#ffd000' : '#ffffff');
    chip(`Ball: ${wearWord(wearOf())}`, 12, 118, '#ffb07c');
    chip(windText(duo.wind), 12, 466, '#ffffff');
    if (duo.rule) text(`Mystery over: ${duo.rule.name}`, 450, 485, 16, '#ffd166');
  }
  if (duo.phase === 'ready') text(c.solo ? `${c.name || 'Your innings'}: ${ready}` : `${batterName(on, `Player ${on + 1}`)} on strike: ${ready}`, mid, top, pads ? 17 : 22);
  if (duo.phase === 'live' && c.fielding) {
    const m = duo.map;
    for (const [end, name_, x] of [[0, "Striker's end", 200], [PITCH, "Bowler's end", 520]]) {
      const left = toGo(end) * RUN_TIME;
      plate(x - 105, 396, 210, 50, 'rgba(10,18,38,.86)');
      words(name_, x, 416, 15, '#ffffff', 'center');
      words(`runner ${left.toFixed(2)} s away, ${Math.round(Math.hypot((m.held || duo.field[0]).x - end, (m.held || duo.field[0]).y))} m throw`, x, 436, 12, '#ffd166', 'center', 600);
    }
  } else if (duo.phase === 'live') {
    const said = duo.calls[0] ? 0 : duo.calls[1] ? 1 : -1;
    const waiting = said < 0 ? '' : `${batterName(said, `P${said + 1}`)} says run. ${batterName(1 - said, `Player ${2 - said}`)}?`;
    const danger = !duo.running ? 'Safe in the crease' : duo.map.throwTo ? 'DANGER: throw coming' : duo.map.held ? 'Careful: ball fielded' : 'Ball still loose';
    text(danger, mid, top + (pads ? 20 : 30), pads ? 13 : 18);
    text(duo.running ? `${duo.returning ? 'Going back' : 'Running'}! ${duo.done} done` : waiting || `Run? ${duo.done} done`, mid, top, pads ? 19 : 28);
    const risk = RISK[runRisk()];
    if (risk) {
      const label_ = `${duo.returning ? 'Getting back' : duo.running ? 'This run' : 'A run now'}: ${risk[0]}`;
      g.font = '800 16px system-ui,sans-serif';
      const w = g.measureText(label_).width + 24;
      plate(mid - w / 2, top - (pads ? 45 : 54), w, 26, risk[1]);
      words(label_, mid, top - (pads ? 26 : 35), 16, '#0b1326', 'center');
    }
  }
  if (duo.msg && !/^(SIX|FOUR)!$/.test(duo.msg) && (duo.phase === 'result' || duo.phase === 'over')) text(duo.msg, mid, top, 36);
  if (duo.comment && duo.phase !== 'live') text(duo.comment, mid, top + 40, 20);
  if (!pads && duo.phase !== 'live' && !c.fielding) text('Tap map to aim', 812, 200, 12);
  if (duo.phase !== 'over') contactCard();
  if (duo.phase === 'over') {
    g.fillStyle = 'rgba(10,20,40,.92)'; g.fillRect(180, 160, 540, 310);
    text(`${duo.verdict}. Tap or click ${c.league ? 'for the league' : 'to play again'}`.replace('!.', '!'), 450, 192, 22);
    if (c.fielding) return;
    const wheel = duo.wheel.length > 0, column = wheel ? 570 : 450;
    if (wheel) drawWagon();
    text('Innings summary', column, 232, 17, '#ffd166');
    breakdown().forEach((t, i) => {
      g.font = 'bold 13px system-ui,sans-serif';
      const size = Math.min(13, 13 * (wheel ? 290 : 500) / g.measureText(t).width);
      text(t, column, 258 + i * 24, size);
    });
  }
}
soloCamera();
