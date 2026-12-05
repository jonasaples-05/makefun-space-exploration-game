# Starlight Survey

An original space exploration game: pilot a survey ship across a star chart,
scan all seven worlds, mind your fuel, and mind the asteroid belt.

## How to play

- **W / ↑** — thrust. **A D / ← →** — turn. **S / ↓** — brake.
- **Click the chart** — set an autopilot course; the ship flies there itself.
- **E** — scan a world when you are in range of it (the hint bar tells you when).
- **P / Esc** — pause. **R** — restart the mission. **Space / click** — launch, resume, fly again.
- **Dock at Meridian Station** (fly in slow and close) to refuel and repair.

Surveying a world takes a couple of seconds on the scan beam, then adds its
resources (ORE, DATA or BIO) and survey points to your tally and writes the find
into the discovery log. Survey all seven worlds before the charter runs out
(10 minutes) to complete the mission. Run out of fuel while adrift, or lose your
hull to the asteroids, and the mission ends.

The chart is seeded, so `?seed=N` always deals the same asteroids and stars.

## Running it

```sh
node serve.ts        # serves game/ on http://localhost:8080
```

Open `game/index.html` in a desktop browser. No build step, no network requests,
no external assets: everything is drawn by code on a canvas, and the sounds are
made with the Web Audio API.

## Layout

- `game/index.html` — the page, canvas and status line.
- `game/src/main.js` — boot and the one loop; screens and input wiring.
- `game/src/config.js` — tuning, the seven worlds, colours.
- `game/src/world.js` — rules and state: flight, scanning, fuel, hull, the log.
- `game/src/render.js` — drawing: chart, planets, ship, HUD, minimap, log.
- `game/src/input.js` — keyboard and pointer input.
- `game/src/audio.js` — sounds made with the Web Audio API.
- `game/src/shots.js` — the staged screenshot scenes (?shot=…).
- `game/src/random.js` — the seeded random source.
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to `/output`
  and writes `/output/dossier.json` with `vendor/makefun-game.ts`.

## Screenshots

`shots.json` lists the four shots, taken from the game's own code in a headless
browser: the title over the chart, mid-flight near a world, a discovery landing,
and the completed mission.

## License

MIT — see `LICENSE`.
