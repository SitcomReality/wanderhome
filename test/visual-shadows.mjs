// Shadows/headlights scenario: sunset shadow-length sequence, Y-sort/occluder
// fade around a Homeport house, night headlight-through-trees, and a DPR 2
// frame-pacing pass with beams forced. The m2-* capture names are historical, not
// Home Rework M2.
//
// Deterministic by construction: fixed seed (?debug=1&seed=…), parked vehicle,
// clouds and ambient particles off, shake 0, explicit clock time, fixed camera/zoom,
// UI hidden. Debug hooks used (only under ?debug=1):
// window.__wanderhausDebug.skyAt(t) (shadowLenFactor/…), setHeadlightDebug(true|false|null),
// headlightDebugState(), shadowTiming(), resetShadowTiming(), lightingTiming(),
// resetLightingTiming(), frameStats(), resetFrameStats().
//
// Run: node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/visual-shadows.mjs
const SEED = 'mossy-teapot-42';
// Same clock seam as skyState/clockString: hour = ((time/DAY + 0.15) % 1 * 24 + 6) % 24, DAY = 480.
// time for hour h (6 <= h < 24): ((h - 6) / 24 - 0.15) * 480. Night (23:00) = 268.
const hourTime = (h) => Math.round((((h - 6) / 24) - 0.15) * 480);
const SUNSET_HOURS = [16, 17, 17.75, 18.15];
const TIME = { day: 48, night: 268 };

