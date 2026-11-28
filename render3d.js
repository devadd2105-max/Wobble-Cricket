'use strict';
// 3D view: a small perspective camera drawn on the 2D canvas, with no libraries.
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
  cam = { eye, f, r, u };
}
const toCam = p => { const d = sub3(p, cam.eye); return [dot3(d, cam.r), dot3(d, cam.u), dot3(d, cam.f)]; };
const screen = c => ({ x: W / 2 + c[0] / c[2] * FOCAL, y: H / 2 - c[1] / c[2] * FOCAL, s: FOCAL / c[2], z: c[2] });
const project = p => { const c = toCam(p); return c[2] > NEAR ? screen(c) : null; };

// A point in the old side view (px, py), placed in the world
const P = (px, py, z = 0) => [px, GROUND - py, z];

// Where the pointer ray meets the swing plane (z = 0), in side-view pixels
function planePoint(sx, sy) {
  const a = (sx - W / 2) / FOCAL, b = (H / 2 - sy) / FOCAL;
  const dir = [0, 1, 2].map(i => cam.f[i] + cam.r[i] * a + cam.u[i] * b);
  const t = -cam.eye[2] / dir[2];
  return t > 0 ? { x: cam.eye[0] + dir[0] * t, y: GROUND - (cam.eye[1] + dir[1] * t) } : null;
}

// Filled ground polygon, clipped so points behind the camera are safe
function poly(points, colour) {
  const input = points.map(toCam), out = [];
  input.forEach((a, i) => {
    const b = input[(i + 1) % input.length];
    if (a[2] > NEAR) out.push(a);
    if ((a[2] > NEAR) !== (b[2] > NEAR)) {
      const t = (NEAR - a[2]) / (b[2] - a[2]);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR + 0.01]);
    }
  });
  if (out.length < 3) return;
  g.fillStyle = colour; g.beginPath();
  out.forEach((c, i) => { const s = screen(c); g[i ? 'lineTo' : 'moveTo'](s.x, s.y); });
  g.fill();
}

// Solid things are queued, then painted farthest first
let queue = [];
const add = (z, paint) => queue.push({ z, paint });
function limb(a, b, width, colour) {
  const p = project(a), q = project(b);
  if (!p || !q) return;
  add((p.z + q.z) / 2, () => {
    const w = width * (p.s + q.s) / 2;
    line(p.x, p.y, q.x, q.y, w, colour);
    line(p.x - w * 0.18, p.y, q.x - w * 0.18, q.y, w * 0.3, 'rgba(255,255,255,.28)'); // highlight
  });
}
function sphere(at, radius, colour, bias = 0) {
  const p = project(at);
  if (!p) return;
  add(p.z - bias, () => {
    const r = Math.max(radius * p.s, 1.5);
    const shade = g.createRadialGradient(p.x - r * 0.35, p.y - r * 0.35, r * 0.1, p.x, p.y, r);
    shade.addColorStop(0, '#fff'); shade.addColorStop(0.3, colour); shade.addColorStop(1, '#111');
    g.fillStyle = shade; g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.fill();
  });
}
function shadow(x, z, radius) {
  const points = [];
  for (let i = 0; i < 12; i++) points.push([x + Math.cos(i / 12 * 7) * radius, 1, z + Math.sin(i / 12 * 7) * radius]);
  poly(points, 'rgba(0,0,0,.25)');
}
const flush = () => { queue.sort((a, b) => b.z - a.z).forEach(o => o.paint()); queue = []; };

function label3(text_, at, size = 15) { const p = project(at); if (p) add(p.z - 60, () => text(text_, p.x, p.y, size, '#14213d')); }

function world(sky, grass) {
  const horizon = H / 2 + (cam.f[1] / Math.hypot(cam.f[0], cam.f[2])) * FOCAL;
  const fade = g.createLinearGradient(0, 0, 0, Math.max(horizon, 1));
  fade.addColorStop(0, '#1d4e89'); fade.addColorStop(1, sky);
  g.fillStyle = fade; g.fillRect(0, 0, W, H);
  g.fillStyle = grass; g.fillRect(0, Math.max(0, horizon), W, H);
  const cx = CENTRE.x * M, ring = (r, y) => Array.from({ length: 48 }, (_, i) => [cx + Math.cos(i / 48 * Math.PI * 2) * r, y, Math.sin(i / 48 * Math.PI * 2) * r]);
  // mown stripes
  for (let x = -1200; x < 1800; x += 300) poly([[x, 0, -1500], [x + 150, 0, -1500], [x + 150, 0, 1500], [x, 0, 1500]], 'rgba(255,255,255,.06)');
  poly([[-50, 0, -50], [635, 0, -50], [635, 0, 50], [-50, 0, 50]], '#d9b98a');
  for (const x of [70, 515]) poly([[x - 3, 1, -50], [x + 3, 1, -50], [x + 3, 1, 50], [x - 3, 1, 50]], '#fff');
  // boundary rope and stands
  const rope = ring(ROPE * M, 2), stands = ring(ROPE * M * 1.12, 0);
  rope.forEach((p, i) => {
    const q = rope[(i + 1) % 48], a = stands[i], b = stands[(i + 1) % 48];
    poly([a, b, [b[0], 150, b[2]], [a[0], 150, a[2]]], i % 2 ? '#3d405b' : '#505375');
    poly([p, q, [q[0], 12, q[2]], [p[0], 12, p[2]]], '#fff');
  });
}

