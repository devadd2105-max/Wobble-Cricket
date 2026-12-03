'use strict';
// Two-player mode: two batters, running between the wickets, and a top-down field.
// Field units are metres. The striker's stumps are at (0,0), the bowler's at (20,0).
const PITCH = 20, ROPE = 65, CENTRE = { x: 10, y: 0 };
const RUN_TIME = 1.45, WICKETS = 3, THROW_SPEED = 30, CHASE_SPEED = 6.5;
const DIVE_FROM = 0.72, DIVE_LUNGE = 0.14, DIVE_CRAWL = 0.3;
const NEAR_X = 105, FAR_X = 640;     // on-screen crease positions
let swingZ = 0;                       // how far off the middle of the blade, for working out the shot
let stance = null;                    // the batter in 3D (bat3d.js)
const stepKeys = new Set();           // footwork keys being held
let walkPad = null;                   // the movement pad: [right, up], each -1..1, while a finger is on it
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
  { name: 'Slower bouncer', kind: 'Pacer', kmh: [100, 112], pitch: [430, 500], skid: 1, kick: 1.15 },
  { name: 'Slower ball', kind: 'Pacer', kmh: [98, 112], pitch: [240, 320], skid: 0.9, kick: 1 },
  { name: 'Off cutter', kind: 'Pacer', kmh: [112, 126], pitch: [250, 320], skid: 1, kick: 1, turn: -11 }
];
// how unforgiving a delivery is to time: quick and full is hardest, slow and short is kindest. 1 is a middling ball.
const toughness = d => !d ? 1 : clamp((1 + (d.speed - 115) / 200) * (d.bounceAt <= 180 ? 1.12 : 1), 0.8, 1.3);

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
  duo = { cfg, card: [{ r: 0, b: 0 }, { r: 0, b: 0 }], stand: { r: 0, b: 0 }, marks: [], recent: [], timing: {}, outs: {}, rule: null, wind: newWind(cfg.seed === undefined ? Math.random : mulberry(cfg.seed + 7)), history: [], slogs: 0, wheel: [], bonus: 0, fours: 0, sixes: 0, streak: 0, bestShot: null, last: null, cue: null, party: null, did: {}, heads: [0, 0], comment: '', zone: 0, shot: null, phase: 'ready', score: 0, wickets: 0, balls: 0, striker: 0, msg: '', t: 0, field: [] };
  duoReset();
  startOver();
}

// Get ready for the next delivery
function duoReset() {
  duo.map = null; duo.trail = []; duo.progress = 0; duo.running = false; duo.target = 0; duo.done = 0;
  duo.calls = [0, 0]; duo.delivery = null; ball = null; duo.shot = null; duo.contact = null; swingZ = 0; duo.heads = [0, 0]; duo.arrive = null; duo.from = null;
  // he takes guard again, but keeps his aim
  stance = { ...newStance(), aim: stance ? stance.aim : { x: 0, y: 0.5 }, ...(buttonsOn() && stance ? { x: stance.x } : {}) };
  if (buttonsOn()) { play3.foot = 'none'; opts.shot = 0; }
  duo.left = false; duo.meter = null;
  if (duo.outEnd !== undefined) { duo.card[duo.outEnd] = { r: 0, b: 0 }; duo.stand = { r: 0, b: 0 }; delete duo.outEnd; }
  duo.zone = Math.random() * Math.PI * 2 - Math.PI;
  duo.returning = false; duo.dived = false; duo.clock = 0; duo.tapAt = -9;
  const c = duo.cfg;
  duo.fewest = Math.min(duo.fewest ?? 9, fielderCount);
  duo.field = newField(c.challenge ? mulberry(c.seed + 101 + duo.balls) : Math.random);
  if (!c.challenge) { setField(); finalOverField(); }
  syncButtons();
}

