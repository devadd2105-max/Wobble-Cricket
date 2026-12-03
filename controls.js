'use strict';
// On-screen controls in the style of mobile cricket games, and the broadcast graphics that go with them.
// The bat finds the ball's line by itself: the player chooses where, how and when.

// ---------- playing a shot ----------
const SWING_LEAD = SIM.swing.lead;       // seconds from the press to the bat meeting the ball
const PERFECT = 0.22 / SIM.swing.rate;   // the same margin the contact card calls "On time"
const toContact = () => (ball.z - contactPlane(stance)) / -ball.vz;
// which trick shot "Special" plays, from where the joystick points (angle: 0 straight, + off side)
const trickFor = aim => Math.cos(aim) < -0.5 ? 1 : Math.sin(aim) > 0.4 ? 2 : 3;

function playShot(kind) {
  if (mode !== 'duo' || !duo || duo.phase !== 'bowl' || !ball || paused || replay || stance.used) return false;
  if (kind === 'leave') {
    stance.used = true; duo.left = true;
    cue('Left alone', '#ffffff', 0.8);
    return true;
  }
  const foot = kind === 'front' || kind === 'back' ? kind : 'none';
  if (foot !== 'none') {
    stance.z = clamp(stance.z + (foot === 'front' ? 0.15 : -0.15), ...SIM.crease.z);
    stance.stepped = true;
  }
  play3.foot = foot;
  opts.shot = kind === 'special' ? trickFor(opts.aim) : 0;
  const at = arrival3(ball, duo.delivery, contactPlane(stance));
  // the wrong foot for the length also means not quite getting the bat to the ball
  const length = duo.delivery.bounceAt, want = length < 220 ? 'front' : length > 360 ? 'back' : null;
  const off = !duo.delivery.easy && foot !== 'none' && want && foot !== want ? (want === 'front' ? 0.07 : -0.07) : 0;
  stance.aim = { x: at.x + (Math.random() - 0.5) * 0.02, y: at.y + off + (Math.random() - 0.5) * 0.02 };
  // Easy: a press that is a little early or late is pulled most of the way to the right moment
  const slip = toContact() - SWING_LEAD;                                          // seconds; + means early
  const help = duo.delivery.easy && Math.abs(slip) <= EASY.reach ? slip * EASY.forgive : 0;
  duo.meter = { err: (slip - help) * toughness(duo.delivery) };
  const gone = toContact() < 0;               // already past him: he can swing, but not reach it
  stance.pose = batPose(stance);
  const swung = startSwing(stance);
  if (swung && !gone) stance.swing.t = -help;      // wait a moment if early, catch up if late
  if (swung && gone) { stance.swing.missed = true; cue('Too late', '#ff9f1c', 0.8); }
  else if (swung && duo.delivery.easy && slip > EASY.reach) cue('Too early', '#ff9f1c', 0.8);
  return swung;
}

// ---------- the joystick: screen directions to field directions, for each camera ----------
// aim = atan2(across to the off side, along towards the bowler)
const behindBatter = () => play3.camera === 'batter' || play3.camera === 'shoulder';
const stickToAim = (sx, sy) => behindBatter() ? Math.atan2(sx, -sy) : play3.camera === 'side' ? Math.atan2(sy, sx) : Math.atan2(-sx, sy);
function aimToStick(aim) {
  const along = Math.cos(aim), across = Math.sin(aim);
  return behindBatter() ? [across, -along] : play3.camera === 'side' ? [along, across] : [-across, along];
}