function wickets3(x) { for (const z of [-11, 0, 11]) limb([x, 0, z], [x, 70, z], 4.5, '#c8873f'); limb([x, 71, -11], [x, 71, 11], 3, '#f4d35e'); }

// The ragdoll batter and bat, drawn with some depth between the two sides
function batter3(shirt) {
  const b = body, at = (p, z = 0) => P(p.x, p.y, z);
  shadow(b.hip.x, 0, 28);
  limb(at(b.hip, -8), at(b.kneeL, -16), 11, shirt); limb(at(b.kneeL, -16), at(b.footL, -20), 10, '#e9ecef');
  limb(at(b.hip, 8), at(b.kneeR, 16), 11, shirt); limb(at(b.kneeR, 16), at(b.footR, 20), 10, '#e9ecef');
  limb(at(b.neck), at(b.hip), 20, shirt);
  sphere(at(b.head), 14, '#c68642'); sphere(P(b.head.x, b.head.y - 8), 12, '#1d3557', 1);
  const bat_ = batLine(), hands = P(bat_.hx, bat_.hy, 6);
  limb(at(b.neck, -14), hands, 7, '#c68642'); limb(at(b.neck, 14), hands, 7, '#c68642');
  limb(hands, P(bat_.ax, bat_.ay, 4), 5, '#222');
  limb(P(bat_.ax, bat_.ay, 2), P(bat_.bx, bat_.by), BAT.width * 2, '#e9c46a');
}

// A standing or running person at (x, z)
function person(x, z, shirt, name, swing = 0.5, scale = 1) {
  const k = v => v * scale, stride = k(14 * swing);
  shadow(x, z, k(20));
  limb([x, k(66), z], [x - stride, 0, z - k(8)], k(10), '#e9ecef'); limb([x, k(66), z], [x + stride, 0, z + k(8)], k(10), '#e9ecef');
  limb([x, k(66), z], [x, k(116), z], k(18), shirt);
  limb([x, k(110), z - k(12)], [x - stride, k(74), z - k(18)], k(6), '#c68642');
  limb([x, k(110), z + k(12)], [x + stride, k(74), z + k(18)], k(6), '#c68642');
  sphere([x, k(134), z], k(13), '#c68642');
  if (name) label3(name, [x, k(162), z]);
}

function ball3(at, radius = R) { shadow(at[0], at[2], radius * 1.3); sphere(at, radius, '#d00000', 2); }

// ---------- 1 player ----------
const soloCamera = () => look([-120, 270, 860], [450, 115, 0]);
draw = function () {
  soloCamera();
  world('#8ecae6', '#4f9d52');
  wickets3(STUMP.x + 9);
  for (const f of fielders) {           // fielders leap to the height they guard
    const at = P(f.x, f.y);
    shadow(at[0], 0, f.r);
    limb([at[0], 0, 0], at, 1.5, 'rgba(255,255,255,.45)');    // shows where on the pitch they hover
    const p = project(at);
    if (p) add(p.z + 1, () => { g.fillStyle = 'rgba(230,57,70,.3)'; g.beginPath(); g.arc(p.x, p.y, f.r * p.s, 0, 7); g.fill(); });
    limb([at[0], at[1] + 8, 0], [at[0], at[1] - 14, 0], 11, '#9d0208');
    limb([at[0], at[1] + 5, -f.r * 0.7], [at[0], at[1] + 5, f.r * 0.7], 5, '#9d0208');
    sphere([at[0], at[1] + 17, 0], 8, '#c68642');
  }
  batter3('#f8f9fa');
  person(850, 0, '#457b9d', '');
  if (ball) ball3(P(ball.x, ball.y));
  flush();
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(12, 12, 230, 36);
  text(`Runs ${score}    Best ${best}`, 127, 37, 18);
  if (state === 'title') text('Click to play', W / 2, 140, 40, '#fff');
  else if (msg) text(msg, W / 2, 110, 44, '#fff');
  if (state === 'over') text('Click to bat again', W / 2, 160, 24, '#fff');
};