// a moment after a ball is over, the next one can be called straight away
const canHurry = () => !!duo && duo.phase === 'result' && duo.t < 1.1;
function duoClick() {
  if (paused) return;
  if (replay) return stopReplay();
  if (aimClick()) { if (duo) duo.did.aim = true; return; }
  if (aerial) return;
  if (!duo) return duoNew();
  if (duo.phase === 'over' && duo.t <= 0) {
    if (duo.cfg.league) return window.openCareer();
    if (duo.cfg.rng) duo.cfg.rng = mulberry(duo.cfg.seed);
    return duoNew(duo.cfg);
  }
  if (duo.phase === 'bowl') return buttonsOn() ? false : swing();   // with buttons, a tap on the pitch never swings
  if (canHurry()) { duo.phase = 'ready'; duoReset(); }        // no need to sit through the last ball
  if (duo.phase !== 'ready') return;
  if (duo.cfg.fielding) return fieldingStart();
  rec = []; recCount = 0;
  startOver();
  let d = bowlerMood(chooseDelivery());
  // Easy is for on-screen buttons only. Friend challenges and the league stay the same for everyone.
  if (prefs.level === 'easy' && buttonsOn() && !duo.cfg.challenge && !duo.cfg.league) d = { ...d, easy: true, pace: EASY.pace };
  duo.delivery = d;
  if (d.easy) duo.easyBalls = true;      // easy and normal best scores are kept apart
  duo.phase = 'runup'; duo.msg = '';
  duo.t = d.kind === 'Pacer' ? 1.25 : 0.95;
  duo.runup = duo.t;
}

function release() {
  const d = duo.delivery;
  ball = release3(d);                  // out of the bowler's hand, in 3D
  duo.arrive = arrival3(ball, d, contactPlane(stance));
  duo.phase = 'bowl';
}

// The ball on its way down the pitch, until it is hit, missed or hits the stumps
function stepDelivery(dt) {
  const before = ball.z;
  flight3(ball, duo.delivery, dt);
  const keeper = duo.field.find(f => f.role === 'keeper');
  if (keeper) keeper.y += clamp(ball.x - keeper.y, -2.5 * dt, 2.5 * dt);
  const touch = batHits(stance, ball);
  if (touch) return launch(touch);
  if (hitsStumps(ball, before)) return wicket('Bowled!');
  if (ball.z < -1.5) return deadBall(duo.left ? 'Left alone' : 'Missed: dot ball');
}

// Which way the footwork keys are pushing
function footMove() {
  const down = (...k) => k.some(x => stepKeys.has(x)) ? 1 : 0;
  // [right, up] on the screen, from the keys or the movement pad
  let sx = down('d', 'arrowright') - down('a', 'arrowleft'), sy = down('w', 'arrowup') - down('s', 'arrowdown');
  if (walkPad) [sx, sy] = walkPad;
  const long = Math.hypot(sx, sy);
  if (long > 1) { sx /= long; sy /= long; }
  if (play3.camera === 'broadcast') return { x: -sx, z: sy };
  return { x: sx, z: sy };                    // left means left on screen, up means towards the bowler
}
const footTarget = () => play3.foot === 'front' ? 1.85 : play3.foot === 'back' ? 0.75 : SIM.crease.start.z;
function swing() {
  if (!duo || duo.phase !== 'bowl' || paused || replay) return false;
  const gone = ball && ball.z < contactPlane(stance);        // already past him
  const swung = startSwing(stance);
  if (swung && gone) stance.swing.missed = true;
  return swung;
}

// The contact becomes a shot, starting from exactly where bat met ball
function launch(touch) {
  const numbers = contactNumbers(touch), tough = toughness(duo.delivery);
  numbers.x = 215 + (numbers.x - 215) * tough;          // the same slip costs more against a hard ball
  swingZ = numbers.miss;
  const s = shotFrom(numbers);
  duo.shot = s;
  duo.timing[s.label] = (duo.timing[s.label] || 0) + 1;
  buzz(s.quality > 0.8 ? 35 : s.quality < 0.35 ? [15, 40, 15] : 20);
  onContact(s, { ...touch, phi: touch.phi * tough });
  if (duo.meter) duo.meter.err = touch.phi * tough / SIM.swing.rate;      // once bat meets ball, the meter reads the contact itself
  if (opts.loft) duo.slogs++;
  const flat = s.speed * Math.cos(s.lift);
  // field coordinates: x along the pitch, y across, z up. The same world as the delivery.
  duo.map = { x: touch.z, y: touch.x, z: Math.max(touch.y, 0.06), vx: flat * Math.cos(s.dir), vy: flat * Math.sin(s.dir), vz: s.speed * Math.sin(s.lift),
    bounced: false, held: null, hold: 0, throwTo: null, react: 0.45 };
  duo.from = { x: touch.z, y: touch.x };
  duo.trail = []; duo.phase = 'live'; ball = null;
  syncButtons();
}

