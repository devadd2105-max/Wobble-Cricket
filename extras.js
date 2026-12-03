'use strict';
// Game feel and match craft: contact feedback, running risk, fielder strengths, field settings,
// match moments, shot-mastery rewards, last-ball replay and fielding practice.

const prefs = { trail: 'short', guide: true, preset: 'balanced', controls: 'buttons', radar: true, camera: 'shoulder', level: 'easy', replays: true };
// slower ball; share of a timing slip removed; slips up to this many seconds; how early "HIT NOW!" lights up
const EASY = { pace: 0.45, forgive: 0.92, reach: 0.55, cue: 0.45, catch: 0.4 };   // catch: fielders hold fewer
try {
  const s = JSON.parse(localStorage.getItem('wobblePrefs')) || {};
  if (['off', 'short', 'long'].includes(s.trail)) prefs.trail = s.trail;
  if (['balanced', 'attacking', 'defensive', 'boundary'].includes(s.preset)) prefs.preset = s.preset;
  if (typeof s.guide === 'boolean') prefs.guide = s.guide;
  if (s.controls === 'aim') prefs.controls = 'aim';
  if (s.level === 'normal') prefs.level = 'normal';
  if (s.radar === false) prefs.radar = false;
  if (s.replays === false) prefs.replays = false;
  if (['shoulder', 'broadcast', 'batter', 'side'].includes(s.camera)) prefs.camera = s.camera;
} catch (e) {}
// on-screen buttons like a mobile cricket game, or the older move-to-aim
const buttonsOn = () => prefs.controls !== 'aim';
const storePrefs = () => { try { localStorage.setItem('wobblePrefs', JSON.stringify(prefs)); } catch (e) {} };

// ---------- names the player types in ----------
const NAME_LENGTH = 12;
const names = { bat: ['', ''], bowler: '' };
const cleanName = v => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, NAME_LENGTH).trim() : '';
try {
  const s = JSON.parse(localStorage.getItem('wobbleNames')) || {};
  names.bat = [0, 1].map(i => cleanName(s.bat && s.bat[i]));
  names.bowler = cleanName(s.bowler);
} catch (e) {}
const storeNames = () => { try { localStorage.setItem('wobbleNames', JSON.stringify(names)); } catch (e) {} };
const batterName = (i, otherwise) => names.bat[i] || otherwise;

// ---------- rewards: looks and sounds only, never strength ----------
const STANCES = ['Classic', 'Wide base', 'Low crouch'];
const GLOVES = { White: '#f4f5f7', Gold: '#ffc300', Black: '#23252b' };
const BAT_SOUNDS = { Willow: 1, Crack: 1.45, Boom: 0.6 };
// id, what to do, how many times, what it unlocks
const GOALS = [
  { id: 'drive', text: '5 sweet-spot drives', need: 5, kind: 'stance', item: 'Wide base' },
  { id: 'scoop', text: '3 scoops for four or six', need: 3, kind: 'glove', item: 'Gold' },
  { id: 'reverse', text: '3 reverse sweeps for four or six', need: 3, kind: 'sound', item: 'Crack' },
  { id: 'helicopter', text: '2 helicopter sixes', need: 2, kind: 'kit', item: 'Sunset Orange' },
  { id: 'running', text: '15 runs taken between the wickets', need: 15, kind: 'stance', item: 'Low crouch' },
  { id: 'soft', text: '5 soft-hands singles', need: 5, kind: 'glove', item: 'Black' },
  { id: 'middle', text: '10 sweet spots with any shot', need: 10, kind: 'sound', item: 'Boom' },
  { id: 'fifty', text: 'Score 50 in one innings', need: 1, kind: 'kit', item: 'Midnight Teal' }
];
const rewards = { progress: {}, stance: 'Classic', glove: 'White', sound: 'Willow', loadouts: [null, null, null], standard: false };
const own = (table, key) => Object.prototype.hasOwnProperty.call(table, key);
const unlocked = (kind, item) => { const goal = GOALS.find(q => q.kind === kind && q.item === item); return !goal || (rewards.progress[goal.id] || 0) >= goal.need; };
try {
  const s = JSON.parse(localStorage.getItem('wobbleRewards')) || {};
  for (const q of GOALS) { const n = s.progress && s.progress[q.id]; if (Number.isInteger(n) && n > 0) rewards.progress[q.id] = Math.min(n, q.need); }
  if (STANCES.includes(s.stance) && unlocked('stance', s.stance)) rewards.stance = s.stance;
  if (own(GLOVES, s.glove) && unlocked('glove', s.glove)) rewards.glove = s.glove;
  if (own(BAT_SOUNDS, s.sound) && unlocked('sound', s.sound)) rewards.sound = s.sound;
  if (Array.isArray(s.loadouts)) rewards.loadouts = [0, 1, 2].map(i => s.loadouts[i] && typeof s.loadouts[i] === 'object' ? s.loadouts[i] : null);
  rewards.standard = s.standard === true;
} catch (e) {}
const storeRewards = () => { try { localStorage.setItem('wobbleRewards', JSON.stringify(rewards)); } catch (e) {} };

