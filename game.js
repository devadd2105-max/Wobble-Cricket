'use strict';
const cv = document.getElementById('c'), g = cv.getContext('2d');
const W = 900, H = 500, GROUND = 440, GRAV = 900, R = 7, STEPS = 10;
const slider = document.getElementById('fielders'), countLabel = document.getElementById('count');
const STUMP = { x: 80, top: 370, w: 18 };
const BAT = { grip: 28, from: 8, len: 78, width: 7 };

let state = 'title', score = 0, best = 0, msg = '', wait = 0, balls = 0;
let fielderCount = 3;
const bestKey = () => fielderCount === 3 ? 'wobbleClassicBest' : 'wobbleBest' + fielderCount; // one best per setting
// the 2D Original is on the same site and saves 'wobbleBest', so carry an old best over once and then leave that name alone
try { if (localStorage.getItem('wobbleClassicBest') === null) localStorage.setItem('wobbleClassicBest', Number(localStorage.getItem('wobbleBest')) || 0); } catch (e) {}
function loadBest() { best = 0; try { best = Number(localStorage.getItem(bestKey())) || 0; } catch (e) {} }

const mouse = { x: 190, y: 420 };   // bat target in the swing plane
const pointer = { x: 0, y: 0 };       // pointer on the screen
let mode = 'solo';
let angle = 1.3, spin = 0;               // bat angle (radians) and angular speed
let ball = null, fielders = [];

// Ragdoll batter: points [x, y, restX, restY, oldX, oldY, stiffness]
const pt = (x, y, k) => ({ x, y, rx: x, ry: y, ox: x, oy: y, k });
const body = {
  head: pt(135, 292, 60), neck: pt(133, 316, 90), hip: pt(128, 372, 140),
  kneeL: pt(116, 405, 90), footL: pt(110, 440, 400), kneeR: pt(148, 405, 90), footR: pt(158, 440, 400)
};
const bones = [['head','neck'], ['neck','hip'], ['hip','kneeL'], ['kneeL','footL'], ['hip','kneeR'], ['kneeR','footR']]
  .map(([a, b]) => [body[a], body[b], Math.hypot(body[a].x - body[b].x, body[a].y - body[b].y)]);

function stepBody(dt) {
  for (const p of Object.values(body)) {
    const vx = (p.x - p.ox) * 0.985, vy = (p.y - p.oy) * 0.985;
    p.ox = p.x; p.oy = p.y;
    p.x += vx + (p.rx - p.x) * p.k * dt * dt;
    p.y += vy + (p.ry - p.y) * p.k * dt * dt;
  }
  body.neck.x += spin * dt * 0.25;       // a hard swing drags the body with it
  for (const [a, b, len] of bones) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = (d - len) / d / 2;
    a.x += dx * f; a.y += dy * f; b.x -= dx * f; b.y -= dy * f;
  }
}

function stepBat(dt) {
  const target = Math.atan2(mouse.y - body.neck.y, mouse.x - body.neck.x);
  const diff = Math.atan2(Math.sin(target - angle), Math.cos(target - angle));
  spin += (diff * 260 - spin * 18) * dt; // spring + damping gives the bat weight
  spin = Math.max(-22, Math.min(22, spin));
  angle += spin * dt;
}

function batLine() {
  const c = Math.cos(angle), s = Math.sin(angle);
  const hx = body.neck.x + c * BAT.grip, hy = body.neck.y + 8 + s * BAT.grip;
  return { hx, hy, ax: hx + c * BAT.from, ay: hy + s * BAT.from, bx: hx + c * BAT.len, by: hy + s * BAT.len };
}

function newBall() {
  balls++;
  const pace = 430 + Math.random() * 130 + Math.min(balls * 6, 150);
  const bounceX = 220 + Math.random() * 170;
  // Solve a throw that first pitches at bounceX
  const x = 840, y = 280, t = (x - bounceX) / pace;
  const vy = (GROUND - R - y - 0.5 * GRAV * t * t) / t;
  ball = { x, y, vx: -pace, vy, hit: false, bounced: false, cool: 0 };
}

function placeFielders() {
  fielders = [];
  // one column per fielder, so they spread out however many there are
  const gap = 460 / Math.max(fielderCount, 1);
  for (let i = 0; i < fielderCount; i++) {
    fielders.push({ x: 360 + i * gap + Math.random() * gap, y: 120 + Math.random() * 260, r: fielderCount > 6 ? 20 : 26 });
  }
}

function start() { score = 0; balls = 0; msg = ''; placeFielders(); state = 'play'; wait = 0.8; ball = null; }

function out(why) {
  state = 'over'; msg = why; wait = 0.8;
  if (score > best) { best = score; try { localStorage.setItem(bestKey(), best); } catch (e) {} }
}

function setFielders() {
  fielderCount = Number(slider.value); countLabel.textContent = fielderCount;
  if (mode === 'duo') return;       // duo.js moves its own fielders between balls
  loadBest(); score = 0; ball = null; msg = ''; state = 'title'; placeFielders();
}

function endBall(runs, text) {
  score += runs; msg = text; ball = null; wait = 1.1;
  if (runs) placeFielders();
}

