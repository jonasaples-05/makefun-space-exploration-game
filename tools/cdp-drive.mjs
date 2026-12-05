// CDP driver for Starlight Survey (dev tool, not part of the game): play-tests the
// game with real keyboard/mouse input, collects console errors and failed requests,
// and takes the screenshots listed in shots.json. Usage:
//   node tools/cdp-drive.mjs playtest   (needs the game served on :8080)
//   node tools/cdp-drive.mjs shots
import { spawn } from 'node:child_process';
import { writeFileSync, readFileSync } from 'node:fs';

const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
const PORT = 9222;
const BASE = 'http://localhost:8080';
const WORK = `${process.env.HOME}/workspace/submit/space-game`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForDevTools() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (res.ok) return;
    } catch { /* not up yet */ }
    await sleep(500);
  }
  throw new Error('devtools did not come up');
}

class Session {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.consoleErrors = [];
    this.exceptions = [];
    this.failedRequests = [];
    this.badResponses = [];
    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id !== undefined) {
        const p = this.pending.get(msg.id);
        if (p) { this.pending.delete(msg.id); msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result); }
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        this.consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.exceptions.push(msg.params.exceptionDetails.text + ' ' + (msg.params.exceptionDetails.exception?.description ?? ''));
      } else if (msg.method === 'Network.loadingFailed') {
        this.failedRequests.push(msg.params.errorText);
      } else if (msg.method === 'Network.responseReceived' && msg.params.response.status >= 400) {
        this.badResponses.push(`${msg.params.response.status} ${msg.params.response.url}`);
      }
    };
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error('evaluate failed: ' + JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }
  async navigate(url) {
    await this.send('Page.navigate', { url });
  }
  async waitFor(expression, timeoutMs = 30000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        if (await this.evaluate(expression)) return true;
      } catch { /* page still loading */ }
      await sleep(250);
    }
    throw new Error(`timeout waiting for ${expression}`);
  }
  async key(code, key, type) {
    await this.send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: 0, nativeVirtualKeyCode: 0 });
  }
  async tapKey(code, key) {
    await this.key(code, key, 'keyDown');
    await sleep(60);
    await this.key(code, key, 'keyUp');
  }
  async holdKey(code, key, ms) {
    await this.key(code, key, 'keyDown');
    await sleep(ms);
    await this.key(code, key, 'keyUp');
  }
  async click(x, y) {
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await sleep(50);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }
  async screenshot(path, quality = 85) {
    const shot = await this.send('Page.captureScreenshot', { format: 'jpeg', quality });
    writeFileSync(path, Buffer.from(shot.data, 'base64'));
  }
}

async function main() {
  const mode = process.argv[2] ?? 'playtest';
  const chrome = spawn(CHROME, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    `--remote-debugging-port=${PORT}`, '--user-data-dir=/tmp/chrome-profile-space',
    '--window-size=1280,720', '--hide-scrollbars', 'about:blank',
  ], { stdio: 'ignore' });
  try {
    await waitForDevTools();
    const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const page = targets.find((t) => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    const session = new Session(ws);
    await session.send('Page.enable');
    await session.send('Runtime.enable');
    await session.send('Network.enable');
    await session.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

    if (mode === 'shots') {
      const shots = JSON.parse(readFileSync(`${WORK}/shots.json`, 'utf8'));
      for (const shotDef of shots) {
        await session.navigate(`${BASE}/${shotDef.query}`);
        await session.waitFor('window.__shotReady === true');
        await sleep(300);
        await session.screenshot(`${WORK}/screenshots/${shotDef.name}`, 85);
        console.log(`shot ${shotDef.name} taken`);
      }
    } else {
      // ---- playtest ----
      await session.navigate(`${BASE}/?seed=7`);
      await session.waitFor('typeof window.__surveyState === "function"');
      await sleep(1000);
      let state = await session.evaluate('window.__surveyState()');
      console.log('initial:', JSON.stringify(state));

      // Start with Space.
      await session.tapKey('Space', ' ');
      await sleep(500);
      state = await session.evaluate('window.__surveyState()');
      console.log('after start:', JSON.stringify(state));

      // Keyboard flight: thrust for 4s, check the ship moves and fuel burns.
      const before = state;
      await session.holdKey('KeyW', 'w', 4000);
      await sleep(500);
      state = await session.evaluate('window.__surveyState()');
      console.log('after thrust:', JSON.stringify(state));
      console.log('moved:', Math.hypot(state.ship.x - before.ship.x, state.ship.y - before.ship.y).toFixed(0), 'fuel used:', (before.fuel - state.fuel).toFixed(1));

      // Pause and resume.
      await session.tapKey('KeyP', 'p');
      await sleep(300);
      console.log('paused:', JSON.stringify(await session.evaluate('window.__surveyState()')));
      await session.tapKey('KeyP', 'p');
      await sleep(300);

      // Autopilot by mouse clicks toward Virelia (620, 520): click on it when
      // visible, otherwise click toward it from the screen centre.
      const virelia = { x: 620, y: 520 };
      let scanned = false;
      for (let step = 0; step < 30 && !scanned; step++) {
        state = await session.evaluate('window.__surveyState()');
        if (state.screen !== 'play') break;
        if (state.surveyed >= 1) { scanned = true; break; }
        if (state.scanning) { await sleep(3000); continue; }
        const camX = Math.min(3600 - 1280, Math.max(0, state.ship.x - 640));
        const camY = Math.min(2400 - 720, Math.max(0, state.ship.y - 360));
        const sx = virelia.x - camX;
        const sy = virelia.y - camY;
        if (sx > 80 && sx < 1200 && sy > 80 && sy < 640) {
          const d = Math.hypot(virelia.x - state.ship.x, virelia.y - state.ship.y);
          if (d < 280) {
            await session.tapKey('KeyE', 'e');
            await sleep(3500);
          } else {
            await session.click(Math.round(sx), Math.round(sy));
            await sleep(2500);
          }
        } else {
          const dx = virelia.x - state.ship.x;
          const dy = virelia.y - state.ship.y;
          const len = Math.hypot(dx, dy);
          await session.click(Math.round(640 + (dx / len) * 320), Math.round(360 + (dy / len) * 220));
          await sleep(2500);
        }
        state = await session.evaluate('window.__surveyState()');
        console.log(`step ${step}:`, JSON.stringify(state));
        if (state.outcome) break;
      }
      state = await session.evaluate('window.__surveyState()');
      console.log('final:', JSON.stringify(state));

      // Restart with R and confirm a fresh mission.
      if (state.screen === 'over') {
        await session.tapKey('KeyR', 'r');
        await sleep(500);
        console.log('after restart:', JSON.stringify(await session.evaluate('window.__surveyState()')));
      }
    }

    console.log('console errors:', JSON.stringify(session.consoleErrors));
    console.log('exceptions:', JSON.stringify(session.exceptions));
    console.log('failed requests:', JSON.stringify(session.failedRequests));
    console.log('bad responses:', JSON.stringify(session.badResponses));
    ws.close();
  } finally {
    chrome.kill('SIGKILL');
  }
}

main().catch((err) => { console.error('DRIVER FAILED:', err); process.exit(1); });
