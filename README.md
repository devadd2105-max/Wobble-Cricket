# Wobble Cricket

A 3D physics cricket game in plain JavaScript and HTML canvas, with no libraries.
The first 2D edition is in [Wobble-Cricket-Original](https://github.com/devadd2105-max/Wobble-Cricket-Original).

**Play:** open `index.html`. Move the mouse (or drag) to swing; click to start.

Use the slider to set 0 to 9 fielders. Changing it starts a new innings, and each setting has its own best score.

## Fielders
Use the slider to set 0 to 9 fielders.

## Two players (same device)
- The player on strike holds the mouse. Click to start each delivery.
- A pacer or spinner runs in, and the ball type and speed are shown.
- The corner map shows the ball and the fielders.
- To run, both players press Run 1 or Run 2 (keys 1/2 and 9/0). If they differ, they run 1.
- Bowled, caught and run out. Odd runs and the end of an over change the strike.
- The innings ends after 3 wickets. LBW, wides and no balls are not included.

## Shot control (2 players and Career)
- Tap the corner map to aim anywhere through 360 degrees.
- Toggle lofted shots (L), and try the scoop, reverse sweep or helicopter (harder to time).
- Timing is shown after each hit. Choose clear, overcast (swing) or dew (faster outfield).

## Career
Scenarios, net survival with bonus zones, challenge links, a league with a drafted squad,
coins to upgrade skills, bats and grounds, commentary, optional crowd sound and a wagon wheel.
Progress is saved in your browser.

## Grounds and cameras
Lord's, Chepauk, a dusty maidan, a club oval, rooftop nets and a floodlit stadium, each a stylised
model drawn in code. "View ground" circles the whole venue. Side, behind-batter and broadcast cameras.

## More controls (2 players and Career)
Front or back foot, soft or power intent, three grips, wind, and Cancel / Dive (keys 3 and 8).
The captain moves fielders after boundaries and the bowler reacts to your form. Mystery box overs and
an end-of-innings breakdown.

## How it works
- **Batter:** a ragdoll using Verlet integration, with distance constraints for bones.
- **Bat:** a damped spring follows the mouse angle, so it has weight.
- **Ball:** gravity and bounce, with bat speed added to the shot on contact.
- **Substeps:** 10 per frame so a fast ball does not pass through the bat.

## Scoring (1 player)
Over the right edge: 6 on the full, 4 after a bounce. Shorter shots score 1 to 3.
You are out if bowled, or caught by a fielder before the ball bounces.

Inspired by the physics cricket genre, including Bennett Foddy's *Little Master Cricket*.
All code and art here are original.