// ---------- 2 players and career ----------
function duoCamera() {
  if (!duo || duo.phase !== 'live' || !duo.map) return look([-90, 300, 930], [500, 100, 0]);
  const m = duo.map, x = m.x * M, z = m.y * M;
  // behind the pitch, turned towards the ball
  look([CENTRE.x * M - 420 - Math.max(0, 200 - x) * 0.5, 520, 900 + Math.max(0, z) * 0.6], [(x + CENTRE.x * M) / 2, 40, z / 2]);
}

duoDraw = function () {
  duoCamera();
  const ground = GROUNDS[save.ground];
  world(ground.sky, ground.grass);
  wickets3(STUMP.x + 9); wickets3(585);
  if (!duo) { flush(); text('2 players: click to start', W / 2, 140, 36); return; }
  const on = duo.striker, off = 1 - on;
  const name = i => duo.cfg.solo ? (i === on ? 'You' : 'Partner') : `P${i + 1}`;
  const moved = duo.running || (['live', 'result', 'over'].includes(duo.phase) && (duo.done || duo.progress));
  if (moved) {
    // the two batters run in separate lanes so they do not overlap
    const p = duo.progress, swing = Math.sin(p * 18) || 0.6;
    person(NEAR_X + 30 + (FAR_X - NEAR_X - 130) * p, 38, COLOURS[on], name(on), swing);
    person(FAR_X - 100 - (FAR_X - NEAR_X - 130) * p, -38, COLOURS[off], name(off), swing);
  } else {
    batter3(COLOURS[on]);
    label3(name(on), P(body.head.x, body.head.y - 24));
    person(540, -38, COLOURS[off], name(off));
  }
  const d = duo.delivery;
  if (d && duo.phase === 'runup') {
    const left = Math.max(duo.t / duo.runup, 0);
    person(620 + left * (d.kind === 'Pacer' ? 360 : 150), 22, '#457b9d', d.kind, Math.sin(left * 30));
  } else person(630, 40, '#457b9d', d ? d.kind : '');
  if (duo.phase === 'live') {
    for (const f of duo.field) person(f.x * M, f.y * M, f.role ? '#1d3557' : '#e63946', '', 0.5, 1.2);
    const m = duo.map, at = [m.x * M, m.z * M + R, m.y * M];
    duo.trail.forEach((p, i) => { if (i % 8 === 0) { const s = project([p.x * M, 3, p.y * M]); if (s) add(s.z, () => dot(s.x, s.y, 2.5, duo.shot && duo.shot.label === 'Perfect' ? '#ffd000' : '#fff')); } });
    ball3(at, 12);
  }
  if (ball) ball3(P(ball.x, ball.y));
  flush();
  hud(on);
};

function hud(on) {
  const d = duo.delivery, c = duo.cfg, goal = c.target ? `/${c.target}` : '';
  drawMap();
  g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(12, 12, 430, 36);
  text(`Runs ${duo.score}${goal}   Wickets ${duo.wickets}/${c.wickets}   Overs ${Math.floor(duo.balls / 6)}.${duo.balls % 6}${c.overs ? '/' + c.overs : ''}`, 227, 37, 18);
  if (duo.bonus) text(`Bonus ${duo.bonus}`, 500, 37, 18);
  if (d) text(`${d.kind}: ${d.name}, ${d.speed} km/h`, 340, 76, 20);
  if (duo.shot) text(`Timing: ${duo.shot.label} ${Math.round(duo.shot.quality * 100)}%`, 340, 104, 18, duo.shot.label === 'Perfect' ? '#ffd000' : '#fff');
  if (duo.phase === 'ready') text(c.solo ? `${c.name}: click when ready` : `Player ${on + 1} on strike: click when ready`, 340, 150, 28);
  if (duo.phase === 'live') {
    const waiting = duo.calls[0] ? 'P1 says run. Player 2?' : duo.calls[1] ? 'P2 says run. Player 1?' : '';
    text(duo.running ? `Running! ${duo.done} done` : waiting || `Run? ${duo.done} done`, 340, 140, 28);
  }
  if (duo.msg && (duo.phase === 'result' || duo.phase === 'over')) text(duo.msg, 340, 140, 36);
  if (duo.comment && duo.phase !== 'live') text(duo.comment, 340, 180, 20);
  if (duo.phase !== 'live') text('Tap map to aim', 780, 270, 13);
  if (duo.phase === 'over') {
    g.fillStyle = 'rgba(10,20,40,.92)'; g.fillRect(180, 160, 540, 310);
    text(`${duo.verdict}. Click ${c.league ? 'for the league' : 'to play again'}`.replace('!.', '!'), 450, 192, 22);
    drawWagon();
  }
}
soloCamera();
