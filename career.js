'use strict';
// Upgrades: shot control, conditions, bowling plans, game modes, progression and sound.

const STATS = ['Power', 'Timing', 'Running', 'Composure'];
const BATS = [
  { name: 'Club bat', cost: 0, power: 1, window: 1, run: 1 },
  { name: 'Heavy willow', cost: 150, power: 1.15, window: 0.75, run: 1.05 },
  { name: 'Light blade', cost: 150, power: 0.9, window: 1.3, run: 0.9 }
];
const GROUNDS = [
  { name: 'Maidan', cost: 0, sky: '#8ecae6', grass: '#9a8c5a' },
  { name: 'Rooftop nets', cost: 100, sky: '#f4a261', grass: '#6c757d' },
  { name: 'Floodlit stadium', cost: 250, sky: '#34507a', grass: '#2d6a4f' }
];
const SHOTS = [
  { name: 'Drive', window: 1, power: 1 },
  { name: 'Scoop', window: 0.6, power: 1.1, angle: Math.PI, loft: 0.75 },
  { name: 'Reverse sweep', window: 0.6, power: 1.12, angle: 2.2, loft: 0.3 },
  { name: 'Helicopter', window: 0.5, power: 1.25, angle: -0.55, loft: 0.65 }
];
const SCENARIOS = [
  { name: '36 off 12 against yorkers', target: 36, overs: 2, wickets: 3, only: ['Yorker', 'Inswinging yorker', 'Good length'] },
  { name: 'Survive 5 overs on a day 5 pitch', survive: true, overs: 5, wickets: 2, wear: 1 },
  { name: '12 off the last over', target: 12, overs: 1, wickets: 1 },
  { name: 'Last ball: 4 to win', target: 4, overs: 1, maxBalls: 1, wickets: 1 },
  { name: 'Survive the over: express pace', survive: true, overs: 1, wickets: 1, express: 10, only: ['Yorker', 'Bouncer', 'Inswinging yorker', 'Outswinger'] }
];
// Invented league players and teams
const SQUAD = [
  { name: 'Arun (hitter)', Power: 3 }, { name: 'Mei (timer)', Timing: 3 }, { name: 'Sam (sprinter)', Running: 3 },
  { name: 'Farah (calm)', Composure: 3 }, { name: 'Jo (all-round)', Power: 1, Timing: 1, Running: 1 }, { name: 'Ravi (finisher)', Power: 2, Composure: 2 }
];
const TEAMS = ['Harbour Hawks', 'Hill Tigers', 'River Kites', 'Metro Comets', 'Island Storm'];

const save = { coins: 0, stats: [0, 0, 0, 0], bats: [0], bat: 0, grounds: [0], ground: 0 };
// Only accept values that make sense; anything damaged keeps its default.
// Another tab may have spent or earned coins, so this is read again before anything is changed.
let seenCareer = null;
function loadCareer() {
  try {
    const raw = localStorage.getItem('wobbleCareer');
    if (raw === seenCareer) return false;
    seenCareer = raw;
    const s = JSON.parse(raw) || {};
    const whole = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
    if (whole(s.coins, 1e7)) save.coins = s.coins;
    if (Array.isArray(s.stats)) save.stats = save.stats.map((d, i) => whole(s.stats[i], 5) ? s.stats[i] : d);
    if (Array.isArray(s.bats)) save.bats = [...new Set([0, ...s.bats.filter(i => whole(i, BATS.length - 1))])];
    if (save.bats.includes(s.bat)) save.bat = s.bat;
    return true;
  } catch (e) { return false; }
}
loadCareer();
const store = () => { try { const raw = JSON.stringify(save); localStorage.setItem('wobbleCareer', raw); seenCareer = raw; } catch (e) {} };

const opts = { aim: 0, loft: false, shot: 0, weather: 'Clear', sound: false };
let league = null;

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A stat level for whoever is batting now
function stat(name) {
  if (!duo || !duo.cfg.solo || duo.cfg.quick || rewards.standard) return 0;
  const own = save.stats[STATS.indexOf(name)] || 0;
  const mate = duo.cfg.squad ? duo.cfg.squad[Math.min(duo.wickets, duo.cfg.squad.length - 1)][name] || 0 : 0;
  return own + mate;
}
const bat = () => (duo && duo.cfg.solo && !duo.cfg.quick && !rewards.standard ? BATS[save.bat] : BATS[0]);

