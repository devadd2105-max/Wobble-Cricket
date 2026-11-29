'use strict';
// Batting in true 3D. Bowler, ball, bat and batter all share one space, in metres:
//   x = across the pitch (+ is the off side), y = height, z = down the pitch from the striker's stumps.
// Nothing here draws anything, so one delivery and one swing can be tested on their own.

const SIM = {
  g: 9.8, ball: 0.05,
  stumps: { half: 0.115, height: 0.72 },
  release: { x: -0.37, y: 1.58, z: 18.77 },      // the bowler's hand at the top of the action
  pace: 0.6,                                     // balls travel at this share of real speed, so they can be read
  bat: { from: 0.22, to: 0.92, sweet: 0.69, reach: 0.11 },   // along the bat from the hands; reach = how close counts
  // radians: bottom of the arc is 0. The bat snaps down out of the backlift, then swings at `rate`,
  // so it reaches the bottom 0.086 s after the press while the timing margins stay the same
  swing: { back: -2.0, snap: -0.7, snapTime: 0.03, rate: 12.5, end: 2.2, lead: 0.086 },
  crease: { x: [-0.75, 0.3], z: [0.5, 2.4], start: { x: -0.32, z: 1.2 }, speed: 2.8, accel: 45 }
};

const v3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  unit: a => { const d = Math.hypot(...a) || 1; return [a[0] / d, a[1] / d, a[2] / d]; }
};
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ---------- the delivery ----------
// How far down the pitch it lands, from the delivery's old length figure
function pitchDepth(at) {
  const table = [[90, 0], [175, 2.4], [330, 7], [520, 11]];
  for (let i = 1; i < table.length; i++) {
    const [a, za] = table[i - 1], [b, zb] = table[i];
    if (at <= b) return za + (zb - za) * Math.max(0, at - a) / (b - a);
  }
  return 11;
}
// where a line figure (-26..26) is across the pitch, in metres
const lineAcross = line => line * (SIM.stumps.half / 11);

function release3(d) {
  const r = SIM.release, speed = d.speed / 3.6 * (d.pace || SIM.pace);
  const full = d.bounceAt <= 100, zb = full ? 0.2 : pitchDepth(d.bounceAt);
  const t = (r.z - zb) / speed;
  // the ball swings in the air on its way, but still lands where the bowler meant
  const ax = (d.air || 0) * 0.011 + (d.swing || 0) / 220 * 0.9;
  const land = full ? 0.55 : SIM.ball;
  return {
    three: true, x: r.x, y: r.y, z: r.z,
    vx: (lineAcross(d.line || 0) - r.x - 0.5 * ax * t * t) / t,
    vy: (land - r.y + 0.5 * SIM.g * t * t) / t,
    vz: -speed, ax, bounced: false, hit: false
  };
}

function flight3(b, d, dt) {
  const ax = b.bounced ? 0 : b.ax;
  b.vx += ax * dt; b.vy -= SIM.g * dt;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  if (b.y < SIM.ball && b.vy < 0) {
    b.y = SIM.ball;
    b.vy = -b.vy * (b.z > 9 ? 0.68 : 0.55) * d.kick;
    if (!b.bounced) {
      b.vz *= clamp(0.95 * (1 + (d.skid - 1) * 0.5), 0.75, 1.15);
      // off the pitch it heads for its line at the batter, moved sideways by any turn or seam
      const target = lineAcross(clamp((d.line || 0) + (d.deviate || 0), -26, 26));
      b.vx = (target - b.x) / Math.max(0.1, (b.z - 0.7) / -b.vz);
    }
    b.bounced = true;
  }
}

// Where the ball will be when it reaches a plane across the pitch
function arrival3(from, d, z, step = 1 / 600) {
  const b = { ...from };
  let t = 0, bounce = null;
  while (b.z > z && t < 4) {
    const was = b.bounced;
    flight3(b, d, step); t += step;
    if (!was && b.bounced) bounce = { x: b.x, z: b.z };
  }
  return { x: b.x, y: b.y, z: b.z, t, bounce };
}

const hitsStumps = (b, before) => before > 0 && b.z <= 0 && Math.abs(b.x) < SIM.stumps.half + SIM.ball && b.y < SIM.stumps.height + SIM.ball;

