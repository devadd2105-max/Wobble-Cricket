# Wobble Cricket

A physics cricket game in plain JavaScript and HTML canvas, with no libraries.

**Play:** open `index.html`. Move the mouse (or drag) to swing; click to start.

Use the slider to set 0 to 9 fielders. Changing it starts a new innings, and each setting has its own best score.

## How it works
- **Batter:** a ragdoll using Verlet integration, with distance constraints for bones.
- **Bat:** a damped spring follows the mouse angle, so it has weight.
- **Ball:** gravity and bounce, with bat speed added to the shot on contact.
- **Substeps:** 10 per frame so a fast ball does not pass through the bat.

## Scoring
Over the right edge: 6 on the full, 4 after a bounce. Shorter shots score 1 to 3.
You are out if bowled, or caught by a fielder before the ball bounces.

Inspired by the physics cricket genre, including Bennett Foddy's *Little Master Cricket*.
All code and art here are original.
