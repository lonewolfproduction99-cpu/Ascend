// Headless play-test of the exported build (docs/): portrait phone viewport, console errors,
// screenshots and scripted taps. Usage: node tools/test/play.js <buildDir> <outDir> [scenario]
// Scenarios are in tools/test/scenarios/<name>.js and get helpers (tap, tapLabel, state, shot...).
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const buildDir = path.resolve(process.argv[2] || 'docs');
const outDir = path.resolve(process.argv[3] || 'test-out');
const scenario = process.argv[4] || 'smoke';
fs.mkdirSync(outDir, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png',
  '.ttf': 'font/ttf', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(buildDir, p);
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
    res.end(d);
  });
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

server.listen(0, async () => {
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const vw = Number(process.env.VW || 405), vh = Number(process.env.VH || 760);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1.5, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page); // touches go through CDP (taps and drags)
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + '\n' + (e.stack || '')));
  await page.goto(`http://localhost:${port}/index.html`);
  await page.waitForFunction(() => window.gdjs && gdjs.Ascend && gdjs.Ascend.game, null, { timeout: 90000 });
  await sleep(1200);
  const shot = async (name) => { await page.screenshot({ path: path.join(outDir, name + '.png') }); };
  const evalG = (fn, arg) => page.evaluate(fn, arg);
  const tapCount = () => page.evaluate(() => (window.gdjs && gdjs.Ascend && gdjs.Ascend.tapCount) || 0);
  const rawTap = async (gx, gy) => {
    const r = await page.evaluate(() => { const c = document.querySelector('canvas'); const b = c.getBoundingClientRect();
      const g = gdjs.Ascend.game.scene.getGame(); return { x: b.left, y: b.top, w: b.width, h: b.height, gw: g.getGameResolutionWidth(), gh: g.getGameResolutionHeight() }; });
    const x = r.x + (gx / r.gw) * r.w, y = r.y + (gy / r.gh) * r.h;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 7 }] });
    await sleep(60);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(420); // software rendering is slow, and a repeat tap on one spot within GhostTapMs is dropped
  };
  const screenRect = () => page.evaluate(() => { const c = document.querySelector('canvas'); const b = c.getBoundingClientRect();
    const g = gdjs.Ascend.game.scene.getGame(); return { x: b.left, y: b.top, w: b.width, h: b.height, gw: g.getGameResolutionWidth(), gh: g.getGameResolutionHeight() }; });
  // A finger drag between two game positions, in steps.
  const drag = async (gx1, gy1, gx2, gy2, steps = 12) => {
    const r = await screenRect();
    const P = (gx, gy) => ({ x: r.x + (gx / r.gw) * r.w, y: r.y + (gy / r.gh) * r.h, id: 7 });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [P(gx1, gy1)] });
    for (let i = 1; i <= steps; i++) {
      await sleep(50);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [P(gx1 + ((gx2 - gx1) * i) / steps, gy1 + ((gy2 - gy1) * i) / steps)] });
    }
    await sleep(80);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(300);
  };
  // Taps are confirmed through A.tapCount and retried once if lost.
  const tap = async (gx, gy) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const before = await tapCount();
      await rawTap(gx, gy);
      const t0 = Date.now();
      while (Date.now() - t0 < 2500) { if ((await tapCount()) > before) return; await sleep(50); }
    }
    throw new Error('tap lost at ' + gx + ',' + gy);
  };
  const tapLabel = async (tag) => {
    const h = await page.evaluate((l) => gdjs.Ascend.game.ui.findHit(l), tag);
    if (!h) throw new Error('no button: ' + tag);
    await tap(h.x + h.w / 2, h.y + h.h / 2);
  };
  // Tap a world position (world units, y up) through the real screen mapping.
  const tapWorld = async (x, y) => {
    const s = await page.evaluate(([x, y]) => gdjs.Ascend.game.view.toScreen(x, y), [x, y]);
    await tap(s[0], s[1]);
  };
  const state = () => evalG(() => gdjs.Ascend.game.debugState());
  const waitFor = async (fn, ms = 30000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { if (await evalG(fn)) return true; await sleep(100); }
    throw new Error('timeout waiting for ' + fn);
  };
  const assert = (ok, msg) => { if (!ok) throw new Error('assert: ' + msg); console.log('ok   ' + msg); };
  const ctxObj = { page, drag, screenRect, shot, sleep, tap, tapLabel, tapWorld, state, evalG, waitFor, assert, errors, outDir };
  try {
    await require(path.resolve(__dirname, 'scenarios', scenario + '.js'))(ctxObj);
  } catch (e) {
    errors.push('scenario error: ' + e.stack);
    await shot('failure');
  }
  fs.writeFileSync(path.join(outDir, 'errors.txt'), errors.join('\n'));
  const real = errors.filter((e) => !/Unable to find texture for resource ""|uniformMatrix3fv|Error while creating the session|409|GL Driver Message/.test(e));
  console.log('ERRORS (' + real.length + ' real, ' + errors.length + ' total):\n' + real.slice(0, 30).join('\n'));
  await browser.close();
  server.close();
  process.exitCode = real.length ? 1 : 0;
});