function call(player, n) {
  if (!duo || mode !== 'duo' || duo.phase !== 'live' || duo.returning || duo.dived || paused || replay || duo.cfg.fielding) return;
  if (duo.running && duo.clock - duo.tapAt < 0.4) return;   // a double tap is one call
  duo.calls[player] = n;
  const [a, b] = duo.calls;
  if (duo.cfg.solo || (a && b)) {     // both agreed: if they differ, take the safer number
    const more = duo.cfg.solo ? n : Math.min(a, b);
    // calling again while running adds to the plan, up to three more
    duo.target = duo.running ? Math.min(duo.target + more, duo.done + 3) : duo.done + more;
    duo.running = true; duo.calls = [0, 0]; duo.tapAt = duo.clock; duo.did.run = true;
  }
  syncButtons();
}

function stepRunning(dt) {
  if (!duo.running) return;
  // after a dive the batters are on the ground and can only crawl the rest of the way
  const step = dt / runSeconds() * (duo.dived ? DIVE_CRAWL : 1);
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
  if (duo.cfg.fielding) return stepFielding(dt);
  stepRunning(dt);
  // the winning run ends a chase at once, without waiting for the ball to come back
  if (duo.cfg.target && !duo.cfg.zones && duo.done && duo.score + duo.done >= duo.cfg.target) { duo.running = false; return deadBall(`${duo.done} run${duo.done > 1 ? 's' : ''}`); }
  if (m.throwTo) return stepThrow(dt);
  if (m.held) {
    m.hold -= dt;
    if (m.hold > 0) return;
    if (duo.running) {
      aimThrow(m);
      cue(`Throw to the ${m.throwTo.x ? "bowler's" : "striker's"} end!`, '#ef476f');
      tone(700, 980, 0.1);
    } else if (!duo.done && m.settle === undefined) {
      m.settle = 0.8;                  // a short chance to still call a run
    } else if ((m.settle = (m.settle ?? 0.8) - dt) <= 0) {
      if (m.held.role === 'keeper') return deadBall(duo.done ? `${duo.done} run${duo.done > 1 ? 's' : ''}` : 'No run');
      // nobody is running: lob it back to the keeper
      m.throwTo = { x: 0, y: 0 }; m.back = true; m.speed = THROW_SPEED; m.thrower = m.held;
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
  if (!m.started) { m.started = true; for (const f of duo.field) f.start = { x: f.x, y: f.y }; }
  moveFielders(m, dt);
  if (m.react > 0 || m.z >= 2.6) return;
  // whoever it comes to first deals with it
  const f = duo.field.filter(p => dist(p, m) < reachOf(p, m.bounced)).sort((p, q) => dist(p, m) - dist(q, m))[0];
  if (!f) return;
  if (!m.bounced) {
    if (Math.random() < catchChance(f, m) * (duo.delivery && duo.delivery.easy ? EASY.catch : 1)) { duo.done = 0; return wicket('Caught!'); }
    // put down: it drops off his hands and has to be picked up
    m.bounced = true; m.vx *= 0.25; m.vy *= 0.25; m.vz = 1; m.react = 0.4; m.plan = null;
    cue('Dropped!', '#ff9f1c', 1.6);
    tone(300, 200, 0.1);
    return;
  }
  // a ball that arrives fast can be fumbled: it squirts on and has to be gathered again
  if (!m.fumbled && Math.hypot(m.vx, m.vy) > 13 && Math.random() < traitOf(f).fumble) {
    m.fumbled = true; m.vx *= 0.3; m.vy *= 0.3; m.react = 0.35; m.plan = null;
    cue('Fumble! The ball came too fast', '#ff9f1c');
    return;
  }
  m.held = f; m.hold = traitOf(f).hold; m.x = f.x; m.y = f.y; m.z = 1;
  cue(`Picked up${traitOf(f).name ? ': ' + traitOf(f).name.toLowerCase() : ''}`, '#ff9f1c', 0.8);
  tone(430, 430, 0.08);
}

// to the end the runners are further from: the striker's runner started at the bowler's end, and vice versa
function aimThrow(m) {
  m.throwTo = { x: (duo.progress < 0.5) !== duo.returning ? 0 : PITCH, y: 0 };
  m.speed = THROW_SPEED * traitOf(m.held || m.thrower).throw;
  m.thrower = m.held || m.thrower; m.back = false;
}
function stepThrow(dt) {
  const m = duo.map;
  // they set off while it was on its way back to the keeper: now it is a throw at the stumps
  if (m.back && duo.running) { m.thrower = { x: m.x, y: m.y, trait: m.thrower.trait }; m.held = null; aimThrow(m); cue('They are running! Throw to the stumps', '#ef476f'); }
  backUpThrow(m, dt);
  const end = m.throwTo, d = dist(m, end), step = (m.speed || THROW_SPEED) * dt;
  if (d > step) {
    m.x += (end.x - m.x) / d * step; m.y += (end.y - m.y) / d * step;
    duo.trail.push({ x: m.x, y: m.y });
    return;
  }
  m.x = end.x; m.y = end.y;
  // stumps broken: anyone still running towards them is out
  if (duo.running) {
    // now and then the throw misses the stumps and runs away for an overthrow
    if (Math.random() < 0.1) {
      if (!backedUp(m)) { duo.score += 1; duo.striker = 1 - duo.striker; cue('Wild throw: rushed it', '#ff9f1c'); return deadBall('Overthrow! +1'); }
      cue('Wild throw, but it is backed up', '#7df9d0');
      return deadBall(`${duo.done} run${duo.done === 1 ? '' : 's'}`);
    }
    // the one out is whoever was heading for the broken end; the new batter takes that end
    const out = (end.x === PITCH) !== duo.returning ? duo.striker : 1 - duo.striker;
    duo.outWho = out; duo.striker = end.x === 0 ? out : 1 - out;
    return wicket('Run out!');
  }
  deadBall(duo.done ? `${duo.done} run${duo.done === 1 ? '' : 's'}` : 'No run');
}

function wicket(why) {
  duo.score += duo.done;               // completed runs still count on a run out
  duo.outs[why] = (duo.outs[why] || 0) + 1;
  if (why === 'Caught!') duo.striker = duo.strikerAtStart ?? duo.striker;    // runs begun before a catch do not count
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
  const faced = duo.strikerAtStart ?? duo.striker;
  duo.card[faced].r += duo.score - before; duo.card[faced].b++;
  duo.stand.r += duo.score - before; duo.stand.b++;
  duo.marks.push(/^(Bowled|Caught|Run out)/.test(why) ? 'W' : duo.score - before);
  if (/^(Bowled|Caught|Run out)/.test(why)) {
    duo.outEnd = duo.outWho ?? faced;
    duo.walk = { who: duo.outEnd, len: 6, from: duo.outEnd === duo.striker ? [105, 0] : [540, -38], stand: `${duo.stand.r} (${duo.stand.b})` };
  } else duo.walk = null;
  duo.autoReplay = goodShot(why) && !duo.cfg.tutorial;
  delete duo.outWho;
  commentate(why, before);
  duo.balls++;
  ballStats(why, duo.score - before, before);
  if (duo.balls % 6 === 0) { duo.striker = 1 - duo.striker; why += '  (end of over)'; }
  const c = duo.cfg;
  const over = duo.wickets >= c.wickets || (ballLimit(c) && duo.balls >= ballLimit(c)) || (c.target && duo.score >= c.target);
  keepRecording(why);
  duo.msg = why; duo.phase = over ? 'over' : 'result'; duo.t = duo.walk ? (over ? (duo.walk.len = 3.2) : duo.walk.len) : 1.8;
  if (over) {
    duo.verdict = matchResult();
    if (real(c) && c.target && duo.score >= c.target && duo.balls === ballLimit(c)) celebrate('LAST-BALL WIN!');
  }
  syncButtons();
}

function duoUpdate(dt) {
  if (!duo) return;
  const n = Math.max(1, Math.round(dt * 60 * STEPS)), h = dt / n;
  for (let i = 0; i < n; i++) {
    stepBody(h); stepBat(h);
    const still = duo.phase === 'live' && duo.running;
    if (!still) stepStance(stance, h, duo.phase === 'bowl', duo.phase === 'live' ? { x: 0, z: 0 } : footMove(), footTarget());
    if (duo.phase === 'bowl') stepDelivery(h);
    else if (duo.phase === 'live') stepField(h);
  }
  record();
  // in the nets the target drifts, and holds still once the ball is on its way
  if (duo.cfg.zones && (duo.phase === 'ready' || duo.phase === 'runup')) duo.zone = Math.atan2(Math.sin(duo.zone + 0.45 * dt), Math.cos(duo.zone + 0.45 * dt));
  if (duo.phase === 'runup' || duo.phase === 'result' || duo.phase === 'over') duo.t -= dt;
  if (duo.phase === 'runup') { duo.strikerAtStart = duo.striker; if (duo.t <= 0) release(); }
  if (duo.phase === 'result' && duo.t <= 0 && autoReplayDue()) {
    duo.autoReplay = false;
    if (startReplay()) { replay.auto = true; return; }
  }
  if (duo.phase === 'result' && duo.t <= 0) { duo.autoReplay = false; duo.walk = null; duo.phase = 'ready'; duoReset(); }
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
    if (!buttonsOn()) text(`${Math.round(dist(duo.map, CENTRE))} m out, ${duo.map.z.toFixed(1)} m high`, cx, 250, 14, '#14213d');
  }
}

function aimClick() {
  if (buttonsOn() && !prefs.radar) return false;
  const [x, y, r, from] = buttonsOn() ? [62, 62, 53, 54] : [812, 88, 81, 800];    // the field map's place on screen
  if (Math.hypot(pointer.x - x, pointer.y - y) > r) return false;
  opts.aim = Math.atan2(pointer.y - y, pointer.x - from);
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
  stopReplay();                       // put the match back before leaving it
  mode = next; duo = null; ball = null; state = 'title'; msg = ''; score = 0;
  el('solo').className = next === 'solo' ? 'on' : '';
  el('duo').className = next === 'duo' ? 'on' : '';
  el('runs').hidden = el('help').hidden = next !== 'duo';
  loadBest(); placeFielders(); syncButtons();
  el('share').hidden = true;
}
// pointerdown is quickest; a click with no pointer behind it is the keyboard or a screen reader
const onPress = (b, act) => { b.addEventListener('pointerdown', act); b.addEventListener('click', e => { if (e.detail === 0) act(); }); };
for (const b of document.querySelectorAll('button[data-c]')) onPress(b, () => cancelRun());
for (const b of document.querySelectorAll('button[data-b]')) onPress(b, () => turnBack());
addEventListener('keydown', e => {
  if (e.repeat) return;
  if (e.key === '3' || e.key === '8') cancelRun();
  if (e.key === '4' || e.key === '7') turnBack();
});
el('solo').addEventListener('click', () => setMode('solo'));
el('duo').addEventListener('click', () => setMode('duo'));
el('fielders').addEventListener('input', () => { // game.js updates the count first
  if (duo && duo.phase === 'ready') {
    duo.fewest = duo.balls ? Math.min(duo.fewest, fielderCount) : fielderCount;
    duo.field = newField();
  }
});
for (const b of runButtons()) onPress(b, () => call(+b.dataset.p, +b.dataset.n));
// footwork: W A S D or the arrow keys, held down
const FOOT_KEYS = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'];
const typing = e => e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (mode !== 'duo' || typing(e) || e.ctrlKey || e.metaKey) return;
  if (FOOT_KEYS.includes(k)) { stepKeys.add(k); e.preventDefault(); }
  else if (e.key === ' ' && !e.repeat) {
    if (e.target && e.target.closest && e.target.closest('button, summary, a')) return;   // let it press that control
    e.preventDefault(); pointer.x = pointer.y = 0;
    if (buttonsOn() && duo && duo.phase === 'bowl') playShot('front'); else duoClick();
  }
});
addEventListener('keyup', e => stepKeys.delete(e.key.toLowerCase()));
addEventListener('blur', () => stepKeys.clear());
addEventListener('keydown', e => {
  const k = { 1: [0, 1], 2: [0, 2], 9: [1, 1], 0: [1, 2] }[e.key];
  if (k && !e.repeat) call(...k);
});
syncButtons();
