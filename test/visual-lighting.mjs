// Light & atmosphere scenario: windows, clouds, lighting and night pacing. The m1-* capture names are historical, not Home Rework M1.
//
// Deterministic by construction: fixed seed (?debug=1&seed=…), parked vehicle, clouds and
// ambient particles off unless enabled per view, shake 0, explicit clock time, fixed
// camera/zoom, UI hidden. Captures at dawn (~06:00), noon (~12:00), golden hour (~17:30)
// and night (~23:00), plus a cutaway/Workshop night capture (interior lighting) and a
// clouds-on capture. Numeric canvas luminance checks the moods; window.__wanderhausDebug
// lightingDebug() asserts lamps/emissive are on at night and off at noon. A DPR 2 pass
// samples night frame pacing and asserts the reusable lighting layers stay in budget
// with lights ≤ 64.
//
// Run: node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/visual-lighting.mjs
const SEED = 'mossy-teapot-42';
// Same clock seam as skyState: hour = ((time/DAY + 0.15) % 1 * 24 + 6) % 24, DAY = 480 s.
// noon hour 12 -> time 48 ; dawn hour 6 -> time 408 ; golden hour 17.5 -> time 158 ;
// night hour 23 -> time 268 (matches test/visual-baselines.mjs).
const TIME = { dawn: 408, noon: 48, golden: 158, night: 268 };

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
    g.legacyOn = false;
    g.mobs.length = 0; g.spawnT = 1e9;
    g.parked = true; g.parkUntil = g.time + 1e9;
    g.toasts = []; g.popups.length = 0; g.beams.length = 0; g.bolts.length = 0; g.projectiles.length = 0;
    g.waypoint = null; g.tradeRun = null;
    g.townWealth.home = 78;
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

  const views = [
    { name: 'm1-dawn', x: boot.home.x, y: boot.home.y, zoom: 3, time: TIME.dawn },
    { name: 'm1-noon', x: boot.home.x, y: boot.home.y, zoom: 3, time: TIME.noon },
    { name: 'm1-golden', x: boot.home.x, y: boot.home.y, zoom: 3, time: TIME.golden },
    { name: 'm1-night', x: boot.home.x, y: boot.home.y, zoom: 3, time: TIME.night },
    { name: 'm1-night-town', x: boot.town.x, y: boot.town.y, zoom: 2.4, time: TIME.night },
  ];
  const luminance = {};
  for (const v of views) {
    await page.evaluate(place(v.x, v.y, v.zoom));
    await page.pause(1000);
    await page.evaluate(pinTime(v.time));
    await page.pause(250);
    await screenshot(v.name + '.png');
    const lum = await page.evaluate(`(() => {
      const cv = document.querySelector('canvas');
      const ctx = cv.getContext('2d');
      const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
      let s = 0, n = 0;
      for (let i = 0; i < d.length; i += 4 * 37) { s += (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11); n++; }
      return +(s / Math.max(1, n)).toFixed(2);
    })()`);
    luminance[v.name] = lum;
    log(v.name + ' mean luminance ' + lum);
  }
  assert.ok(luminance['m1-night'] < luminance['m1-noon'], 'night darker than noon (' + luminance['m1-night'] + ' vs ' + luminance['m1-noon'] + ')');
  assert.ok(luminance['m1-night'] < luminance['m1-golden'], 'night darker than golden hour (' + luminance['m1-night'] + ' vs ' + luminance['m1-golden'] + ')');
  assert.ok(Math.abs(luminance['m1-dawn'] - luminance['m1-golden']) > 0.5, 'dawn and golden hour differ (' + luminance['m1-dawn'] + ' vs ' + luminance['m1-golden'] + ')');

  // Lights / emissive: on at night, off at noon.
  await page.evaluate(place(boot.home.x, boot.home.y, 3));
  await page.evaluate(pinTime(TIME.night));
  await page.pause(400);
  const nightDbg = await page.evaluate('window.__wanderhausDebug.lightingDebug()');
  const nightLights = await page.evaluate('window.__wanderhausDebug.lightingLightList()');
  log('night lightingDebug: ' + JSON.stringify(nightDbg));
  log('night lights: ' + JSON.stringify(nightLights));
  assert.ok(nightDbg.lights > 0, 'night collects light pools (got ' + nightDbg.lights + ')');
  assert.ok(nightDbg.emissive > 0, 'night draws emissive cores (got ' + nightDbg.emissive + ')');

  await page.evaluate(place(boot.home.x, boot.home.y, 3));
  await page.evaluate(pinTime(TIME.noon));
  await page.pause(400);
  const noonDbg = await page.evaluate('window.__wanderhausDebug.lightingDebug()');
  log('noon lightingDebug: ' + JSON.stringify(noonDbg));
  assert.ok(noonDbg.lights === 0, 'noon collects no light pools (got ' + noonDbg.lights + ')');
  assert.ok(noonDbg.emissive === 0, 'noon draws no emissive cores (got ' + noonDbg.emissive + ')');

  // Cutaway / Workshop night capture: interior lighting visible with the roof off.
  await page.evaluate(place(boot.home.x, boot.home.y, 5));
  await page.evaluate(pinTime(TIME.night));
  await page.pause(400);
  await page.press('KeyG'); // open the garage / workshop workbench (cutaway)
  await page.waitFor("document.body.innerText.includes('Workshop')");
  await page.pause(700);
  await screenshot('m1-night-workbench.png');
  await page.press('Escape');
  await page.pause(200);
  await page.press('h'); // closing a modal unhides the HUD; re-hide it for clean DPR-2 pacing
  await page.pause(200);

  // Clouds-on capture: soft shadows on the ground beneath bodies, faint haze, no stacked circles.
  await page.evaluate(place(boot.home.x, boot.home.y, 3));
  await page.evaluate(pinTime(TIME.noon));
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.settings.clouds = true;
    // Deterministic puff clouds ahead of the camera, baked once each (sim/effects.ts).
    const mk = (offsetX, offsetY) => {
      const parts = [];
      for (let i = 0; i < 5; i++) parts.push({ dx: (i - 2) * 14, dy: (i % 2 ? -7 : 7) + Math.sin(i) * 3, r: 9 + i * 2 });
      const w = 110, h = 75;
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const c = cv.getContext('2d'); c.fillStyle = '#ffffff';
      for (const p of parts) { c.beginPath(); c.arc(p.dx + w / 2, p.dy + h / 2, p.r, 0, Math.PI * 2); c.fill(); }
      return { x: g.cam.x + offsetX, y: g.cam.y + offsetY, parts, speed: 0, canvas: cv };
    };
    g.clouds = [mk(-180, -120), mk(60, -90)];
  })()`);
  await page.pause(500);
  const cloudInfo = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    return {
      setting: g.settings.clouds,
      n: g.clouds.length,
      clouds: g.clouds.slice(0, 4).map((c) => ({
        dx: Math.round(c.x - g.cam.x), dy: Math.round(c.y - g.cam.y),
        w: c.canvas ? c.canvas.width : 0, h: c.canvas ? c.canvas.height : 0,
        // Count opaque-ish pixels in the baked cloud shape (should be > 0).
        px: c.canvas ? (() => {
          const x = c.canvas.getContext('2d');
          const d = x.getImageData(0, 0, c.canvas.width, c.canvas.height).data;
          let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 10) n++;
          return n;
        })() : 0,
      })),
    };
  })()`);
  log('clouds: ' + JSON.stringify(cloudInfo));
  await screenshot('m1-noon-clouds.png');

  // Canvas painted.
  const painted = await page.evaluate(`(() => {
    const cv = document.querySelector('canvas');
    if (!cv || !cv.width) return { painted: 0 };
    const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
    const ctx = c.getContext('2d'); ctx.drawImage(cv, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4 * 97) if (d[i] > 0) n++;
    return { painted: n, w: cv.width, h: cv.height };
  })()`);
  assert.ok(painted.painted > 500, 'world canvas is painted (' + painted.painted + ' samples)');

  // DPR 2 night pass: simulate a 2x display (Firefox stays at DPR 1 under the harness),
  // sample frame pacing and assert the reusable lighting layers stay within budget with lights <= 64.
  await page.evaluate(`(() => {
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => 2 });
    window.dispatchEvent(new Event('resize'));
  })()`);
  await page.pause(500);
  await page.evaluate(place(boot.home.x, boot.home.y, 3));
  await page.evaluate(pinTime(TIME.night));
  await page.evaluate('window.__wanderhausDebug.resetFrameStats()');
  await page.evaluate('window.__wanderhausDebug.resetLightingTiming()');
  await page.evaluate('window.__wanderhausDebug.resetShadowTiming()');
  await page.pause(8000);
  const perf2 = await page.evaluate('window.__wanderhausDebug.frameStats()');
  const lighting2 = await page.evaluate('window.__wanderhausDebug.lightingLayerInfo()');
  const timing2 = await page.evaluate('window.__wanderhausDebug.lightingTiming()');
  const shadow2 = await page.evaluate('window.__wanderhausDebug.shadowTiming()');
  log('perf (dpr2 night): ' + JSON.stringify(perf2));
  log('lighting (dpr2 night): ' + JSON.stringify(lighting2));
  log('timing (dpr2 night): ' + JSON.stringify(timing2));
  log('shadow (dpr2 night): ' + JSON.stringify(shadow2));
  assert.ok(perf2.samples > 100, 'frame pacing sampled at DPR 2 (' + perf2.samples + ' frames; p95 ' + perf2.p95Ms.toFixed(1) + ' ms)');
  assert.ok(perf2.medianMs < 16.7, 'night lighting median stays under the 16.7 ms budget (' + perf2.medianMs.toFixed(1) + ' ms)');
  assert.ok(perf2.p95Ms < 22, 'night lighting p95 stays near the budget (' + perf2.p95Ms.toFixed(1) + ' ms; headless GC/present tail)');
  assert.ok(perf2.fps > 57, 'night lighting holds near-60 fps at DPR 2 (' + perf2.fps.toFixed(1) + ' fps)');
  assert.ok(lighting2.lightmap && lighting2.lightmap.w <= 800 && lighting2.lightmap.h <= 800, 'DPR 2 lightmap inside its side cap');
  assert.ok(lighting2.lightmap.w * lighting2.lightmap.h <= 358400, 'DPR 2 lightmap inside its pixel budget');
  const finalDbg = await page.evaluate('window.__wanderhausDebug.lightingDebug()');
  assert.ok(finalDbg.lights <= 64, 'lights within the 64 pool budget at night (' + finalDbg.lights + ')');
  console.log(JSON.stringify({ seed: boot.seed, luminance, nightDbg, noonDbg, painted, perf2, lighting2, timing2, shadow2, final: finalDbg }));
}
