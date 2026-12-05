// Every tuning number, colour and place name in one place. The world is a fixed
// 3600x2400 star chart; the renderer shows a 1280x720 window that follows the ship,
// so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };
export const WORLD = { width: 3600, height: 2400 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** The survey ship: thrust, turn rate, drag, and how much fuel a second of thrust burns. */
export const SHIP = {
  radius: 16,
  thrust: 260,
  turn: 3.4,
  drag: 0.35,
  maxSpeed: 340,
  fuelBurn: 2.2,
  brakeBurn: 1.2,
  scanRange: 190,
  dockRange: 130,
};

/** Fuel, hull and the mission clock. */
export const VITALS = {
  fuelMax: 100,
  hullMax: 100,
  /** Fuel trickles back only while docked at Meridian Station. */
  dockRefuel: 26,
  dockRepair: 14,
  /** Seconds a scan takes once it starts. */
  scanSeconds: 2.2,
  /** Hull lost per second while scraping an asteroid. */
  scrapeDamage: 9,
};

/** The planets of the chart, in survey order: name, chart position, size, colours, what a
 *  scan of it finds, and the survey points it is worth. None of these names is borrowed. */
export const PLANETS = [
  { name: 'Virelia',   x: 620,  y: 520,  radius: 64, ocean: '#2e7f9e', land: '#3fa66a', cloud: '#cfe8ef', resource: 'ore',  amount: 18, points: 120, blurb: 'Iron-rich highlands under a thin teal sky.' },
  { name: 'Korthos',   x: 1650, y: 420,  radius: 52, ocean: '#8a5a2b', land: '#c98a3f', cloud: '#e8c98f', resource: 'ore',  amount: 24, points: 140, blurb: 'Rust deserts pitted with old crater mines.' },
  { name: 'Thalassa',  x: 2620, y: 700,  radius: 78, ocean: '#1d4f8a', land: '#2f7d5a', cloud: '#d7ecf5', resource: 'bio',  amount: 16, points: 180, blurb: 'A warm ocean world, algae blooms the size of seas.' },
  { name: 'Emberfall', x: 3050, y: 1560, radius: 58, ocean: '#7a1f12', land: '#d3542a', cloud: '#f2a35e', resource: 'ore',  amount: 30, points: 160, blurb: 'Volcanic plains still cooling from the last eruption.' },
  { name: 'Nixara',    x: 2350, y: 1980, radius: 66, ocean: '#5b7fa6', land: '#8fb8d8', cloud: '#eef4fa', resource: 'data', amount: 22, points: 200, blurb: 'Ice fields hiding a dead listening array.' },
  { name: 'Solmere',   x: 1150, y: 1750, radius: 46, ocean: '#6a4a8a', land: '#a87fc2', cloud: '#e3d4f2', resource: 'data', amount: 20, points: 170, blurb: 'Violet storms circle a silent relay ruin.' },
  { name: 'Pellune',   x: 420,  y: 1420, radius: 72, ocean: '#3a6b4f', land: '#7fae62', cloud: '#d9ead2', resource: 'bio',  amount: 26, points: 190, blurb: 'Jungle moon of a ringed giant, spores in the wind.' },
];

/** Meridian Station, home base: dock here to refuel and repair. */
export const STATION = { name: 'Meridian Station', x: 1800, y: 1200, radius: 46 };

/** The asteroid belt: drifting rocks between the inner planets and the outer ones. */
export const ASTEROIDS = { count: 26, minRadius: 10, maxRadius: 26, minSpeed: 8, maxSpeed: 34 };

/** Survey points for charting every planet (the sum of the planets' points). */
export const SCORE_TARGET = 1160;

/** Seconds of flight the mission allows before the charter runs out. */
export const TIME_LIMIT = 600;

export const PALETTE = {
  backdrop: '#05070f',
  deepSpace: '#0a0f22',
  nebulaA: '#1b2a55',
  nebulaB: '#3a1f4d',
  nebulaC: '#123f3a',
  star: '#e8ecf5',
  starDim: '#8b93a3',
  ship: '#ffd166',
  shipTrim: '#f2f5f9',
  thrust: '#ff9f43',
  station: '#7fd4ff',
  ring: '#c9d6e8',
  panel: 'rgba(10, 16, 32, 0.82)',
  panelEdge: '#2c3a5e',
  text: '#eef1f5',
  muted: '#9aa5b8',
  fuel: '#4ade80',
  fuelLow: '#f87171',
  hull: '#7fd4ff',
  ore: '#f2a35e',
  data: '#7fd4ff',
  bio: '#7ee787',
  gold: '#f2c94c',
  danger: '#f87171',
  scan: '#7ee787',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best survey score is kept between visits (this browser only). */
export const BEST_KEY = 'starlight-survey.best';

/** How many log lines the discovery log keeps on screen. */
export const LOG_LINES = 9;
