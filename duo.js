'use strict';
// Two-player mode: two batters, running between the wickets, and a top-down field.
// Field units are metres. The striker's stumps are at (0,0), the bowler's at (20,0).
const PITCH = 20, ROPE = 65, CENTRE = { x: 10, y: 0 };
const RUN_TIME = 1.7, WICKETS = 3, THROW_SPEED = 30, CHASE_SPEED = 6.5;
const COLOURS = ['#f8f9fa', '#ffb703'];
const NEAR_X = 105, FAR_X = 640;     // on-screen crease positions
const DELIVERIES = [
  // type, bowler, speed range (km/h), where it pitches, sideways kick after bounce
  { name: 'Good length', kind: 'Pacer', kmh: [130, 148], pitch: [250, 330], skid: 1, kick: 1 },
  { name: 'Yorker', kind: 'Pacer', kmh: [132, 150], pitch: [140, 175], skid: 1, kick: 1 },
  { name: 'Bouncer', kind: 'Pacer', kmh: [128, 145], pitch: [450, 520], skid: 1, kick: 1.15 },
  { name: 'Off break', kind: 'Spinner', kmh: [80, 95], pitch: [230, 320], skid: 1.25, kick: 1 },
  { name: 'Leg break', kind: 'Spinner', kmh: [75, 90], pitch: [230, 320], skid: 0.75, kick: 1.2 },
  { name: 'Flighted', kind: 'Spinner', kmh: [68, 80], pitch: [260, 360], skid: 0.85, kick: 1.1 }
];

let duo = null;
const rand = (a, b) => a + Math.random() * (b - a);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function fieldSpots(n) {
  const list = [];
  for (let i = 0; i < n; i++) {
    const a = (i + 0.5) / n * Math.PI * 2 + rand(-0.25, 0.25), r = i % 2 ? rand(20, 32) : rand(38, 56);
    list.push({ x: CENTRE.x + Math.cos(a) * r, y: Math.sin(a) * r });
  }
  // the bowler and wicketkeeper always field too
  list.push({ x: PITCH - 2, y: 2, role: 'bowler' }, { x: -4, y: 0, role: 'keeper' });
  return list;
}

function duoNew() {
  duo = { phase: 'ready', score: 0, wickets: 0, balls: 0, striker: 0, msg: '', t: 0, field: fieldSpots(fielderCount) };
  duoReset();
}

// Get ready for the next delivery
function duoReset() {
  duo.map = null; duo.trail = []; duo.progress = 0; duo.running = false; duo.target = 0; duo.done = 0;
  duo.calls = [0, 0]; duo.delivery = null; ball = null;
  duo.field = fieldSpots(fielderCount);
  syncButtons();
}

function duoClick() {
  if (!duo || (duo.phase === 'over' && duo.t <= 0)) return duoNew();
  if (duo.phase !== 'ready') return;
  const d = DELIVERIES[Math.floor(Math.random() * DELIVERIES.length)];
  duo.delivery = { ...d, speed: Math.round(rand(...d.kmh)) };
  duo.phase = 'runup'; duo.msg = '';
  duo.t = d.kind === 'Pacer' ? 1.8 : 1.3;
  duo.runup = duo.t;
}

function release() {
  const d = duo.delivery;
  const pace = 280 + (d.speed - 68) * 3.6;
  const bounceX = rand(...d.pitch), x = 640, y = 270, t = (x - bounceX) / pace;
  ball = { x, y, vx: -pace, vy: (GROUND - R - y - 0.5 * GRAV * t * t) / t, hit: false, bounced: false, cool: 0 };
  duo.phase = 'bowl';
}

// The ball in the side view, until it is hit, missed or hits the stumps
function stepDelivery(dt) {
  ball.vy += GRAV * dt;
  ball.x += ball.vx * dt; ball.y += ball.vy * dt;
  collideBat(dt);
  if (ball.hit) return launch();
  if (ball.y > GROUND - R) {
    ball.y = GROUND - R; ball.vy *= -0.62 * duo.delivery.kick;
    if (!ball.bounced) ball.vx *= duo.delivery.skid;
    ball.bounced = true;
  }
  if (ball.x < STUMP.x + STUMP.w + R && ball.x > STUMP.x - R && ball.y > STUMP.top - R) return wicket('Bowled!');
  if (ball.x < -R) return deadBall('Missed: dot ball');
}

