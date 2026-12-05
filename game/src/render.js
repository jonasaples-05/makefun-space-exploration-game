// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// window follows the ship across the chart; the HUD, the minimap and the discovery log
// sit on top of it. Planets, stars and the ship are all drawn here by code — no images.
import { FIELD, FONT, LOG_LINES, PALETTE, SCORE_TARGET, SHIP, STATION, WORLD } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const TAU = Math.PI * 2;

/** The top bar's height, and the side panels' geometry. */
const TOP_BAR = 46;
const MAP = { x: FIELD.width - 216, y: 56, w: 200, h: 134 };
const LOG = { x: FIELD.width - 256, y: 198, w: 240, line: 19, head: 30 };

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0, cameraX: 0, cameraY: 0 };
  const scoreLabel = cachedLabel('SCORE ');
  const surveyedLabel = cachedLabel('');
  const finalLabel = cachedLabel('Score ');
  const bestLabel = cachedLabel('Best ');

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  /** Convert a screen point (CSS pixels, canvas-relative) to chart coordinates. */
  function toWorld(screenX, screenY) {
    const ratio = window.devicePixelRatio || 1;
    const lx = (screenX * ratio - view.x) / view.scale;
    const ly = (screenY * ratio - view.y) / view.scale;
    return { x: lx + view.cameraX, y: ly + view.cameraY };
  }

  function cameraFor(state) {
    const ship = state.ship;
    view.cameraX = Math.min(WORLD.width - FIELD.width, Math.max(0, ship.x - FIELD.width / 2));
    view.cameraY = Math.min(WORLD.height - FIELD.height, Math.max(0, ship.y - FIELD.height / 2));
  }

  function drawBackground(state, time) {
    context.fillStyle = PALETTE.deepSpace;
    context.fillRect(view.cameraX - 40, view.cameraY - 40, FIELD.width + 80, FIELD.height + 80);
    // Nebula clouds, drifting slowly behind everything (parallax 0.25).
    const nebulaColors = [PALETTE.nebulaA, PALETTE.nebulaB, PALETTE.nebulaC];
    for (const nebula of state.nebulae) {
      const x = nebula.x * 0.25 + view.cameraX * 0.75;
      const y = nebula.y * 0.25 + view.cameraY * 0.75;
      const gradient = context.createRadialGradient(x, y, 0, x, y, nebula.r);
      gradient.addColorStop(0, nebulaColors[nebula.color]);
      gradient.addColorStop(1, 'rgba(10, 15, 34, 0)');
      context.fillStyle = gradient;
      context.fillRect(x - nebula.r, y - nebula.r, nebula.r * 2, nebula.r * 2);
    }
    // Stars in three parallax layers, each twinkling on its own phase.
    for (const star of state.stars) {
      const factor = 0.2 + star.layer * 0.35;
      const x = star.x * factor + view.cameraX * (1 - factor);
      const y = star.y * factor + view.cameraY * (1 - factor);
      if (x < view.cameraX - 10 || x > view.cameraX + FIELD.width + 10) continue;
      if (y < view.cameraY - 10 || y > view.cameraY + FIELD.height + 10) continue;
      const alpha = 0.45 + 0.4 * Math.sin(time * 1.4 + star.twinkle);
      context.globalAlpha = Math.max(0.15, Math.min(1, alpha));
      context.fillStyle = star.layer === 0 ? PALETTE.starDim : PALETTE.star;
      context.beginPath();
      context.arc(x, y, star.size, 0, TAU);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawPlanet(planet, time) {
    // Atmosphere glow.
    const glow = context.createRadialGradient(planet.x, planet.y, planet.radius * 0.7, planet.x, planet.y, planet.radius * 1.5);
    glow.addColorStop(0, planet.ocean + '55');
    glow.addColorStop(1, 'rgba(10, 15, 34, 0)');
    context.fillStyle = glow;
    context.beginPath();
    context.arc(planet.x, planet.y, planet.radius * 1.5, 0, TAU);
    context.fill();
    // Ocean, land blobs and drifting clouds.
    context.fillStyle = planet.ocean;
    context.beginPath();
    context.arc(planet.x, planet.y, planet.radius, 0, TAU);
    context.fill();
    context.save();
    context.beginPath();
    context.arc(planet.x, planet.y, planet.radius, 0, TAU);
    context.clip();
    context.fillStyle = planet.land;
    for (const blob of planet.blobs) {
      const bx = planet.x + Math.cos(blob.a) * blob.d * planet.radius;
      const by = planet.y + Math.sin(blob.a) * blob.d * planet.radius;
      context.beginPath();
      context.arc(bx, by, blob.r * planet.radius, 0, TAU);
      context.fill();
    }
    context.globalAlpha = 0.35;
    context.fillStyle = planet.cloud;
    for (const cloud of planet.clouds) {
      const drift = time * 0.02 + cloud.a;
      const cx = planet.x + Math.cos(drift) * cloud.d * planet.radius;
      const cy = planet.y + Math.sin(drift) * cloud.d * planet.radius;
      context.beginPath();
      context.ellipse(cx, cy, cloud.r * planet.radius, cloud.r * planet.radius * 0.4, drift, 0, TAU);
      context.fill();
    }
    context.restore();
    context.globalAlpha = 1;
    // Rim light.
    context.strokeStyle = 'rgba(238, 241, 245, 0.35)';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(planet.x, planet.y, planet.radius, 0, TAU);
    context.stroke();
    // Name, and what a scan found — or a question mark while it waits. Labels only
    // draw when the whole label block is inside the view, never half-clipped at an edge.
    const labelsInView = planet.y - planet.radius - 30 > view.cameraY && planet.y + planet.radius + 30 < view.cameraY + FIELD.height
      && planet.x - 100 > view.cameraX && planet.x + 100 < view.cameraX + FIELD.width;
    if (!labelsInView) return;
    text(planet.name, planet.x, planet.y - planet.radius - 12, 16, PALETTE.text, 'center');
    if (planet.surveyed) {
      const label = planet.resource === 'ore' ? 'ORE' : planet.resource === 'data' ? 'DATA' : 'BIO';
      text(`✓ ${planet.amount} ${label}`, planet.x, planet.y + planet.radius + 22, 13, PALETTE.scan, 'center');
    } else {
      text('? unsurveyed', planet.x, planet.y + planet.radius + 22, 13, PALETTE.muted, 'center');
    }
  }

  function drawStation(time) {
    const pulse = 1 + 0.05 * Math.sin(time * 2);
    context.save();
    context.translate(STATION.x, STATION.y);
    context.rotate(time * 0.15);
    context.strokeStyle = PALETTE.station;
    context.lineWidth = 3;
    context.beginPath();
    context.arc(0, 0, STATION.radius * pulse, 0, TAU);
    context.stroke();
    context.beginPath();
    context.arc(0, 0, STATION.radius * 0.55, 0, TAU);
    context.stroke();
    for (let spoke = 0; spoke < 4; spoke += 1) {
      const a = (spoke / 4) * TAU;
      context.beginPath();
      context.moveTo(Math.cos(a) * STATION.radius * 0.55, Math.sin(a) * STATION.radius * 0.55);
      context.lineTo(Math.cos(a) * STATION.radius, Math.sin(a) * STATION.radius);
      context.stroke();
    }
    context.restore();
    context.fillStyle = PALETTE.station;
    context.beginPath();
    context.arc(STATION.x, STATION.y, 7, 0, TAU);
    context.fill();
    // Labels only when the whole label block is inside the view.
    if (STATION.y - STATION.radius - 30 > view.cameraY && STATION.y + STATION.radius + 30 < view.cameraY + FIELD.height
      && STATION.x - 110 > view.cameraX && STATION.x + 110 < view.cameraX + FIELD.width) {
      text(STATION.name, STATION.x, STATION.y - STATION.radius - 12, 15, PALETTE.station, 'center');
      text('dock to refuel', STATION.x, STATION.y + STATION.radius + 22, 12, PALETTE.muted, 'center');
    }
  }

  function drawAsteroids(state) {
    context.fillStyle = '#6b6257';
    context.strokeStyle = '#8a7f6e';
    context.lineWidth = 1.5;
    for (const rock of state.asteroids) {
      if (rock.x < view.cameraX - 60 || rock.x > view.cameraX + FIELD.width + 60) continue;
      if (rock.y < view.cameraY - 60 || rock.y > view.cameraY + FIELD.height + 60) continue;
      context.beginPath();
      for (let v = 0; v < rock.verts.length; v += 1) {
        const vert = rock.verts[v];
        const a = vert.a + rock.rot;
        const px = rock.x + Math.cos(a) * vert.d * rock.radius;
        const py = rock.y + Math.sin(a) * vert.d * rock.radius;
        if (v === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      }
      context.closePath();
      context.fill();
      context.stroke();
    }
  }

  function drawShip(state, time) {
    const ship = state.ship;
    context.save();
    context.translate(ship.x, ship.y);
    context.rotate(ship.angle);
    // Engine flame, flickering while thrusting.
    if (ship.thrusting) {
      const flame = 22 + Math.sin(time * 40) * 6;
      context.fillStyle = PALETTE.thrust;
      context.beginPath();
      context.moveTo(-14, -7);
      context.lineTo(-14 - flame, 0);
      context.lineTo(-14, 7);
      context.closePath();
      context.fill();
    }
    // Hull: a gold dart with a white cockpit, a silhouette you know at a glance.
    context.fillStyle = ship.hitFlash > 0 && Math.floor(time * 12) % 2 === 0 ? PALETTE.danger : PALETTE.ship;
    context.beginPath();
    context.moveTo(22, 0);
    context.lineTo(-12, -13);
    context.lineTo(-7, 0);
    context.lineTo(-12, 13);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.shipTrim;
    context.beginPath();
    context.arc(6, 0, 5, 0, TAU);
    context.fill();
    context.restore();
    // Scan beam while a scan runs: a sweeping ring around the ship and its planet.
    if (state.scanning !== null) {
      const target = state.scanning.planet;
      const progress = state.scanning.progress;
      context.strokeStyle = PALETTE.scan;
      context.lineWidth = 2;
      context.setLineDash([10, 8]);
      context.beginPath();
      context.arc(target.x, target.y, target.radius + 14 + progress * 30, 0, TAU);
      context.stroke();
      context.setLineDash([]);
      context.fillStyle = PALETTE.scan;
      context.fillRect(ship.x - 40, ship.y - 34, 80 * progress, 5);
      text(`SCANNING ${target.name} ${Math.round(progress * 100)}%`, ship.x, ship.y - 42, 13, PALETTE.scan, 'center');
    }
  }

  function drawNavTarget(state, time) {
    const target = state.navTarget;
    if (target === null) return;
    const pulse = 6 + Math.sin(time * 5) * 2;
    context.strokeStyle = PALETTE.gold;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(target.x, target.y, 10 + pulse, 0, TAU);
    context.stroke();
    context.beginPath();
    context.moveTo(target.x - 16 - pulse, target.y);
    context.lineTo(target.x - 6, target.y);
    context.moveTo(target.x + 6, target.y);
    context.lineTo(target.x + 16 + pulse, target.y);
    context.moveTo(target.x, target.y - 16 - pulse);
    context.lineTo(target.x, target.y - 6);
    context.moveTo(target.x, target.y + 6);
    context.lineTo(target.x, target.y + 16 + pulse);
    context.stroke();
    context.setLineDash([6, 6]);
    context.beginPath();
    context.moveTo(state.ship.x, state.ship.y);
    context.lineTo(target.x, target.y);
    context.stroke();
    context.setLineDash([]);
  }

  function bar(x, y, width, height, fraction, color, label) {
    context.fillStyle = 'rgba(5, 7, 15, 0.7)';
    context.fillRect(x, y, width, height);
    context.fillStyle = color;
    context.fillRect(x + 1, y + 1, Math.max(0, (width - 2) * Math.min(1, Math.max(0, fraction))), height - 2);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.strokeRect(x + 0.5, y + 0.5, width, height);
    text(label, x + 6, y + height - 5, 11, PALETTE.text, 'left');
  }

  function formatTime(seconds) {
    const total = Math.max(0, Math.ceil(seconds));
    const minutes = Math.floor(total / 60);
    const rest = total % 60;
    return `${minutes}:${String(rest).padStart(2, '0')}`;
  }

  function drawTopBar(state) {
    context.fillStyle = PALETTE.panel;
    context.fillRect(0, 0, FIELD.width, TOP_BAR);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(0, TOP_BAR - 1, FIELD.width, 1);
    text('✦ STARLIGHT SURVEY', 16, 30, 20, PALETTE.gold, 'left');
    bar(240, 13, 130, 20, state.fuel / 100, state.fuel < 25 ? PALETTE.fuelLow : PALETTE.fuel, `FUEL ${Math.round(state.fuel)}%`);
    bar(382, 13, 130, 20, state.hull / 100, PALETTE.hull, `HULL ${Math.round(state.hull)}%`);
    text(`⬡ ORE ${state.ore}`, 540, 30, 17, PALETTE.ore, 'left');
    text(`▣ DATA ${state.data}`, 640, 30, 17, PALETTE.data, 'left');
    text(`❋ BIO ${state.bio}`, 748, 30, 17, PALETTE.bio, 'left');
    text(scoreLabel(state.score), 880, 30, 18, PALETTE.text, 'left');
    text(surveyedLabel(`${state.surveyed}/7 worlds`), 1000, 30, 17, state.surveyed === 7 ? PALETTE.scan : PALETTE.muted, 'left');
    text(`⏱ ${formatTime(state.timeLeft)}`, 1150, 30, 17, state.timeLeft < 60 ? PALETTE.danger : PALETTE.text, 'left');
  }

  function drawMinimap(state) {
    const scaleX = MAP.w / WORLD.width;
    const scaleY = MAP.h / WORLD.height;
    context.fillStyle = PALETTE.panel;
    context.fillRect(MAP.x, MAP.y, MAP.w, MAP.h);
    context.strokeStyle = PALETTE.panelEdge;
    context.strokeRect(MAP.x + 0.5, MAP.y + 0.5, MAP.w, MAP.h);
    text('CHART', MAP.x + 8, MAP.y + 14, 11, PALETTE.muted, 'left');
    for (const planet of state.planets) {
      const x = MAP.x + planet.x * scaleX;
      const y = MAP.y + planet.y * scaleY;
      context.fillStyle = planet.surveyed ? PALETTE.scan : planet.ocean;
      context.beginPath();
      context.arc(x, y, planet.surveyed ? 4 : 3, 0, TAU);
      context.fill();
    }
    context.fillStyle = PALETTE.station;
    context.fillRect(MAP.x + STATION.x * scaleX - 3, MAP.y + STATION.y * scaleY - 3, 6, 6);
    // The window the camera shows, as a frame on the chart.
    context.strokeStyle = 'rgba(238, 241, 245, 0.5)';
    context.strokeRect(MAP.x + view.cameraX * scaleX, MAP.y + view.cameraY * scaleY, FIELD.width * scaleX, FIELD.height * scaleY);
    // The ship, blinking gold.
    const sx = MAP.x + state.ship.x * scaleX;
    const sy = MAP.y + state.ship.y * scaleY;
    context.fillStyle = PALETTE.gold;
    context.beginPath();
    context.arc(sx, sy, 4.5, 0, TAU);
    context.fill();
  }

  function drawLog(state) {
    const height = LOG.head + LOG_LINES * LOG.line + 10;
    context.fillStyle = PALETTE.panel;
    context.fillRect(LOG.x, LOG.y, LOG.w, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.strokeRect(LOG.x + 0.5, LOG.y + 0.5, LOG.w, height);
    text('— DISCOVERY LOG —', LOG.x + LOG.w / 2, LOG.y + 20, 13, PALETTE.gold, 'center');
    const lines = state.log.slice(-LOG_LINES);
    context.font = `12.5px ${FONT}`;
    for (let index = 0; index < lines.length; index += 1) {
      const entry = lines[index];
      const stamp = formatTime(entry.t);
      let line = `${stamp}  ${entry.text}`;
      // Never let a line run past the panel: trim it with an ellipsis.
      while (context.measureText(line).width > LOG.w - 20 && line.length > 4) {
        line = line.slice(0, -2) + '…';
      }
      text(line, LOG.x + 10, LOG.y + LOG.head + index * LOG.line + 14, 12.5, index === lines.length - 1 ? PALETTE.text : PALETTE.muted, 'left');
    }
  }

  function drawHint(state) {
    let hint = 'W / ↑ thrust · A D turn · S brake · click chart to autopilot · E scan · P pause';
    if (state.docked) hint = 'Docked at Meridian Station — refuelling and repairing…';
    else if (state.scanning !== null) hint = `Scanning ${state.scanning.planet.name} — hold steady…`;
    else {
      const near = nearestUnsureveyed(state);
      if (near !== null && near.distance < SHIP.scanRange) hint = `In range of ${near.planet.name} — press E to scan`;
      else if (near !== null) hint = `Nearest unsurveyed world: ${near.planet.name} — fly closer to scan`;
    }
    context.font = `13px ${FONT}`;
    const measured = context.measureText(hint).width;
    context.fillStyle = PALETTE.panel;
    context.fillRect((FIELD.width - measured) / 2 - 14, FIELD.height - 34, measured + 28, 26);
    text(hint, FIELD.width / 2, FIELD.height - 15, 13, PALETTE.text, 'center');
  }

  function nearestUnsureveyed(state) {
    let best = null;
    let bestDistance = Infinity;
    for (const planet of state.planets) {
      if (planet.surveyed) continue;
      const d = Math.hypot(planet.x - state.ship.x, planet.y - state.ship.y) - planet.radius;
      if (d < bestDistance) {
        bestDistance = d;
        best = planet;
      }
    }
    return best === null ? null : { planet: best, distance: bestDistance };
  }

  function drawToast(state) {
    if (state.toast === null) return;
    context.font = `bold 24px ${FONT}`;
    const width = context.measureText(state.toast).width;
    context.fillStyle = PALETTE.panel;
    context.fillRect((FIELD.width - width) / 2 - 18, 62, width + 36, 40);
    context.strokeStyle = PALETTE.scan;
    context.strokeRect((FIELD.width - width) / 2 - 18.5, 62.5, width + 36, 40);
    text(state.toast, FIELD.width / 2, 90, 24, PALETTE.scan, 'center');
  }

  function drawPanel(title, lines, prompt, accent) {
    const width = 640;
    const height = 150 + lines.length * 32 + 64;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = accent ?? PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x + 1, y + 1, width - 2, height - 2);
    text(title, FIELD.width / 2, y + 74, 44, PALETTE.text, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 130 + index * 32, 20, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 34, 22, PALETTE.gold, 'center');
  }

  /** Paint one frame: the chart, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best, time) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    cameraFor(state);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    // World space: translate so the camera's corner is the view's corner.
    context.translate(-view.cameraX, -view.cameraY);
    drawBackground(state, time);
    drawStation(time);
    for (const planet of state.planets) drawPlanet(planet, time);
    drawAsteroids(state);
    drawNavTarget(state, time);
    drawShip(state, time);
    // Screen space again for the interface.
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    if (screen === SCREEN_TITLE) {
      const lines = [
        'Pilot the survey ship across the chart. Scan all 7 worlds.',
        'Thrust with W or ↑, turn with A D, brake with S.',
        'Click the chart to set an autopilot course. Press E to scan.',
        'Dock at Meridian Station to refuel. Mind the asteroid belt.',
        `Best survey yet: ${best} pts  ·  Chart them all for ${SCORE_TARGET} pts`,
      ];
      drawPanel('✦ STARLIGHT SURVEY', lines, 'Press Space or click to launch', PALETTE.gold);
      return;
    }
    drawTopBar(state);
    drawMinimap(state);
    drawLog(state);
    drawHint(state);
    drawToast(state);
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The chart will wait for you.', `Surveyed ${state.surveyed} of 7 worlds · Score ${state.score}`], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      const won = state.outcome === 'win';
      const title = won ? '★ MISSION COMPLETE' : state.outcome === 'wrecked' ? 'SHIP LOST' : state.outcome === 'stranded' ? 'STRANDED' : 'CHARTER EXPIRED';
      const lines = [
        won ? `All 7 worlds surveyed — the chart is yours.` : `You surveyed ${state.surveyed} of 7 worlds.`,
        `Score ${state.score}  ·  ORE ${state.ore}  ·  DATA ${state.data}  ·  BIO ${state.bio}`,
        `Best survey yet: ${best} pts`,
      ];
      drawPanel(title, lines, 'Press Space or click to fly again', won ? PALETTE.scan : PALETTE.danger);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toWorld };
}
