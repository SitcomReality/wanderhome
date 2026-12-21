// M3 playtest fix: explored minimap fog + right-click waypoint (save v16).
//
// Covers:
//   1. A fresh game charts only the starting area around the house; far country and the
//      corners are deep ink. The minimap canvas is pixel-probed: charted pixels are terrain
//      colours, every uncharted pixel is dark warm ink (no terrain, no markers).
//   2. Right-clicking the minimap prevents the browser context menu and sets the same
//      waypoint as a left-click, at the expected world position, even over unexplored ink;
//      the waypoint ring is drawn over the fog and the left-click mapping is unchanged.
//   3. Unknown markers stay hidden in fog: an unexplored town's centre pixel is ink until
//      its cell is revealed. Known places are never hidden: a journal-known town and a
//      visited sight are drawn over fog even while their cells stay uncharted; home is
//      always drawn. Revealing their cells charts terrain under the markers.
//   4. Travelling to a waypoint into the unseen reveals new ground: the trail appears, the
//      map recentres, the house arrow is drawn, and the target cell is charted.
//   5. Persistence: the v16 save carries the explored set, the set round-trips through a
//      reload exactly, and the reloaded minimap still shows the known country.
//   6. Defensive load: corrupt, over-range and missing `explored` shapes do not crash; valid
//      keys survive, garbage is dropped and the area around the house is re-revealed (the
//      always-drawn home marker still shows where home is).
//   7. Cap: revealing far-flung country beyond the 32,000-cell cap prunes back to the
//      28,000 nearest cells (bounded save); near country and the house's surroundings stay
//      charted while the far rings fade back to uncharted first.
//
// Run: node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/minimap-fog.mjs
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const SEED = 'mossy-teapot-42';
const EVIDENCE_DIR = resolve(process.cwd(), '.artifacts/m3/review');
const evidence = (name) => resolve(EVIDENCE_DIR, name);
const TILE = 16, TPP = 4, MM = 150;
const CAP = 32000;
const INK_MAX_LUMA = 48;
const TOWN_AMBER = [255, 209, 102];
const TOWN_GRAY = [184, 184, 184];
const HOME_PINK = [255, 107, 154];
const SIGHT_WHITE = [255, 255, 255];
const SIGHT_LILAC = [200, 160, 255];

const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const isInk = (rgba) => luma(rgba) < INK_MAX_LUMA && rgba[0] >= rgba[1] && rgba[1] >= rgba[2];
const colorDist = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));