// The bowler plans: set-up balls, and slower bouncers if you keep slogging
function chooseDelivery() {
  const c = duo.cfg, rng = c.rng || Math.random;
  let list = DELIVERIES;
  if (c.only) list = list.filter(d => c.only.includes(d.name));
  if (c.practice && c.drill && c.drill !== 'random') list = list.filter(d => d.name === c.drill);
  if (c.tutorial) list = list.slice(0, 1);
  const find = n => list.find(d => d.name === n);
  let pick = list[Math.floor(rng() * list.length)];
  if (!c.rng) {                          // challenge matches keep a fixed sequence
    const h = duo.history;
    if (duo.slogs >= 2 && find('Slower bouncer')) { pick = find('Slower bouncer'); duo.slogs = 0; }
    else if (h.slice(-2).join() === 'Outswinger,Outswinger' && find('Inswinging yorker')) pick = find('Inswinging yorker');
    else if (h[h.length - 1] === 'Outswinger' && rng() < 0.6) pick = find('Outswinger') || pick;
  }
  duo.history.push(pick.name);
  const ramp = c.ramp ? 1 + Math.min(duo.balls * 0.012, 0.35) : 1;
  const between = ([a, b]) => a + rng() * (b - a);
  const wear = Math.min(1, (c.wear || 0) + duo.balls / 90);
  return { ...pick, speed: c.tutorial ? 92 : Math.round(between(pick.kmh) * ramp) + (c.express || 0), bounceAt: between(pick.pitch),
    line: c.tutorial ? 0 : (rng() * 2 - 1) * 17,
    deviate: (pick.turn || 0) * (1 + (rng() - 0.5) * wear) + (pick.seam || 0) * (rng() - 0.5) * 2 * (1 + wear),
    air: (pick.air || 0) * (opts.weather === 'Overcast' ? 1.6 : 1),
    kick: pick.kick * (1 + (rng() - 0.5) * wear * 0.6),
    skid: pick.skid * (pick.kind === 'Spinner' ? 1 + (rng() - 0.5) * wear : 1),
    swing: (pick.swing || 0) + (opts.weather === 'Overcast' && pick.kind === 'Pacer' ? (rng() - 0.5) * 500 : 0) };
}

// Turn bat contact into a shot: timing quality, aim, loft and shot type
function shotFrom(hit) {
  const shot = SHOTS[opts.shot];
  // a trick shot has to be hit: soft hands (Push) would only pop it up to the keeper
  const how = opts.shot > 0 && play3.intent === 'soft' ? 'normal' : play3.intent;
  const grip = GRIPS[play3.grip], intent = INTENT[how];
  const window = 75 * bat().window * shot.window * grip.window * intent.window * footFactor() * (1 + 0.12 * stat('Timing'));
  const early = (hit.x - 215) / window;
  const across = Math.abs((hit.z || 0) - (typeof swingZ === 'number' ? swingZ : 0));   // not quite to the line
  const off = Math.abs(early) * 0.7 + Math.abs((hit.t ?? 0.7) - 0.7) * 0.8 + Math.max(0, across - 3) / 25;
  const quality = Math.max(0, Math.min(1, 1.15 - off));
  const swingSpeed = Math.min(1, Math.hypot(hit.vx, hit.vy) / 1100);
  const wobble = (1 - quality) * 0.7 / (1 + 0.2 * stat('Composure'));
  const power = bat().power * grip.power * intent.power * (1 + 0.05 * stat('Power'));
  // a ball outside off tends to go to the off side, one on the pads to leg
  let dir = (shot.angle ?? opts.aim + (hit.z || 0) / 60) + early * 0.4 + (Math.random() - 0.5) * wobble;
  let speed = (11 + 17 * swingSpeed) * (0.65 + 0.35 * quality) * power * shot.power;
  let lift = shot.loft ?? (opts.loft ? 0.62 : -0.15);
  let label = quality > 0.8 ? 'Sweet spot' : quality > 0.45 ? 'Good' : 'Mistimed';
  // in 3D, meeting the ball late keeps it down and meeting it on the up lifts it
  if (hit.phi !== undefined) lift += Math.max(-0.25, Math.min(0.6, hit.phi)) * 0.3;
  if (quality > 0.8 && how !== 'soft') speed = Math.max(speed, 28 * power);
  // the drive pays for getting right to the line; trick shots pay for perfect timing
  if (opts.shot === 0 && how !== 'soft') speed *= across <= 3 ? 1.07 : across > 8 ? 0.88 : 1;
  if (opts.shot > 0 && quality > 0.8) speed *= 1.08;
  // going aerial with the drive is a risk: only a well timed one clears the field
  if (opts.shot === 0 && lift > 0.3) speed = quality > 0.93 ? Math.min(speed, 28.5 * power) : quality > 0.8 ? Math.min(speed * 0.88, 26 * power) : speed * 0.74;
  if (quality >= 0.15 && quality <= 0.3) {     // thick edge: it flies off at a strange angle
    label = 'Edge'; dir += (Math.random() < 0.5 ? -1 : 1) * 1.1; speed *= 0.75; lift = Math.max(lift, 0.45);
  }
  if (quality < 0.15) {                  // a thin edge to the keeper or slips
    label = 'Edge'; dir = Math.PI + (Math.random() - 0.5) * 0.9; speed = 14; lift = 0.2;
  }
  const risky = opts.shot > 0 || how === 'power';
  if (risky && quality < 0.7) { label = quality < 0.3 ? 'Edge' : 'Mistimed'; speed = Math.min(speed, 13); lift = 1.05; dir = quality < 0.6 ? Math.PI + (dir % 0.5) : dir % 0.5; }
  return { dir, speed: Math.min(speed, 34), lift, quality, label };
}