let onUnlock = () => {};                   // modes.js refreshes its menus here
function earn(id, n = 1) {
  const q = GOALS.find(x => x.id === id), have = rewards.progress[id] || 0;
  if (!q || have >= q.need || n <= 0) return;
  rewards.progress[id] = Math.min(q.need, have + n);
  storeRewards();
  if (rewards.progress[id] >= q.need) { cue(`Unlocked: ${q.item} (${q.kind})`, '#ffd60a', 3); onUnlock(); }
}

// ---------- sounds and short on-screen cues ----------
function tone(from, to, length, volume = 0.2, type = 'triangle', pan = 0) {
  if (!opts.sound || !audio) return;
  const o = audio.createOscillator(), gain = audio.createGain(), t = audio.currentTime;
  o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + length * 0.75);
  gain.gain.setValueAtTime(volume, t); gain.gain.exponentialRampToValueAtTime(0.001, t + length);
  let out = o.connect(gain);
  if (audio.createStereoPanner) { const p = audio.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); out = out.connect(p); }
  out.connect(audio.destination); o.start(t); o.stop(t + length + 0.02);
}
function cue(words_, colour = '#fff', seconds = 1.4) {
  if (duo) duo.cue = { text: words_, colour, until: performance.now() / 1000 + seconds };
}

// ---------- contact ----------
const CONTACT = {
  'Sweet spot': { colour: '#ffd000', stop: 0.035, sound: [980, 260, 0.14, 0.4, 'triangle'] },
  Good: { colour: '#4cc9f0', stop: 0.02, sound: [620, 160, 0.12, 0.3, 'triangle'] },
  Mistimed: { colour: '#ff9f1c', stop: 0, sound: [210, 70, 0.17, 0.3, 'sine'] },
  Edge: { colour: '#ff4d6d', stop: 0.015, sound: [1900, 1100, 0.06, 0.12, 'square'] }
};
const contactStyle = label => CONTACT[label] || CONTACT.Good;

function directionWords(dir) {
  const a = Math.atan2(Math.sin(dir), Math.cos(dir)), size = Math.abs(a);
  if (size < 0.3) return 'straight';
  const side = a > 0 ? 'off side' : 'leg side';
  return `${size < 1.2 ? 'in front, ' : size < 2 ? 'square, ' : 'behind, '}${side}`;
}

// Called the moment bat meets ball: sound, a tiny freeze, a flash and the notes for the contact card
function onContact(s, hit) {
  const style = contactStyle(s.label);
  const across = hit.across, t = hit.t, phi = hit.phi;
  duo.contact = {
    label: s.label, at: t,
    timing: phi > 0.22 ? 'Early' : phi < -0.22 ? 'Late' : 'On time',
    where: t < 0.5 ? 'near the handle' : t > 0.88 ? 'off the toe' : 'middle of the bat',
    line: across <= 3 ? 'In line' : across <= 8 ? 'Slightly reaching' : 'Not to the line',
    way: directionWords(s.dir)
  };
  duo.shotType = opts.shot; duo.shotIntent = play3.intent;
  duo.did.contact = true;
  freeze = style.stop;
  const m = BAT_SOUNDS[rewards.sound] || 1, [from, to, length, volume, type] = style.sound;
  tone(from * m, to * m, length, volume, type, Math.sin(s.dir));
  FX.hit = { t: performance.now() / 1000, at: world3(hit.x, hit.y, hit.z), label: s.label };
}

