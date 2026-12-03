'use strict';
// Broadcast touches: fans in the two kits, the board on the sight screen, the walk to the dugout, and ball wear.

// ---------- ball wear: the ball scuffs and darkens the more it is bowled (it already swings less, see features.js) ----------
const wearOf = () => duo ? Math.min(1, (duo.cfg.wear || 0) + duo.balls / 90) : 0;
const wearWord = w => w < 0.12 ? 'New' : w < 0.4 ? 'Used' : w < 0.75 ? 'Worn' : 'Old';
const hexMix = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');

// ---------- fans: most of each stand wears one of the two kits ----------
function fanColour(n, k, i) {
  const [a, b] = [KITS[wearing[0]], KITS[wearing[1]]];
  const h = (n * 7 + k * 3 + i * 5 + (n * k)) % 10, home = i % 2 ? b : a, away = i % 2 ? a : b;
  if (h < 5) return home.shirt;
  if (h < 7) return away.shirt;
  return CROWD[(n * 3 + k * 5 + i * 7) % CROWD.length];
}

// ---------- the dugout where a dismissed batter walks ----------
const DUG = { a: -1.15, g: 0.93 };
function dugoutAt() { return around(DUG.a, DUG.g); }
function dugout() {
  const [x, , z] = dugoutAt();
  GL.box(x - 90, x + 90, 0, 6, z - 55, z + 55, '#6d6875');
  GL.box(x - 90, x + 90, 8, 70, z - 58, z - 52, '#2b2d42');                 // back wall
  GL.box(x - 90, x - 84, 8, 70, z - 58, z + 58, '#2b2d42');
  GL.box(x + 84, x + 90, 8, 70, z - 58, z + 58, '#2b2d42');
  GL.box(x - 96, x + 96, 70, 78, z - 64, z + 64, '#d9dee5');                // roof
  GL.box(x - 70, x + 70, 14, 20, z - 45, z - 20, '#f4f5f7');                // bench
  for (let k = -2; k <= 2; k++) GL.box(x + k * 28 - 8, x + k * 28 + 8, 20, 52, z - 44, z - 36, KITS[wearing[0]].shirt);   // team-mates
}
// 0..1 along the walk, and where the walker is
function walkState() {
  if (!duo || !duo.walk || !['result', 'over'].includes(duo.phase)) return null;
  const f = Math.max(0, Math.min(1, 1 - duo.t / duo.walk.len));
  return { f, who: duo.walk.who };
}
function walkPose(w) {
  const [dx, , dz] = dugoutAt(), sx = duo.walk.from[0], sz = duo.walk.from[1];
  const hold = 0.12, f = Math.max(0, (w.f - hold) / (1 - hold)), e = f * f * (3 - 2 * f) * 0.5 + f * 0.5;
  const x = sx + (dx - sx) * e, z = sz + (dz - sz) * e;
  return { x, z, face: Math.atan2(-(dz - sz), dx - sx), moving: f > 0 && f < 1, f };
}

// ---------- the board on the sight screen: a little LED display ----------
const GLYPH = {
  '0': '01110 10001 10011 10101 11001 10001 01110', '1': '00100 01100 00100 00100 00100 00100 01110', '2': '01110 10001 00001 00010 00100 01000 11111',
  '3': '11110 00001 00001 01110 00001 00001 11110', '4': '00010 00110 01010 10010 11111 00010 00010', '5': '11111 10000 11110 00001 00001 10001 01110',
  '6': '00110 01000 10000 11110 10001 10001 01110', '7': '11111 00001 00010 00100 01000 01000 01000', '8': '01110 10001 10001 01110 10001 10001 01110',
  '9': '01110 10001 10001 01111 00001 00010 01100', A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110',
  C: '01110 10001 10000 10000 10000 10001 01110', D: '11110 10001 10001 10001 10001 10001 11110', E: '11111 10000 10000 11110 10000 10000 11111',
  F: '11111 10000 10000 11110 10000 10000 10000', G: '01110 10001 10000 10111 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001',
  I: '01110 00100 00100 00100 00100 00100 01110', J: '00111 00010 00010 00010 00010 10010 01100', K: '10001 10010 10100 11000 10100 10010 10001',
  L: '10000 10000 10000 10000 10000 10000 11111', M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 11001 10101 10011 10001 10001 10001',
  O: '01110 10001 10001 10001 10001 10001 01110', P: '11110 10001 10001 11110 10000 10000 10000', Q: '01110 10001 10001 10001 10101 10010 01101',
  R: '11110 10001 10001 11110 10100 10010 10001', S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100',
  U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100', W: '10001 10001 10001 10101 10101 11011 10001',
  X: '10001 10001 01010 00100 01010 10001 10001', Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
  '/': '00001 00010 00010 00100 01000 01000 10000', '-': '00000 00000 00000 11111 00000 00000 00000', '.': '00000 00000 00000 00000 00000 01100 01100',
  '*': '00000 00100 10101 01110 10101 00100 00000', ':': '00000 01100 01100 00000 01100 01100 00000', '(': '00010 00100 01000 01000 01000 00100 00010',
  ')': '01000 00100 00010 00010 00010 00100 01000', '%': '11001 11010 00010 00100 01000 01011 10011', ' ': '00000 00000 00000 00000 00000 00000 00000'
};
const LED = {};
for (const k in GLYPH) LED[k] = GLYPH[k].split(' ');
const FLIP = 1;                      // set to -1 if the writing ever shows mirrored

