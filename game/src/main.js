// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and game over. A mouse
// click sets an autopilot course; the keys fly the ship by hand.
//
// ?seed=N fixes the chart. ?shot=start|play|discovery|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_DISCOVER, EVENT_DOCK, EVENT_HIT, EVENT_LOW_FUEL, EVENT_OVER, steerToward } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, ACTION_SCAN, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, world.state.elapsed);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each find.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Survey all 7 worlds.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    audio.over(world.state.outcome === 'win');
    const outcome = world.state.outcome === 'win' ? 'Mission complete' : 'Mission over';
    announce(`${outcome}. Score ${world.state.score}. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    const click = input.takeClick();
    if (screen === SCREEN_PLAY && click !== null) {
      // A click on the chart sets the autopilot's course (not on the HUD panels).
      const point = renderer.toWorld(click.x, click.y);
      world.state.navTarget = point;
    }
    if (actions & ACTION_RESTART && screen !== SCREEN_TITLE) {
      startGame();
      return;
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    if (actions & ACTION_SCAN && screen === SCREEN_PLAY) world.state.scanRequest = true;
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { turn: 0, thrust: false, brake: false, scan: false }, true);
      return;
    }
    const keys = input.controls();
    const state = world.state;
    let controls = keys;
    // The autopilot flies while a course is set and the pilot is not holding a key.
    if (state.navTarget !== null && !keys.thrust && !keys.brake && keys.turn === 0) {
      const distance = Math.hypot(state.navTarget.x - state.ship.x, state.navTarget.y - state.ship.y);
      if (distance < 30) state.navTarget = null;
      else controls = steerToward(state, state.navTarget.x, state.navTarget.y);
    } else if (keys.thrust || keys.brake || keys.turn !== 0) {
      state.navTarget = null;
    }
    controls.scan = state.scanRequest === true;
    state.scanRequest = false;
    if (state.scanning !== null) controls = { turn: 0, thrust: false, brake: true, scan: false };
    const events = world.step(STEP, controls, false);
    if (events & EVENT_DISCOVER) {
      audio.discover();
      announce(world.state.log[world.state.log.length - 1].text);
    }
    if (events & EVENT_HIT) audio.hit();
    if (events & EVENT_DOCK) audio.dock();
    if (events & EVENT_LOW_FUEL) announce('Warning: fuel below 25 percent.');
    if (events & EVENT_OVER) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, world.state.elapsed);
  }

  // Leaving the tab pauses a running game rather than letting fuel burn unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // A hook for play-testing: the live state, read without touching the game.
  window.__surveyState = () => {
    const state = world.state;
    return {
      screen,
      score: state.score,
      fuel: Math.round(state.fuel * 10) / 10,
      hull: Math.round(state.hull * 10) / 10,
      surveyed: state.surveyed,
      ore: state.ore,
      data: state.data,
      bio: state.bio,
      logLength: state.log.length,
      lastLog: state.log.length > 0 ? state.log[state.log.length - 1].text : '',
      outcome: state.outcome,
      elapsed: Math.round(state.elapsed * 10) / 10,
      timeLeft: Math.round(state.timeLeft),
      ship: { x: Math.round(state.ship.x), y: Math.round(state.ship.y) },
      scanning: state.scanning !== null,
      docked: state.docked,
    };
  };

  announce('Starlight Survey. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
