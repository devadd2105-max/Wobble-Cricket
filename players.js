'use strict';
// The players: ten kits and one character model built from simple solid shapes.
// base = shirt and trousers, trim = collar and cuffs, slash = the stripe across the shirt
const kit = (name, base, trim, slash, extra = {}) => ({ name, shirt: base, trousers: base, pads: base, trim, slash, band: trim, ...extra });
const KITS = [
  kit('Classic White', '#f4f5f7', '#dfe3e8', null, { band: '#f4f5f7' }),
  kit('Blue Strike', '#1750c4', '#4cc3ff', '#4cc3ff', { band: '#f4f5f7' }),
  kit('Shadow Black', '#1b1d22', '#16b3c9', '#16b3c9', { band: '#1b1d22' }),
  kit('Energy Yellow', '#ffd60a', '#158a3b', '#158a3b', { pads: '#158a3b' }),
  kit('Fire Red', '#d81e28', '#17181c', '#17181c', { trousers: '#17181c', pads: '#d81e28' }),
  kit('Royal Purple', '#5b1fae', '#b478ff', '#b478ff', { pads: '#34207f', band: '#34207f' }),
  kit('Aqua Wave', '#16a9c9', '#9aeaf5', '#8fe3f0', { band: '#0d6e86' }),
  kit('Heritage Cream', '#f6efdd', '#8d1f33', '#8d1f33'),
  kit('Forest Green', '#12652f', '#63d471', '#63d471', { pads: '#0f5528' }),
  kit('Navy Pink', '#1d2266', '#ff3d9a', '#ff3d9a', { pads: '#1d2266' }),
  // the last two are earned in shot challenges
  kit('Sunset Orange', '#f3722c', '#5a189a', '#5a189a', { pads: '#5a189a' }),
  kit('Midnight Teal', '#073b4c', '#06d6a0', '#06d6a0', { pads: '#073b4c' })
];
const wearing = [0, 3];                       // kit of player 1 and player 2
try {
  const saved = JSON.parse(localStorage.getItem('wobbleKits'));
  if (Array.isArray(saved)) saved.slice(0, 2).forEach((k, i) => { if (Number.isInteger(k) && KITS[k]) wearing[i] = k; });
} catch (e) {}
// the fielding side wears something neither batter is wearing
const opposition = () => KITS[[1, 4, 8].find(i => !wearing.includes(i))];

const SKINS = ['#c68642', '#a96b32', '#d99a6c', '#8d5524'];
const HAIR = '#1d1512', WHITE = '#f4f5f7';

// A rounded, tapered body part from a to b. rings are [how far along, half width, half depth].
function shape(a, b, wideWay, rings, colour, sides = 14) {
  GL.loft(a, b, wideWay, rings, colour, sides);
}
const tube = (a, b, r0, r1, colour, sides = 10) => shape(a, b, [1, 0, 0], [[0, r0 * 0.6, r0 * 0.6], [0.08, r0, r0], [0.92, r1, r1], [1, r1 * 0.6, r1 * 0.6]], colour, sides);

// Head with hair and a face. F = where the face looks, R = to the player's right.
function head3(at, F, R, skin, k = 1, detail = true, helmet = null) {
  const to = (r, y, f) => [at[0] + (R[0] * r + F[0] * f) * k, at[1] + y * k, at[2] + (R[2] * r + F[2] * f) * k];
  GL.sphere(at, 11.5 * k, skin, [1, 1.12, 1], detail ? undefined : GL.COARSE);
  const top = helmet || HAIR;
  GL.sphere(to(0, 6, -2), 12 * k, top, [1, 0.74, 1], detail ? undefined : GL.COARSE);
  if (!detail) return;
  if (helmet) GL.limb(to(-8, 5, 10), to(8, 5, 10), 3 * k, helmet);          // peak
  else {                                                                    // swept-up quiff and sides
    GL.sphere(to(2, 13, 3), 6.5 * k, HAIR, [1.1, 0.8, 1.1]);
    GL.sphere(to(-3, 12, 5), 5 * k, HAIR, [1, 0.8, 1]);
    for (const s of [-1, 1]) GL.sphere(to(8.5 * s, 3, -2), 4.5 * k, HAIR);
  }
  for (const s of [-1, 1]) {
    GL.sphere(to(11 * s, -1, -1), 2.6 * k, skin, [0.8, 1.2, 0.8], GL.COARSE);          // ears
    GL.sphere(to(4 * s, 0.5, 10.3), 1.9 * k, WHITE, [1, 0.8, 1], GL.COARSE);           // eyes
    GL.sphere(to(4 * s, 0.4, 11.8), 1.05 * k, '#17120f', [1, 1, 1], GL.COARSE);
    GL.limb(to(2 * s, 3.6, 11.2), to(6.4 * s, 4, 10), 1.3 * k, HAIR, false);           // brows
  }
  GL.sphere(to(0, -2.4, 11.2), 2 * k, skin, [0.9, 1.1, 1], GL.COARSE);                 // nose
  GL.limb(to(-3, -6.6, 9.6), to(3, -6.6, 9.6), 1.2 * k, '#8c3b32', false);             // mouth
}