const LINES = {
  six: ['Gone into the crowd!', 'That is enormous!', 'Clean as you like!'],
  four: ['Races away to the rope!', 'Threaded the gap!', 'No chance for the fielder!'],
  out: ['Big blow!', 'The bowler is delighted.', 'A long walk back.'],
  run: ['Good running.', 'Keeps the board moving.']
};
let audio = null, crowdGain = null;
function crowd(level) {
  if (!opts.sound || !window.AudioContext) return;
  if (!audio) {
    audio = new AudioContext();
    const buf = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate), data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = audio.createBufferSource(), filter = audio.createBiquadFilter();
    src.buffer = buf; src.loop = true; filter.type = 'bandpass'; filter.frequency.value = 700;
    crowdGain = audio.createGain(); crowdGain.gain.value = 0;
    src.connect(filter).connect(crowdGain).connect(audio.destination); src.start();
  }
  crowdGain.gain.setTargetAtTime(level, audio.currentTime, 0.3);
}

// Called after every ball
function commentate(why, before) {
  const kind = why.startsWith('SIX') ? 'six' : why.startsWith('FOUR') ? 'four' : /Bowled|Caught|Run out/.test(why) ? 'out' : / run/.test(why) ? 'run' : null;
  const pool = kind ? LINES[kind] : ['Dot ball.', 'Tight bowling.'];
  duo.comment = pool[Math.floor(Math.random() * pool.length)];
  const milestone = [50, 100].find(m => before < m && duo.score >= m);
  if (milestone) duo.comment = `That's the ${milestone}!`;
  const near = [45, 95].some(m => duo.score >= m && duo.score < m + 5);
  crowd(milestone || kind === 'six' ? 0.5 : kind === 'four' || kind === 'out' ? 0.3 : near ? 0.15 : 0.04);
}

function matchResult() {
  const c = duo.cfg;
  if (c.practice || c.tutorial) return 'Practice over';
  if (c.quick) {
    const key = 'wobbleQuick' + Math.min(duo.fewest, fielderCount) + (prefs.preset === 'balanced' ? '' : prefs.preset) + (duo.easyBalls ? 'easy' : '');
    let top = 0;
    try { top = Number(localStorage.getItem(key)) || 0; localStorage.setItem(key, Math.max(top, duo.score)); } catch (e) {}
    return duo.score > top ? `New best: ${duo.score}` : `Out for ${duo.score}. Best ${top}`;
  }
  if (c.solo) { loadCareer(); save.coins += duo.score + duo.bonus; store(); }
  if (c.survive) return duo.wickets < c.wickets ? 'You survived!' : 'Bowled out';
  if (c.target) {
    const won = duo.score >= c.target;
    if (c.league) leagueResult(won);
    return won ? 'Target reached: you win!' : duo.score === c.target - 1 ? 'Scores level: a tie' : `Short by ${c.target - duo.score}`;
  }
  if (c.challenge) shareChallenge();
  const points = duo.score + duo.bonus;
  return `Innings over: ${points} point${points === 1 ? '' : 's'}`;
}

function leagueResult(won) {
  if (!league) return;
  const knockout = league.match >= 3;
  if (won) league.wins++;
  league.match++;
  if (knockout && !won) league.over = 'Knocked out.';
  else if (league.match === 3 && league.wins < 2) league.over = 'Missed the knockouts.';
  else if (league.match === 5) league.over = 'Champions!';
}

function drawWagon() {
  const cx = 305, cy = 330, k = 105 / ROPE;
  dot(cx, cy, 108, '#4f9d52');
  for (const w of duo.wheel) line(cx - 10 * k, cy, cx + (w.x - CENTRE.x) * k, cy + w.y * k, 2, w.runs >= 6 ? '#e63946' : w.runs === 4 ? '#ffe066' : '#fff');
  const key = 'Wagon wheel: red 6, yellow 4, white other';
  g.font = 'bold 13px system-ui,sans-serif';
  text(key, cx, 456, Math.min(13, 13 * 236 / g.measureText(key).width), '#fff');
}