// Turn the side-view hit into a 3D shot across the field
function launch() {
  const speed = Math.min(31, Math.hypot(ball.vx, ball.vy) / 38);
  const lift = Math.max(-0.2, Math.min(0.9, 0.8 * Math.atan2(-ball.vy, Math.abs(ball.vx))));
  // meeting the ball early or late changes the direction, plus a little luck
  let dir = (ball.x - 210) / 90 + rand(-1.2, 1.2);
  if (ball.vx < 0) dir += Math.PI;
  const flat = speed * Math.cos(lift);
  duo.map = { x: 1, y: 0, z: 1, vx: flat * Math.cos(dir), vy: flat * Math.sin(dir), vz: speed * Math.sin(lift),
    bounced: false, held: null, hold: 0, throwTo: null, react: 0.45 };
  duo.trail = []; duo.phase = 'live'; ball = null;
  syncButtons();
}

function call(player, n) {
  if (!duo || mode !== 'duo' || duo.phase !== 'live' || duo.running) return;
  duo.calls[player] = n;
  const [a, b] = duo.calls;
  if (a && b) {                       // both agreed: if they differ, take the safer number
    duo.running = true; duo.target = duo.done + Math.min(a, b); duo.calls = [0, 0];
  }
  syncButtons();
}

function stepRunning(dt) {
  if (!duo.running) return;
  duo.progress += dt / RUN_TIME;
  if (duo.progress >= 1) {
    duo.progress = 0; duo.done++; duo.striker = 1 - duo.striker; // they have swapped ends
    if (duo.done >= duo.target) { duo.running = false; syncButtons(); }
  }
}

function stepField(dt) {
  const m = duo.map;
  stepRunning(dt);
  if (m.throwTo) return stepThrow(dt);
  if (m.held) {
    m.hold -= dt;
    if (m.hold > 0) return;
    if (duo.running) {
      // the batter heading to the striker's end started at the bowler's end, and vice versa
      m.throwTo = { x: duo.progress < 0.5 ? 0 : PITCH, y: 0 };
    } else if (!duo.done && m.settle === undefined) {
      m.settle = 0.8;                  // a short chance to still call a run
    } else if ((m.settle = (m.settle ?? 0.8) - dt) <= 0) {
      deadBall(duo.done ? `${duo.done} run${duo.done > 1 ? 's' : ''}` : 'No run');
    }
    return;
  }
  m.x += m.vx * dt; m.y += m.vy * dt;
  m.vz -= 9.8 * dt; m.z += m.vz * dt;
  if (m.z <= 0) {
    m.z = 0; m.bounced = true;
    m.vz = m.vz < -2 ? -m.vz * 0.45 : 0;
    const f = Math.pow(0.5, dt);       // grass slows the rolling ball
    m.vx *= f; m.vy *= f;
  }
  duo.trail.push({ x: m.x, y: m.y });
  if (dist(m, CENTRE) >= ROPE) {
    const runs = m.bounced ? 4 : 6;
    duo.score += runs; duo.done = 0;   // a boundary replaces any runs being taken
    if (duo.running || duo.progress) { duo.running = false; duo.progress = 0; }
    duo.striker = duo.strikerAtStart;
    return finishBall(runs === 6 ? 'SIX!' : 'FOUR!');
  }
  m.react -= dt;
  if (m.react > 0) return;
  // the two closest fielders chase the ball
  const near = duo.field.slice().sort((a, b) => dist(a, m) - dist(b, m));
  for (const f of near.slice(0, 2)) {
    const d = dist(f, m), step = Math.min(CHASE_SPEED * dt, d);
    if (d > 0) { f.x += (m.x - f.x) / d * step; f.y += (m.y - f.y) / d * step; }
  }
  const f = near[0];
  if (dist(f, m) < (m.bounced ? 1.6 : 2.8) && m.z < 2.6) {
    if (!m.bounced) { duo.done = 0; return wicket('Caught!'); }
    m.held = f; m.hold = 0.5; m.x = f.x; m.y = f.y; m.z = 1;
  }
}