// Shirt with collar, stripe and badge, from the waist up to the neck
function torso(waist, neck, across, F, k, outfit, detail) {
  const rings = [[0, 11, 7.5], [0.22, 10.5, 7], [0.55, 13.5, 9], [0.82, 17, 9], [0.95, 14, 7.5], [1.03, 5, 4.5]].map(([t, w, d]) => [t, w * k, d * k]);
  const colour = outfit.slash ? (side, front, t) => {
    if (front <= 0.15) return outfit.shirt;
    const d = t - (0.4 + 0.27 * side);
    return Math.abs(d) < 0.085 || Math.abs(d + 0.19) < 0.035 ? outfit.slash : outfit.shirt;
  } : outfit.shirt;
  GL.loft(waist, neck, across, rings, colour, detail ? 26 : 10, detail ? 22 : 1, F);
  if (!detail) return;
  const up = (t, r, f) => [0, 1, 2].map(i => waist[i] + (neck[i] - waist[i]) * t + across[i] * r * k + F[i] * f * k);
  for (const s of [-1, 1]) GL.limb(up(1.02, 6 * s, 2), up(0.93, 0.8 * s, 8.4), 2.6 * k, outfit.trim);   // collar
  GL.sphere(up(0.74, 6, 9), 2.3 * k, outfit.shirt === '#f4f5f7' ? '#2b2d42' : '#ffd166', [1, 1.2, 0.5], GL.COARSE);   // badge
  GL.limb(up(0.01, -10.5, 0), up(0.01, 10.5, 0), 3 * k, outfit.trousers, false);
}

// A batting pad down the front of the shin
function pad(knee, foot, F, R, k, colour, detail) {
  const at = (p, r, f, y = 0) => [p[0] + (R[0] * r + F[0] * f) * k, p[1] + y * k, p[2] + (R[2] * r + F[2] * f) * k];
  const low = [foot[0], foot[1] + 6 * k, foot[2]];
  for (const r of detail ? [-4.4, 0, 4.4] : [0]) GL.limb(at(low, r, 5), at(knee, r, 5, 8), (detail ? 6.4 : 13) * k, colour);
  GL.limb(at(knee, -6, 7.5, 3), at(knee, 6, 7.5, 3), 8 * k, colour);        // knee roll
}

function shoe(foot, F, k, detail) {
  const at = (f, y) => [foot[0] + F[0] * f * k, foot[1] + y * k, foot[2] + F[2] * f * k];
  GL.limb(at(-3, 0), at(8, 0), 8.5 * k, WHITE);
  if (detail) GL.limb(at(-3, -3), at(9, -3), 3 * k, '#8d99ae', false);
}

function glove(at, k, detail, colour = WHITE) {
  GL.sphere(at, 6 * k, colour, [1, 1.15, 1], detail ? undefined : GL.COARSE);
  if (detail) GL.sphere([at[0], at[1] + 5 * k, at[2]], 4.2 * k, '#d9dde2', [1.2, 0.7, 1.2], GL.COARSE);
}

