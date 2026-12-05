// The screenshot scenes behind ?shot=start|play|discovery|end. Each one plays the real
// rules forward from a fresh world, steered by the same autopilot a mouse click uses,
// so the frame is what a short game really looks like and the same seed always gives
// the same frame.
import { SHIP, STATION, STEP } from './config.js';
import { EVENT_DISCOVER, EVENT_OVER, steerToward } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 40;
const END_LIMIT_SECONDS = 600;
const HOLD = { turn: 0, thrust: false, brake: true, scan: false };

/** The autopilot's controls for one step: refuel at the station when low, hold still
 *  while docked or scanning, otherwise steer at the nearest unsurveyed world. */
function autopilotControls(world) {
  const state = world.state;
  if (state.scanning !== null) return HOLD;
  if (state.docked && state.fuel < 95) return HOLD;
  let targetX = STATION.x;
  let targetY = STATION.y;
  if (state.fuel >= 35 || state.docked) {
    let best = null;
    let bestDistance = Infinity;
    for (const planet of state.planets) {
      if (planet.surveyed) continue;
      const d = Math.hypot(planet.x - state.ship.x, planet.y - state.ship.y);
      if (d < bestDistance) {
        bestDistance = d;
        best = planet;
      }
    }
    if (best !== null) {
      targetX = best.x;
      targetY = best.y;
    }
  }
  const controls = steerToward(state, targetX, targetY);
  const near = world.nearestPlanet();
  controls.scan = near.planet !== null && !near.planet.surveyed && near.distance < SHIP.scanRange;
  return controls;
}

/**
 * Set `world` to the named scene (start, play, discovery or end; any other name is
 * start) and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'discovery' && name !== 'end') {
    // Title over a scenic stretch of chart: the ship sits above the title panel,
    // pointing down at Virelia, with Korthos in frame to the right.
    world.placeShip(1150, 100, 2.47);
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      world.step(STEP, HOLD, true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'discovery') {
    // Play until the first world is surveyed, then a breath more, so the toast lands.
    for (let index = 0; index < END_LIMIT_SECONDS / STEP; index += 1) {
      const events = world.step(STEP, autopilotControls(world), false);
      if (events & EVENT_DISCOVER) {
        for (let extra = 0; extra < 0.6 / STEP; extra += 1) world.step(STEP, HOLD, false);
        break;
      }
      if (events & EVENT_OVER) break;
    }
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  for (let index = 0; index < limit / STEP; index += 1) {
    if (world.step(STEP, autopilotControls(world), false) & EVENT_OVER) break;
  }
  const over = world.state.outcome !== null;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
}