export default async function ({ page, assert, screenshot, log }) {
  mkdirSync(EVIDENCE_DIR, { recursive: true });

  // ---- boot a fresh fixed-seed run with the HUD visible ----
  await page.waitFor("!!document.querySelector('h1')");
  await page.evaluate('globalThis.__wanderhausNoSave = true');
  await page.evaluate('localStorage.removeItem("wanderhaus-save-v1")');
  const href = await page.evaluate('location.href');
  await page.goto(href.split('?')[0] + '?debug=1&seed=' + SEED);
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Begin'))?.click()");
  await page.waitFor("!!document.querySelector('[data-hud=\"minimap\"] canvas')");
  await page.pause(500);

  const setup = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.legacyOn = false;
    g.settings.clouds = false; g.clouds = [];
    g.settings.ambient = false; g.particles.length = 0;
    g.settings.shake = 0; g.shakeAmt = 0;
    g.mobs.length = 0; g.spawnT = 1e9;
    g.parked = true; g.parkUntil = g.time + 1e9;
    g.waypoint = null; g.tradeRun = null;
    g.v.x = g.homeX; g.v.y = g.homeY; g.v.angle = 0; g.v.speed = 0; g.speedNow = 0;
    g.cam.x = g.v.x; g.cam.y = g.v.y; g.cam.zoom = 3;
    g.time = 48; g.lastInput = g.time;
    g.toasts = []; g.popups.length = 0;
    return { seed: g.seedStr, home: { x: g.homeX, y: g.homeY }, count: g.explored.size };
  })()`);
  assert.equal(setup.seed, SEED, 'booted the fixed debug seed');
  log('fresh game: ' + JSON.stringify(setup));

  const exploreProbe = () => page.evaluate('window.__wanderhausDebug.exploreProbe()');
  const minimapProbe = () => page.evaluate('window.__wanderhausDebug.minimapProbe()');
  const pixelAt = (wx, wy) => page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const cv = document.querySelector('[data-hud="minimap"] canvas');
    if (!cv) return null;
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const c = g.mmCenterWorld;
    const mx = (${wx} - c.x) / 64 + W / 2, my = (${wy} - c.y) / 64 + H / 2;
    const x = Math.floor(mx), y = Math.floor(my);
    if (x < 0 || y < 0 || x >= W || y >= H) return { mx: +mx.toFixed(2), my: +my.toFixed(2), x, y, out: true };
    const d = ctx.getImageData(x, y, 1, 1).data;
    return { mx: +mx.toFixed(2), my: +my.toFixed(2), x, y, rgba: [d[0], d[1], d[2], d[3]], explored: g.isExplored(${wx}, ${wy}) };
  })()`);

  // =====================================================================
  // 1. Fresh game: only the starting area is charted, everything else is ink.
  // =====================================================================
  const ui = await page.evaluate(`(() => {
    const card = document.querySelector('[data-hud="minimap"]');
    const cv = card.querySelector('canvas');
    return {
      cardTitle: card.getAttribute('title') || '',
      canvasTitle: cv.getAttribute('title') || '',
      legend: card.textContent || '',
      help: document.querySelector('[data-hud="help"]')?.textContent || '',
      dataHud: card.getAttribute('data-hud'),
    };
  })()`);
  // The legend is compact: just the town / wish / sight key. The interaction hint and the
  // meaning of the dark ink are discoverable from the canvas/Card title tooltips + HUD help.
  assert.ok(/right-click/i.test(ui.cardTitle) && /uncharted/i.test(ui.cardTitle), 'minimap card title mentions right-click + uncharted (' + ui.cardTitle + ')');
  assert.ok(/right-click/i.test(ui.canvasTitle) && /uncharted/i.test(ui.canvasTitle), 'minimap canvas title mentions right-click + uncharted (' + ui.canvasTitle + ')');
  assert.ok(ui.legend.includes('town') && ui.legend.includes('wish') && ui.legend.includes('sight'), 'legend keeps the town / wish / sight key');
  assert.ok(!/uncharted|click|right-click/i.test(ui.legend), 'legend has no explanatory text line under the map (' + ui.legend.replace(/\s+/g, ' ').trim() + ')');
  assert.ok(ui.help.includes('Right-click') && ui.help.includes('click / right-click') && ui.help.includes('minimap: waypoint'), 'HUD help line explains world right-click + minimap click/right-click (' + ui.help.replace(/\s+/g, ' ').slice(0, 160) + ')');
  assert.equal(ui.dataHud, 'minimap', 'minimap HUD hook stays put');

  const explore0 = await exploreProbe();
  const mm0 = await minimapProbe();
  assert.equal(explore0.cellTiles, 4, 'explored cells are 4 tiles (one minimap pixel)');
  assert.equal(explore0.radiusTiles, 28, 'reveal radius is 28 tiles');
  assert.equal(explore0.maxCells, CAP, 'the persisted set is capped at 32,000 cells');
  assert.ok(explore0.homeExplored && explore0.vehicleExplored, 'the house and home cell start charted');
  assert.ok(explore0.count > 100 && explore0.count < 260, 'fresh reveal is a small disc (' + explore0.count + ' cells)');
  assert.ok(!(await page.evaluate(`window.__wanderhaus.isExplored(${setup.home.x} + 200 * ${TILE}, ${setup.home.y})`)), '200 tiles east is still uncharted');
  assert.ok(!(await page.evaluate(`window.__wanderhaus.isExplored(${setup.home.x}, ${setup.home.y} - 200 * ${TILE})`)), '200 tiles north is still uncharted');
  assert.ok(!(await page.evaluate(`window.__wanderhaus.isExplored(${setup.home.x} - 290 * ${TILE}, ${setup.home.y} - 290 * ${TILE})`)), 'the far corner is still uncharted');

  assert.equal(mm0.width, MM, 'minimap bitmap is 150 px wide');
  assert.equal(mm0.height, MM, 'minimap bitmap is 150 px tall');
  assert.ok(mm0.chartedPixels > 80, 'the starting disc is painted on the minimap (' + mm0.chartedPixels + ' charted px)');
  assert.ok(mm0.terrainPixels > mm0.chartedPixels * 0.5, 'most charted pixels are terrain colours (' + mm0.terrainPixels + '/' + mm0.chartedPixels + ')');
  assert.ok(mm0.chartedNonTerrain > 0, 'the house arrow / known markers sit over charted ground (' + mm0.chartedNonTerrain + ' non-terrain charted px)');
  assert.ok(mm0.unchartedPixels > MM * MM * 0.9, 'the map is mostly uncharted (' + mm0.unchartedPixels + '/' + MM * MM + ' px)');
  assert.equal(mm0.unchartedTerrainPixels, 0, 'no terrain leaks into uncharted country');
  assert.equal(mm0.unchartedOverlayPixels, 0, 'no marker overlays uncharted country on a fresh map');
  assert.equal(mm0.darkUnchartedPixels, mm0.unchartedPixels, 'every uncharted pixel is dark warm ink');
  assert.ok(mm0.maxUnchartedLuma < INK_MAX_LUMA, 'uncharted ink + its rim stay below the terrain luma floor (' + mm0.maxUnchartedLuma + ' < ' + INK_MAX_LUMA + ')');
  log('fresh fog: ' + JSON.stringify({ explore: explore0, minimap: mm0 }));

  const farA = await pixelAt(setup.home.x - 900, setup.home.y - 900);
  assert.ok(farA && !farA.out, 'far fog probe is inside the map');
  assert.ok(isInk(farA.rgba), 'a far pixel inside the map is uncharted ink (' + farA.rgba.slice(0, 3).join(',') + ')');
  const corner = await pixelAt(setup.home.x - 4700, setup.home.y - 4700);
  assert.ok(corner && !corner.out && isInk(corner.rgba), 'a corner pixel is uncharted ink (' + corner.rgba.slice(0, 3).join(',') + ')');

  await page.evaluate('window.__wanderhaus.lastInput = window.__wanderhaus.time');
  await page.pause(250);
  await screenshot(evidence('minimap-fog-fresh.png'));
  await screenshot(evidence('minimap-fog-fresh-card.png'), { selector: '[data-hud="minimap"]' });

  // =====================================================================
  // 2. Right-click and left-click on the minimap set the same waypoint; right-click
  //    cancels the browser context menu; clicking fog targets the unseen.
  // =====================================================================
  const clickMinimap = (fx, fy, type) => page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const cv = document.querySelector('[data-hud="minimap"] canvas');
    const r = cv.getBoundingClientRect();
    g.waypoint = null; g.tradeRun = null; g.parked = true; g.parkUntil = g.time + 1e9;
    const c = { ...g.mmCenterWorld };
    const expected = { x: c.x + (${fx} - 0.5) * ${MM} * ${TILE * TPP}, y: c.y + (${fy} - 0.5) * ${MM} * ${TILE * TPP} };
    const ev = new MouseEvent('${type}', { bubbles: true, cancelable: true, button: ${type === 'contextmenu' ? 2 : 0}, clientX: r.left + r.width * ${fx}, clientY: r.top + r.height * ${fy} });
    const dispatchedNotCancelled = cv.dispatchEvent(ev);
    return {
      expected, waypoint: g.waypoint ? { x: g.waypoint.x, y: g.waypoint.y } : null,
      defaultPrevented: ev.defaultPrevented, dispatchedNotCancelled,
      expectedExplored: g.isExplored(expected.x, expected.y),
      parked: g.parked, mmCenterWorld: c,
    };
  })()`);

  // 40% across / middle = 60 tiles due west of the house: walkable, unexplored, no snap.
  const right = await clickMinimap(0.4, 0.5, 'contextmenu');
  assert.ok(right.waypoint, 'right-clicking the minimap sets a waypoint');
  assert.equal(right.defaultPrevented, true, 'right-click on the minimap cancels the browser context menu');
  assert.equal(right.dispatchedNotCancelled, false, 'the contextmenu event is default-prevented (dispatchEvent returned false)');
  assert.equal(right.expectedExplored, false, 'the right-click target is unexplored ground');
  assert.ok(Math.hypot(right.waypoint.x - right.expected.x, right.waypoint.y - right.expected.y) <= 8, 'right-click maps to the expected world position (err ' + Math.hypot(right.waypoint.x - right.expected.x, right.waypoint.y - right.expected.y).toFixed(2) + ' px)');
  assert.equal(right.parked, false, 'a waypoint unparkes the house');
  log('right-click waypoint: ' + JSON.stringify({ expected: right.expected, waypoint: right.waypoint }));

  // The waypoint ring is drawn over the fog (and its centre stays ink).
  await page.pause(400);
  const wpProbe = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const wp = g.waypoint;
    if (!wp) return null;
    const cv = document.querySelector('[data-hud="minimap"] canvas');
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const c = g.mmCenterWorld;
    const mx = (wp.x - c.x) / 64 + W / 2, my = (wp.y - c.y) / 64 + H / 2;
    const d = ctx.getImageData(0, 0, W, H).data;
    let cyan = 0;
    for (let y = Math.floor(my) - 6; y <= Math.floor(my) + 6; y++) for (let x = Math.floor(mx) - 6; x <= Math.floor(mx) + 6; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const i = (y * W + x) * 4;
      if (d[i + 1] > 140 && d[i + 2] > 160 && d[i] < 180) cyan++; // the #7fd1e8 ring over ink
    }
    const i = (Math.floor(my) * W + Math.floor(mx)) * 4;
    return { cyan, center: [d[i], d[i + 1], d[i + 2]], centerExplored: g.isExplored(wp.x, wp.y), wp: { x: wp.x, y: wp.y } };
  })()`);
  assert.ok(wpProbe, 'the waypoint survives the repaint pause');
  assert.ok(wpProbe.cyan > 0, 'the waypoint ring is drawn over the fog (' + wpProbe.cyan + ' cyan px)');
  assert.equal(wpProbe.centerExplored, false, 'the waypoint still sits over unexplored ground');
  assert.ok(isInk(wpProbe.center), 'the fog stays ink under the waypoint ring (' + wpProbe.center.join(',') + ')');
  await screenshot(evidence('minimap-fog-waypoint-card.png'), { selector: '[data-hud="minimap"]' });
  await screenshot(evidence('minimap-fog-waypoint.png'));

  // Left-click at the same spot sets the same waypoint at the same world position.
  await page.evaluate(`(() => { const g = window.__wanderhaus; g.parked = true; g.parkUntil = g.time + 1e9; g.waypoint = null; g.v.x = g.homeX; g.v.y = g.homeY; g.v.speed = 0; g.speedNow = 0; })()`);
  await page.pause(120);
  const left = await clickMinimap(0.4, 0.5, 'click');
  assert.ok(left.waypoint, 'left-clicking the minimap still sets a waypoint');
  assert.equal(left.expectedExplored, false, 'the left-click target is unexplored ground');
  assert.ok(Math.hypot(left.waypoint.x - left.expected.x, left.waypoint.y - left.expected.y) <= 8, 'left-click maps to the expected world position (err ' + Math.hypot(left.waypoint.x - left.expected.x, left.waypoint.y - left.expected.y).toFixed(2) + ' px)');
  assert.ok(Math.hypot(left.waypoint.x - right.waypoint.x, left.waypoint.y - right.waypoint.y) < 0.01, 'left-click and right-click set the identical waypoint');
  assert.equal(left.waypoint.y, right.waypoint.y, 'the click-to-world mapping did not change');
  log('left-click waypoint: ' + JSON.stringify(left.waypoint));

  // Park + reset at home before the marker tests.
  await page.evaluate(`(() => { const g = window.__wanderhaus; g.parked = true; g.parkUntil = g.time + 1e9; g.waypoint = null; g.tradeRun = null; g.v.x = g.homeX; g.v.y = g.homeY; g.speedNow = 0; g.v.speed = 0; })()`);
  await page.pause(450);

  // =====================================================================
  // 3. Marker visibility: unknown markers need charted ground; known places never hide.
  // =====================================================================
  // 3a. An unknown, unexplored town is not drawn; revealing its cell draws it.
  const townPick = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const cv = document.querySelector('[data-hud="minimap"] canvas');
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const c = g.mmCenterWorld;
    const toM = (x, y) => [(x - c.x) / 64 + W / 2, (y - c.y) / 64 + H / 2];
    const towns = g.world.townsNear(c.x, c.y, W * 16 * 4 * 0.75).map((t) => {
      const [px, py] = toM(t.x, t.y);
      return { key: t.key, name: t.name, tier: t.tier, x: t.x, y: t.y, px, py };
    }).filter((t) => t.px > 12 && t.px < W - 12 && t.py > 12 && t.py < H - 12
      && Math.hypot(t.px - W / 2, t.py - H / 2) > 16
      && Math.hypot(t.px - 60, t.py - 75) > 12
      && !g.isExplored(t.x, t.y) && !g.towns[t.key]);
    towns.sort((a, b) => (b.tier === 'town' || b.tier === 'city' ? 1 : 0) - (a.tier === 'town' || a.tier === 'city' ? 1 : 0) || Math.hypot(b.px - W / 2, b.py - H / 2) - Math.hypot(a.px - W / 2, a.py - H / 2));
    const t = towns[0];
    if (!t) return null;
    const d = ctx.getImageData(Math.floor(t.px), Math.floor(t.py), 1, 1).data;
    return { ...t, hiddenTowns: towns.length, color: [184, 184, 184], pixel: [d[0], d[1], d[2]] };
  })()`);
  assert.ok(townPick, 'found an unknown, unexplored town inside the minimap window');
  assert.ok(isInk(townPick.pixel), 'an unexplored unknown town marker is not drawn: its centre pixel is ink (' + townPick.pixel.join(',') + ')');
  assert.ok(colorDist(townPick.pixel, TOWN_GRAY) > 60, 'the unexplored town pixel is far from its marker colour');
  log('unknown town ' + townPick.key + ' "' + townPick.name + '" at px ' + townPick.px.toFixed(1) + ',' + townPick.py.toFixed(1) + ' hidden (' + townPick.hiddenTowns + ' hidden unexplored towns in view)');

  const mmBeforeTown = await minimapProbe();
  const townReveal = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.waypoint = null; g.tradeRun = null; g.parked = true; g.parkUntil = g.time + 1e9;
    const before = g.explored.size;
    const added = window.__wanderhausDebug.exploreRevealAt(${townPick.x}, ${townPick.y});
    return { before, added, after: g.explored.size, explored: g.isExplored(${townPick.x}, ${townPick.y}), known: !!g.towns[${JSON.stringify(townPick.key)}] };
  })()`);
  assert.equal(townReveal.explored, true, 'revealing the town cell charts it');
  assert.equal(townReveal.known, false, 'revealing the cell does not by itself add the town to the journal');
  assert.ok(townReveal.added > 100, 'the reveal helper adds the same ~150-cell disc (' + townReveal.added + ')');
  await page.pause(500);
  const mmAfterTown = await minimapProbe();
  const townPx = await pixelAt(townPick.x, townPick.y);
  assert.equal(mmAfterTown.chartedPixels, mmBeforeTown.chartedPixels + townReveal.added, 'every revealed cell becomes a charted pixel on repaint');
  assert.ok(mmAfterTown.terrainPixels > mmBeforeTown.terrainPixels + Math.floor(townReveal.added * 0.5), 'the revealed disc shows terrain (' + mmBeforeTown.terrainPixels + ' -> ' + mmAfterTown.terrainPixels + ' terrain px)');
  assert.equal(mmAfterTown.unchartedTerrainPixels, 0, 'the reveal leaks no terrain into the remaining fog');
  assert.ok(townPx.explored, 'the town cell is charted in the game state');
  assert.ok(colorDist(townPx.rgba, TOWN_GRAY) <= 2, 'the now-explored (still unknown) town marker is drawn at its centre (' + townPx.rgba.slice(0, 3).join(',') + ' vs ' + TOWN_GRAY.join(',') + ')');
  log('town marker appears after reveal: ' + JSON.stringify({ added: townReveal.added, charted: [mmBeforeTown.chartedPixels, mmAfterTown.chartedPixels], terrain: [mmBeforeTown.terrainPixels, mmAfterTown.terrainPixels] }));
  await screenshot(evidence('minimap-fog-town-revealed-card.png'), { selector: '[data-hud="minimap"]' });

  // 3b. A journal-known town is drawn even over fog (the gate/dock case: the centre tile
  //     may never be within 28 tiles of the house). recordKnown is the map-reveal call.
  const knownPick = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const cv = document.querySelector('[data-hud="minimap"] canvas');
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const c = g.mmCenterWorld;
    const toM = (x, y) => [(x - c.x) / 64 + W / 2, (y - c.y) / 64 + H / 2];
    const towns = g.world.townsNear(c.x, c.y, W * 16 * 4 * 0.75).map((t) => {
      const [px, py] = toM(t.x, t.y);
      return { key: t.key, name: t.name, tier: t.tier, x: t.x, y: t.y, px, py };
    }).filter((t) => t.px > 12 && t.px < W - 12 && t.py > 12 && t.py < H - 12
      && Math.hypot(t.px - W / 2, t.py - H / 2) > 16
      && Math.hypot(t.px - ${townPick.px}, t.py - ${townPick.py}) > 14
      && !g.isExplored(t.x, t.y) && !g.towns[t.key]);
    towns.sort((a, b) => Math.hypot(b.px - W / 2, b.py - H / 2) - Math.hypot(a.px - W / 2, a.py - H / 2));
    const t = towns[0];
    if (!t) return null;
    const before = ctx.getImageData(Math.floor(t.px), Math.floor(t.py), 1, 1).data;
    const town = g.world.townsNear(c.x, c.y, W * 16 * 4 * 0.75).find((x) => x.key === t.key);
    g.recordKnown(town);
    const after = ctx.getImageData(Math.floor(t.px), Math.floor(t.py), 1, 1).data;
    return { ...t, pixelBefore: [before[0], before[1], before[2]], pixelAfter: [after[0], after[1], after[2]], explored: g.isExplored(t.x, t.y), known: !!g.towns[t.key] };
  })()`);
  assert.ok(knownPick, 'found a second unknown, unexplored town for the known-over-fog case');
  assert.ok(isInk(knownPick.pixelBefore), 'the second town was hidden before it became known (' + knownPick.pixelBefore.join(',') + ')');
  assert.equal(knownPick.explored, false, 'the journal-known town centre tile is still uncharted');
  assert.equal(knownPick.known, true, 'recordKnown adds the town to the journal');
  await page.pause(500);
  const knownPx = await pixelAt(knownPick.x, knownPick.y);
  const mmAfterKnown = await minimapProbe();
  assert.equal(knownPx.explored, false, 'the known town stays over fog after the repaint');
  assert.ok(colorDist(knownPx.rgba, TOWN_AMBER) <= 2, 'a known town is drawn amber even over fog (' + knownPx.rgba.slice(0, 3).join(',') + ' vs ' + TOWN_AMBER.join(',') + ')');
  assert.equal(mmAfterKnown.unchartedTerrainPixels, 0, 'the known-over-fog marker leaks no terrain into the fog');
  assert.ok(mmAfterKnown.unchartedOverlayPixels > 0, 'the known marker is the only thing drawn over uncharted pixels (' + mmAfterKnown.unchartedOverlayPixels + ' overlay px)');
  assert.ok(mmAfterKnown.darkUnchartedPixels >= mmAfterKnown.unchartedPixels - 120, 'fog beyond the known marker is still ink');
  log('known town over fog: ' + JSON.stringify({ key: knownPick.key, name: knownPick.name, px: [knownPick.px.toFixed(1), knownPick.py.toFixed(1)], pixel: knownPx.rgba.slice(0, 3) }));
  await screenshot(evidence('minimap-fog-known-town-card.png'), { selector: '[data-hud="minimap"]' });

  // 3c. A visited sight is drawn over fog; before visiting it, nothing is drawn there.
  const sightPick = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const cv = document.querySelector('[data-hud="minimap"] canvas');
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const c = g.mmCenterWorld;
    const toM = (x, y) => [(x - c.x) / 64 + W / 2, (y - c.y) / 64 + H / 2];
    const lms = g.world.landmarksNear(c.x, c.y, W * 16 * 4 * 0.75).map((lm) => {
      const [px, py] = toM(lm.x, lm.y);
      return { key: lm.key, name: lm.def.name, id: lm.def.id, repeat: !!lm.def.repeat, x: lm.x, y: lm.y, px, py };
    }).filter((l) => l.px > 12 && l.px < W - 12 && l.py > 12 && l.py < H - 12
      && Math.hypot(l.px - W / 2, l.py - H / 2) > 16
      && Math.hypot(l.px - ${townPick.px}, l.py - ${townPick.py}) > 12
      && Math.hypot(l.px - 60, l.py - 75) > 14
      && !g.isExplored(l.x, l.y) && !g.visited[l.key]);
    // Prefer a non-repeating (white) sight far from everything else.
    lms.sort((a, b) => (a.repeat ? 1 : 0) - (b.repeat ? 1 : 0) || Math.hypot(b.px - W / 2, b.py - H / 2) - Math.hypot(a.px - W / 2, a.py - H / 2));
    const l = lms[0];
    if (!l) return null;
    const d = ctx.getImageData(Math.floor(l.px), Math.floor(l.py), 1, 1).data;
    return { ...l, color: l.repeat ? [200, 160, 255] : [255, 255, 255], pixel: [d[0], d[1], d[2]] };
  })()`);
  assert.ok(sightPick, 'found an unexplored landmark inside the minimap window');
  assert.ok(isInk(sightPick.pixel), 'no sight marker on unexplored ground: its centre pixel is ink (' + sightPick.pixel.join(',') + ')');

  const sightVisit = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.legacyOn = false;
    const lm = g.world.landmarksNear(g.v.x, g.v.y, 10000).find((l) => l.key === ${JSON.stringify(sightPick.key)});
    if (!lm) return null;
    g.visitLandmark(lm, 'v');
    const mark = g.visited[lm.key];
    return { visited: !!mark, at: mark ? { x: mark.x, y: mark.y } : null, explored: g.isExplored(lm.x, lm.y) };
  })()`);
  assert.ok(sightVisit && sightVisit.visited, 'a distant landmark is marked visited in the journal state');
  assert.equal(sightVisit.explored, false, 'visiting a sight does not chart its cell by itself');
  await page.pause(500);
  const sightFog = await pixelAt(sightPick.x, sightPick.y);
  const mmAfterVisit = await minimapProbe();
  assert.equal(sightFog.explored, false, 'the visited sight is still over fog after the repaint');
  assert.ok(colorDist(sightFog.rgba, sightPick.color) <= 2, 'a visited sight is drawn even over fog (' + sightFog.rgba.slice(0, 3).join(',') + ' vs ' + sightPick.color.join(',') + ')');
  assert.equal(mmAfterVisit.unchartedTerrainPixels, 0, 'the over-fog sight marker leaks no terrain');
  log('visited sight over fog: ' + JSON.stringify({ key: sightPick.key, name: sightPick.name, color: sightPick.color, pixel: sightFog.rgba.slice(0, 3) }));
  await screenshot(evidence('minimap-fog-sight-known-card.png'), { selector: '[data-hud="minimap"]' });

  // Revealing the sight's cell charts terrain underneath; the marker stays.
  const sightReveal = await page.evaluate(`window.__wanderhausDebug.exploreRevealAt(${sightPick.x}, ${sightPick.y})`);
  assert.ok(sightReveal > 100, 'the sight cell is revealed by the same disc (' + sightReveal + ')');
  await page.pause(500);
  const mmAfterSight = await minimapProbe();
  const sightAfter = await pixelAt(sightPick.x, sightPick.y);
  assert.ok(sightAfter.explored, 'the sight cell is charted after the reveal');
  assert.ok(colorDist(sightAfter.rgba, sightPick.color) <= 2, 'the visited sight marker stays on its charted cell (' + sightAfter.rgba.slice(0, 3).join(',') + ')');
  assert.ok(mmAfterSight.chartedPixels >= mmAfterVisit.chartedPixels + sightReveal, 'the sight reveal charts new pixels');
  assert.equal(mmAfterSight.unchartedTerrainPixels, 0, 'the sight reveal leaks no terrain into the fog');
  await screenshot(evidence('minimap-fog-sight-revealed-card.png'), { selector: '[data-hud="minimap"]' });

  // =====================================================================
  // 4. Travel into the unseen: a waypoint over fog reveals a trail and recentres.
  // =====================================================================
  const beforeTravel = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.parked = true; g.parkUntil = g.time + 1e9; g.waypoint = null; g.tradeRun = null;
    g.v.x = g.homeX; g.v.y = g.homeY; g.v.speed = 0; g.speedNow = 0;
    return { count: g.explored.size, rev: g.exploreRev };
  })()`);
  await page.pause(400);
  // Right-click 60 tiles due west, in the fog, then let the autopilot drive there.
  const travelClick = await clickMinimap(0.4, 0.5, 'contextmenu');
  assert.ok(travelClick.waypoint, 'right-click into the fog sets a travel waypoint');
  assert.equal(travelClick.expectedExplored, false, 'the travel target is unexplored before driving');
  const travel = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const target = { ...g.waypoint };
    const start = { x: g.v.x, y: g.v.y, count: g.explored.size };
    g.parked = false; g.parkUntil = 0; g.legacyOn = false; g.spawnT = 1e9; g.mobs.length = 0;
    let steps = 0;
    while (g.waypoint && steps < 900) { g.update(0.1); steps++; }
    return {
      steps, target, arrived: !g.waypoint,
      count: g.explored.size, rev: g.exploreRev,
      targetExplored: g.isExplored(target.x, target.y), parked: g.parked,
      movedTiles: Math.hypot(g.v.x - start.x, g.v.y - start.y) / ${TILE},
    };
  })()`);
  assert.ok(travel.arrived, 'the house reached the waypoint (' + travel.steps + ' steps)');
  assert.ok(travel.movedTiles > 35, 'the house drove into the unseen (' + travel.movedTiles.toFixed(1) + ' tiles)');
  assert.equal(travel.targetExplored, true, 'the waypoint cell is charted after travelling there');
  assert.ok(travel.count - beforeTravel.count > 100, 'travelling revealed new cells (' + beforeTravel.count + ' -> ' + travel.count + ')');
  await page.pause(600);

  const exploreAfter = await exploreProbe();
  const mmAfter = await minimapProbe();
  assert.ok(mmAfter.chartedPixels > mmBeforeTown.chartedPixels + 100, 'the minimap now shows the trail (' + mmBeforeTown.chartedPixels + ' -> ' + mmAfter.chartedPixels + ' charted px)');
  assert.ok(mmAfter.terrainPixels > mmBeforeTown.terrainPixels + 80, 'new charted pixels show terrain (' + mmBeforeTown.terrainPixels + ' -> ' + mmAfter.terrainPixels + ')');
  assert.equal(mmAfter.unchartedTerrainPixels, 0, 'the newly moved map leaks no terrain into the fog');
  assert.ok(mmAfter.unchartedOverlayPixels < 1200, 'only known markers overlay the remaining fog (' + mmAfter.unchartedOverlayPixels + ' overlay px)');
  assert.ok(mmAfter.darkUnchartedPixels > mmAfter.unchartedPixels * 0.9, 'the moved map is still mostly dark ink off the trail');
  const afterTravel = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const cv = document.querySelector('[data-hud="minimap"] canvas');
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const c = g.mmCenterWorld;
    const vx = (g.v.x - c.x) / 64 + W / 2, vy = (g.v.y - c.y) / 64 + H / 2;
    const d = ctx.getImageData(Math.floor(vx), Math.floor(vy), 1, 1).data;
    return {
      vehiclePixel: [d[0], d[1], d[2]],
      mmCenter: { ...g.mmCenter },
      vTile: { x: Math.floor(g.v.x / ${TILE}), y: Math.floor(g.v.y / ${TILE}) },
      targetExplored: g.isExplored(${travel.target.x}, ${travel.target.y}),
    };
  })()`);
  assert.equal(afterTravel.targetExplored, true, 'the target cell stays charted after the repaint');
  assert.ok(Math.hypot(afterTravel.mmCenter.x - afterTravel.vTile.x, afterTravel.mmCenter.y - afterTravel.vTile.y) < 24, 'the minimap recentred near the house after the journey (' + JSON.stringify(afterTravel.mmCenter) + ' vs ' + JSON.stringify(afterTravel.vTile) + ')');
  assert.ok(afterTravel.vehiclePixel[0] > 245 && afterTravel.vehiclePixel[1] > 245 && afterTravel.vehiclePixel[2] > 245, 'the house arrow is still drawn at the house after the journey (' + afterTravel.vehiclePixel.join(',') + ')');
  assert.equal(exploreAfter.vehicleExplored, true, 'the house cell is charted after the journey');
  log('travel: ' + JSON.stringify({ steps: travel.steps, movedTiles: +travel.movedTiles.toFixed(1), count: [beforeTravel.count, travel.count], charted: [mmBeforeTown.chartedPixels, mmAfter.chartedPixels], terrain: [mmBeforeTown.terrainPixels, mmAfter.terrainPixels], overlay: mmAfter.unchartedOverlayPixels, mmCenter: afterTravel.mmCenter }));
  await screenshot(evidence('minimap-fog-travelled.png'));
  await screenshot(evidence('minimap-fog-trail-card.png'), { selector: '[data-hud="minimap"]' });

  // =====================================================================
  // 5. Persistence: save v16 carries the explored set; reload restores it + the map.
  // =====================================================================
  const beforeSave = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.waypoint = null; g.tradeRun = null;
    g.parked = true; g.parkUntil = g.time + 1e9;
    g.v.speed = 0; g.speedNow = 0;
    return { keys: [...g.explored].sort((a, b) => a - b), count: g.explored.size, v: { x: g.v.x, y: g.v.y } };
  })()`);
  const savedRaw = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    globalThis.__wanderhausNoSave = false;
    g.save();
    globalThis.__wanderhausNoSave = true;
    const raw = localStorage.getItem('wanderhaus-save-v1') || '';
    const s = JSON.parse(raw);
    return { v: s.v, len: Array.isArray(s.explored) ? s.explored.length : -1, allInts: Array.isArray(s.explored) && s.explored.every((k) => typeof k === 'number' && Number.isInteger(k)), bytes: raw.length, seed: s.seedStr, keys: s.explored };
  })()`);
  assert.equal(savedRaw.v, 16, 'the run save is version 16');
  assert.equal(savedRaw.seed, SEED, 'the save keeps the run seed');
  assert.equal(savedRaw.len, beforeSave.count, 'the save stores exactly the explored cells (' + savedRaw.len + ')');
  assert.equal(savedRaw.allInts, true, 'persisted explored cells are packed integer keys');
  assert.ok(savedRaw.len <= CAP, 'the persisted explored list respects the 32,000-cell cap');
  assert.ok(savedRaw.bytes < 400000, 'the save stays bounded with the explored set (' + savedRaw.bytes + ' bytes)');
  assert.deepEqual(savedRaw.keys.slice().sort((a, b) => a - b), beforeSave.keys, 'the saved explored list matches the in-memory set');
  log('saved: ' + JSON.stringify({ v: savedRaw.v, exploredLen: savedRaw.len, bytes: savedRaw.bytes }));

  await page.reload({ timeoutMs: 30000 });
  await page.waitFor('window.__APP_READY__ === true');
  // The title preview runs the game behind the overlay; continue straight away and park so
  // the preview cannot travel far enough to reveal extra cells (the reveal step is 4 tiles).
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Continue'))?.click()");
  await page.waitFor("!!document.querySelector('[data-hud=\"minimap\"] canvas')");
  const loaded = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.parked = true; g.parkUntil = g.time + 1e9;
    return { keys: [...g.explored].sort((a, b) => a - b), count: g.explored.size, home: { x: g.homeX, y: g.homeY }, targetExplored: g.isExplored(${travel.target.x}, ${travel.target.y}), distHome: Math.hypot(g.v.x - g.homeX, g.v.y - g.homeY) / ${TILE}, knownTowns: Object.keys(g.towns).length };
  })()`);
  await page.pause(500);
  const mmReloaded = await minimapProbe();
  const reloadedPx = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const cv = document.querySelector('[data-hud="minimap"] canvas');
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const c = g.mmCenterWorld;
    const vx = (g.v.x - c.x) / 64 + W / 2, vy = (g.v.y - c.y) / 64 + H / 2;
    const d = ctx.getImageData(Math.floor(vx), Math.floor(vy), 1, 1).data;
    return { vehiclePixel: [d[0], d[1], d[2]], mmCenter: { ...g.mmCenter }, vTile: { x: Math.floor(g.v.x / ${TILE}), y: Math.floor(g.v.y / ${TILE}) } };
  })()`);
  assert.equal(loaded.count, beforeSave.count, 'the reloaded run restores every explored cell without re-revealing (' + loaded.count + ' vs ' + beforeSave.count + ')');
  assert.deepEqual(loaded.keys, beforeSave.keys, 'the explored keys round-trip exactly through the v16 save');
  assert.ok(loaded.distHome > 35, 'the reloaded house is where the journey left it (' + loaded.distHome.toFixed(1) + ' tiles from home)');
  assert.equal(loaded.targetExplored, true, 'the travelled target cell is still charted after reload');
  assert.ok(loaded.knownTowns > 0, 'journal-known towns survive the reload');
  assert.ok(mmReloaded.chartedPixels > 200, 'the reloaded minimap still shows the known country (' + mmReloaded.chartedPixels + ' charted px)');
  assert.ok(mmReloaded.terrainPixels > mmReloaded.chartedPixels * 0.5, 'the reloaded minimap paints terrain on the known country');
  assert.equal(mmReloaded.unchartedTerrainPixels, 0, 'the reloaded map leaks no terrain into the fog');
  assert.ok(mmReloaded.unchartedOverlayPixels < 1200, 'only known markers overlay the reloaded fog (' + mmReloaded.unchartedOverlayPixels + ' overlay px)');
  assert.ok(mmReloaded.darkUnchartedPixels > mmReloaded.unchartedPixels * 0.9, 'the reloaded map still reads as ink off the trail');
  assert.ok(reloadedPx.vehiclePixel[0] > 245 && reloadedPx.vehiclePixel[1] > 245 && reloadedPx.vehiclePixel[2] > 245, 'the house arrow is drawn after reload (' + reloadedPx.vehiclePixel.join(',') + ')');
  assert.ok(Math.hypot(reloadedPx.mmCenter.x - reloadedPx.vTile.x, reloadedPx.mmCenter.y - reloadedPx.vTile.y) < 24, 'the reloaded map centres near the house again');
  log('reload: ' + JSON.stringify({ count: loaded.count, distHome: +loaded.distHome.toFixed(1), charted: mmReloaded.chartedPixels, terrain: mmReloaded.terrainPixels, overlay: mmReloaded.unchartedOverlayPixels, uncharted: mmReloaded.unchartedPixels }));
  await screenshot(evidence('minimap-fog-reloaded.png'));
  await screenshot(evidence('minimap-fog-reloaded-card.png'), { selector: '[data-hud="minimap"]' });

  // =====================================================================
  // 6. Defensive load: corrupt explored shapes are dropped; missing ones fall back cleanly.
  // =====================================================================
  const validKeys = savedRaw.keys.slice(0, 2);
  assert.equal(validKeys.length, 2, 'picked two valid keys for the tampered save');
  await page.evaluate(`(() => {
    // Keep the beforeunload save from overwriting the tampered record before the reload.
    globalThis.__wanderhausNoSave = true;
    const raw = JSON.parse(localStorage.getItem('wanderhaus-save-v1'));
    raw.explored = ['bad', null, -3, 1.5, 4398046511104, 999999999999999, ${validKeys[0]}, ${validKeys[1]}, ${validKeys[0]}, '42'];
    localStorage.setItem('wanderhaus-save-v1', JSON.stringify(raw));
  })()`);
  await page.reload({ timeoutMs: 30000 });
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Continue'))?.click()");
  await page.waitFor("!!document.querySelector('[data-hud=\"minimap\"] canvas')");
  await page.pause(400);
  const corrupt = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.parked = true; g.parkUntil = g.time + 1e9;
    const keys = [...g.explored];
    return { count: g.explored.size, valid: ${JSON.stringify(validKeys)}.filter((k) => keys.includes(k)), vExplored: g.isExplored(g.v.x, g.v.y), homeExplored: g.isExplored(g.homeX, g.homeY), targetExplored: g.isExplored(${travel.target.x}, ${travel.target.y}) };
  })()`);
  const homeFogPx = await pixelAt(setup.home.x, setup.home.y);
  assert.deepEqual(corrupt.valid, validKeys, 'corrupt save: the valid explored keys survive, garbage is dropped');
  assert.ok(corrupt.count >= 150, 'corrupt save: the area around the house is re-revealed (' + corrupt.count + ' cells)');
  assert.equal(corrupt.vExplored, true, 'corrupt save: the house cell is charted after the fallback reveal');
  assert.equal(corrupt.homeExplored, false, 'corrupt save: distant home is not invented as charted — the explored set stays honest');
  assert.equal(homeFogPx.explored, false, 'corrupt save: the home tile is still uncharted');
  assert.ok(colorDist(homeFogPx.rgba, HOME_PINK) <= 2, 'the home marker is always drawn, even over fog (' + homeFogPx.rgba.slice(0, 3).join(',') + ' vs ' + HOME_PINK.join(',') + ')');
  log('corrupt explored load: ' + JSON.stringify(corrupt));

  await page.evaluate(`(() => {
    globalThis.__wanderhausNoSave = true;
    const raw = JSON.parse(localStorage.getItem('wanderhaus-save-v1'));
    delete raw.explored;
    localStorage.setItem('wanderhaus-save-v1', JSON.stringify(raw));
  })()`);
  await page.reload({ timeoutMs: 30000 });
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Continue'))?.click()");
  await page.waitFor("!!document.querySelector('[data-hud=\"minimap\"] canvas')");
  await page.pause(400);
  const missing = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.parked = true; g.parkUntil = g.time + 1e9;
    return { count: g.explored.size, vExplored: g.isExplored(g.v.x, g.v.y), mmCount: window.__wanderhausDebug.minimapProbe().chartedPixels };
  })()`);
  assert.ok(missing.count >= 150, 'missing explored field: a fresh disc is revealed around the house (' + missing.count + ' cells)');
  assert.equal(missing.vExplored, true, 'missing explored field: the house cell is charted');
  assert.ok(missing.mmCount > 80, 'missing explored field: the minimap shows the restored starting area (' + missing.mmCount + ' charted px)');
  log('missing explored load: ' + JSON.stringify(missing));

  // =====================================================================
  // 7. Cap: far-flung reveals cannot grow the persisted set past 32,000 cells; pruning keeps
  //    the 28,000 nearest-to-house cells, so the far rings fade back to uncharted first.
  // =====================================================================
  const cap = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const revealAt = (wx, wy) => window.__wanderhausDebug.exploreRevealAt(wx, wy);
    g.legacyOn = false; g.parked = true; g.parkUntil = g.time + 1e9;
    g.waypoint = null; g.tradeRun = null;
    g.v.x = ${travel.target.x}; g.v.y = ${travel.target.y}; g.v.speed = 0; g.speedNow = 0;
    const base = g.explored.size;
    const maxSeen = { size: base };
    let added = 0, calls = 0;
    // Seven rings of 40 discs from 960 to 1320 tiles out: all far beyond the minimap window.
    for (let ring = 1; ring <= 7; ring++) {
      for (let a = 0; a < 40; a++) {
        const ang = (a / 40) * Math.PI * 2;
        const rad = 900 + ring * 60;
        added += revealAt(g.v.x + Math.cos(ang) * rad * ${TILE}, g.v.y + Math.sin(ang) * rad * ${TILE});
        calls++;
        maxSeen.size = Math.max(maxSeen.size, g.explored.size);
      }
    }
    // A patch beside the house: the nearest country.
    const near = revealAt(g.v.x + 20 * ${TILE}, g.v.y);
    added += near; calls++;
    maxSeen.size = Math.max(maxSeen.size, g.explored.size);
    // Push over the cap and stop at the first prune (a reveal whose size drops): the far disc
    // just added is the furthest country and is what the prune drops first.
    let pruned = false, pushCalls = 0;
    for (let k = 0; k < 80 && !pruned; k++) {
      const ang = k * 0.73, rad = 1400 + k * 25;
      const before = g.explored.size;
      added += revealAt(g.v.x + Math.cos(ang) * rad * ${TILE}, g.v.y + Math.sin(ang) * rad * ${TILE});
      calls++; pushCalls++;
      const after = g.explored.size;
      maxSeen.size = Math.max(maxSeen.size, after);
      if (after < before) pruned = true;
    }
    globalThis.__wanderhausNoSave = false;
    g.save();
    globalThis.__wanderhausNoSave = true;
    const raw = localStorage.getItem('wanderhaus-save-v1') || '';
    const s = JSON.parse(raw);
    return {
      base, added, calls, near, pushCalls, pruned,
      size: g.explored.size, maxSeen: maxSeen.size,
      savedLen: Array.isArray(s.explored) ? s.explored.length : -1,
      savedBytes: raw.length,
      savedAllInts: Array.isArray(s.explored) && s.explored.every((k) => typeof k === 'number' && Number.isInteger(k)),
      nearCell: g.isExplored(g.v.x + 20 * ${TILE}, g.v.y),
      vehicleCell: g.isExplored(g.v.x, g.v.y),
      ring1Cell: g.isExplored(g.v.x + 960 * ${TILE}, g.v.y),
      ring6Cell: g.isExplored(g.v.x + 1260 * ${TILE}, g.v.y),
      farPushCell: g.isExplored(g.v.x + 1400 * ${TILE}, g.v.y),
    };
  })()`);
  assert.ok(cap.added > 40000, 'the cap stress added plenty of far-flung cells (' + cap.added + ' added over ' + cap.calls + ' discs)');
  assert.ok(cap.maxSeen <= CAP, 'the in-memory set never grows past the 32,000-cell cap (max ' + cap.maxSeen + ')');
  assert.equal(cap.pruned, true, 'a prune happened when the set overflowed the cap (push ' + cap.pushCalls + ')');
  assert.equal(cap.size, 28000, 'an overflow prunes back to the 28,000 nearest cells (' + cap.size + ')');
  assert.equal(cap.savedLen, cap.size, 'the save writes the capped set (' + cap.savedLen + ')');
  assert.ok(cap.savedLen <= CAP, 'the persisted explored list stays <= 32,000 cells');
  assert.equal(cap.savedAllInts, true, 'the capped persisted list is still packed integer keys');
  assert.ok(cap.savedBytes < 800000, 'the save stays bounded at the cap (' + cap.savedBytes + ' bytes)');
  assert.equal(cap.nearCell, true, 'the patch beside the house is kept');
  assert.equal(cap.vehicleCell, true, 'the house cell is kept');
  assert.equal(cap.ring1Cell, true, 'nearer far-country (960 tiles out) survives the prune');
  assert.equal(cap.ring6Cell, false, 'further country (1260 tiles out) fades back to uncharted first');
  assert.equal(cap.farPushCell, false, 'the furthest pushed discs are the ones pruned');
  log('cap: ' + JSON.stringify({ base: cap.base, added: cap.added, calls: cap.calls, size: cap.size, maxSeen: cap.maxSeen, savedLen: cap.savedLen, savedBytes: cap.savedBytes, nearCell: cap.nearCell, ring1Cell: cap.ring1Cell, ring6Cell: cap.ring6Cell, farPushCell: cap.farPushCell }));

  log('minimap fog + right-click waypoint + v16 persistence: all checks passed');
}