// ---------- fielders ----------
const TRAITS = {
  quick: { name: 'Quick', chase: 1.12, reach: 0.9, throw: 1, hold: 0.64, fumble: 0.14 },
  arm: { name: 'Strong arm', chase: 1, reach: 1, throw: 1.15, hold: 0.82, fumble: 0.12 },
  hands: { name: 'Safe hands', chase: 0.92, reach: 1.1, throw: 1, hold: 0.7, fumble: 0.04 }
};
const PLAIN = { name: '', chase: 1, reach: 1, throw: 1, hold: 0.7, fumble: 0.08 };
const traitOf = f => (f && TRAITS[f.trait]) || PLAIN;

// ---------- field settings ----------
const PRESETS = { balanced: 'Balanced', attacking: 'Attacking', defensive: 'Defensive', boundary: 'Protect boundary' };
function newField(rng = Math.random) {
  const list = fieldSpots(fielderCount, rng), preset = duo && duo.cfg.challenge ? 'balanced' : prefs.preset;
  const order = ['quick', 'arm', 'hands'];
  let i = 0;
  for (const f of list) {
    if (f.role) continue;
    f.trait = order[i % 3];
    if (preset !== 'balanced') {
      const a = (i + 0.5) / fielderCount * Math.PI * 2 + (rng() - 0.5) * 0.4;
      const rope = ropeAt(a), r = preset === 'attacking' ? 13 + rng() * 11 : preset === 'defensive' ? 30 + rng() * 15 : rope - 5 - rng() * 3;
      f.x = CENTRE.x + Math.cos(a) * r; f.y = Math.sin(a) * r;
    }
    i++;
  }
  return list;
}

// In the last over the captain moves two men to where this batter has been scoring
function finalOverField() {
  const c = duo.cfg;
  if (c.challenge || c.practice || c.tutorial || c.fielding || !c.overs || duo.balls < (c.overs - 1) * 6) return;
  const scoring = duo.wheel.filter(w => w.runs > 0).sort((a, b) => b.runs - a.runs).slice(0, 2);
  for (const w of scoring) {
    const a = Math.atan2(w.y, w.x - CENTRE.x), r = w.runs >= 4 ? ropeAt(a) - 6 : 28;
    const spot = { x: CENTRE.x + Math.cos(a) * r, y: Math.sin(a) * r };
    const f = duo.field.filter(p => !p.role && !p.moved).sort((p, q) => dist(p, spot) - dist(q, spot))[0];
    if (f) Object.assign(f, spot, { moved: true });
  }
  if (scoring.length && duo.balls === (c.overs - 1) * 6) cue('Last over: the captain moves the field', '#ffd166', 2.6);
}

// ---------- running ----------
const runSeconds = () => RUN_TIME * bat().run * (1 - 0.05 * stat('Running'));

// Where and when the ball will be gathered, from the fielders' own plan (field.js). An estimate: it ignores fumbles.
function predictPickup() {
  const m = duo.map, plan = m.plan || planField(m);
  const got = plan.gathered;
  if (got) return { t: Math.max(0, got.t - (m.plan ? duo.clock - m.planned : 0)), x: got.x, y: got.y, f: got.f, caught: got.caught };
  if (plan.rope < Infinity) return { boundary: true, t: plan.rope };
  return null;
}