// ---------- the batter and his bat ----------
function newStance() {
  return { x: SIM.crease.start.x, z: SIM.crease.start.z, vx: 0, vz: 0, walk: 0, aim: { x: 0, y: 0.5 }, swing: null, used: false, pose: null, phi: -0.25 };
}
const contactPlane = s => s.z + 0.25;

// Where the hands go so the sweet spot passes through the aim point, and the plane the bat swings in
function batPose(s, aim = s.aim) {
  const shoulder = [s.x, 1.35, s.z];
  const target = [aim.x, aim.y, contactPlane(s)];
  const reach = v3.sub(target, shoulder), len = clamp(Math.hypot(...reach), 0.25, 1.4);
  const d = v3.unit(reach), at = v3.add(shoulder, v3.mul(d, len));
  const forward = v3.unit(v3.sub([0, 0, 1], v3.mul(d, d[2])));
  return { shoulder, hands: v3.sub(at, v3.mul(d, SIM.bat.sweet)), d, f: forward, at };
}
const batDir = (p, phi) => v3.add(v3.mul(p.d, Math.cos(phi)), v3.mul(p.f, Math.sin(phi)));
const batFace = (p, phi) => v3.add(v3.mul(p.d, -Math.sin(phi)), v3.mul(p.f, Math.cos(phi)));

function startSwing(s) {
  if (s.used) return false;               // one swing at each ball
  s.used = true;
  s.swing = { t: 0, pose: batPose(s) };
  s.phi = SIM.swing.back;
  return true;
}

// Move the swing on; `ready` is true while the bowler is coming in
function stepStance(s, dt, ready, move = { x: 0, z: 0 }, footZ = SIM.crease.start.z) {
  const c = SIM.crease;
  if (!s.swing) {
    // he gathers speed and stops quickly, and walks where the vector points: across, along or both
    const push = c.accel * dt;
    const dvx = move.x * c.speed - (s.vx || 0), dvz = move.z * c.speed - (s.vz || 0), need = Math.hypot(dvx, dvz), k = need > push ? push / need : 1;
    s.vx = (s.vx || 0) + dvx * k; s.vz = (s.vz || 0) + dvz * k;
    const was = [s.x, s.z];
    s.x = clamp(s.x + s.vx * dt, ...c.x);
    s.z = clamp(s.z + s.vz * dt, ...c.z);
    if (move.x || move.z) s.stepped = true;
    else if (!s.stepped) s.z += clamp(footZ - s.z, -c.speed * dt, c.speed * dt);
    s.walk = (s.walk || 0) + Math.hypot(s.x - was[0], s.z - was[1]) * 9;      // how far his feet have shuffled
    s.pose = batPose(s);
    const rest = ready ? SIM.swing.back : -0.25;
    s.phi += clamp(rest - s.phi, -9 * dt, 9 * dt);
    return;
  }
  s.swing.t += dt;
  s.pose = s.swing.pose;
  const w = SIM.swing, t = s.swing.t;
  s.phi = t < w.snapTime ? w.back + (w.snap - w.back) * Math.max(0, t) / w.snapTime : Math.min(w.end, w.snap + w.rate * (t - w.snapTime));
}

// Does the swinging bat touch the ball? If so, say exactly how.
function batHits(s, b) {
  if (!s.swing || s.swing.missed || Math.abs(s.phi) > 1.45) return null;
  const p = s.swing.pose, dir = batDir(p, s.phi), rel = v3.sub([b.x, b.y, b.z], p.hands);
  const along = v3.dot(rel, dir);
  if (along < SIM.bat.from - 0.05 || along > SIM.bat.to + 0.05) return null;
  if (Math.hypot(...v3.sub(rel, v3.mul(dir, along))) > SIM.bat.reach) return null;
  const sideways = Math.abs(v3.dot(rel, v3.unit(v3.cross(p.d, p.f))));
  return {
    phi: s.phi + 0.05,                                   // first touch comes a fraction before the middle of the ball
    t: clamp((along - SIM.bat.from) / (SIM.bat.to - SIM.bat.from), 0, 1),
    across: sideways * 100,                              // centimetres off the middle of the blade
    x: b.x, y: b.y, z: b.z
  };
}

// The description of a contact that shot selection and scoring work from
function contactNumbers(c) {
  const line = c.x * 60, power = 0.82;
  return { x: 215 - c.phi * 70, z: line, t: c.t, vx: 1100 * power, vy: 0, phi: c.phi, miss: line - c.across, across: c.across };
}