// ---------- the graphics drawn on the picture ----------
function timingMeter() {
  const x = 462, w = 180, y = 438, part = ['#d62828', '#f4c430', '#2fbf71', '#f4c430', '#d62828'], widths = [0.22, 0.18, 0.2, 0.18, 0.22];
  plate(x - 5, y - 6, w + 10, 35, 'rgba(10,18,38,.8)');
  let at = x;
  part.forEach((colour, i) => { g.fillStyle = colour; g.fillRect(at, y, widths[i] * w, 7); at += widths[i] * w; });
  const m = duo.meter, said = !m ? '' : m.err > PERFECT ? 'EARLY' : m.err < -PERFECT ? 'LATE' : 'PERFECT';
  [['EARLY', 0.17], ['PERFECT', 0.5], ['LATE', 0.83]].forEach(([label, k]) => {
    if (label === said) plate(x + w * k - 29, y + 10, 58, 16, label === 'PERFECT' ? '#1f8a70' : '#e76f51');
    words(label, x + w * k, y + 22, 11, '#ffffff', 'center');
  });
  if (!m) return;
  const px = x + w / 2 - clamp(m.err / 0.1, -1, 1) * w / 2;
  g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(px, y + 9); g.lineTo(px - 5, y - 4); g.lineTo(px + 5, y - 4); g.fill();
}

// What is coming: which way it will move, and how full or short it will pitch
function deliveryCard() {
  const d = duo.delivery;
  if (!d || (duo.phase !== 'runup' && duo.phase !== 'bowl')) return;
  const x = 790, y = 205;
  dot(x, y, 28, '#9b1c1f');
  g.strokeStyle = '#f1e3c6'; g.lineWidth = 2;
  for (const dx of [-5, 5]) { g.beginPath(); g.ellipse(x + dx, y, 7, 27, 0, 0, 7); g.stroke(); }
  // + moves to the off side, which is the left of the screen from behind the bowler
  const move = (d.deviate || 0) + (d.swing || 0) / 8 + (d.air || 0) / 6;
  if (Math.abs(move) > 2) {
    const way = (move > 0 ? -1 : 1) * (behindBatter() ? -1 : 1);
    g.fillStyle = '#f4a300'; g.beginPath();
    for (const [i, [a, b]] of [[-4, -8], [22, -8], [22, -17], [44, 0], [22, 17], [22, 8], [-4, 8]].entries()) g[i ? 'lineTo' : 'moveTo'](x + a * way, y + b);
    g.fill();
  }
  const bar = 852;
  plate(bar - 2, y - 38, 26, 76, 'rgba(10,18,38,.85)');
  g.fillStyle = '#e9b949'; g.fillRect(bar + 2, y - 34, 18, 68);
  const k = clamp((d.bounceAt - 90) / 430, 0, 1);           // full at the bottom, short at the top
  g.fillStyle = '#d62828'; g.fillRect(bar, y + 30 - k * 64, 22, 7);
  text(d.name.toUpperCase(), 808, y + 50, 14);
}

// A mark on the pitch where the ball is going to land
function pitchMarker() {
  const d = duo.delivery;
  if (!d || (duo.phase !== 'runup' && duo.phase !== 'bowl') || (ball && ball.bounced) || duo.cfg.fielding) return;
  const from = release3(d), spot = arrival3(from, d, 0).bounce;
  if (!spot) return;
  const ring = (r, colour) => {
    g.fillStyle = colour; g.beginPath();
    for (let i = 0; i <= 20; i++) {
      const a = i / 20 * Math.PI * 2, p = project(world3(spot.x + Math.cos(a) * r * 0.8, 0.02, spot.z + Math.sin(a) * r * 1.6));
      if (p) g[i ? 'lineTo' : 'moveTo'](p.x, p.y);
    }
    g.fill();
  };
  ring(0.2, 'rgba(0,140,255,.75)');
  ring(0.07, '#ffffff');
}

