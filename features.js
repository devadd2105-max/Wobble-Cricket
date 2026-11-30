'use strict';
// Footwork, intent, grips, wind, an adapting captain and bowler, mystery overs and match feedback.
const play3 = { foot: 'none', intent: 'normal', grip: 'balanced', camera: 'batter' };
const GRIPS = { balanced: { power: 1, window: 1 }, control: { power: 0.93, window: 1.15 }, power: { power: 1.1, window: 0.88 } };
const INTENT = { soft: { power: 0.5, window: 1.35 }, normal: { power: 1, window: 1 }, power: { power: 1.15, window: 0.7 } };
const MYSTERY = [
  { name: 'Strong crosswind', wind: 5 }, { name: 'Bouncy pitch', bounce: 1.3 },
  { name: 'Quick fielders', chase: 1.35 }, { name: 'Off side only: leg side scores nothing', offOnly: true },
  { name: 'Every boundary is six', allSix: true }
];

// Playing forward to full balls and back to short balls helps; the wrong foot hurts
function footFactor() {
  const d = duo && duo.delivery;
  // where his feet really are counts: down the pitch, back in the crease, or neither
  const foot = play3.foot !== 'none' ? play3.foot : stance && stance.z > 1.55 ? 'front' : stance && stance.z < 0.95 ? 'back' : 'none';
  if (!d || foot === 'none') return 1;
  const want = d.bounceAt < 220 ? 'front' : d.bounceAt > 360 ? 'back' : null;
  return !want ? 1 : foot === want ? 1.25 : d.easy ? 1 : 0.65;
}

function newWind(rng = Math.random) { const a = rng() * Math.PI * 2, s = rng() * 2.5; return { x: Math.cos(a) * s, y: Math.sin(a) * s }; }
const windText = w => {
  const speed = Math.hypot(w.x, w.y);
  if (speed < 0.5) return 'Wind: calm';
  const way = Math.abs(w.x) > Math.abs(w.y) ? (w.x > 0 ? 'down the ground' : 'behind') : (w.y > 0 ? 'towards off' : 'towards leg');
  return `Wind: ${speed > 3 ? 'strong' : 'light'}, ${way}`;
};

// Captain: after a boundary, send the nearest outfielder to that area
function setField() {
  const hit = duo.wheel.filter(w => w.runs >= 4).slice(-2);
  for (const w of hit) {
    const a = Math.atan2(w.y, w.x - CENTRE.x), r = ropeAt(a) - 7;
    const spot = { x: CENTRE.x + Math.cos(a) * r, y: Math.sin(a) * r };
    const f = duo.field.filter(p => !p.role && !p.moved).sort((p, q) => dist(p, spot) - dist(q, spot))[0];
    if (f) Object.assign(f, spot, { moved: true });
  }
}

// Bowler nerves and confidence, plus an older ball that swings less
function bowlerMood(d) {
  d.swing *= Math.max(0.35, 1 - duo.balls / 100);
  if (duo.rule && duo.rule.bounce) d.kick *= duo.rule.bounce;
  if (duo.cfg.rng || duo.cfg.practice || duo.cfg.tutorial) return d;
  const last = duo.recent.slice(-2);
  if (last.length === 2 && last.every(r => r >= 4) && Math.random() < 0.6) return { ...d, name: 'Full toss (rattled)', bounceAt: 90 };
  if (last.length === 2 && last.every(r => r === 0)) return { ...d, name: `${d.name} (confident)`, speed: d.speed + 6 };
  return d;
}

function startOver() {
  if (!duo.cfg.mystery || duo.balls % 6) return;
  duo.rule = MYSTERY[Math.floor(Math.random() * MYSTERY.length)];
  duo.wind = duo.rule.wind ? { x: 0, y: duo.rule.wind * (Math.random() < 0.5 ? -1 : 1) } : newWind();
}

function buzz(pattern) { if (navigator.vibrate) navigator.vibrate(pattern); }
// A short bat crack, panned towards where the ball went
function crack(dir, quality) {
  buzz(quality > 0.8 ? 35 : quality < 0.35 ? [15, 40, 15] : 20);
  if (!opts.sound || !audio) return;
  const o = audio.createOscillator(), gain = audio.createGain(), t = audio.currentTime;
  o.type = 'triangle'; o.frequency.setValueAtTime(quality > 0.8 ? 900 : 260, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.09);
  gain.gain.setValueAtTime(0.35, t); gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
  let out = o.connect(gain);
  if (audio.createStereoPanner) { const pan = audio.createStereoPanner(); pan.pan.value = Math.max(-1, Math.min(1, Math.sin(dir))); out = out.connect(pan); }
  out.connect(audio.destination); o.start(t); o.stop(t + 0.13);
}

function breakdown() {
  const n = Math.max(duo.balls, 1), dots = duo.recent.filter(r => r === 0).length;
  const timing = Object.entries(duo.timing).map(([k, v]) => `${k} ${v}`).join(', ') || 'no contact';
  const outs = Object.entries(duo.outs).map(([k, v]) => `${k.replace('!', '')} ${v}`).join(', ') || 'none';
  const best = duo.bestShot ? `${duo.bestShot.name}, ${duo.bestShot.runs} run${duo.bestShot.runs > 1 ? 's' : ''}, ${duo.bestShot.far} m` : 'none yet';
  return [`Dot balls ${Math.round(dots / n * 100)}%`, `Timing: ${timing}`, `Dismissals: ${outs}`,
    `Runs ${duo.score} from ${duo.balls} ball${duo.balls === 1 ? '' : 's'}`, `Fours ${duo.fours}, sixes ${duo.sixes}`,
    `Strike rate ${Math.round(duo.score / n * 100)}`, `Best shot: ${best}`];
}

// Cancel turns back before halfway, drops extra runs after it, and dives near the crease.
// A dive is a gamble: late on it reaches the crease, too early it leaves you crawling.
const canRunNow = () => duo && mode === 'duo' && duo.phase === 'live' && !paused && !replay && !duo.cfg.fielding;
function cancelRun() {
  if (!canRunNow()) return;
  duo.calls = [0, 0];
  if (duo.running) {
    if (duo.returning) { /* already heading back */ }
    else if (duo.progress < 0.5) { duo.returning = true; duo.did.back = true; }
    else if (duo.progress > DIVE_FROM && !duo.dived) {
      if (duo.progress < 0.8) cue('Dived too early!', '#ff9f1c');
      else if (duo.progress >= 1 - DIVE_LUNGE) cue('Full-stretch dive!', '#52b788');
      duo.progress = Math.min(0.999, duo.progress + DIVE_LUNGE); duo.dived = true; duo.target = duo.done + 1;
    }
    else duo.target = duo.done + 1;
  }
  syncButtons();
}
// Turn round and go back, from anywhere in the run, as long as nobody has dived
function turnBack() {
  if (!canRunNow()) return;
  duo.calls = [0, 0];
  if (duo.running && !duo.returning && !duo.dived) { duo.returning = true; duo.did.back = true; cue('Going back!', '#4cc9f0', 0.9); }
  syncButtons();
}

// Corner buttons warn how much danger there is: green safe, amber ball being fielded, red throw coming
function dangerColour() {
  if (!duo || duo.phase !== 'live' || !duo.map) return '';
  if (!duo.running) return '#52b788';
  return duo.map.throwTo ? '#e63946' : duo.map.held ? '#ff9f1c' : '#ffd166';
}