const viewName = (h) => 'm2-sunset-' + (Number.isInteger(h) ? String(h) : h.toFixed(2).replace('.', '-')) + '.png';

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
    g.settings.clouds = false; g.clouds = [];
    g.settings.ambient = false; g.particles.length = 0;
    g.settings.shake = 0; g.shakeAmt = 0;
    // Keep the preview visually deterministic: no family events/toasts while posing captures.
    g.legacyOn = false;
    g.mobs.length = 0; g.spawnT = 1e9;
    g.parked = true; g.parkUntil = g.time + 1e9;
    g.toasts = []; g.popups.length = 0; g.beams.length = 0; g.bolts.length = 0; g.projectiles.length = 0;
    g.waypoint = null; g.tradeRun = null;
    return { seed: g.seedStr, home: { x: g.homeX, y: g.homeY }, town: { x: g.world.homeTown.x, y: g.world.homeTown.y } };
  })()`);
  assert.ok(boot && boot.seed === SEED, 'game booted with the fixed debug seed');
  log('seed=' + boot.seed + ' home=' + JSON.stringify(boot.home));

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

  // ---- 1. Sunset sequence: shadowLenFactor must grow as the sun lowers ----
  const sunset = [];
  for (const h of SUNSET_HOURS) {
    const t = hourTime(h);
    await page.evaluate(place(boot.home.x, boot.home.y, 3));
    await page.pause(1000);
    await page.evaluate(pinTime(t));
    await page.pause(250);
    await screenshot(viewName(h));
    const sky = await page.evaluate(`window.__wanderhausDebug.skyAt(${t})`);
    sunset.push({ hour: h, time: t, shadowLenFactor: sky.shadowLenFactor, hour: sky.hour });
    log('sunset ' + viewName(h) + ' time=' + t + ' hour=' + sky.hour + ' shadowLenFactor=' + sky.shadowLenFactor.toFixed(3));
  }
  assert.ok(sunset.length === SUNSET_HOURS.length, 'one capture per sunset hour');
  for (let i = 1; i < sunset.length; i++) {
    assert.ok(sunset[i].shadowLenFactor >= sunset[i - 1].shadowLenFactor,
      'shadowLenFactor grows across the sunset sequence (' + sunset[i - 1].shadowLenFactor.toFixed(3) + ' -> ' + sunset[i].shadowLenFactor.toFixed(3) + ')');
  }
  assert.ok(sunset[sunset.length - 1].shadowLenFactor > sunset[0].shadowLenFactor,
    'late sunset shadow is longer than early sunset (ratio ' + (sunset[sunset.length - 1].shadowLenFactor / sunset[0].shadowLenFactor).toFixed(2) + ')');

  // Log the tree count in the (fixed house) view so tree shadows are visible in the captures.
  const viewTrees = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const t = g.time;
    const cx = g.cam.x, cy = g.cam.y, z = g.cam.zoom * g.dpr;
    const x0 = cx - 1280 / (2 * z) - 20, y0 = cy - 720 / (2 * z) - 20;
    const x1 = cx + 1280 / (2 * z) + 20, y1 = cy + 720 / (2 * z) + 24;
    const arr = []; g.world.nodesInRect(x0, y0, x1, y1, t, arr);
    const kinds = new Set(['tree', 'autumn_tree', 'jungle_tree', 'mangrove_tree', 'acacia', 'ancient',
      'pine', 'dead', 'palm', 'cactus', 'rock', 'ruin', 'crystal']);
    const trees = arr.filter((n) => kinds.has(n.kind));
    return { count: trees.length, list: trees.slice(0, 12).map((n) => ({ id: n.id, x: Math.round(n.x), y: Math.round(n.y) })) };
  })()`);
  log('trees visible in the sunset house view: ' + JSON.stringify(viewTrees));
  assert.ok(viewTrees.count > 0, 'at least one tree is visible in the sunset view (for tree shadows)');

  // ---- 2. vehicle depth: just behind and just in front of a house ----
  const houseInfo = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const plan = g.settlementPlan(g.world.homeTown);
    const h = plan.houses[0];
    return { x: h.x, y: h.y, n: plan.houses.length };
  })()`);
  assert.ok(houseInfo && houseInfo.n > 0, 'home town plan has houses');
  log('house: ' + JSON.stringify(houseInfo));
  // The home now always draws above world objects, so in both captures the house stays
  // in front of the town building; only the outside player still Y-sorts against it.
  // Stay close enough that the house actually overlaps the vehicle for the captures.
  const behind = { x: houseInfo.x, y: houseInfo.y - 6 };
  const inFront = { x: houseInfo.x, y: houseInfo.y + 10 };
  await page.evaluate(place(behind.x, behind.y, 4));
  await page.pause(250);
  await page.evaluate(pinTime(TIME.day));
  await screenshot('m2-vehicle-behind-house.png');
  await page.evaluate(place(inFront.x, inFront.y, 4));
  await page.pause(250);
  await page.evaluate(pinTime(TIME.day));
  await screenshot('m2-vehicle-in-front-house.png');
  log('y-sort: house=(' + houseInfo.x + ',' + houseInfo.y + ') vehicleBehind=(' + behind.x + ',' + behind.y + ') vehicleInFront=(' + inFront.x + ',' + inFront.y + ')');

  // ---- 3. Night headlight-through-trees ----
  const strip = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const t = g.time;
    const x0 = g.homeX - 800, y0 = g.homeY - 800, x1 = g.homeX + 800, y1 = g.homeY + 800;
    const arr = [];
    g.world.nodesInRect(x0, y0, x1, y1 + 24, t, arr);
    const kinds = new Set(['tree', 'autumn_tree', 'jungle_tree', 'mangrove_tree', 'acacia', 'ancient',
      'pine', 'dead', 'palm', 'cactus', 'rock', 'ruin', 'crystal']);
    const trees = arr.filter((n) => kinds.has(n.kind));
    // Find a vehicle pose whose cone contains a readable line of trees. Prefer ~4 in the
    // cone (clear cuts, not the artificially dense worst-case forest for the capture).
    let best = null;
    for (const t of trees) {
      const vx = t.x - 80, vy = t.y;
      const cone = trees.filter((o) => {
        const dx = o.x - vx, dy = o.y - vy;
        if (dx <= 20 || dx > 155) return false;
        return Math.abs(Math.atan2(dy, dx)) < 0.36;
      });
      if (cone.length < 2) continue;
      const score = Math.abs(cone.length - 4);
      if (!best || score < best.score || (score === best.score && cone.length > best.count)) {
        best = { score, count: cone.length, vx, vy, xs: cone.map((n) => Math.round(n.x)), y: Math.round(vy) };
      }
    }
    return best ? { ok: true, ...best } : { ok: false, count: 0 };
  })()`);
  assert.ok(strip.ok && strip.count >= 2, 'found a deterministic tree line near the home (count=' + strip.count + ')');
  log('tree strip: ' + JSON.stringify(strip));
  const vx0 = strip.vx;
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.time = ${TIME.night};
    g.v.x = ${vx0}; g.v.y = ${strip.y}; g.v.angle = 0; g.v.speed = 0; g.speedNow = 0;
    g.cam.x = ${vx0}; g.cam.y = ${strip.y}; g.cam.zoom = 2.8;
    g.parked = true; g.parkUntil = g.time + 1e9;
  })()`);
  await page.evaluate('window.__wanderhausDebug.setHeadlightDebug(true)');
  await page.pause(600);
  const hd = await page.evaluate('window.__wanderhausDebug.headlightDebugState()');
  assert.equal(hd.forced, true, 'headlights forced via setHeadlightDebug(true)');
  assert.equal(hd.moving, true, 'forced headlight debug is also marked moving');
  log('headlight debug state: ' + JSON.stringify(hd));
  await screenshot('m2-night-headlight.png');
  // Sweep: shift the vehicle along the tree line.
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.v.x = ${vx0 + 40};
  })()`);
  await page.pause(400);
  await screenshot('m2-night-headlight-sweep.png');
  log('headlight sweep: vehicle x ' + vx0 + ' -> ' + (vx0 + 40) + ' (trees at ' + JSON.stringify(strip.xs) + ')');

  // ---- 4. DPR 2 perf pass at the night/tree scene with beams forced ----
  await page.evaluate(`(() => {
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => 2 });
    window.dispatchEvent(new Event('resize'));
  })()`);
  await page.pause(500);
  await page.evaluate(place(vx0, strip.y, 2.8));
  await page.evaluate(pinTime(TIME.night));
  await page.evaluate('window.__wanderhausDebug.setHeadlightDebug(true)');
  await page.evaluate('window.__wanderhausDebug.resetFrameStats()');
  await page.evaluate('window.__wanderhausDebug.resetLightingTiming()');
  await page.evaluate('window.__wanderhausDebug.resetShadowTiming()');
  await page.pause(5000);
  const perf = await page.evaluate('window.__wanderhausDebug.frameStats()');
  const ltiming = await page.evaluate('window.__wanderhausDebug.lightingTiming()');
  const stiming = await page.evaluate('window.__wanderhausDebug.shadowTiming()');
  const lightDbg = await page.evaluate('window.__wanderhausDebug.lightingDebug()');
  log('perf (dpr2 night/tree): ' + JSON.stringify(perf));
  log('lightingTiming (dpr2 night/tree): ' + JSON.stringify(ltiming));
  log('shadowTiming (dpr2 night/tree): ' + JSON.stringify(stiming));
  log('lightingDebug (dpr2): ' + JSON.stringify(lightDbg));
  assert.ok(perf.samples > 100, 'frame pacing sampled at DPR 2 (' + perf.samples + ' frames)');
  assert.ok(perf.medianMs > 0 && perf.p95Ms > 0, 'frame stats are positive (median ' + perf.medianMs.toFixed(1) + ' ms, p95 ' + perf.p95Ms.toFixed(1) + ' ms)');
  // The selected tree line is a normal scene (not the artificial worst-case forest);
  // it must hold the same DPR-2 budget as the parked lighting scenario.
  assert.ok(perf.medianMs < 16.7, 'DPR-2 forced-beam median within budget (' + perf.medianMs.toFixed(1) + ' ms)');
  assert.ok(perf.p95Ms < 22, 'DPR-2 forced-beam p95 near budget (' + perf.p95Ms.toFixed(1) + ' ms)');
  assert.ok(perf.fps > 57, 'DPR-2 forced beams hold near-60 fps (' + perf.fps.toFixed(1) + ' fps)');
  assert.ok(lightDbg.lights <= 64, 'light pool count within budget (' + lightDbg.lights + ')');
  console.log(JSON.stringify({ seed: boot.seed, sunset, viewTrees, houseInfo, strip, hd, perf, ltiming, stiming, lightDbg }));
}
