// Workstream 2 part B: cutaway workshop view, driver vignettes and the authored spots.
// Covers: idle destination picks the window seat and the driver sits with a mood bubble;
// manual control clears the pose; missing furniture falls back gracefully; the cutaway
// workshop renders without errors.
export default async function ({ page, assert, screenshot, log }) {
  await page.waitFor("!!document.querySelector('h1')");
  await page.evaluate('globalThis.__wanderhausNoSave = true');
  await page.evaluate('localStorage.removeItem("wanderhaus-save-v1");');
  const href = await page.evaluate('location.href');
  await page.goto(href.split('?')[0] + '?debug=1');
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Begin'))?.click()");
  await page.pause(400);

  // Cutaway workshop with the furnished starter (driver and low walls are drawn in garage mode).
  await page.press('KeyG');
  await page.waitFor("document.body.innerText.includes('Workshop')");
  await page.waitFor("!!document.querySelector('canvas')");
  await page.pause(600);
  await screenshot('workshop-cutaway.png');
  await page.evaluate('document.activeElement?.blur()');
  await page.press('Escape');
  await page.pause(200);

  // Authored idle spot: parked, with Math.random pinned to 0, the window seat is chosen first.
  // (While autopilot is steering the driver stays at the helm; the routines run when parked.)
  const vignette = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const orig = Math.random;
    try {
      Math.random = () => 0;
      g.park(600);
      g.av.inside = true; g.manual = false;
      g.av.idleT = 0; g.av.lx = 0; g.av.ly = 0;
      g.update(0.2); // picks the window (first authored spot) and starts walking there
      g.av.lx = g.av.tx; g.av.ly = g.av.ty;
      g.update(0.1); // arrives and settles
      const winEdge = g.edgeLayer.find((e) => e.id === 'window');
      const p = winEdge ? g.cellLocal(winEdge.cell) : null;
      return {
        vignette: g.av.vignette, sitting: g.av.sitting, idleSit: g.av.idleSit,
        atWindow: !!p && Math.abs(g.av.lx - p.x) < 1 && Math.abs(g.av.ly - p.y) < 1,
        hasWindow: !!winEdge,
      };
    } finally { Math.random = orig; }
  })()`);
  log('vignette: ' + JSON.stringify(vignette));
  assert.equal(vignette.hasWindow, true, 'starter has a window');
  assert.equal(vignette.atWindow, true, 'the idle target is the window cell');
  assert.equal(vignette.vignette, '☕', 'the driver gets a coffee-by-the-window vignette');
  assert.equal(vignette.sitting, true, 'the driver sits at the window seat');
  assert.equal(vignette.idleSit, true, 'the destination is a sitting spot');

  // Manual control clears the vignette and pose.
  const manual = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.av.lx = 0; g.av.ly = 0;
    g.keys.add('w');
    g.update(0.1);
    g.keys.clear();
    return { sitting: g.av.sitting, vignette: g.av.vignette, idleSit: g.av.idleSit, idleMood: g.av.idleMood };
  })()`);
  assert.equal(manual.sitting, false, 'manual input clears sitting');
  assert.equal(manual.vignette, '', 'manual input clears the vignette');
  assert.equal(manual.idleSit, false, 'manual input clears the idle pose');

  // Stepping outside goes through the door: request it, then let the driver walk there.
  const outside = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.av.inside = true;
    g.av.lx = 0; g.av.ly = 0;
    const doorBefore = g.av.inside;
    g.exitVehicle();
    for (let i = 0; i < 400 && g.av.inside; i++) g.update(0.05);
    const away = { inside: g.av.inside, sitting: g.av.sitting, vignette: g.av.vignette };
    g.enterVehicle();
    return { away, backInside: g.av.inside, vignette: g.av.vignette, doorBefore };
  })()`);
  assert.equal(outside.doorBefore, true, 'the driver starts inside');
  assert.equal(outside.away.inside, false, 'step outside works after walking to the door');
  assert.equal(outside.away.sitting, false, 'stepping outside clears sitting');
  assert.equal(outside.backInside, true, 'climb back in works');

  // No authored furniture -> graceful fallback to an ordinary cell with no mood.
  const fallback = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.grid.fill(null); g.edgeLayer = []; g.grid[g.cellIndex(2, 0)] = 'cockpit'; g.gridRot = {}; g.gridFrom = {}; g.computeStats();
    const orig = Math.random;
    try {
      Math.random = () => 0;
      g.park(600);
      g.av.inside = true; g.av.idleT = 0; g.av.lx = 0; g.av.ly = 0;
      g.update(0.2);
      g.av.lx = g.av.tx; g.av.ly = g.av.ty;
      g.update(0.1);
      return { vignette: g.av.vignette, sitting: g.av.sitting, inside: g.av.inside };
    } finally { Math.random = orig; }
  })()`);
  assert.equal(fallback.inside, true, 'driver stays inside');
  assert.equal(fallback.vignette, '', 'no furniture means no authored vignette');
  assert.equal(fallback.sitting, false, 'fallback destination is not a sitting spot');
  log('home-life scenarios complete');
}