function stepThrow(dt) {
  const m = duo.map, end = m.throwTo, d = dist(m, end), step = THROW_SPEED * dt;
  if (d > step) {
    m.x += (end.x - m.x) / d * step; m.y += (end.y - m.y) / d * step;
    duo.trail.push({ x: m.x, y: m.y });
    return;
  }
  m.x = end.x; m.y = end.y;
  // stumps broken: anyone still running towards them is out
  if (duo.running) return wicket('Run out!');
  deadBall(`${duo.done} run${duo.done === 1 ? '' : 's'}`);
}

function wicket(why) {
  duo.score += duo.done;               // completed runs still count on a run out
  duo.wickets++; duo.running = false; duo.progress = 0;
  finishBall(why);
}
function deadBall(why) { duo.score += duo.done; finishBall(why); }

function finishBall(why) {
  duo.balls++;
  if (duo.balls % 6 === 0) { duo.striker = 1 - duo.striker; why += '  (end of over)'; }
  duo.msg = why; duo.phase = duo.wickets >= WICKETS ? 'over' : 'result'; duo.t = 1.8;
  syncButtons();
}

function duoUpdate(dt) {
  if (!duo) return;
  const h = dt / STEPS;
  for (let i = 0; i < STEPS; i++) {
    stepBody(h); stepBat(h);
    if (duo.phase === 'bowl') stepDelivery(h);
    else if (duo.phase === 'live') stepField(h);
  }
  if (duo.phase === 'runup' || duo.phase === 'result' || duo.phase === 'over') duo.t -= dt;
  if (duo.phase === 'runup') { duo.strikerAtStart = duo.striker; if (duo.t <= 0) release(); }
  if (duo.phase === 'result' && duo.t <= 0) { duo.phase = 'ready'; duoReset(); }
}

function runner(x, colour, label, swing) {
  line(x, 372, x - 12 * swing, GROUND, 8, colour); line(x, 372, x + 12 * swing, GROUND, 8, colour);
  line(x, 372, x, 322, 11, colour); dot(x, 306, 13, '#c68642');
  line(x, 335, x + 22, 365, 5, '#e9c46a');
  text(label, x, 282, 16, '#14213d');
}
function stumps(x) { for (let i = 0; i < 3; i++) line(x + i * 9, STUMP.top, x + i * 9, GROUND, 4, '#7a4b22'); }

function drawMap() {
  const cx = 780, cy = 120, k = 105 / ROPE;
  const at = p => [cx + (p.x - CENTRE.x) * k, cy + p.y * k];
  dot(cx, cy, 112, 'rgba(0,0,0,.55)'); dot(cx, cy, 105, '#4f9d52');
  g.fillStyle = '#d9b98a'; g.fillRect(cx - 17, cy - 3, 34, 6);
  g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, 105, 0, 7); g.stroke();
  if (duo.trail.length > 1) {
    g.strokeStyle = '#ffe066'; g.beginPath(); g.moveTo(...at(duo.trail[0]));
    for (const p of duo.trail) g.lineTo(...at(p));
    g.stroke();
  }
  for (const f of duo.field) dot(...at(f), 4, f.role ? '#1d3557' : '#e63946');
  if (duo.map) {
    dot(...at(duo.map), 3 + Math.min(duo.map.z / 4, 4), '#fff');
    text(`${Math.round(dist(duo.map, CENTRE))} m out, ${duo.map.z.toFixed(1)} m high`, cx, 250, 14, '#14213d');
  }
}