function scoreBar(c) {
  const y = 470, h = 28, kit = KITS[wearing[duo.striker]];
  plate(4, y, 892, h, 'rgba(244,246,250,.93)');
  plate(4, y, 8, h, kit.slash || kit.shirt);
  duo.card.forEach((b, i) => {
    const name = batterName(i, c.solo ? `Batter ${i + 1}` : `Player ${i + 1}`), row = y + 12 + i * 13;
    words(`${name}${i === duo.striker ? ' *' : ''}`, 20, row, 11, '#14213d');
    words(`${b.r} (${b.b})`, 132, row, 11, '#14213d');
    words(`SR ${b.b ? Math.round(b.r * 100 / b.b) : '-'}`, 190, row, 11, '#51607a');
  });
  words(`Partnership ${duo.stand.r} (${duo.stand.b})`, 258, y + 18, 11, '#51607a');
  plate(396, y, 200, h, '#14213d');
  const overs = `${Math.floor(duo.balls / 6)}.${duo.balls % 6}${c.overs ? '/' + c.overs : ''}`;
  words(`${duo.score}-${duo.wickets}`, 406, y + 20, 18, '#ffffff');
  words(`Overs ${overs}`, 486, y + 12, 11, '#ffd166');
  const left = ballLimit(c) ? ballLimit(c) - duo.balls : 0, need = c.target ? Math.max(0, c.target - duo.score) : 0;
  const line = c.fielding ? 'Fielding' : c.target ? `Need ${need}${left ? ` off ${left}, RRR ${(need * 6 / left).toFixed(1)}` : ''}`
    : c.practice || c.tutorial ? 'Practice' : `Run rate ${duo.balls ? (duo.score * 6 / duo.balls).toFixed(2) : '0.00'}`;
  g.font = '800 10px system-ui,sans-serif';
  words(line, 486, y + 24, Math.min(10, 10 * 106 / g.measureText(line).width), '#9fb4d8');   // a long chase line must stay in its box
  words(duo.rule ? `Mystery: ${duo.rule.name}` : windText(duo.wind), 606, y + 12, 10, '#14213d');
  words(duo.delivery ? `${names.bowler ? names.bowler + ',' : duo.delivery.kind} ${duo.delivery.speed} km/h` : `${names.bowler || 'Bowling'} ${duo.wickets}-${duo.score}`, 606, y + 24, 10, '#14213d');
  const done = duo.balls % 6 || (duo.balls && duo.phase !== 'ready' ? 6 : 0), over = done ? duo.marks.slice(-done) : [];
  for (let i = 0; i < 6; i++) {
    const x = 790 + i * 18, mark = over[i];
    dot(x, y + 14, 8, mark === undefined ? '#c3cad6' : mark === 'W' ? '#d62828' : mark >= 4 ? '#e0a100' : '#14213d');
    if (mark !== undefined) words(String(mark), x, y + 18, 10, '#ffffff', 'center');
  }
}

function padHud(c) {
  // the field radar, top left
  if (prefs.radar) { g.save(); g.translate(62, 62); g.scale(0.47, 0.47); g.translate(-780, -120); drawMap(); g.restore(); }
  if (duo.phase !== 'over' && !duo.cfg.fielding) { timingMeter(); deliveryCard(); }   // no batting in fielding practice
  // Easy: say when to press, early enough for a person to react
  if (duo.phase === 'bowl' && ball && duo.delivery.easy && !stance.used && toContact() > 0) {
    const now = toContact() - SWING_LEAD <= EASY.cue;
    plate(375, 96, 150, 40, now ? '#1f8a70' : 'rgba(10,18,38,.8)');
    words(now ? 'HIT NOW!' : 'Wait...', 450, 123, 22, '#ffffff', 'center');
  }
  if (duo.shot && duo.phase === 'live') chip(`${duo.shot.label} ${Math.round(duo.shot.quality * 100)}%`, 124, 12, duo.shot.label === 'Sweet spot' ? '#ffd000' : '#ffffff');
  if (duo.phase !== 'over') scoreBar(c);
}