// A standing or running player at (x, z), facing the given angle (0 = towards the bowler's end).
// Each kit and pose is built once and then reused, so a full field stays quick to draw.
// A pose: swing (legs and arms while running), lean, crouch, arm (bowling or throwing angle), cheer
const step = (v, size) => Math.round((v || 0) / size) * size;
const poseOf = o => ({ swing: step(o.swing, 0.125), lean: step(o.lean, 0.12), crouch: step(o.crouch, 0.5), arm: o.arm == null ? null : step(o.arm, 0.35), cheer: !!o.cheer });
// where the right hand is in a bowling or throwing action: angle 0 hangs down, PI is straight up
const armReach = a => ({ r: 19, up: 106 - Math.cos(a) * 40, f: -Math.sin(a) * 40 });
function handAt(x, z, face, arm, size) {
  const h = armReach(arm), F = [Math.cos(face), Math.sin(face)];
  return [x + (-F[1] * h.r + F[0] * h.f) * size, h.up * size, z + (F[0] * h.r + F[1] * h.f) * size];
}
function character(x, z, outfit, o = {}) {
  const { scale = 1, face = Math.PI, pads = false, gloves = false, skin = SKINS[0], y = 0 } = o;
  const pose = poseOf(o);
  const detail = Math.hypot(cam.eye[0] - x, cam.eye[2] - z) < 2600;
  const key = [outfit.name, ...Object.values(pose), pads, gloves, skin, detail].join();
  GL.model(key, () => standing(outfit, pose, pads, gloves, skin, detail), [x, y, z], face, scale);
}

// The model itself, at the origin and facing +x
function standing(outfit, pose, pads, gloves, skin, detail) {
  const { swing, lean, crouch, arm, cheer } = pose;
  const F = [1, 0, 0], R = [0, 0, 1], k = 1, down = 24 * crouch;
  const sl = Math.sin(lean), cl = Math.cos(lean);
  // r = to the right, up, f = forwards; leaning tips everything forwards from the feet
  const at = (r, up, f) => [f + up * sl, up * cl, r];
  for (const s of [-1, 1]) {
    const stride = 22 * swing * s, kick = Math.max(0, swing * s) * 16;
    const hip = at(7 * s, 66 - down, -down * 0.4), foot = [stride, 5 + kick * 0.8, 10 * s * (1 + crouch * 0.5)];
    const mid = at(9 * s, 36 - down * 0.55, stride * 0.5 + 3 + down * 0.6 + kick * 0.5);
    const knee = [mid[0] * (1 - 0.4 * Math.abs(sl)) + stride * 0.2, mid[1], mid[2]];
    tube(hip, knee, 8, 6, outfit.trousers);
    tube(knee, foot, 6, 4.6, outfit.trousers);
    if (pads) pad(knee, foot, F, R, k, outfit.pads, detail);
    shoe(foot, F, k, detail);
    const shoulder = at(17 * s, 106 - down, 0);
    let elbow = at(21 * s, 88 - down, -stride * 0.5), hand = at(21 * s, 70 - down + Math.abs(swing) * 12, -stride + 3);
    if (crouch) { elbow = at(17 * s, 84 - down, 12); hand = at(7 * s, 68 - down, 24); }
    if (cheer) { elbow = at(27 * s, 124, 2); hand = at(25 * s, 150, 5); }
    if (arm != null && s === 1) { const h = armReach(arm); hand = at(h.r, h.up - down, h.f); elbow = at(19, (106 + h.up) / 2 - down, h.f / 2); }
    if (arm != null && s === -1) { elbow = at(-22, 106 - down, 14); hand = at(-16, 112 - down + Math.cos(arm) * 14, 32); }
    tube(shoulder, elbow, 6.2, 4.6, outfit.shirt);                    // sleeve
    tube(elbow, hand, 4.4, 3.2, skin);
    const between = t => [0, 1, 2].map(i => elbow[i] + (hand[i] - elbow[i]) * t);
    if (detail) {
      GL.limb(between(-0.08), between(0.06), 10, outfit.trim, false);          // cuff
      GL.limb(between(0.7), between(0.95), 7.4, outfit.band);                  // wristband
    }
    if (gloves) glove(hand, k, detail);
    else GL.sphere(hand, 4, skin, [1, 1.2, 1], GL.COARSE);
  }
  torso(at(0, 64 - down, -down * 0.4), at(0, 112 - down, 0), R, [cl, -sl, 0], k, outfit, detail);
  tube(at(0, 110 - down, 0), at(0, 119 - down, 0), 4.5, 4.5, skin, 8);
  head3(at(0, 128 - down, 0), F, R, skin, k, detail);
}
