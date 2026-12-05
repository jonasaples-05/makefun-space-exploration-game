// The game's rules and state, with no drawing and no browser in it: the survey ship's
// thrust-and-drift flight, the planets to scan, the asteroid belt, fuel and hull, the
// discovery log, and the win and lose states. step() advances one fixed step and returns
// what happened as bit flags, so the caller can react without the world knowing about
// screens or sound. Nothing here allocates after createWorld returns.

import { ASTEROIDS, PLANETS, SHIP, STATION, TIME_LIMIT, VITALS, WORLD } from './config.js';

export const EVENT_SCAN_START = 1;
export const EVENT_DISCOVER = 2;
export const EVENT_HIT = 4;
export const EVENT_DOCK = 8;
export const EVENT_OVER = 16;
export const EVENT_LOW_FUEL = 32;

const TAU = Math.PI * 2;

/** Smallest signed turn from `from` to `to`, in radians. */
function angleTo(from, to) {
  let diff = (to - from) % TAU;
  if (diff > Math.PI) diff -= TAU;
  if (diff < -Math.PI) diff += TAU;
  return diff;
}

/**
 * Steering for a point: turn toward it, thrust when roughly lined up, brake when close
 * and fast. The mouse autopilot and the screenshot autopilot both steer through this.
 */
export function steerToward(state, targetX, targetY) {
  const ship = state.ship;
  const dx = targetX - ship.x;
  const dy = targetY - ship.y;
  const distance = Math.hypot(dx, dy);
  const speed = Math.hypot(ship.vx, ship.vy);
  const wanted = Math.atan2(dy, dx);
  const diff = angleTo(ship.angle, wanted);
  const turn = diff > 0.12 ? 1 : diff < -0.12 ? -1 : 0;
  // Ease off as we arrive: brake once the stopping distance is shorter than the gap.
  const stopDistance = (speed * speed) / (2 * SHIP.thrust * 0.6) + 30;
  const brake = distance < stopDistance && speed > 40;
  const thrust = !brake && Math.abs(diff) < 0.6 && distance > 26 && state.fuel > 0;
  return { turn, thrust, brake };
}