// ---------- the buttons themselves ----------
(function () {
  const $ = id => document.getElementById(id);
  const all = s => Array.from(document.querySelectorAll(s));
  const press = (node, down) => {
    node.addEventListener('pointerdown', e => { e.preventDefault(); node.classList.add('pressed'); down(e); });
    for (const kind of ['pointerup', 'pointercancel', 'pointerleave']) node.addEventListener(kind, () => node.classList.remove('pressed'));
    // Enter, Space and screen readers send a click with no pointer behind it
    if (node.tagName === 'BUTTON') node.addEventListener('click', e => { if (e.detail === 0) down(e); });
  };
  // touch the page only when something has changed, so nothing is rebuilt every frame
  const put = (target, key, value) => { if (target[key] !== value) target[key] = value; };

  for (const b of all('#pads .shot')) press(b, () => playShot(b.dataset.s));
  press($('bowlBtn'), () => { pointer.x = pointer.y = 0; if (duo && (duo.phase === 'ready' || canHurry())) duoClick(); });
  for (const b of all('#pads .run')) press(b, () => {
    const r = b.dataset.r;
    if (r === 'cancel') cancelRun(); else if (r === 'back') turnBack(); else call(0, +r);
  });

  function setIntent(kind) {
    play3.intent = kind === 'push' ? 'soft' : 'normal';
    $('intent').value = play3.intent;
    if ((kind === 'loft') !== opts.loft) $('loft').click();
  }
  for (const b of all('#intents button')) press(b, () => setIntent(b.dataset.i));

  // the movement pad: hold it anywhere off centre and he walks that way, diagonals included
  const walk = $('walk'), walkKnob = $('walkKnob');
  let walking = null;
  const stride = e => {
    const r = walk.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = 1 - (e.clientY - r.top) / r.height * 2;
    const long = Math.hypot(x, y), k = long < 0.15 ? 0 : Math.min(1, long / 0.45) / long;
    walkPad = k ? [x * k, y * k] : [0, 0];
    walkKnob.style.transform = `translate(${(walkPad[0] * r.width * 0.27).toFixed(1)}px, ${(-walkPad[1] * r.height * 0.27).toFixed(1)}px)`;
  };
  const halt = () => { walking = walkPad = null; walkKnob.style.transform = ''; walk.classList.remove('pressed'); };
  press(walk, e => { walking = e.pointerId; walk.setPointerCapture && walk.setPointerCapture(e.pointerId); stride(e); });
  walk.addEventListener('pointermove', e => { if (e.pointerId === walking) stride(e); });
  for (const kind of ['pointerup', 'pointercancel', 'lostpointercapture']) walk.addEventListener(kind, halt);

  const stick = $('stick');
  // arrows turn the shot direction 15 degrees at a time while the joystick has the keyboard
  stick.addEventListener('keydown', e => {
    const turn = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!turn) return;
    e.preventDefault(); e.stopPropagation();
    const [x, y] = aimToStick(opts.aim), a = Math.atan2(y, x) + turn * Math.PI / 12;
    opts.aim = stickToAim(Math.cos(a), Math.sin(a));
    if (duo) duo.did.aim = true;
    sync();
  });
  for (let i = 0; i < 8; i++) {
    const tick = document.createElement('i');
    tick.style.transform = `rotate(${i * 45}deg) translateY(var(--tick))`;
    tick.className = 'tick';
    stick.appendChild(tick);
  }
  let dragging = null, held = null;           // held: where the finger is, so the knob can stay under it
  const drag = e => {
    const r = stick.getBoundingClientRect(), sx = e.clientX - r.left - r.width / 2, sy = e.clientY - r.top - r.height / 2;
    if (Math.hypot(sx, sy) < r.width * 0.08) return;          // too near the middle to mean a direction
    opts.aim = stickToAim(sx, sy);
    held = [sx / r.width, sy / r.height];
    if (duo) duo.did.aim = true;
    sync();
  };
  press(stick, e => { dragging = e.pointerId; stick.setPointerCapture && stick.setPointerCapture(e.pointerId); drag(e); });
  stick.addEventListener('pointermove', e => { if (e.pointerId === dragging) drag(e); });
  for (const kind of ['pointerup', 'pointercancel']) stick.addEventListener(kind, () => { dragging = null; held = null; });

  $('replaysOn').checked = prefs.replays;
  $('replaysOn').addEventListener('change', e => setReplays(e.target.checked));
  $('skipReplay').addEventListener('click', () => stopReplay());
  $('replayOff').addEventListener('click', () => { setReplays(false); stopReplay(); });
  $('radar').checked = prefs.radar;
  $('radar').addEventListener('change', e => { prefs.radar = e.target.checked; storePrefs(); });

  addEventListener('keydown', e => {
    if (!buttonsOn() || mode !== 'duo' || e.repeat || e.ctrlKey || e.metaKey) return;
    const kind = { f: 'front', b: 'back', v: 'special', c: 'leave' }[e.key.toLowerCase()];
    if (kind) playShot(kind);
  });

  const HELP = {
    buttons: ['Tap the pitch, press Bowl, or press space: next ball.',
      'Front foot (F or space) or Back foot (B): play the shot. Time it just before the ball arrives.',
      'Joystick or the radar: where to hit. Push, Stroke or Loft (L): how.',
      'Special (V): scoop, reverse sweep or helicopter, depending on the joystick. Leave (C): let it go.',
      'Move batsman pad (or W A S D / arrows): step across the crease, up and down the pitch, or diagonally.',
      '1 / 2: run. 3: cancel or dive. 4: turn back. (Player 2: 9 / 0, 8, 7.) R: replay. P or Esc: pause.'],
    aim: ['Click or tap: next ball. Move to aim the bat, click or tap (or space) to swing.',
      'W A S D or arrows: step across, forward and back.', 'Tap the field map: choose where to hit.',
      '1 / 2: run. 3: cancel or dive. 4: turn back. (Player 2: 9 / 0, 8, 7.)',
      'L: loft. F / B: front or back foot. R: replay. P or Esc: pause.']
  };
  const intro = document.querySelector('body > p');
  const aimIntro = intro.innerHTML;
  window.setControls = function (value) {
    prefs.controls = value === 'aim' ? 'aim' : 'buttons'; storePrefs();
    $('controls').value = prefs.controls;
    document.body.classList.toggle('buttons', buttonsOn());
    play3.camera = buttonsOn() ? 'shoulder' : 'batter';
    $('camera').value = play3.camera;
    play3.foot = 'none'; opts.shot = 0; $('foot').value = 'none'; $('shot').value = 0; stepKeys.clear();
    if (stance) stance.stepped = false;
    const list = document.querySelector('#pause ul');
    list.textContent = '';
    for (const line of HELP[prefs.controls]) list.appendChild(document.createElement('li')).textContent = line;
    if (buttonsOn()) intro.innerHTML = '<b>Joystick</b> picks where to hit, <b>Push / Stroke / Loft</b> how. Press <b>Front foot</b> or <b>Back foot</b> just before the ball arrives.';
    else intro.innerHTML = aimIntro;
    sync();
  };
  $('controls').addEventListener('change', e => { setControls(e.target.value); e.target.blur(); });
  // the whole page goes full screen, so the picture can size itself and the pause menu still shows
  const root = document.documentElement;
  const fullScreen = () => {
    if (document.fullscreenElement) return document.exitFullscreen();
    if (root.requestFullscreen) root.requestFullscreen().then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape')).catch(() => {});
  };
  $('fullBtn').addEventListener('click', fullScreen);
  $('cornerFull').addEventListener('click', fullScreen);

  // big screen: on during a match. "Menu" brings the page's buttons back until a mode or Big screen is picked
  let wantBig = true;
  const setBig = on => { wantBig = on; $('bigBtn').classList.toggle('on', on); sync(); if (!on) scrollTo(0, 0); };
  $('menuBtn').addEventListener('click', () => {
    if (!wantBig) return setBig(true);
    if (duo && (duo.phase === 'runup' || duo.phase === 'bowl' || duo.phase === 'live')) $('pauseBtn').click();    // not mid-ball
    setBig(false);
  });
  $('bigBtn').addEventListener('click', () => setBig(!wantBig));
  $('cornerPause').addEventListener('click', () => $('pauseBtn').click());
  for (const id of ['quick', 'duo', 'tutorial', 'practice']) $(id).addEventListener('click', () => setBig(true));

  // show the right buttons for what is happening
  const shotButtons = all('#pads .shot'), runKeys = all('#pads .run'), intentButtons = all('#intents button');
  const special = $('pads').querySelector('[data-s=special]'), knob = $('knob');
  let shown = '';
  function sync() {
    const inMatch = mode === 'duo' && !!duo;
    const solo = inMatch && !!duo.cfg.solo;
    const playing = buttonsOn() && inMatch && !duo.cfg.fielding && $('career').hidden;
    put($('corner'), 'hidden', !playing);
    document.body.classList.toggle('big', playing && wantBig);
    put($('menuBtn'), 'textContent', wantBig ? '\u2630 Menu' : '\u2922 Big');
    // with the menu open, fit the picture into what is left of the window so the score bar stays on screen
    const stage = $('stage'), fit = playing && solo && !wantBig && innerWidth > innerHeight;
    put(stage.style, 'maxWidth', fit ? `min(99vw, ${Math.round(Math.max(innerHeight - stage.offsetTop - 6, innerHeight * 0.6) * 1.8)}px)` : '');
    document.body.classList.toggle('pads-solo', buttonsOn() && solo && !duo.cfg.fielding);
    const show = GL.ok && buttonsOn() && inMatch && !duo.cfg.fielding && !aerial && !replay && !paused && duo.phase !== 'over';
    put($('pads'), 'hidden', !show);
    if (!show) { if (walking !== null) halt(); return; }
    const live = duo.phase === 'live';
    for (const b of shotButtons) put(b, 'hidden', live);
    for (const b of runKeys) put(b, 'hidden', !live || !solo);
    if (live && walking !== null) halt();
    for (const id of ['moveBox', 'stick', 'intents']) put($(id).style, 'visibility', live ? 'hidden' : '');
    put($('bowlBtn'), 'hidden', !(duo.phase === 'ready' || canHurry()));
    $('pads').classList.toggle('waiting', duo.phase !== 'bowl');
    const now = opts.loft ? 'loft' : play3.intent === 'soft' ? 'push' : 'stroke';
    for (const b of intentButtons) b.classList.toggle('on', b.dataset.i === now);
    const trick = ['', 'Scoop', 'Reverse', 'Heli'][trickFor(opts.aim)];
    if (shown !== trick) { shown = trick; special.innerHTML = `Special<br>${trick}`; }
    const degrees = Math.round(opts.aim * 180 / Math.PI);
    if (stick.getAttribute('aria-valuenow') !== String(degrees)) {
      stick.setAttribute('aria-valuenow', degrees);
      stick.setAttribute('aria-valuetext', Math.abs(degrees) < 8 ? 'straight' : `${Math.abs(degrees)} degrees to the ${degrees > 0 ? 'off' : 'leg'} side`);
    }
    let [x, y] = held || aimToStick(opts.aim);
    const size = Math.hypot(x, y) || 1, reach = held ? Math.min(size, 0.34) : 0.34;
    put(knob.style, 'left', `${(50 + x / size * reach * 100).toFixed(1)}%`);
    put(knob.style, 'top', `${(50 + y / size * reach * 100).toFixed(1)}%`);
    const risk = live ? dangerColour() : '';
    for (const b of runKeys) {
      if (b.dataset.r === '1' || b.dataset.r === '2') { if (b.dataset.colour !== risk) { b.dataset.colour = risk; b.style.background = risk; } }
      b.classList.toggle('on', duo.calls[0] === +b.dataset.r);
    }
    // while waiting, the bat is held in front of him wherever he has walked to
    if (!stance.swing && duo.phase !== 'bowl') stance.aim = { x: stance.x + 0.32, y: 0.5 };
  }
  const watch = () => { sync(); requestAnimationFrame(watch); };
  $('fullBtn').hidden = $('cornerFull').hidden = !root.requestFullscreen;
  const savedCamera = prefs.camera;
  setControls(prefs.controls);
  // the camera chosen last time, if there was one (switching controls picks that mode's usual view)
  if (buttonsOn()) $('camera').value = play3.camera = savedCamera;
  requestAnimationFrame(watch);
})();