// 'safe', 'tight' or 'out': how a run looks right now. Never a promise.
function runRisk() {
  if (!duo || duo.phase !== 'live' || !duo.map) return null;
  const m = duo.map, T = runSeconds();
  const need = !duo.running ? T : duo.returning ? duo.progress * T : (1 - duo.progress) * T / (duo.dived ? DIVE_CRAWL : 1);
  // the same rule the fielder uses: he picks an end by how far the runners are when he lets go
  const endAfter = wait => {
    const p = duo.running ? duo.progress + (duo.returning ? -wait : wait) / T : wait / T;
    return { x: (p < 0.5) !== duo.returning ? 0 : PITCH, y: 0 };
  };
  let ball_;
  if (m.throwTo && m.back) ball_ = dist(m, endAfter(0)) / THROW_SPEED;
  else if (m.throwTo) ball_ = dist(m, m.throwTo) / (m.speed || THROW_SPEED);
  else if (m.held) ball_ = Math.max(0, m.hold) + dist(m.held, endAfter(Math.max(0, m.hold))) / (THROW_SPEED * traitOf(m.held).throw);
  else {
    const p = predictPickup();
    if (!p) return 'safe';
    if (p.boundary) return 'safe';
    if (p.caught) return 'catch';
    const tr = traitOf(p.f);
    ball_ = p.t + tr.hold + dist(p, endAfter(p.t + tr.hold)) / (THROW_SPEED * tr.throw);
  }
  const margin = ball_ - need;
  return margin > 0.45 ? 'safe' : margin > -0.05 ? 'tight' : 'out';
}
const RISK = { safe: ['SAFE', '#52b788'], tight: ['TIGHT', '#ffb703'], out: ['LIKELY OUT', '#ef233c'], catch: ['CATCH CHANCE', '#b5179e'] };

// ---------- the end of each ball: summary figures, rewards and celebrations ----------
const real = c => !c.practice && !c.tutorial && !c.fielding;
const ballLimit = c => c.maxBalls || (c.overs ? c.overs * 6 : 0);
function ballStats(why, runs, before) {
  const four = why.startsWith('FOUR'), six = why.startsWith('SIX'), boundary = four || six;
  if (four) duo.fours++;
  if (six) duo.sixes++;
  duo.streak = boundary ? duo.streak + 1 : 0;
  if (duo.map && duo.shot && runs > 0) {
    const far = Math.round(Math.hypot(duo.map.x, duo.map.y));
    const best = duo.bestShot;
    if (!best || runs > best.runs || (runs === best.runs && far > best.far))
      duo.bestShot = { runs, far, label: duo.shot.label, name: SHOTS[duo.shotType || 0].name };
  }
  if (duo.streak === 3) celebrate('THREE IN A ROW!');
  const mile = [100, 50].find(n => before < n && duo.score >= n);
  if (mile) celebrate(mile === 50 ? 'FIFTY!' : 'HUNDRED!');
  if (!real(duo.cfg)) return;
  if (duo.score >= 50) earn('fifty');
  if (!duo.shot) return;
  const sweet = duo.shot.label === 'Sweet spot', kind = SHOTS[duo.shotType || 0].name;
  if (sweet) earn('middle');
  if (sweet && kind === 'Drive') earn('drive');
  if (boundary && kind === 'Scoop') earn('scoop');
  if (boundary && kind === 'Reverse sweep') earn('reverse');
  if (six && kind === 'Helicopter') earn('helicopter');
  if (!boundary && duo.done > 0) earn('running', duo.done);
  if (!boundary && duo.done === 1 && duo.shotIntent === 'soft') earn('soft');
}

function celebrate(word) {
  duo.party = { word, t: performance.now() / 1000 };
  for (let i = 0; i < 3; i++) burst([180 + i * 140, 90, -30 + i * 30], 40, ['#ffd60a', '#ff595e', '#4cc9f0', '#8ac926', '#ffffff'], 420, 7, 380, 2);
  crowd(0.6);
}

// Last ball of a chase: say so, and let the crowd rise
function lastBall() {
  const c = duo.cfg, limit = ballLimit(c);
  return real(c) && limit && c.target && duo.balls === limit - 1 && duo.phase !== 'over' && duo.phase !== 'result' ? c.target - duo.score : 0;
}