function collideBat(dt) {
  if (ball.cool > 0) { ball.cool -= dt; return; }
  const b = batLine(), dx = b.bx - b.ax, dy = b.by - b.ay;
  const t = Math.max(0, Math.min(1, ((ball.x - b.ax) * dx + (ball.y - b.ay) * dy) / (dx * dx + dy * dy)));
  const px = b.ax + dx * t, py = b.ay + dy * t;
  let nx = ball.x - px, ny = ball.y - py;
  const d = Math.hypot(nx, ny);
  if (d > R + BAT.width || d === 0) return;
  nx /= d; ny /= d;
  // velocity of the bat at the contact point
  const ux = -(py - body.neck.y - 8) * spin, uy = (px - body.neck.x) * spin;
  const rel = (ball.vx - ux) * nx + (ball.vy - uy) * ny;
  if (rel < 0) {
    ball.vx -= 1.65 * rel * nx; ball.vy -= 1.65 * rel * ny;
    const sp = Math.hypot(ball.vx, ball.vy);
    if (sp > 1400) { ball.vx *= 1400 / sp; ball.vy *= 1400 / sp; }
    ball.hit = true; ball.bounced = false; ball.cool = 0.06; ball.t = t;
  }
  ball.x = px + nx * (R + BAT.width); ball.y = py + ny * (R + BAT.width);
}

function stepBall(dt) {
  ball.vy += GRAV * dt;
  ball.x += ball.vx * dt; ball.y += ball.vy * dt;
  collideBat(dt);
  if (ball.y > GROUND - R) {
    ball.y = GROUND - R; ball.vy *= -0.62; ball.vx *= 0.9; ball.bounced = true;
  }
  if (ball.x < STUMP.x + STUMP.w + R && ball.x > STUMP.x - R && ball.y > STUMP.top - R) return out('Bowled!');
  if (ball.hit && !ball.bounced) {
    for (const f of fielders) {
      if (Math.hypot(ball.x - f.x, ball.y - f.y) < f.r + R) return out('Caught!');
    }
  }
  if (ball.x > W + R) {
    if (!ball.hit) return endBall(0, 'Missed');
    return ball.bounced ? endBall(4, 'FOUR!') : endBall(6, 'SIX!');
  }
  const stopped = ball.hit && ball.bounced && Math.abs(ball.vx) < 40;
  if (stopped || ball.x < -R || ball.y < -600) {
    if (!ball.hit) return endBall(0, 'Dot ball');
    const runs = ball.x > 600 ? 3 : ball.x > 380 ? 2 : 1;
    return endBall(runs, runs + (runs > 1 ? ' runs' : ' run'));
  }
}

function update(dt) {
  const n = Math.max(1, Math.round(dt * 60 * STEPS)), h = dt / n;
  for (let i = 0; i < n; i++) {
    stepBody(h); stepBat(h);
    if (state === 'play' && ball) stepBall(h);
  }
  if (wait > 0) wait -= dt;
  else if (state === 'play' && !ball) { msg = ''; newBall(); }
}

function line(x1, y1, x2, y2, w, col) {
  g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round';
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
}
function dot(x, y, r, col) { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
function text(s, x, y, size, col = '#fff') {
  g.fillStyle = col; g.font = `bold ${size}px system-ui,sans-serif`; g.textAlign = 'center'; g.fillText(s, x, y);
}

let draw = () => {};   // replaced by render3d.js

function aim(e) {
  const r = cv.getBoundingClientRect();
  pointer.x = (e.clientX - r.left) * W / r.width;
  pointer.y = (e.clientY - r.top) * H / r.height;
  if (mode === 'duo') return aim3(pointer.x, pointer.y);
  const hit = play3.camera === 'broadcast' ? { x: pointer.x, y: pointer.y } : planePoint(pointer.x, pointer.y);
  if (hit) Object.assign(mouse, hit);
}
cv.addEventListener('pointermove', aim);
cv.addEventListener('pointerdown', e => {
  if (paused) return;
  aim(e);
  if (mode === 'duo') return duoClick();
  if (state === 'title' || (state === 'over' && wait <= 0)) start();
});

slider.addEventListener('input', setFielders);
setFielders();

// Physics always advances in 1/120 s steps, so high refresh screens are smooth and every device plays the same
const TICK = 1 / 120;
let last = 0, owed = 0;
let paused = false, freeze = 0;     // the pause menu, and the tiny hit-stop when bat meets ball
function tickReset() { owed = 0; }
function tick(dt) {
  owed += dt;
  while (owed > TICK - 1e-6) {
    if (mode === 'duo') duoUpdate(TICK); else update(TICK);
    owed -= TICK;
  }
}
let slow = 0, frames = 0, longRun = 0; // smoothed time between frames, in ms; long frames in a row
function loop(t) {
  const gap = t - last;
  longRun = gap > 100 ? longRun + 1 : 0;
  // a few frozen frames (loading, switching tabs) are not a slow device; a long run of them is
  if (last && gap < 2000 && (!longRun || longRun > 5)) slow = slow ? slow * 0.95 + gap * 0.05 : gap;     // 2 s or more is a sleeping tab
  frames++;
  // under about 40 frames a second; a device that is crawling is not made to wait 90 frames
  if ((frames > 90 && slow > 25 || frames > 10 && slow > 250) && GL.ok && !GL.isLow()) GL.setLow(true);
  let dt = Math.min((t - last) / 1000 || 0, 0.1);   // a hidden tab never fast-forwards the match
  last = t;
  if (freeze > 0) { const held = Math.min(freeze, dt); freeze -= held; dt -= held; }
  if (!paused) { if (replay) replayStep(dt); else tick(dt); }
  if (mode === 'duo') duoDraw(); else draw();
  requestAnimationFrame(loop);
}
// start once every script has loaded, so the first frame cannot arrive too early
addEventListener('load', () => requestAnimationFrame(loop));
