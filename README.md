# Wobble Cricket

A 3D physics cricket game in plain JavaScript and WebGL 2, with no libraries.
The first 2D edition is in [Wobble-Cricket-Original](https://github.com/devadd2105-max/Wobble-Cricket-Original).

**Play:** open `index.html`. Tap the pitch (or **Bowl**, or space) for a ball.

## Controls
On-screen buttons laid out like a mobile cricket game, with the camera over the batter's shoulder:
- **Joystick** (bottom left) or the field radar (top left): where to hit.
- **Push / Stroke / Loft:** how to hit.
- **Front foot / Back foot** (F or space, B): play the shot, timed just before the ball arrives. The bat finds the
  ball's line; timing and choosing the right foot for the length are up to you.
- **Special** (V): scoop, reverse sweep or helicopter, depending on the joystick. **Leave** (C): no shot.
- **Move batsman** pad (W A S D or arrows): across the crease, up and down the pitch, or diagonally.
- The timing meter (bottom centre) shows early, perfect or late. During a run the buttons become Run 1, Run 2,
  Cancel / Dive and Turn back (keys 1 to 4). P pauses, R replays.

**Names** (on the picture) lets you type names for both batters and the bowler; they are saved on your device.

During a match the picture fills the window. **Menu** (on the picture) brings back the modes and settings, and the
button beside Pause goes full screen.

Settings can hide the field map, or put the camera behind the bowler or at an angle.

**Difficulty** starts on **Easy** (with the on-screen buttons): a slower ball, a **HIT NOW!** cue, forgiving timing and
fielders who drop more. Choose **Normal** under settings for the full game. Challenge links and the league are always Normal.

**Move to aim** is the other choice under settings: move to aim the bat, click or tap to swing, W A S D for footwork.

## Modes
- **1 player:** bat until you are out. Run with keys 1 and 2, cancel or dive with 3, turn back with 4.
- **2 players:** same device, one batter each. Both press run (keys 1/2 and 9/0); if they differ, they run 1.
- **Career:** scenarios (including a last-ball chase and surviving an express over), nets with a moving target,
  challenge links, a drafted league, coins, skills and bats. "Standard stats" switches upgrades off.
- **Tutorial:** five short steps. **Practice:** repeat any delivery, or practise run-outs by choosing the end and the throw.
- **Classic:** the original flat game with fielders hovering in the swing plane.

## Batting is simulated in 3D
The bowler, ball, bat and batter share one space. The ball leaves the bowler's hand, swings, bounces and turns;
the bat swings through an arc in depth; the shot comes from where and when they meet.
- Timing: late goes to the off side and stays down, early goes to leg and lifts. The same slip costs more against a
  quick or full ball than a slow one.
- Eleven deliveries, including yorkers, bouncers, swing, spin, a slower ball and an off cutter.
- Aim (automatic with the on-screen buttons): off the middle of the blade, or toe or handle, loses power. A contact card shows what happened.
- A drive is rewarded for being in line. Lofted drives need good timing. Scoop, reverse sweep, helicopter and
  power hitting pay more when perfect and get you out when not.

## Running and fielding
A SAFE / TIGHT / LIKELY OUT estimate (not a promise) shows before and during a run. Dives are a gamble: too early
and the batter crawls in. Fielders are quick, strong-armed or safe-handed, and can fumble a fast ball.
Fielders work out where the ball is going: one cuts it off, another backs up, catches can be dropped, a spare man
backs up throws, and the ball comes back to the keeper when nobody runs.
Field settings: balanced, attacking, defensive, protect the boundary.

## Rules
Bowled, caught and run out. Fours and sixes. Odd runs and the end of an over change the strike.
LBW, wides, no balls, byes and stumpings are not included.

## Looks
Ten kits plus two earned in shot challenges (with stances, gloves and bat sounds), three saved loadouts, six grounds including stylised Lord's and Chepauk,
four cameras and a "View ground" fly-around. Slow devices drop to a smaller picture without shadows.

## How it works
- `bat3d.js`: the 3D batting simulation, in metres, with no drawing code.
- `controls.js`: the on-screen controls, timing meter, delivery card, pitch marker and score bar.
- `duo.js`: the match, running and throws. `field.js`: where the fielders go and whether a catch sticks. `extras.js`: feedback, risk estimate, rewards, replay, fielding practice.
- `modes.js`: pause, tutorial, practice and settings. `menu.js`: modes and career menus.
- `gl.js`: a small WebGL 2 renderer with lighting and a sun shadow map. `render3d.js`: cameras, players and graphics.
- `players.js`: kits and player models. `anim.js`: animations and effects.
- Physics runs in fixed 1/120 s ticks with substeps, so every screen refresh rate plays the same.

## Not done
Playtesting by people. Real-phone, audio and high-refresh checks. LBW, wides, no balls, byes and stumpings.
Fielding is hands-on only in fielding practice.

Inspired by the physics cricket genre, including Bennett Foddy's *Little Master Cricket*.
All code and art here are original.

## Broadcast touches
- Fans in the stands wear the two players' kits.
- A score board on the sight screen shows the score, overs, both batters and the state of the ball.
- Fours and sixes are replayed automatically; Skip, tap, or "Replays off" (also in settings) ends or disables them. The Replay button still shows the last ball on demand.
- A dismissed batter walks to the dugout while a card shows their innings and the team score.
- The ball scuffs and darkens as it ages (it also swings less); the HUD and sight-screen board show its state.