function duoDraw() {
  g.fillStyle = '#8ecae6'; g.fillRect(0, 0, W, GROUND);
  g.fillStyle = '#4f9d52'; g.fillRect(0, GROUND, W, H - GROUND);
  g.fillStyle = '#d9b98a'; g.fillRect(60, GROUND, 640, 12);
  stumps(STUMP.x); stumps(665);
  line(150, GROUND, 150, GROUND + 12, 3, '#fff'); line(FAR_X - 10, GROUND, FAR_X - 10, GROUND + 12, 3, '#fff');
  if (!duo) { text('2 players: click to start', W / 2, 220, 36, '#14213d'); return; }
  const on = duo.striker, off = 1 - on, name = i => `P${i + 1}`;
  if (duo.running || (duo.phase !== 'ready' && duo.phase !== 'runup' && duo.phase !== 'bowl' && (duo.done || duo.progress))) {
    const p = duo.progress, swing = Math.sin(p * 18) || 0.6;
    runner(NEAR_X + 30 + (FAR_X - NEAR_X - 60) * p, COLOURS[on], name(on), swing);
    runner(FAR_X - 30 - (FAR_X - NEAR_X - 60) * p, COLOURS[off], name(off), swing);
  } else {
    for (const [a, b] of bones) line(a.x, a.y, b.x, b.y, 9, COLOURS[on]);
    dot(body.head.x, body.head.y, 14, '#c68642');
    const bat = batLine();
    line(body.neck.x, body.neck.y + 6, bat.hx, bat.hy, 7, '#c68642');
    line(bat.ax, bat.ay, bat.bx, bat.by, BAT.width * 2, '#e9c46a');
    text(name(on), body.head.x, body.head.y - 22, 16, '#14213d');
    runner(FAR_X - 40, COLOURS[off], name(off), 0.6);
  }
  if (duo.delivery) {
    const d = duo.delivery;
    if (duo.phase === 'runup') {
      const left = Math.max(duo.t / duo.runup, 0);
      runner(670 + left * (d.kind === 'Pacer' ? 190 : 80), '#457b9d', d.kind, Math.sin(left * 30));
    } else runner(690, '#457b9d', d.kind, 0.6);
    text(`${d.kind}: ${d.name}, ${d.speed} km/h`, 340, 76, 20, '#14213d');
  }
  if (ball) dot(ball.x, ball.y, R, '#d00000');
  drawMap();
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(12, 12, 430, 36);
  text(`Runs ${duo.score}   Wickets ${duo.wickets}/${WICKETS}   Overs ${Math.floor(duo.balls / 6)}.${duo.balls % 6}`, 227, 37, 18);
  if (duo.phase === 'ready') text(`Player ${on + 1} on strike: click when ready`, 340, 150, 28, '#14213d');
  if (duo.phase === 'live') {
    const waiting = duo.calls[0] ? 'P1 says run. Player 2?' : duo.calls[1] ? 'P2 says run. Player 1?' : '';
    text(duo.running ? `Running! ${duo.done} done` : waiting || `Run? ${duo.done} done`, 340, 150, 28, '#14213d');
  }
  if (duo.msg && (duo.phase === 'result' || duo.phase === 'over')) text(duo.msg, 340, 150, 36, '#14213d');
  if (duo.phase === 'over') text(`All out for ${duo.score}. Click to play again`, 340, 200, 24, '#14213d');
}

const runButtons = () => Array.from(document.querySelectorAll('button[data-p]'));
function syncButtons() {
  for (const b of runButtons()) {
    b.disabled = !duo || duo.phase !== 'live' || duo.running;
    b.className = duo && duo.calls[+b.dataset.p] === +b.dataset.n ? 'on' : '';
  }
}

const el = id => document.getElementById(id);
function setMode(next) {
  mode = next; duo = null; ball = null; state = 'title'; msg = ''; score = 0;
  el('solo').className = next === 'solo' ? 'on' : '';
  el('duo').className = next === 'duo' ? 'on' : '';
  el('runs').hidden = el('help').hidden = next !== 'duo';
  placeFielders(); syncButtons();
}
el('solo').addEventListener('click', () => setMode('solo'));
el('duo').addEventListener('click', () => setMode('duo'));
el('fielders').addEventListener('input', () => { // game.js updates the count first
  if (duo && duo.phase === 'ready') duo.field = fieldSpots(fielderCount);
});
for (const b of runButtons()) b.addEventListener('pointerdown', () => call(+b.dataset.p, +b.dataset.n));
addEventListener('keydown', e => {
  const k = { 1: [0, 1], 2: [0, 2], 9: [1, 1], 0: [1, 2] }[e.key];
  if (k && !e.repeat) call(...k);
});
syncButtons();