function sightLines() {
  const c = duo.cfg, on = duo.striker, off = 1 - on;
  const nm = i => String(batterName(i, c.solo ? (i === on ? 'YOU' : 'PARTNER') : `P${i + 1}`)).toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, 7);
  const overs = `${Math.floor(duo.balls / 6)}.${duo.balls % 6}`;
  const row = i => `${nm(i)}${i === on ? '*' : ' '} ${duo.card[i].r}(${duo.card[i].b})`;
  return [[`${duo.score}/${duo.wickets}  OV ${overs}`, '#ffd166'], [row(on), '#ffffff'], [row(off), '#9fd4ff'], [`BALL ${wearWord(wearOf()).toUpperCase()} ${Math.round(wearOf() * 100)}%`, '#ff9f68']];
}
function sightBoard() {
  if (aerial || !duo || !GL.ok) return;
  const cx = CENTRE.x * M, x0 = cx + ropeAt(0) * M * 1.04 - 3;
  if (depth([x0, 80, 0]) < depth([cx, 0, 0]) + 200) return;
  const lines = sightLines(), s = 3.4, cw = 6 * s, top = 182, lh = 9 * s;
  GL.box(x0 - 2, x0 + 1, 52, top + 8, -178, 178, '#0b0e13');
  lines.forEach(([txt, colour], r) => {
    const w = txt.length * cw - s, z0 = -w / 2 * FLIP;
    const y1 = top - r * lh;
    [...txt].forEach((ch, ci) => {
      const g_ = LED[ch] || LED[' '];
      for (let py = 0; py < 7; py++) for (let px = 0; px < 5; px++) {
        if (g_[py][px] !== '1') continue;
        const za = z0 + (ci * 6 + px) * s * FLIP, zb = za + s * 0.86 * FLIP, ya = y1 - py * s, yb = ya - s * 0.86;
        GL.face([[x0 - 3, ya, za], [x0 - 3, ya, zb], [x0 - 3, yb, zb], [x0 - 3, yb, za]], colour);
      }
    });
  });
}

// ---------- the card shown while a batter walks off ----------
function walkCamera(w) {
  const p = walkPose(w), [dx, , dz] = dugoutAt(), sx = duo.walk.from[0], sz = duo.walk.from[1];
  const L = Math.hypot(dx - sx, dz - sz) || 1, ux = (dx - sx) / L, uz = (dz - sz) / L;
  // trail the walker from behind and a little to one side; the dugout comes into view ahead
  look([p.x - ux * 300 + uz * 90, 120, p.z - uz * 300 - ux * 90], [p.x + ux * 220, 55, p.z + uz * 220]);
}
function walkCard() {
  const w = walkState();
  if (!w) return;
  const c = duo.cfg, i = w.who, b = duo.card[i], name = batterName(i, c.solo ? 'You' : `Player ${i + 1}`);
  const x = buttonsOn() ? 585 : 12, y = buttonsOn() ? 8 : 135, wd = 305, ht = 112, a = Math.min(1, w.f * 10 + 0.1, (1 - w.f) * 8 + 0.3);
  g.save(); g.globalAlpha = Math.max(0, a);
  plate(x, y, wd, ht, 'rgba(10,18,38,.92)');
  plate(x, y, 7, ht, '#e63946');
  words(`OUT: ${name}`, x + 18, y + 26, 20, '#ffffff');
  words(String(duo.msg || '').replace(/\s+\(end of over\)/, ''), x + 18, y + 45, 12, '#ffd166', 'left', 700);
  words(`${b.r} off ${b.b}`, x + 18, y + 70, 19, '#ffffff');
  words(`SR ${b.b ? Math.round(b.r * 100 / b.b) : '-'}`, x + 140, y + 70, 15, '#9fb4d8');
  const overs = `${Math.floor(duo.balls / 6)}.${duo.balls % 6}`;
  words(`Innings ${duo.score}/${duo.wickets} after ${overs} overs`, x + 18, y + 92, 13, '#9fd4ff', 'left', 700);
  words(`Stand ended ${duo.walk.stand}`, x + 18, y + 106, 10, '#9fb4d8', 'left', 700);
  g.restore();
}

// ---------- replays after a big shot, with a Skip and an off switch ----------
const goodShot = why => /^(SIX|FOUR)/.test(why || '');
function autoReplayDue() {
  return !!(duo && duo.autoReplay && prefs.replays && duo.phase === 'result' && duo.t <= 0 && !replay && duo.last);
}
function setReplays(on) {
  prefs.replays = !!on;
  if (typeof storePrefs === 'function') storePrefs();
  const box = document.getElementById('replaysOn');
  if (box) box.checked = prefs.replays;
}