// ---------- the last delivery, recorded as it happened ----------
let replay = null, rec = [], recCount = 0;
const copy = o => o && { ...o };
function snapshot() {
  const m = duo.map;
  return {
    phase: duo.phase, t: duo.t, ball: copy(ball), angle, spin, swingZ,
    body: Object.values(body).map(p => [p.x, p.y]),
    map: m && { ...m, held: m.held ? duo.field.indexOf(m.held) : -1, throwTo: copy(m.throwTo) },
    progress: duo.progress, running: duo.running, returning: duo.returning, dived: duo.dived, stance: { ...stance },
    striker: duo.striker, done: duo.done, field: duo.field.map(f => [f.x, f.y]), trail: duo.trail.length
  };
}
function record() {
  if (replay || !duo || !['runup', 'bowl', 'live'].includes(duo.phase)) return;
  if (recCount++ % 2 === 0 && rec.length < 1800) rec.push(snapshot());
}
function keepRecording(why) {
  if (!rec.length) return;
  rec.push({ ...snapshot(), phase: duo.map ? 'live' : 'bowl' });
  duo.last = { frames: rec, why, field: duo.field.map(f => ({ ...f })), trail: duo.trail.slice(), delivery: duo.delivery, shot: duo.shot, contact: duo.contact, runup: duo.runup };
  rec = [];
}
const canReplay = () => !!(duo && duo.last && !replay && ['ready', 'result', 'over'].includes(duo.phase));

function applyFrame(f) {
  ['phase', 't', 'progress', 'running', 'returning', 'dived', 'striker', 'done'].forEach(k => { duo[k] = f[k]; });
  ball = copy(f.ball); angle = f.angle; spin = f.spin; swingZ = f.swingZ; stance = { ...f.stance };
  Object.values(body).forEach((p, i) => { [p.x, p.y] = f.body[i]; });
  f.field.forEach(([x, y], i) => { if (duo.field[i]) { duo.field[i].x = x; duo.field[i].y = y; } });
  duo.map = f.map && { ...f.map, held: f.map.held >= 0 ? duo.field[f.map.held] : null };
  duo.trail = duo.last.trail.slice(0, f.trail);
}
function startReplay() {
  if (!canReplay()) return false;
  const last = duo.last, keys = ['phase', 't', 'progress', 'running', 'returning', 'dived', 'striker', 'done', 'field', 'map', 'trail', 'delivery', 'shot', 'contact', 'runup'];
  replay = {
    i: 0, ended: 0,
    keep: Object.fromEntries(keys.map(k => [k, duo[k]])),
    bat: [angle, spin, swingZ, copy(ball), Object.values(body).map(p => [p.x, p.y, p.ox, p.oy]), stance]
  };
  Object.assign(duo, { field: last.field.map(f => ({ ...f })), delivery: last.delivery, shot: last.shot, contact: last.contact, runup: last.runup });
  applyFrame(last.frames[0]);
  return true;
}
function stopReplay() {
  if (!replay) return;
  Object.assign(duo, replay.keep);
  const [a, s, z, b, points, was] = replay.bat;
  angle = a; spin = s; swingZ = z; ball = b; stance = was;
  Object.values(body).forEach((p, i) => { [p.x, p.y, p.ox, p.oy] = points[i]; });
  replay = null;
  syncButtons();
}
function replayStep(dt) {
  const frames = duo && duo.last && duo.last.frames;
  if (!frames) { replay = null; return; }
  replay.i += dt * 60 * 0.7;                       // frames are 1/60 s apart; play a little slow
  const n = Math.floor(replay.i);
  if (n < frames.length) return applyFrame(frames[n]);
  replay.ended += dt;
  if (replay.ended > 0.8) stopReplay();
}

