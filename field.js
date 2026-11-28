'use strict';
// The fielding side's thinking: where the ball is going, who can get there, who backs up, and whether a catch sticks.

const STEP = 1 / 60;
const catchHeight = 2.6;
const reachOf = (f, bounced) => (bounced ? 1.6 : 2.8) * traitOf(f).reach;
const chaseSpeed = f => CHASE_SPEED * (duo.rule && duo.rule.chase || 1) * traitOf(f).chase;

// The ball's path from now on, moving it the same way the match does. Stops at the rope or when it has stopped.
function ballPath(m) {
  const b = { x: m.x, y: m.y, z: m.z, vx: m.vx, vy: m.vy, vz: m.vz, bounced: m.bounced }, path = [];
  const slow = Math.pow(opts.weather === 'Dew' ? 0.84 : 0.72, STEP);
  let rope = false;
  for (let t = STEP; t < 12 && !rope; t += STEP) {
    if (b.z > 0.05) { b.vx += duo.wind.x * STEP; b.vy += duo.wind.y * STEP; }
    b.x += b.vx * STEP; b.y += b.vy * STEP; b.vz -= 9.8 * STEP; b.z += b.vz * STEP;
    if (b.z <= 0) {
      b.z = 0; b.bounced = true; b.vz = b.vz < -2 ? -b.vz * 0.45 : 0;
      // several bounce steps happen between samples in the match, so slow it at the same overall rate
      b.vx *= slow; b.vy *= slow;
    }
    rope = dist(b, CENTRE) >= ropeAt(Math.atan2(b.y, b.x - CENTRE.x));
    path.push({ t, x: b.x, y: b.y, z: b.z, bounced: b.bounced, rope });
    if (b.bounced && !b.vz && Math.hypot(b.vx, b.vy) < 0.4) break;
  }
  return path;
}

// The first point on the path this fielder can reach in time, or the place where he gets nearest to doing so
function reachPoint(f, path, wait) {
  const speed = chaseSpeed(f);
  let best = null;
  for (const p of path) {
    if (p.rope) break;
    if (p.z > catchHeight) continue;
    const short = dist(f, p) - reachOf(f, p.bounced) - speed * Math.max(0, p.t - wait);
    if (short <= 0) return { p, t: p.t, short: 0 };
    if (!best || short < best.short) best = { p, t: p.t, short };
  }
  return best || { p: path[path.length - 1] || f, t: 12, short: 99 };
}

// One man goes to meet the ball, a second runs round behind him in case it gets through
function planField(m) {
  const path = ballPath(m), wait = Math.max(0, m.react);
  const ranked = duo.field.map(f => ({ f, ...reachPoint(f, path, wait) }))
    .sort((a, b) => (a.short > 0) - (b.short > 0) || (a.short ? a.short - b.short : a.t - b.t));
  const first = ranked[0];
  if (!first) return { path, men: [] };
  const later = path[Math.min(path.length - 1, Math.round((first.t + 1.2) / STEP))] || first.p;
  const second = ranked.slice(1).filter(r => r.f.role !== 'keeper').sort((a, b) => dist(a.f, later) - dist(b.f, later))[0];
  const men = [{ f: first.f, to: first.p, t: first.t, short: first.short }];
  if (second) men.push({ f: second.f, to: later, backup: true });
  const rope = path.length && path[path.length - 1].rope ? path[path.length - 1].t : Infinity;
  return { path, men, gathered: first.short ? null : { t: first.t, f: first.f, x: first.p.x, y: first.p.y, caught: !first.p.bounced }, rope };
}

function walkTo(f, to, speed, dt) {
  const d = dist(f, to), step = Math.min(speed * dt, d);
  if (d > 0.05) { f.x += (to.x - f.x) / d * step; f.y += (to.y - f.y) / d * step; }
}

// Move the fielders for one tick. The plan is worked out again a few times a second, as the ball does things.
function moveFielders(m, dt) {
  if (!m.plan || duo.clock - m.planned > 0.2) { m.plan = planField(m); m.planned = duo.clock; }
  if (m.react > 0) return;
  for (const man of m.plan.men) {
    // a slow ball close by he simply walks onto; a quick one he cuts off at the spot he picked
    const to = !man.backup && dist(man.f, m) < 5 && Math.hypot(m.vx, m.vy) < chaseSpeed(man.f) && m.z < catchHeight ? m : man.to;
    walkTo(man.f, to, chaseSpeed(man.f), dt);
  }
  // the keeper goes back to his stumps unless the ball is his
  const keeper = duo.field.find(f => f.role === 'keeper');
  if (keeper && !m.plan.men.some(man => man.f === keeper)) walkTo(keeper, { x: -1.2, y: 0 }, chaseSpeed(keeper), dt);
}

// A catch is easy for a man who is waiting under it, harder on the run or off a fierce hit
function catchChance(f, m) {
  const from = f.start || f, ran = dist(from, f), fierce = Math.hypot(m.vx, m.vy);
  const hands = traitOf(f).name === 'Safe hands' ? 0.06 : 0;
  return clamp(0.96 - Math.max(0, ran - 3) * 0.022 - Math.max(0, fierce - 20) * 0.025 + hands, 0.35, 0.98);
}

// While a throw is in the air, a spare man gets behind the stumps it is aimed at
function backUpThrow(m, dt) {
  const end = m.throwTo;
  if (!end || !m.thrower) return;
  const d = dist(m.thrower, end) || 1;
  const behind = { x: end.x + (end.x - m.thrower.x) / d * 5, y: end.y + (end.y - m.thrower.y) / d * 5 };
  if (!m.backer || m.backFor !== end) {
    m.backFor = end;
    m.backer = duo.field.filter(f => f !== m.thrower && f.role !== 'keeper').sort((a, b) => dist(a, behind) - dist(b, behind))[0];
  }
  if (m.backer) walkTo(m.backer, behind, chaseSpeed(m.backer), dt);
  const keeper = duo.field.find(f => f.role === 'keeper');
  if (keeper && keeper !== m.thrower) walkTo(keeper, { x: end.x ? -1.2 : -0.6, y: 0 }, chaseSpeed(keeper), dt);
}
const backedUp = m => !!(m.backer && dist(m.backer, m.throwTo) < 9);