export function createWorld(random) {
  const ship = { x: 0, y: 0, vx: 0, vy: 0, angle: -Math.PI / 2, thrusting: false, braking: false, hitFlash: 0 };

  const planets = PLANETS.map((def) => ({
    ...def,
    surveyed: false,
    // Seeded land and cloud blobs, so each planet keeps its own face.
    blobs: Array.from({ length: 7 }, () => ({ a: random() * TAU, d: random() * 0.55, r: 0.16 + random() * 0.2 })),
    clouds: Array.from({ length: 5 }, () => ({ a: random() * TAU, d: random() * 0.6, r: 0.2 + random() * 0.18 })),
  }));

  const asteroids = [];
  for (let index = 0; index < ASTEROIDS.count; index += 1) {
    const angle = random() * TAU;
    const speed = ASTEROIDS.minSpeed + random() * (ASTEROIDS.maxSpeed - ASTEROIDS.minSpeed);
    asteroids.push({
      // The belt runs diagonally across the middle of the chart, between the inner
      // planets and the outer ones, so any long route has to cross it.
      x: 500 + random() * 2600,
      y: 800 + random() * 900,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: ASTEROIDS.minRadius + random() * (ASTEROIDS.maxRadius - ASTEROIDS.minRadius),
      rot: random() * TAU,
      vr: (random() - 0.5) * 0.9,
      verts: Array.from({ length: 8 }, (_, v) => ({ a: (v / 8) * TAU, d: 0.72 + random() * 0.28 })),
    });
  }

  // Three parallax star layers and a few nebula clouds, fixed for the seed.
  const stars = [];
  for (let layer = 0; layer < 3; layer += 1) {
    const count = 90 - layer * 20;
    for (let index = 0; index < count; index += 1) {
      stars.push({ x: random() * WORLD.width, y: random() * WORLD.height, layer, size: 0.8 + random() * (1.6 - layer * 0.4), twinkle: random() * TAU });
    }
  }
  const nebulae = [
    { x: 700, y: 600, r: 700, color: 0 },
    { x: 2800, y: 900, r: 800, color: 1 },
    { x: 1500, y: 2000, r: 750, color: 2 },
    { x: 3200, y: 1900, r: 600, color: 0 },
  ];

  const log = [];
  const state = {
    ship, planets, asteroids, stars, nebulae, log,
    fuel: VITALS.fuelMax,
    hull: VITALS.hullMax,
    score: 0,
    ore: 0,
    data: 0,
    bio: 0,
    surveyed: 0,
    elapsed: 0,
    timeLeft: TIME_LIMIT,
    scanning: null,
    docked: false,
    navTarget: null,
    scanRequest: false,
    outcome: null,
    toast: null,
    toastUntil: 0,
    lowFuelWarned: false,
    hitCooldown: 0,
  };

  function addLog(text) {
    log.push({ t: state.elapsed, text });
    if (log.length > 40) log.shift();
  }

  function reset() {
    ship.x = STATION.x;
    ship.y = STATION.y + STATION.radius + 70;
    ship.vx = 0;
    ship.vy = 0;
    ship.angle = -Math.PI / 2;
    ship.thrusting = false;
    ship.braking = false;
    ship.hitFlash = 0;
    for (const planet of planets) planet.surveyed = false;
    state.fuel = VITALS.fuelMax;
    state.hull = VITALS.hullMax;
    state.score = 0;
    state.ore = 0;
    state.data = 0;
    state.bio = 0;
    state.surveyed = 0;
    state.elapsed = 0;
    state.timeLeft = TIME_LIMIT;
    state.scanning = null;
    state.docked = false;
    state.navTarget = null;
    state.scanRequest = false;
    state.outcome = null;
    state.toast = null;
    state.toastUntil = 0;
    state.lowFuelWarned = false;
    state.hitCooldown = 0;
    log.length = 0;
    addLog('Mission start: survey 7 worlds.');
    addLog('Fuel full, hull sound.');
  }

  /** Put the ship somewhere for a screenshot scene (the title backdrop). */
  function placeShip(x, y, angle) {
    ship.x = x;
    ship.y = y;
    ship.vx = 0;
    ship.vy = 0;
    ship.angle = angle;
  }

  function nearestPlanet() {
    let best = null;
    let bestDistance = Infinity;
    for (const planet of planets) {
      const d = Math.hypot(planet.x - ship.x, planet.y - ship.y) - planet.radius;
      if (d < bestDistance) {
        bestDistance = d;
        best = planet;
      }
    }
    return { planet: best, distance: bestDistance };
  }

  function finishScan(planet) {
    planet.surveyed = true;
    state.surveyed += 1;
    state.score += planet.points;
    if (planet.resource === 'ore') state.ore += planet.amount;
    else if (planet.resource === 'data') state.data += planet.amount;
    else state.bio += planet.amount;
    const label = planet.resource === 'ore' ? 'ORE' : planet.resource === 'data' ? 'DATA' : 'BIO';
    addLog(`${planet.name} ✓ +${planet.amount} ${label} · ${planet.points} pts`);
    state.toast = `★ ${planet.name} surveyed — +${planet.amount} ${label}`;
    state.toastUntil = state.elapsed + 4;
    state.scanning = null;
    if (state.surveyed === planets.length) {
      state.outcome = 'win';
      addLog('Chart complete! All 7 done.');
      return EVENT_DISCOVER | EVENT_OVER;
    }
    return EVENT_DISCOVER;
  }

  /**
   * One fixed step. `controls` is { turn (-1, 0, 1), thrust, brake, scan }. With
   * `harmless` set (the title screen's backdrop) the ship drifts, asteroids drift, and
   * nothing scores, runs dry or ends.
   */
  function step(dt, controls, harmless) {
    let events = 0;
    state.elapsed += dt;
    if (!harmless) state.timeLeft = Math.max(0, state.timeLeft - dt);
    if (state.hitCooldown > 0) state.hitCooldown -= dt;
    if (ship.hitFlash > 0) ship.hitFlash -= dt;
    if (state.toast !== null && state.elapsed > state.toastUntil) state.toast = null;

    // Steering and thrust.
    ship.angle += controls.turn * SHIP.turn * dt;
    ship.thrusting = false;
    ship.braking = false;
    if (controls.thrust && state.fuel > 0) {
      ship.vx += Math.cos(ship.angle) * SHIP.thrust * dt;
      ship.vy += Math.sin(ship.angle) * SHIP.thrust * dt;
      if (!harmless) state.fuel = Math.max(0, state.fuel - SHIP.fuelBurn * dt);
      ship.thrusting = true;
    }
    if (controls.brake) {
      const damp = Math.exp(-2.2 * dt);
      ship.vx *= damp;
      ship.vy *= damp;
      if (!harmless && state.fuel > 0) state.fuel = Math.max(0, state.fuel - SHIP.brakeBurn * dt);
      ship.braking = true;
    }
    // Drag and the speed cap keep the drift readable.
    const drag = Math.exp(-SHIP.drag * dt);
    ship.vx *= drag;
    ship.vy *= drag;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > SHIP.maxSpeed) {
      ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
      ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
    }
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    // The chart's edge is a soft wall: bounce back in, gently.
    if (ship.x < 40) { ship.x = 40; ship.vx = Math.abs(ship.vx) * 0.5; }
    if (ship.x > WORLD.width - 40) { ship.x = WORLD.width - 40; ship.vx = -Math.abs(ship.vx) * 0.5; }
    if (ship.y < 40) { ship.y = 40; ship.vy = Math.abs(ship.vy) * 0.5; }
    if (ship.y > WORLD.height - 40) { ship.y = WORLD.height - 40; ship.vy = -Math.abs(ship.vy) * 0.5; }

    // Asteroids drift and wrap around the chart.
    for (const rock of asteroids) {
      rock.x += rock.vx * dt;
      rock.y += rock.vy * dt;
      rock.rot += rock.vr * dt;
      if (rock.x < -60) rock.x += WORLD.width + 120;
      if (rock.x > WORLD.width + 60) rock.x -= WORLD.width + 120;
      if (rock.y < -60) rock.y += WORLD.height + 120;
      if (rock.y > WORLD.height + 60) rock.y -= WORLD.height + 120;
    }

    if (harmless) return events;

    // Docking: slow and close to the station refuels and repairs.
    const stationDistance = Math.hypot(STATION.x - ship.x, STATION.y - ship.y);
    const wasDocked = state.docked;
    state.docked = stationDistance < STATION.radius + SHIP.dockRange && speed < 70;
    if (state.docked) {
      state.fuel = Math.min(VITALS.fuelMax, state.fuel + VITALS.dockRefuel * dt);
      state.hull = Math.min(VITALS.hullMax, state.hull + VITALS.dockRepair * dt);
      if (!wasDocked) {
        addLog('Docked — refuelling.');
        events |= EVENT_DOCK;
      }
    }

    // Planets are solid ground: bounce off their edge, never land on them.
    for (const planet of planets) {
      const dx = ship.x - planet.x;
      const dy = ship.y - planet.y;
      const d = Math.hypot(dx, dy);
      const min = planet.radius + SHIP.radius - 4;
      if (d < min && d > 0.01) {
        const push = (min - d) / min;
        ship.x += (dx / d) * push * 8;
        ship.y += (dy / d) * push * 8;
        const along = (ship.vx * dx + ship.vy * dy) / d;
        if (along < 0) {
          ship.vx -= (dx / d) * along * 1.4;
          ship.vy -= (dy / d) * along * 1.4;
        }
      }
    }

    // Asteroid scrapes: hull damage and a shove, throttled so one scrape is one scare.
    for (const rock of asteroids) {
      const dx = ship.x - rock.x;
      const dy = ship.y - rock.y;
      const d = Math.hypot(dx, dy);
      const min = rock.radius + SHIP.radius;
      if (d < min && d > 0.01) {
        ship.x += (dx / d) * (min - d);
        ship.y += (dy / d) * (min - d);
        ship.vx += (dx / d) * 60;
        ship.vy += (dy / d) * 60;
        state.hull = Math.max(0, state.hull - VITALS.scrapeDamage * dt);
        ship.hitFlash = 0.4;
        if (state.hitCooldown <= 0) {
          state.hitCooldown = 1.2;
          addLog('Hull scrape! Asteroid hit.');
          events |= EVENT_HIT;
        }
      }
    }

    // Scanning: hold near an unsurveyed planet and press scan; the beam needs time.
    const near = nearestPlanet();
    if (state.scanning !== null) {
      const target = state.scanning.planet;
      const inRange = Math.hypot(target.x - ship.x, target.y - ship.y) < target.radius + SHIP.scanRange;
      if (!inRange || target.surveyed) {
        state.scanning = null;
      } else {
        state.scanning.progress += dt / VITALS.scanSeconds;
        if (state.scanning.progress >= 1) events |= finishScan(target);
      }
    } else if (controls.scan && near.planet !== null && !near.planet.surveyed && near.distance < SHIP.scanRange) {
      state.scanning = { planet: near.planet, progress: 0 };
      addLog(`Scanning ${near.planet.name}…`);
      events |= EVENT_SCAN_START;
    }

    // Low fuel is a warning, not yet a loss.
    if (!state.lowFuelWarned && state.fuel < 25) {
      state.lowFuelWarned = true;
      addLog('Fuel below 25% — head home!');
      events |= EVENT_LOW_FUEL;
    }
    if (state.fuel >= 25) state.lowFuelWarned = false;

    // The three ways a mission ends.
    if (state.hull <= 0) {
      state.outcome = 'wrecked';
      addLog('Hull breached — ship lost.');
      events |= EVENT_OVER;
    } else if (state.fuel <= 0 && speed < 25 && !state.docked) {
      state.outcome = 'stranded';
      addLog('Out of fuel — drifting cold.');
      events |= EVENT_OVER;
    } else if (state.timeLeft <= 0) {
      state.outcome = 'time';
      addLog('Charter expired — head home.');
      events |= EVENT_OVER;
    }
    return events;
  }

  reset();
  return { state, reset, step, placeShip, nearestPlanet };
}
