// M0 scale evidence: H = 8 world px in-game, measured against the approved G0 sheet.
// Covers: people/cat/door/window/tree/building ranges in SCALE; Homeport cottage and civic
// dimensions, door/window openings, watchtower height; 6×4 starter (54×36 world px) and
// 14×10 max envelope (126×90) captures at the reference zoom. Fixed seed, UI hidden.
const SEED = 'mossy-teapot-42';

export default async function ({ page, assert, screenshot, log }) {
  await page.waitFor("!!document.querySelector('h1')");
  await page.evaluate('globalThis.__wanderhausNoSave = true');
  await page.evaluate('localStorage.removeItem("wanderhaus-save-v1");');
  const href = await page.evaluate('location.href');
  await page.goto(href.split('?')[0] + '?debug=1&seed=' + SEED);
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Begin'))?.click()");
  await page.pause(900);
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.legacyOn = false; g.toasts = []; g.popups.length = 0;
    g.settings.clouds = false; g.settings.ambient = false;
    g.parked = true; g.parkUntil = g.time + 1e9;
    g.v.speed = 0; g.speedNow = 0;
  })()`);
  await page.press('h');
  await page.pause(200);

  // ---- (a) contract + measured town geometry at Homeport ----
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const t = g.world.homeTown;
    // Keep the home at its spawn (outside the town) so the town capture is unobstructed.
    g.v.x = g.homeX; g.v.y = g.homeY; g.v.angle = 0;
    g.cam.x = t.x; g.cam.y = t.y - 10; g.cam.zoom = 3;
    g.time = 12.5 * 48; // noon
  })()`);
  await page.pause(900);
  const probe = await page.evaluate('window.__wanderhausDebug.scaleProbe()');
  log('scale probe: ' + JSON.stringify({ home: probe.home, town: probe.town.name, radius: probe.town.radius, watch: probe.watch, houses: probe.town.houses, trees: probe.trees }));
  assert.equal(probe.scale.adultHeight, 8, 'H = 8: driver and town adults');
  assert.equal(probe.scale.driverHeight, 8, 'driver is the H reference');
  assert.equal(probe.scale.childHeight, 6, 'children are 0.75H');
  assert.equal(probe.scale.catHeight, 4, 'cat is 0.5H');
  assert.equal(probe.scale.doorHeight, 8, 'door opening is 1H high');
  assert.equal(probe.scale.doorWidth, 5, 'door opening is ~0.6H wide');
  assert.equal(probe.scale.windowSize, 5, 'window is ~0.6H');
  assert.equal(probe.scale.storeyHeight, 8, 'storey is 1H');
  assert.ok(probe.scale.cottage.minWidth >= 20 && probe.scale.cottage.maxWidth <= 28, 'cottage width range 20–28 px');
  assert.ok(probe.scale.cottage.minEaves >= 12 && probe.scale.cottage.maxEaves <= 16, 'cottage eaves range 1.5–2H');
  assert.ok(probe.scale.cottage.minRidge >= 22 && probe.scale.cottage.maxRidge <= 30, 'cottage ridge range 2.8–3.8H');
  assert.ok(probe.scale.civic.minWidth >= 28 && probe.scale.civic.maxWidth <= 40, 'civic width range 28–40 px');
  assert.ok(probe.scale.civic.minHeight >= 32 && probe.scale.civic.maxHeight <= 44, 'civic height range 32–44 px');
  assert.ok(probe.scale.tree.minHeight >= 24 && probe.scale.tree.maxHeight <= 40, 'normal trees 3–5H');
  assert.ok(probe.scale.tree.heroMinHeight >= 40 && probe.scale.tree.heroMaxHeight <= 60, 'hero trees 5–7.5H');
  assert.equal(probe.grid.cell, 9, 'vehicle tile is 9 world px');
  assert.equal(probe.grid.maxW, 14, 'max envelope 14 wide');
  assert.equal(probe.grid.maxH, 10, 'max envelope 10 tall');
  assert.equal(probe.grid.starterW, 6, 'starter 6 wide');
  assert.equal(probe.grid.starterH, 4, 'starter 4 tall');
  assert.equal(probe.home.w, 54, 'starter is 54 world px wide at zoom 3 (162 screen px)');
  assert.equal(probe.home.h, 36, 'starter is 36 world px tall at zoom 3 (108 screen px)');
  assert.equal(probe.town.radius, 98, 'Homeport uses the grown village radius (98)');
  assert.equal(probe.town.houses.length, 6, 'Homeport still has six houses');
  assert.ok(probe.watch.height >= 52 && probe.watch.height <= 58, `watchtower is the provisional 6.5H (~52 px; bounds ${probe.watch.height})`);
  for (const h of probe.town.houses) {
    assert.deepEqual(h.door, [5, 8], 'every house has a real 5×8 door');
    assert.deepEqual(h.window, [5, 5], 'every house has a 5×5 window');
    if (h.wide) {
      assert.ok(h.w >= 28 && h.w <= 40, `civic house is 28–40 px wide (got ${h.w})`);
      assert.ok(h.ridge >= 30 && h.ridge <= 45, `civic house is 32–44 px tall (ridge ${h.ridge})`);
    } else {
      assert.ok(h.w >= 20 && h.w <= 28, `cottage is 20–28 px wide (got ${h.w})`);
      assert.ok(h.eaves >= 11.5 && h.eaves <= 16.5, `cottage eaves are 1.5–2H (got ${h.eaves})`);
      assert.ok(h.ridge >= 22 && h.ridge <= 30.5, `cottage ridge is 2.8–3.8H (got ${h.ridge})`);
    }
  }
  assert.ok(probe.town.houses.some((h) => h.wide), 'Homeport includes a larger civic/shop building');
  assert.ok(probe.town.houses.some((h) => !h.wide), 'Homeport includes cottages');
  if (probe.trees.length) {
    const normals = probe.trees.filter((t) => t.kind !== 'ancient' && t.kind !== 'jungle_tree');
    const heroes = probe.trees.filter((t) => t.kind === 'ancient' || t.kind === 'jungle_tree');
    log('trees: ' + JSON.stringify({ normals: normals.slice(0, 6), heroes: heroes.slice(0, 3) }));
    if (normals.length) {
      assert.ok(normals.every((t) => t.height >= 24 && t.height <= 44), 'normal tree canopies are 3–5H (plus sprite padding)');
    }
    if (heroes.length) {
      assert.ok(heroes.every((t) => t.height >= 40 && t.height <= 70), 'hero trees overtop the homes');
    }
  }
  await screenshot('m0-scale-town-day.png');

  // ---- (b) night town: warm windows/doors and calm lighting at the new scale ----
  await page.evaluate(`(() => { const g = window.__wanderhaus; g.time = 22 * 48; const t = g.world.homeTown; g.cam.x = t.x; g.cam.y = t.y - 10; g.cam.zoom = 3; })()`);
  await page.pause(900);
  await screenshot('m0-scale-town-night.png');

  // ---- (c) 6×4 starter at zoom 3 (cutaway and closed roof) ----
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.v.x = g.homeX; g.v.y = g.homeY; g.v.angle = 0;
    g.cam.x = g.v.x; g.cam.y = g.v.y; g.cam.zoom = 3; g.time = 12.5 * 48;
    g.roofMode = 'cutaway';
  })()`);
  await page.pause(900);
  await screenshot('m0-scale-starter-cutaway.png');
  await page.evaluate("window.__wanderhaus.roofMode = 'closed'");
  await page.pause(700);
  await screenshot('m0-scale-starter-closed.png');
  await page.evaluate("window.__wanderhaus.roofMode = 'cutaway'");

  // ---- (d) 14×10 envelope: reach it, verify 126×90 world px, capture at zoom ~1.8 ----
  const max = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.coins = 1e15; for (const k of Object.keys(g.res)) g.res[k] = 1e15;
    for (let guard = 0; guard < 40 && (g.gridW < 14 || g.gridH < 10); guard++) {
      if (g.gridW < 14) g.expand('w');
      if (g.gridH < 10) g.expand('h');
    }
    g.cam.x = g.v.x; g.cam.y = g.v.y; g.cam.zoom = 1.8;
    g.roofMode = 'cutaway';
    return { w: g.gridW, h: g.gridH, hw: Math.round(g.hw * 2), hh: Math.round(g.hh * 2), probe: window.__wanderhausDebug.layoutProbe().access };
  })()`);
  log('max: ' + JSON.stringify(max));
  assert.equal(max.w, 14, 'grew to 14 wide');
  assert.equal(max.h, 10, 'grew to 10 tall');
  assert.equal(max.hw, 126, 'max envelope is 126 world px wide (378 screen px at zoom 3)');
  assert.equal(max.hh, 90, 'max envelope is 90 world px tall (270 screen px at zoom 3)');
  assert.equal(max.probe.ok, true, 'the 14×10 home keeps helm/door access');
  await page.pause(900);
  await screenshot('m0-scale-max-envelope.png');

  log('m0-scale scenarios complete');
}
