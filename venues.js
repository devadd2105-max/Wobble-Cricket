'use strict';
// Stylised 3D grounds. Angles are measured from the middle of the pitch:
// 0 is behind the bowler, PI is behind the striker, -PI/2 is the far side from the side camera.
const VENUES = {
  maidan:  { name: 'Dusty maidan', sky: '#f4a261', grass: '#6f7a3a', around: '#b88a4d', pitch: '#c9a472', tall: 90, roof: null, seats: ['#7a4b3a', '#dcd5c7'] },
  club:    { name: 'Club oval', sky: '#8ecae6', grass: '#2d6a3e', around: '#7a9e6a', pitch: '#d6c28f', tall: 70, roof: null, seats: ['#f4f1ea', '#e4e0d6'] },
  rooftop: { name: 'Rooftop nets', sky: '#6d4c7d', grass: '#1d7874', around: '#222629', pitch: '#2b2d42', tall: 260, roof: null, seats: ['#222629', '#393e46'], nets: true },
  night:   { name: 'Floodlit stadium', sky: '#16233d', grass: '#1f5e32', around: '#10141c', pitch: '#cfc2a5', tall: 300, roof: '#778da9', seats: ['#1b263b', '#415a77'], lights: true },
  lords:   { name: "Lord's", sky: '#a9d6f5', grass: '#3b7d34', around: '#8d8f8a', pitch: '#cdb887', tall: 250, roof: '#eef0f2', seats: ['#d9dde0', '#c3c9ce'], lights: true, lords: true },
  chepauk: { name: 'Chepauk', sky: '#bfe0f2', grass: '#4f9a2f', around: '#9a9a8e', pitch: '#c8a96e', tall: 290, roof: '#ffffff', seats: ['#e9a52b', '#2f6690'], lights: true, chepauk: true }
};
let venue = VENUES.maidan, aerial = false, spin3 = 0;

// Boundary distance in metres. Lord's is a longer, squarer ground; others differ a little by side.
function ropeAt(a) {
  const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  if (venue.lords) return Math.min(72, 1 / Math.pow(Math.pow(c / 72, 4) + Math.pow(s / 59, 4), 0.25));
  if (venue.chepauk) return 65;
  return 65 + 5 * Math.cos(a) - 4 * Math.sin(a);
}
const around = (a, grow = 1, y = 0) => {
  const r = ropeAt(a) * M * grow;
  return [CENTRE.x * M + Math.cos(a) * r, y, Math.sin(a) * r];
};
const ringPoints = (grow, y = 0, n = 48) => Array.from({ length: n }, (_, i) => around(i / n * Math.PI * 2, grow, y));
const depth = p => toCam(p)[2];
const near3 = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

// A slow circle above the ground, to look at the whole model
function aerialCamera() {
  spin3 = performance.now() * 0.00018;           // the same speed on any screen
  look([CENTRE.x * M + Math.cos(spin3) * 6800, 4600, Math.sin(spin3) * 6800], [CENTRE.x * M, -200, 0]);
}
