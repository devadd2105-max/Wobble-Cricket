# Wobble Cricket

A 3D physics cricket game in plain JavaScript and WebGL 2, with no libraries.
The first 2D edition is in [Wobble-Cricket-Original](https://github.com/devadd2105-max/Wobble-Cricket-Original).

**Play:** open `index.html`. Move the mouse (or drag) to swing; click to start.

## Modes
- **1 player:** bat until you are out. Run with keys 1 and 2, cancel or dive with 3.
- **2 players:** same device, one batter each. Both press run (keys 1/2 and 9/0); if they differ, they run 1.
- **Career:** scenarios, net survival, challenge links, a drafted league, coins, skills and bats.
- **Classic:** the original flat rules with fielders hovering in the swing plane.

## Batting
The ball has line, swing and turn. The batter reaches across to the line, but late movement can beat him.
Tap the corner map to aim, toggle lofted shots (L), and pick shot, feet, intent and grip.
Scoop, helicopter, reverse sweep and power hitting score quickly but get you out more often.

## Rules
Bowled, caught and run out. Fours and sixes. Odd runs and the end of an over change the strike.
LBW, wides, no balls, byes and stumpings are not included.

## Looks
Ten kits (pick them under "Ground, camera and kits"), six grounds including stylised Lord's and Chepauk,
three cameras and a "View ground" fly-around. Slow devices drop to a smaller picture without shadows.

## How it works
- `gl.js`: a small WebGL 2 renderer with lighting and a sun shadow map.
- `players.js`: the kits and the player model, built from simple solid shapes.
- `anim.js`: animations and effects (bursts, banners, camera smoothing, sky and floodlight glow). Physics runs in fixed 1/120 s ticks.
- **Batter and bat:** a Verlet ragdoll and a damped-spring bat.
- **Physics:** fixed 1/120 s steps with substeps, so every screen refresh rate plays the same.

Inspired by the physics cricket genre, including Bennett Foddy's *Little Master Cricket*.
All code and art here are original.
