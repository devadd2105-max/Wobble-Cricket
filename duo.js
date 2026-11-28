'use strict';
// Two-player mode: two batters, running between the wickets, and a top-down field.
// Field units are metres. The striker's stumps are at (0,0), the bowler's at (20,0).
const PITCH = 20, ROPE = 65, CENTRE = { x: 10, y: 0 };
const RUN_TIME = 1.45, WICKETS = 3, THROW_SPEED = 30, CHASE_SPEED = 6.5;
const NEAR_X = 105, FAR_X = 640;     // on-screen crease positions
const REACH = 18, REACH_SPEED = 70, STUMP_HALF = 11;
let swingZ = 0;                       // how far the batter has moved across
const DELIVERIES = [
  // type, bowler, speed range (km/h), where it pitches, sideways kick after bounce
  { name: 'Good length', kind: 'Pacer', kmh: [130, 148], pitch: [250, 330], skid: 1, kick: 1, seam: 6 },
  { name: 'Yorker', kind: 'Pacer', kmh: [132, 150], pitch: [140, 175], skid: 1, kick: 1 },
  { name: 'Bouncer', kind: 'Pacer', kmh: [128, 145], pitch: [450, 520], skid: 1, kick: 1.15 },
  { name: 'Off break', kind: 'Spinner', kmh: [80, 95], pitch: [230, 320], skid: 1.25, kick: 1, turn: -14 },
  { name: 'Leg break', kind: 'Spinner', kmh: [75, 90], pitch: [230, 320], skid: 0.75, kick: 1.2, turn: 15 },
  { name: 'Flighted', kind: 'Spinner', kmh: [68, 80], pitch: [260, 360], skid: 0.85, kick: 1.1, turn: -9 },
  { name: 'Outswinger', kind: 'Pacer', kmh: [128, 142], pitch: [240, 320], skid: 1, kick: 1, swing: -220, air: 90 },
  { name: 'Inswinging yorker', kind: 'Pacer', kmh: [132, 146], pitch: [140, 175], skid: 1, kick: 1, swing: 220, air: -90 },
  { name: 'Slower bouncer', kind: 'Pacer', kmh: [100, 112], pitch: [430, 500], skid: 1, kick: 1.15 }
];

let duo = null;
const rand = (a, b) => a + Math.random() * (b - a);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function fieldSpots(n, rng = Math.random) {
  const rand = (a, b) => a + rng() * (b - a);
  const list = [];
  for (let i = 0; i < n; i++) {
    const a = (i + 0.5) / n * Math.PI * 2 + rand(-0.25, 0.25), r = i % 2 ? rand(20, 32) : rand(38, 56);
    list.push({ x: CENTRE.x + Math.cos(a) * r, y: Math.sin(a) * r });
  }
  // the bowler and wicketkeeper always field too
  list.push({ x: PITCH - 2, y: 2, role: 'bowler' }, { x: -4, y: 0, role: 'keeper' });
  return list;
}

function duoNew(cfg = {}) {
  cfg = { wickets: WICKETS, ...cfg };
  duo = { cfg, recent: [], timing: {}, outs: {}, rule: null, wind: newWind(cfg.seed === undefined ? Math.random : mulberry(cfg.seed + 7)), history: [], slogs: 0, wheel: [], bonus: 0, comment: '', zone: 0, shot: null, phase: 'ready', score: 0, wickets: 0, balls: 0, striker: 0, msg: '', t: 0, field: [] };
  duoReset();
  startOver();
}

// Get ready for the next delivery
function duoReset() {
  duo.map = null; duo.trail = []; duo.progress = 0; duo.running = false; duo.target = 0; duo.done = 0;
  duo.calls = [0, 0]; duo.delivery = null; ball = null; duo.shot = null; swingZ = 0;
  duo.zone = Math.random() * Math.PI * 2 - Math.PI;
  duo.returning = false; duo.dived = false; duo.clock = 0; duo.tapAt = -9;
  const c = duo.cfg;
  duo.fewest = Math.min(duo.fewest ?? 9, fielderCount);
  duo.field = fieldSpots(fielderCount, c.challenge ? mulberry(c.seed + 101 + duo.balls) : Math.random);
  if (!c.challenge) setField();
  syncButtons();
}

