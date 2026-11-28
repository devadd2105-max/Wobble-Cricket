'use strict';
// Animation and effects. Everything here is for the eyes only and never changes the physics.
const FX = {
  now: 0, dt: 0, last: 0, balls: 0, match: null, released: -9, struck: -9, ended: -9, broke: null,
  bounced: false, high: false, phase: '', bits: [], fields: new WeakMap(), camera: null
};
const ease = t => t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);

function burst(at, count, colours, speed, size, gravity = 500, life = 0.7) {
  for (let i = 0; i < count && FX.bits.length < 160; i++) {
    const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.6);
    FX.bits.push({ p: at.slice(), v: [Math.cos(a) * v * 0.6, speed * (0.4 + Math.random()), Math.sin(a) * v * 0.6],
      colour: colours[i % colours.length], size: size * (0.6 + Math.random() * 0.7), gravity, life: life * (0.6 + Math.random() * 0.6) });
  }
}

// Notice what has just happened in the match, once per frame
function watchMatch() {
  const now = performance.now() / 1000;
  FX.dt = Math.min(0.05, Math.max(0, now - FX.last)); FX.last = FX.now = now;
  if (!duo) return;
  if (duo !== FX.match) Object.assign(FX, { match: duo, balls: duo.balls, broke: null, bits: [], released: -9, struck: -9, ended: -9, phase: duo.phase });
  if (duo.phase !== FX.phase) {
    if (duo.phase === 'bowl') { FX.released = now; FX.bounced = false; }
    if (duo.phase === 'ready' || duo.phase === 'runup') FX.broke = null;
    if (duo.phase === 'live') {
      FX.struck = now;
      const style = contactStyle(duo.shot && duo.shot.label), sweet = style === CONTACT['Sweet spot'];
      const at = FX.hit && now - FX.hit.t < 0.5 ? FX.hit.at : sized(P(body.neck.x + 60, body.neck.y + 30));
      if (!duo.cfg.fielding) burst(at.slice(), sweet ? 22 : 10, [style.colour, '#ffffff'], sweet ? 200 : 120, sweet ? 3 : 2.2, 300, 0.35);
    }
    FX.phase = duo.phase;
  }
  if (ball && ball.bounced && !FX.bounced) { FX.bounced = true; const at = deliveryAt(ball); burst([at[0], 2, at[2]], 12, ['#d9c08f', '#bfa672'], 70, 3, 260, 0.45); }
  if (duo.map && duo.phase === 'live') {
    const m = duo.map;
    if (FX.high && m.z <= 0.05 && !m.held && !m.throwTo) burst([m.x * M, 3, m.y * M], 14, ['#8fbf6a', '#c9b98a'], 150, 5, 500, 0.5);
    FX.high = m.z > 1.5;
  }
  if (duo.balls !== FX.balls) {
    FX.balls = duo.balls; FX.ended = now;
    const why = duo.msg;
    if (/^Bowled|^Run out/.test(why)) {
      const x = /^Bowled/.test(why) || !duo.map || duo.map.x < PITCH / 2 ? STUMP.x + 9 : 585;
      FX.broke = { x, t: now };
      burst([x, 40, 0], 12, ['#f4d35e', '#e3b778'], 220, 3.5, 600, 0.9);
    }
    if (/^(SIX|FOUR)/.test(why) && duo.map) burst([duo.map.x * M, 40, duo.map.y * M], 90, ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#ffffff'], 520, 8, 420, 1.8);
  }
}

function drawBits() {
  FX.bits = FX.bits.filter(b => (b.life -= FX.dt) > 0);
  for (const b of FX.bits) {
    b.v[1] -= b.gravity * FX.dt;
    for (let i = 0; i < 3; i++) b.p[i] += b.v[i] * FX.dt;
    if (b.p[1] < 1) { b.p[1] = 1; b.v = [0, 0, 0]; }
    const s = b.size, p = b.p;
    GL.face([[p[0] - s, p[1], p[2]], [p[0], p[1] + s, p[2] + s * 0.5], [p[0] + s, p[1], p[2]], [p[0], p[1] - s, p[2] - s * 0.5]], b.colour, true);
  }
}

// A fielder's legs move with the ground he covers
function strideOf(f) {
  let s = FX.fields.get(f);
  if (!s) FX.fields.set(f, s = { x: f.x, y: f.y, phase: 0, moving: 0, face: 0 });
  const d = Math.hypot(f.x - s.x, f.y - s.y);
  if (d > 0.001 && d < 3) { s.phase += d * 3.2; s.moving = 0.15; s.face = Math.atan2(f.y - s.y, f.x - s.x); }
  else s.moving -= FX.dt;
  s.x = f.x; s.y = f.y;
  return s;
}

// The camera glides to where it should be and never jumps
function glide() {
  if (aerial) { FX.camera = null; return; }
  const eye = cam.eye.slice(), target = cam.target.slice(), was = FX.camera;
  if (was && FX.dt < 0.05) {
    const k = 1 - Math.exp(-FX.dt * 9);
    for (let i = 0; i < 3; i++) { eye[i] = was.eye[i] + (eye[i] - was.eye[i]) * k; target[i] = was.target[i] + (target[i] - was.target[i]) * k; }
    look(eye, target);
  }
  FX.camera = { eye, target };
}

// A big banner that pops in after the ball
function announce() {
  if (!duo || (duo.phase !== 'result' && duo.phase !== 'over')) return;
  const t = FX.now - FX.ended, why = duo.msg;
  const [word, colour] = /^SIX/.test(why) ? ['SIX!', '#ffd60a'] : /^FOUR/.test(why) ? ['FOUR!', '#4cc9f0'] : /^(Bowled|Caught|Run out)/.test(why) ? ['OUT!', '#ef233c'] : [null];
  if (!word || t > 1.7) return;
  const pop = t < 0.22 ? ease(t / 0.22) * 1.18 : t < 0.34 ? 1.18 - ease((t - 0.22) / 0.12) * 0.18 : 1;
  g.save();
  g.globalAlpha = t > 1.4 ? (1.7 - t) / 0.3 : 1;
  g.translate(W / 2, duo.phase === 'over' ? 100 : 310); g.scale(pop, pop); g.rotate(-0.05);
  g.font = 'italic 900 84px system-ui,sans-serif'; g.textAlign = 'center';
  g.lineJoin = 'round'; g.lineWidth = 14; g.strokeStyle = '#14213d'; g.strokeText(word, 0, 0);
  g.fillStyle = colour; g.fillText(word, 0, 0);
  g.restore();
}

// Soft clouds (or stars at night) that stay put as the camera turns
function skyDetail(horizon) {
  const night = venue.name === 'Floodlit stadium', yaw = Math.atan2(cam.f[2], cam.f[0]);
  for (let i = 0; i < (night ? 70 : 14); i++) {
    const a = i * 2.39996 - yaw, turn = Math.atan2(Math.sin(a), Math.cos(a));
    if (Math.abs(turn) > 1) continue;
    const x = W / 2 + Math.tan(turn) * FOCAL, y = horizon - 40 - (i * 53) % 190;
    if (night) { g.fillStyle = `rgba(255,255,255,${0.35 + (i % 5) * 0.13})`; g.fillRect(x, y, 1.6, 1.6); continue; }
    const drift = (FX.now * (2 + i % 3)) % 60 - 30;
    g.fillStyle = venue.name === 'Dusty maidan' ? 'rgba(255,214,170,.5)' : 'rgba(255,255,255,.55)';
    for (const [dx, dy, r] of [[0, 0, 22], [24, 4, 16], [-26, 6, 14], [8, -10, 15]]) {
      g.beginPath(); g.ellipse(x + dx + drift, y + dy, r * 1.5, r * 0.7, 0, 0, 7); g.fill();
    }
  }
}

// Glare around the floodlight banks at night, and gently darkened corners everywhere
function finishPicture() {
  if (venue.name === 'Floodlit stadium' && !aerial) {
    for (const a of [0.75, 2.4, -0.75, -2.4]) {
      const at = around(a, 1.45, 745), p = depth(at) > depth([CENTRE.x * M, 0, 0]) + 200 && project(at);
      if (!p) continue;
      const r = 260 * p.s + 25, glow = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      glow.addColorStop(0, 'rgba(255,250,220,.75)'); glow.addColorStop(1, 'rgba(255,250,220,0)');
      g.fillStyle = glow; g.fillRect(p.x - r, p.y - r, r * 2, r * 2);
    }
  }
  const edge = g.createRadialGradient(W / 2, H / 2, H * 0.55, W / 2, H / 2, W * 0.68);
  edge.addColorStop(0, 'rgba(0,0,0,0)'); edge.addColorStop(1, 'rgba(0,0,0,.28)');
  g.fillStyle = edge; g.fillRect(0, 0, W, H);
}
