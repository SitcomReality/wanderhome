// Fixed-view visual baselines + frame pacing. The m0-* capture names are historical baseline names, not Home Rework M0.
//
// Deterministic by construction: fixed seed (?debug=1&seed=…), parked vehicle, clouds and
// ambient particles off, shake 0, explicit clock time, fixed camera/zoom, UI hidden. The
// scenario captures day / sunset / night / town / close-vehicle / chunk-corner views with
// stable names and reports non-visual frame-pacing stats from window.__wanderhausDebug.
// Run: node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/visual-baselines.mjs
const SEED = 'mossy-teapot-42';
const TIME = { day: 48, sunset: 158, night: 268 }; // 12:00 / 17:30 / 23:00 on the game clock

export default async function ({ page, assert, screenshot, log }) {
  await page.waitFor("!!document.querySelector('h1')");
  await page.evaluate('globalThis.__wanderhausNoSave = true');
  await page.evaluate('localStorage.removeItem("wanderhaus-save-v1")');
  const href = await page.evaluate('location.href');
  await page.goto(href.split('?')[0] + '?debug=1&seed=' + SEED);
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Begin'))?.click()");
  await page.pause(600);
  await page.press('h'); // hide HUD for clean captures
  await page.pause(200);

  const boot = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    if (!g) return null;
    g.settings.clouds = false; g.clouds = [];
    g.settings.ambient = false; g.particles.length = 0;
    g.settings.shake = 0; g.shakeAmt = 0;
    // Keep the preview visually deterministic: no family events/toasts while posing captures.
    g.legacyOn = false;
    g.mobs.length = 0; g.spawnT = 1e9;
    g.parked = true; g.parkUntil = g.time + 1e9;
    g.toasts = []; g.popups.length = 0; g.beams.length = 0; g.bolts.length = 0; g.projectiles.length = 0;
    g.waypoint = null; g.tradeRun = null;
    return {
      seed: g.seedStr,
      home: { x: g.homeX, y: g.homeY },
      town: { x: g.world.homeTown.x, y: g.world.homeTown.y },
      corner: { x: Math.round(g.homeX / 256) * 256, y: Math.round(g.homeY / 256) * 256 },
    };
  })()`);
  assert.ok(boot && boot.seed === SEED, 'game booted with the fixed debug seed');
  log('seed=' + boot.seed + ' home=' + JSON.stringify(boot.home));

  // Teleport + settle, then re-pin the clock right before the shot (sim time drifts a few
  // frames while settling; the sky moves ~0.3% of a day per settle, well under one palette step).
  const place = (x, y, zoom) => `(() => {
    const g = window.__wanderhaus;
    g.v.x = ${x}; g.v.y = ${y}; g.v.angle = 0; g.v.speed = 0; g.speedNow = 0;
    g.cam.x = ${x}; g.cam.y = ${y}; g.cam.zoom = ${zoom};
    g.parked = true; g.parkUntil = g.time + 1e9;
  })()`;
  const pinTime = (t) => `(() => {
    const g = window.__wanderhaus;
    g.time = ${t};
    g.particles.length = 0; g.popups.length = 0; g.toasts = [];
  })()`;

  const views = [
    { name: 'm0-day', x: boot.home.x, y: boot.home.y, zoom: 3, time: TIME.day },
    { name: 'm0-town', x: boot.town.x, y: boot.town.y, zoom: 2.4, time: TIME.day, wealth: 78 },
    { name: 'm0-vehicle-close', x: boot.home.x + 24, y: boot.home.y + 16, zoom: 5, time: TIME.day },
    { name: 'm0-seam-corner', x: boot.corner.x, y: boot.corner.y, zoom: 5, time: TIME.day },
    { name: 'm0-sunset', x: boot.home.x, y: boot.home.y, zoom: 3, time: TIME.sunset },
    { name: 'm0-night', x: boot.home.x, y: boot.home.y, zoom: 3, time: TIME.night },
  ];
  for (const v of views) {
    await page.evaluate(place(v.x, v.y, v.zoom));
    if (v.wealth) await page.evaluate(`window.__wanderhaus.townWealth.home = ${v.wealth}`);
    await page.pause(1000);
    await page.evaluate(pinTime(v.time));
    await page.pause(250);
    await screenshot(v.name + '.png');
  }

  // Canvas actually painted (sampled alpha over the backing store).
  const painted = await page.evaluate(`(() => {
    const cv = document.querySelector('canvas');
    if (!cv || !cv.width) return { painted: 0 };
    const c = document.createElement('canvas');
    c.width = cv.width; c.height = cv.height;
    const ctx = c.getContext('2d');
    ctx.drawImage(cv, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4 * 97) if (d[i] > 0) n++;
    return { painted: n, w: cv.width, h: cv.height };
  })()`);
  assert.ok(painted.painted > 500, 'world canvas is painted (' + painted.painted + ' samples, ' + painted.w + 'x' + painted.h + ')');

  // Chunk-seam probe: mean luminance step across chunk-boundary columns/rows vs nearby
  // interior steps. ~1.0 means no seam artifact; a hard seam would push the ratio way up.
  // Installed once in the page so the DPR 2 pass can reuse it.
  await page.evaluate(`window.__m0SeamProbe = () => {
    const g = window.__wanderhaus;
    const cv = document.querySelector('canvas');
    const W = cv.width, H = cv.height;
    const z = g.cam.zoom * g.dpr;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d'); ctx.drawImage(cv, 0, 0);
    const img = ctx.getImageData(0, 0, W, H).data;
    const lum = (x, y) => { const i = (y * W + x) * 4; return img[i] * 0.3 + img[i + 1] * 0.5 + img[i + 2] * 0.2; };
    const sx = (wx) => Math.round((wx - g.cam.x) * z + W / 2);
    const sy = (wy) => Math.round((wy - g.cam.y) * z + H / 2);
    const lines = { v: [], h: [] };
    const half = Math.ceil(Math.max(W, H) / (2 * z)) + 256;
    for (let gx = Math.floor((g.cam.x - half) / 256); gx <= Math.ceil((g.cam.x + half) / 256); gx++) { const p = sx(gx * 256); if (p > 24 && p < W - 24) lines.v.push(p); }
    for (let gy = Math.floor((g.cam.y - half) / 256); gy <= Math.ceil((g.cam.y + half) / 256); gy++) { const p = sy(gy * 256); if (p > 24 && p < H - 24) lines.h.push(p); }
    const diffV = (x1, x2) => { let s = 0, n = 0; for (let y = 24; y < H - 24; y += 9) { s += Math.abs(lum(x1, y) - lum(x2, y)); n++; } return s / Math.max(1, n); };
    const diffH = (y1, y2) => { let s = 0, n = 0; for (let x = 24; x < W - 24; x += 9) { s += Math.abs(lum(x, y1) - lum(x, y2)); n++; } return s / Math.max(1, n); };
    let b = 0, bn = 0, iStep = 0, iN = 0;
    for (const p of lines.v) { b += diffV(p - 2, p + 2); bn++; iStep += diffV(p - 20, p - 16) + diffV(p + 16, p + 20); iN += 2; }
    for (const p of lines.h) { b += diffH(p - 2, p + 2); bn++; iStep += diffH(p - 20, p - 16) + diffH(p + 16, p + 20); iN += 2; }
    const boundary = bn ? b / bn : 0, interior = iN ? iStep / iN : 0;
    return { vLines: lines.v.length, hLines: lines.h.length, boundaryStep: +boundary.toFixed(3), interiorStep: +interior.toFixed(3), ratio: +(boundary / Math.max(0.001, interior)).toFixed(3) };
  }`);
  const seam = await page.evaluate('window.__m0SeamProbe()');
  log('seam probe: ' + JSON.stringify(seam));
  assert.ok(Number.isFinite(seam.ratio) && seam.ratio > 0, 'seam probe produced a finite ratio');
  assert.ok(seam.ratio < 1.5, 'no chunk-seam step at boundaries (ratio ' + seam.ratio + ')');

  // Frame pacing: settle on the day view, then sample ~5 s of update+render work.
  await page.evaluate(place(boot.home.x, boot.home.y, 3));
  await page.evaluate(pinTime(TIME.day));
  await page.evaluate('window.__wanderhausDebug.resetFrameStats()');
  await page.pause(5000);
  const perf = await page.evaluate('window.__wanderhausDebug.frameStats()');
  const sprites = await page.evaluate('window.__wanderhausDebug.spriteCacheStats()');
  const lighting = await page.evaluate('window.__wanderhausDebug.lightingLayerInfo()');
  const chunks = await page.evaluate('window.__wanderhausDebug.chunkBakeStats()');
  const sky = await page.evaluate('window.__wanderhausDebug.skyAt(window.__wanderhaus.time)');
  log('perf: ' + JSON.stringify(perf));
  log('sprites: ' + JSON.stringify(sprites));
  log('lighting: ' + JSON.stringify(lighting));
  log('chunks: ' + JSON.stringify(chunks));
  log('sky: ' + JSON.stringify(sky));
  assert.ok(perf.samples > 150, 'frame pacing sampled (' + perf.samples + ' frames)');
  assert.ok(perf.medianMs > 0 && perf.p95Ms > 0, 'frame stats are positive');
  assert.ok(perf.medianMs < 25, 'median frame work stays well inside the 16.7 ms target after overhead (' + perf.medianMs.toFixed(1) + ' ms)');
  assert.ok(perf.p95Ms < 50, 'frame pacing is sane (p95 ' + perf.p95Ms.toFixed(1) + ' ms)');
  assert.ok(sprites.entries > 0, 'static node/part art populated the sprite cache (' + sprites.entries + ' entries)');
  assert.ok(sprites.entries <= sprites.maxEntries, 'sprite cache respects its entry cap');
  assert.ok(sprites.bytes <= sprites.maxBytes, 'sprite cache respects its byte cap');
  assert.ok(lighting.lightmap && lighting.beam, 'reusable lighting layers are allocated and resized');
  assert.ok(lighting.lightmap.w <= 800 && lighting.lightmap.h <= 800, 'lightmap stays inside its side cap');
  assert.ok(lighting.lightmap.w * lighting.lightmap.h <= 358400, 'lightmap stays inside its pixel budget');
  // High-DPI pass: Firefox stays at DPR 1 under the harness controller, so simulate a 2x
  // display, then verify the seams, cache scale and light budgets at the larger backing store.
  await page.evaluate(`(() => {
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => 2 });
    window.dispatchEvent(new Event('resize'));
  })()`);
  await page.pause(500);
  await page.evaluate(place(boot.home.x, boot.home.y, 3));
  await page.evaluate(pinTime(TIME.day));
  await page.pause(500);
  const dpr2 = await page.evaluate(`(() => {
    const g = window.__wanderhaus, cv = document.querySelector('canvas');
    return { dpr: g.dpr, w: cv.width, h: cv.height, cssW: window.innerWidth, cssH: window.innerHeight };
  })()`);
  log('dpr2: ' + JSON.stringify(dpr2));
  assert.ok(dpr2.dpr === 2, 'game sees a simulated 2x device pixel ratio');
  assert.ok(dpr2.w === dpr2.cssW * 2 && dpr2.h === dpr2.cssH * 2, 'canvas backing store doubles at DPR 2');
  const seam2 = await page.evaluate('window.__m0SeamProbe()');
  log('seam probe (dpr2): ' + JSON.stringify(seam2));
  assert.ok(seam2.ratio > 0 && seam2.ratio < 1.5, 'no chunk-seam step at DPR 2 (ratio ' + seam2.ratio + ')');
  await screenshot('m0-day-dpr2.png');
  await page.evaluate(place(boot.corner.x, boot.corner.y, 5));
  await page.pause(400);
  await screenshot('m0-seam-corner-dpr2.png');
  await page.evaluate(place(boot.home.x, boot.home.y, 3));
  await page.evaluate(pinTime(TIME.day));
  await page.evaluate('window.__wanderhausDebug.resetFrameStats()');
  await page.pause(3000);
  const perf2 = await page.evaluate('window.__wanderhausDebug.frameStats()');
  const sprites2 = await page.evaluate('window.__wanderhausDebug.spriteCacheStats()');
  const lighting2 = await page.evaluate('window.__wanderhausDebug.lightingLayerInfo()');
  log('perf (dpr2): ' + JSON.stringify(perf2));
  log('sprites (dpr2): ' + JSON.stringify(sprites2));
  log('lighting (dpr2): ' + JSON.stringify(lighting2));
  assert.ok(perf2.samples > 100, 'frame pacing sampled at DPR 2 (' + perf2.samples + ' frames)');
  assert.ok(perf2.p95Ms > 0 && perf2.p95Ms < 50, 'DPR 2 frame pacing is sane (p95 ' + perf2.p95Ms.toFixed(1) + ' ms)');
  assert.ok(sprites2.deviceScale === 6, 'sprite cache uses the DPR 2 device scale (got ' + sprites2.deviceScale + ')');
  assert.ok(lighting2.lightmap && lighting2.lightmap.w <= 800 && lighting2.lightmap.h <= 800, 'DPR 2 lightmap stays inside its side cap');
  assert.ok(lighting2.lightmap.w * lighting2.lightmap.h <= 358400, 'DPR 2 lightmap stays inside its pixel budget');
  assert.ok(lighting2.beam && lighting2.beam.w <= 800 && lighting2.beam.h <= 800, 'DPR 2 beam layer stays inside its side cap');
  console.log(JSON.stringify({ seed: boot.seed, perf, seam, sprites, lighting, chunks, dpr2, seam2, perf2, sprites2, lighting2 }));
}