function duoClick() {
  if (aimClick()) return;
  if (aerial) return;
  if (!duo) return duoNew();
  if (duo.phase === 'over' && duo.t <= 0) {
    if (duo.cfg.league) return document.getElementById('careerBtn').click();
    if (duo.cfg.rng) duo.cfg.rng = mulberry(duo.cfg.seed);
    return duoNew(duo.cfg);
  }
  if (duo.phase !== 'ready') return;
  startOver();
  const d = bowlerMood(chooseDelivery());
  duo.delivery = d;
  duo.phase = 'runup'; duo.msg = '';
  duo.t = d.kind === 'Pacer' ? 1.8 : 1.3;
  duo.runup = duo.t;
}

function release() {
  const d = duo.delivery;
  const pace = 280 + (d.speed - 68) * 3.6;
  const bounceX = d.bounceAt, x = 640, y = 270, t = (x - bounceX) / pace;
  const z = 22, line = d.line || 0, air = d.air || 0;       // z is the line: + is the off side
  ball = { x, y, vx: -pace, vy: (GROUND - R - y - 0.5 * GRAV * t * t) / t, z, vz: (line - z - 0.5 * air * t * t) / t, az: air, hit: false, bounced: false, cool: 0 };
  duo.phase = 'bowl';
}

// The ball in the side view, until it is hit, missed or hits the stumps
function stepDelivery(dt) {
  ball.vy += (GRAV + (ball.bounced ? 0 : duo.delivery.swing * Math.sin(ball.x / 90))) * dt;
  ball.x += ball.vx * dt; ball.y += ball.vy * dt;
  if (!ball.bounced) ball.vz = (ball.vz || 0) + (ball.az || 0) * dt;
  ball.z = (ball.z || 0) + (ball.vz || 0) * dt;
  // the batter reaches across to the line, but late movement can beat him
  if (ball.x < 520) swingZ += Math.max(-REACH_SPEED * dt, Math.min(REACH_SPEED * dt, Math.max(-REACH, Math.min(REACH, ball.z)) - swingZ));
  if (Math.abs(ball.z - swingZ) < 12) collideBat(dt);
  if (ball.hit) return launch();
  if (ball.y > GROUND - R) {
    ball.y = GROUND - R; ball.vy *= -0.62 * duo.delivery.kick;
    if (!ball.bounced) {
      ball.vx *= duo.delivery.skid;
      // off the pitch it heads for its line at the batter, moved sideways by any turn or seam
      const target = Math.max(-26, Math.min(26, (duo.delivery.line || 0) + (duo.delivery.deviate || 0)));
      ball.vz = (target - (ball.z || 0)) / Math.max(0.08, (ball.x - 200) / -ball.vx);
    }
    ball.bounced = true;
  }
  if (ball.x < STUMP.x + STUMP.w + R && ball.x > STUMP.x - R && ball.y > STUMP.top - R && Math.abs(ball.z) < STUMP_HALF + R) return wicket('Bowled!');
  if (ball.x < -R) return deadBall('Missed: dot ball');
}

// Turn the side-view hit into a 3D shot across the field
function launch() {
  const s = shotFrom(ball);
  duo.shot = s;
  duo.timing[s.label] = (duo.timing[s.label] || 0) + 1;
  crack(s.dir, s.quality);
  if (opts.loft) duo.slogs++;
  const flat = s.speed * Math.cos(s.lift);
  duo.map = { x: 1, y: 0, z: 1, vx: flat * Math.cos(s.dir), vy: flat * Math.sin(s.dir), vz: s.speed * Math.sin(s.lift),
    bounced: false, held: null, hold: 0, throwTo: null, react: 0.45 };
  duo.trail = []; duo.phase = 'live'; ball = null;
  syncButtons();
}

function call(player, n) {
  if (!duo || mode !== 'duo' || duo.phase !== 'live' || duo.returning) return;
  if (duo.running && duo.clock - duo.tapAt < 0.4) return;   // a double tap is one call
  duo.calls[player] = n;
  const [a, b] = duo.calls;
  if (duo.cfg.solo || (a && b)) {     // both agreed: if they differ, take the safer number
    const more = duo.cfg.solo ? n : Math.min(a, b);
    // calling again while running adds to the plan, up to three more
    duo.target = duo.running ? Math.min(duo.target + more, duo.done + 3) : duo.done + more;
    duo.running = true; duo.calls = [0, 0]; duo.tapAt = duo.clock;
  }
  syncButtons();
}