// ---------- fielding practice ----------
// The batters are run by the game. You have the ball: pick an end and a kind of throw.
const THROWS = {
  safe: { name: 'Safe throw', speed: 24, gather: 0.35, take: 0.18, wild: 0 },
  fast: { name: 'Fast throw', speed: 34, gather: 0.15, take: 0.18, wild: 0.15 },
  direct: { name: 'Direct hit', speed: 30, gather: 0.05, take: 0, hit: 0.4 }
};
const CHANCES = 10;
function fieldingStart() {
  if (duo.phase !== 'ready') return;
  // on a short screen, bring the whole picture into view above the throw buttons
  if (innerHeight <= 500) document.getElementById('stage').scrollIntoView({ block: 'start' });
  const a = Math.random() * Math.PI * 2, r = rand(11, 24), names = Object.keys(TRAITS);
  const man = { x: CENTRE.x + Math.cos(a) * r, y: Math.sin(a) * r, trait: names[Math.floor(Math.random() * 3)] };
  duo.field = [man, ...fieldSpots(0)];
  // one batter always has a head start, so the two ends are not the same
  const lead = rand(0.12, 0.26) * (Math.random() < 0.5 ? -1 : 1);
  duo.heads = lead > 0 ? [lead, 0] : [0, -lead];            // [heading to the bowler's end, heading to the striker's end]
  duo.progress = rand(0.02, 0.18); duo.running = true; duo.returning = duo.dived = false;
  duo.map = { x: man.x, y: man.y, z: 1, vx: 0, vy: 0, vz: 0, bounced: true, held: man, hold: 0, throwTo: null, react: 0, choice: null, speed: 0 };
  duo.trail = []; duo.phase = 'live'; duo.msg = ''; ball = null; duo.delivery = null; duo.from = { x: man.x, y: man.y + 99 };
  cue(`${traitOf(man).name} fielder has it: pick a throw`, '#fff', 2);
}
// How far the batter heading to an end still has to go, as a share of one run
const toGo = end => Math.max(0, 1 - duo.progress - duo.heads[end === PITCH ? 0 : 1]);
function chooseThrow(kind, end) {
  const m = duo && duo.map;
  if (!duo || !duo.cfg.fielding || duo.phase !== 'live' || !m || m.choice || paused) return false;
  const t = THROWS[kind], tr = traitOf(m.held);
  m.choice = { kind, end }; m.hold = t.gather * (tr.hold / 0.7); m.speed = t.speed * tr.throw;
  cue(`${t.name} to the ${end ? "bowler's" : "striker's"} end`, '#ffd166');
  tone(520, 760, 0.09);
  return true;
}
function stepFielding(dt) {
  const m = duo.map, T = RUN_TIME;
  // time almost stands still while you decide
  const slowed = m.choice ? 1 : 0.18;
  duo.progress = Math.min(1, duo.progress + dt * slowed / T);
  if (!m.choice) {
    if (toGo(0) === 0 && toGo(PITCH) === 0) return fieldingEnd('Too slow: both home', false);
    return;
  }
  const { kind, end } = m.choice, t = THROWS[kind];
  if (!m.throwTo) {
    if ((m.hold -= dt) > 0) return;
    m.throwTo = { x: end, y: 0 }; m.held = null;
  }
  const d = dist(m, m.throwTo), s = m.speed * dt;
  if (d > s) {
    m.x += (end - m.x) / d * s; m.y += (0 - m.y) / d * s;
    duo.trail.push({ x: m.x, y: m.y });
    return;
  }
  m.x = end; m.y = 0;
  if (m.take === undefined) {
    if (t.hit !== undefined && Math.random() > t.hit) return fieldingEnd('Missed the stumps: overthrow', false);
    if (t.wild && Math.random() < t.wild) return fieldingEnd('Wild throw: rushed it', false);
    m.take = t.take;
  }
  if ((m.take -= dt) > 0) return;
  return toGo(end) > 0.01 ? fieldingEnd('Run out! Direct work', true) : fieldingEnd('Not out: made the crease', false);
}
function fieldingEnd(why, out) {
  if (out) { duo.score++; duo.wickets++; why = 'Run out!'; }
  duo.balls++; duo.recent.push(out ? 1 : 0); duo.running = false;
  const over = duo.balls >= CHANCES;
  duo.msg = why; duo.phase = over ? 'over' : 'result'; duo.t = 1.8;
  if (over) duo.verdict = `${duo.score} run out${duo.score === 1 ? '' : 's'} from ${CHANCES} chances`;
  syncButtons();
}