function stepRunning(dt) {
  if (!duo.running) return;
  const step = dt / (RUN_TIME * bat().run * (1 - 0.05 * stat('Running')));
  if (duo.returning) {
    duo.progress -= step;
    if (duo.progress <= 0) { duo.progress = 0; duo.running = duo.returning = false; syncButtons(); }
    return;
  }
  duo.progress += step;
  if (duo.progress >= 1) {
    duo.progress = 0; duo.dived = false; duo.done++; duo.striker = 1 - duo.striker; // they have swapped ends
    if (duo.done >= duo.target) { duo.running = false; syncButtons(); }
  }
}

function stepField(dt) {
  const m = duo.map;
  duo.clock += dt;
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
  if (m.z > 0.05) { m.vx += duo.wind.x * dt; m.vy += duo.wind.y * dt; }
  m.x += m.vx * dt; m.y += m.vy * dt;
  m.vz -= 9.8 * dt; m.z += m.vz * dt;
  if (m.z <= 0) {
    m.z = 0; m.bounced = true;
    m.vz = m.vz < -2 ? -m.vz * 0.45 : 0;
    const f = Math.pow(opts.weather === 'Dew' ? 0.84 : 0.72, dt);       // grass slows the rolling ball
    m.vx *= f; m.vy *= f;
  }
  duo.trail.push({ x: m.x, y: m.y });
  if (dist(m, CENTRE) >= ropeAt(Math.atan2(m.y, m.x - CENTRE.x))) {
    const runs = m.bounced && !(duo.rule && duo.rule.allSix) ? 4 : 6;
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
    const d = dist(f, m), step = Math.min(CHASE_SPEED * (duo.rule && duo.rule.chase || 1) * dt, d);
    if (d > 0) { f.x += (m.x - f.x) / d * step; f.y += (m.y - f.y) / d * step; }
  }
  const f = near[0];
  if (dist(f, m) < (m.bounced ? 1.6 : 2.8) && m.z < 2.6) {
    if (!m.bounced) { duo.done = 0; return wicket('Caught!'); }
    m.held = f; m.hold = 0.7; m.x = f.x; m.y = f.y; m.z = 1;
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
  if (duo.running) {
    // now and then the throw misses the stumps and runs away for an overthrow
    if (Math.random() < 0.1) { duo.score += 1; return deadBall('Overthrow! +1'); }
    return wicket('Run out!');
  }
  deadBall(`${duo.done} run${duo.done === 1 ? '' : 's'}`);
}

function wicket(why) {
  duo.score += duo.done;               // completed runs still count on a run out
  duo.outs[why] = (duo.outs[why] || 0) + 1;
  duo.wickets++; duo.running = false; duo.progress = 0;
  finishBall(why);
}
function deadBall(why) { duo.score += duo.done; finishBall(why); }

function finishBall(why) {
  const before = duo.before || 0;
  duo.before = duo.score;
  if (duo.rule && duo.rule.offOnly && duo.map && duo.map.y < 0 && duo.score > before) { duo.score = before; why = 'Leg side: no runs'; }
  if (duo.map) {
    const runs = duo.score - before;
    duo.wheel.push({ x: duo.map.x, y: duo.map.y, runs });
    const angle = Math.atan2(duo.map.y, duo.map.x - CENTRE.x);
    if (duo.cfg.zones && runs && Math.abs(Math.atan2(Math.sin(angle - duo.zone), Math.cos(angle - duo.zone))) < 0.5) {
      duo.bonus += runs * 2; why += '  Zone x3!';
    }
  }
  duo.recent.push(duo.score - before);
  commentate(why, before);
  duo.balls++;
  if (duo.balls % 6 === 0) { duo.striker = 1 - duo.striker; why += '  (end of over)'; }
  const c = duo.cfg;
  const over = duo.wickets >= c.wickets || (c.overs && duo.balls >= c.overs * 6) || (c.target && duo.score >= c.target);
  duo.msg = why; duo.phase = over ? 'over' : 'result'; duo.t = 1.8;
  if (over) duo.verdict = matchResult();
  syncButtons();
}

function duoUpdate(dt) {
  if (!duo) return;
  if (duo.phase !== 'bowl') swingZ *= Math.pow(0.02, dt);
  const n = Math.max(1, Math.round(dt * 60 * STEPS)), h = dt / n;
  for (let i = 0; i < n; i++) {
    stepBody(h); stepBat(h);
    if (duo.phase === 'bowl') stepDelivery(h);
    else if (duo.phase === 'live') stepField(h);
  }
  if (duo.phase === 'runup' || duo.phase === 'result' || duo.phase === 'over') duo.t -= dt;
  if (duo.phase === 'runup') { duo.strikerAtStart = duo.striker; if (duo.t <= 0) release(); }
  if (duo.phase === 'result' && duo.t <= 0) { duo.phase = 'ready'; duoReset(); }
}

let duoDraw = () => {};   // replaced by render3d.js

function drawMap() {
  const cx = 780, cy = 120, k = 105 / ROPE;
  const at = p => [cx + (p.x - CENTRE.x) * k, cy + p.y * k];
  dot(cx, cy, 112, 'rgba(0,0,0,.55)'); dot(cx, cy, 105, '#4f9d52');
  g.fillStyle = '#d9b98a'; g.fillRect(cx - 17, cy - 3, 34, 6);
  g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, 105, 0, 7); g.stroke();
  if (duo.cfg.zones) {
    g.fillStyle = 'rgba(255,224,102,.45)'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 105, duo.zone - 0.5, duo.zone + 0.5); g.fill();
  }
  line(cx - 17, cy, cx - 17 + Math.cos(opts.aim) * 40, cy + Math.sin(opts.aim) * 40, 3, '#00e5ff');
  if (duo.trail.length > 1) {
    g.strokeStyle = duo.shot && duo.shot.label === 'Perfect' ? '#ffd000' : '#fff'; g.beginPath(); g.moveTo(...at(duo.trail[0]));
    for (const p of duo.trail) g.lineTo(...at(p));
    g.stroke();
  }
  for (const f of duo.field) dot(...at(f), 4, f.role ? '#1d3557' : '#e63946');
  if (duo.map) {
    dot(...at(duo.map), 3 + Math.min(duo.map.z / 4, 4), '#fff');
    text(`${Math.round(dist(duo.map, CENTRE))} m out, ${duo.map.z.toFixed(1)} m high`, cx, 250, 14, '#14213d');
  }
}

function aimClick() {
  if (Math.hypot(pointer.x - 812, pointer.y - 88) > 81) return false;
  opts.aim = Math.atan2(pointer.y - 88, pointer.x - 800);
  return true;
}

const runButtons = () => Array.from(document.querySelectorAll('button[data-p]'));
function syncButtons() {
  // the run buttons appear once the ball has been hit
  document.getElementById('runs').classList.toggle('waiting', !duo || duo.phase !== 'live');
  for (const b of runButtons()) {
    b.disabled = !duo || duo.phase !== 'live';
    b.className = duo && duo.calls[+b.dataset.p] === +b.dataset.n ? 'on' : '';
  }
}

const el = id => document.getElementById(id);
function setMode(next, quiet) {
  mode = next; duo = null; ball = null; state = 'title'; msg = ''; score = 0;
  el('solo').className = next === 'solo' ? 'on' : '';
  el('duo').className = next === 'duo' ? 'on' : '';
  el('runs').hidden = el('help').hidden = next !== 'duo';
  loadBest(); placeFielders(); syncButtons();
  el('share').hidden = true;
}
for (const b of document.querySelectorAll('button[data-c]')) b.addEventListener('pointerdown', () => cancelRun());
addEventListener('keydown', e => { if ((e.key === '3' || e.key === '8') && !e.repeat) cancelRun(); });
el('solo').addEventListener('click', () => setMode('solo'));
el('duo').addEventListener('click', () => setMode('duo'));
el('fielders').addEventListener('input', () => { // game.js updates the count first
  if (duo && duo.phase === 'ready') {
    duo.fewest = duo.balls ? Math.min(duo.fewest, fielderCount) : fielderCount;
    duo.field = fieldSpots(fielderCount);
  }
});
for (const b of runButtons()) b.addEventListener('pointerdown', () => call(+b.dataset.p, +b.dataset.n));
addEventListener('keydown', e => {
  const k = { 1: [0, 1], 2: [0, 2], 9: [1, 1], 0: [1, 2] }[e.key];
  if (k && !e.repeat) call(...k);
});
syncButtons();
