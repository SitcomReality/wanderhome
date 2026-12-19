// M3 physical-vehicle scenario: footprint/rotation/occupancy, edge blocking,
// reachability and last-door guards, relocation, the canonical caravan prototype
// (closed roof vs cutaway) and a save v10 round-trip.
const SEED = 'mossy-teapot-42';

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
    g.settings.clouds = false; g.settings.ambient = false; g.settings.shake = 0;
    g.clouds.length = 0; g.particles.length = 0; g.mobs.length = 0; g.spawnT = 1e9;
    g.legacyOn = false; g.toasts = []; g.popups.length = 0;
    // Enough resources to exercise the real placement methods, not just direct grid edits.
    g.coins = 5000;
    for (const k of Object.keys(g.res)) g.res[k] = 500;
    for (const id of ['hold', 'steam', 'hottub', 'smelter', 'bunk', 'window', 'door', 'cockpit', 'plant', 'crate']) {
      if (!g.known.includes(id)) g.known.push(id);
    }
    g.parked = true; g.parkUntil = g.time + 1e9;
    return { seed: g.seedStr };
  })()`);
  assert.ok(boot.seed === SEED, 'booted with the fixed seed');
  log('seed=' + boot.seed);

  const resetDeck = (w, h) => `(() => {
    const g = window.__wanderhaus;
    g.grid = new Array(7 * 5).fill(null); g.gridRot = {}; g.gridFrom = {}; g.edgeLayer = [];
    g.gridW = ${w}; g.gridH = ${h};
    const c = (x, y) => y * 7 + x;
    g.grid[c(${w - 1}, 0)] = 'cockpit'; g.gridRot[c(${w - 1}, 0)] = 0;
    g.grid[c(0, ${h - 1})] = 'door'; g.gridRot[c(0, ${h - 1})] = 0;
    g.av.inside = true; g.av.lx = 0; g.av.ly = 0; g.av.tx = 0; g.av.ty = 0; g.av.idleT = 1e9;
    g.computeStats(); g.relocateDriver();
    return { driver: g.driverCell() };
  })()`;

  // ---- (a) footprints, rotation, overlap, movement, release and relocation ----
  const mechanics = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => y * 7 + x;
    ${resetDeck(7, 3)};
    const out = {};
    out.driver0 = g.driverCell();
    const beforeWeight = g.st.weight;
    out.placeHold = g.placeModule(c(2, 0), 'hold', 0);
    out.holdCells = [g.grid[c(2, 0)], g.grid[c(3, 0)], g.gridRot[c(2, 0)]];
    out.holdCellEff = g.st.cells.get(c(2, 0))?.cells.slice() ?? [];
    out.holdOnlyAnchor = !g.st.cells.has(c(3, 0));
    out.weightDelta = Math.round((g.st.weight - beforeWeight) * 10) / 10;
    out.overlap = g.placeModule(c(3, 0), 'hold', 0);
    out.overlapReason = g.lastPlaceError;
    out.rotate = g.rotateModule(c(2, 0), 1);
    out.rotCells = [g.grid[c(2, 0)], g.grid[c(2, 1)], g.gridRot[c(2, 0)]];
    out.rotateBack = g.rotateModule(c(2, 0), 0);
    out.move = g.moveModule(c(2, 0), c(1, 0));
    out.moveOld = [g.grid[c(2, 0)], g.grid[c(3, 0)]];
    out.moveNew = [g.grid[c(1, 0)], g.grid[c(2, 0)]];
    out.unfit = g.unfitModule(c(1, 0));
    out.unfitCells = [g.grid[c(1, 0)], g.grid[c(2, 0)]];
    out.holdLocker = g.locker.hold ?? 0;

    // 2x2 hottub on the driver's cell: relocation + occupied footprint cells.
    const driverBefore = g.driverCell();
    out.hot = g.placeModule(c(2, 1), 'hottub', 0);
    out.hotCells = [g.grid[c(2, 1)], g.grid[c(3, 1)], g.grid[c(2, 2)], g.grid[c(3, 2)], g.gridRot[c(2, 1)]];
    out.driverBefore = driverBefore;
    out.driverAfter = g.driverCell();
    out.accessAfterHot = window.__wanderhausDebug.layoutProbe().access;
    out.unfitHot = g.unfitModule(c(2, 1));
    out.hotReleased = [g.grid[c(2, 1)], g.grid[c(3, 1)], g.grid[c(2, 2)], g.grid[c(3, 2)]];
    return out;
  })()`);
  log('mechanics: ' + JSON.stringify(mechanics));
  assert.equal(mechanics.placeHold, true, 'a 2×1 vault fits its anchor and second cell');
  assert.deepEqual(mechanics.holdCells, ['hold', null, 0], 'only the anchor stores the part; rotation is stored once');
  assert.ok(mechanics.holdCellEff.length === 2, 'CellEff exposes the whole footprint');
  assert.equal(mechanics.holdOnlyAnchor, true, 'a multi-cell part is counted once in Stats');
  assert.equal(mechanics.weightDelta, 3.5, 'a 2×1 vault adds its weight once (3.5)');
  assert.equal(mechanics.overlap, false, 'a second footprint cannot overlap the first');
  assert.ok(String(mechanics.overlapReason).length > 0, 'overlap refusal has a message');
  assert.equal(mechanics.rotate, true, 'rotating a multi-cell part in place works');
  assert.deepEqual(mechanics.rotCells, ['hold', null, 1], 'rotation 1 swaps the footprint to 1×2');
  assert.equal(mechanics.rotateBack, true, 'rotating back works');
  assert.equal(mechanics.move, true, 'moving a multi-cell part works');
  assert.deepEqual(mechanics.moveOld, [null, null], 'moving releases every old covered cell');
  assert.deepEqual(mechanics.moveNew, ['hold', null], 'moving stores the new anchor only');
  assert.equal(mechanics.unfit, true, 'unfitting a multi-cell part works');
  assert.deepEqual(mechanics.unfitCells, [null, null], 'unfitting releases the whole footprint');
  assert.ok(mechanics.holdLocker >= 1, 'unfitting returns one finished part to the locker');
  assert.equal(mechanics.hot, true, 'a 2×2 hottub fits');
  assert.deepEqual(mechanics.hotCells, ['hottub', null, null, null, 0], 'the 2×2 hottub stores only its anchor id; covered cells stay empty');
  assert.notEqual(mechanics.driverBefore, mechanics.driverAfter, 'the driver steps off a cell that becomes solid');
  assert.equal(mechanics.accessAfterHot.ok, true, 'relocation keeps the driver connected to helm and door');
  assert.equal(mechanics.unfitHot, true, 'unfitting the hottub works');
  assert.deepEqual(mechanics.hotReleased, [null, null, null, null], 'the 2×2 footprint is fully released');

  // ---- (b) edge layer blocking/doorway, reachability guard and last door ----
  const edges = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => y * 7 + x;
    ${resetDeck(7, 3)};
    const out = {};
    out.wall1 = g.placeEdge('partition', c(5, 0), 'e');
    out.wall2 = g.placeEdge('partition', c(6, 0), 's');
    out.wall2Reason = g.lastPlaceError;
    out.edgeCount = g.edgeLayer.length;
    out.removeWest = g.removeEdge(c(5, 0), 'e');
    out.wallSouth = g.placeEdge('partition', c(6, 0), 's');
    out.removeSouth = g.removeEdge(c(6, 0), 's');
    out.doorway = g.placeEdge('doorway', c(3, 1), 'e');
    out.edgeCount2 = g.edgeLayer.length;
    out.doorProbe = window.__wanderhausDebug.layoutProbe();
    // Last door is protected; with a second door one can go.
    out.unfitLastDoor = g.unfitModule(c(0, 2));
    out.doorReason = g.lastPlaceError;
    out.addDoor = g.placeModule(c(0, 1), 'door', 0);
    out.unfitOneDoor = g.unfitModule(c(0, 1));
    return out;
  })()`);
  log('edges: ' + JSON.stringify(edges));
  assert.equal(edges.wall1, true, 'a partition that leaves a route is accepted');
  assert.equal(edges.wall2, false, 'a partition that isolates the helm is refused');
  assert.ok(String(edges.wall2Reason).includes('helm'), 'the refusal names the helm');
  assert.equal(edges.edgeCount, 1, 'the refused wall was not added');
  assert.equal(edges.removeWest, true, 'removing an edge works');
  assert.equal(edges.wallSouth, true, 'with the west wall gone, the south wall is allowed');
  assert.equal(edges.removeSouth, true, 'removing the second wall works');
  assert.equal(edges.doorway, true, 'an interior doorway can be fitted');
  assert.equal(edges.edgeCount2, 1, 'edge count reflects the doorway only');
  assert.equal(edges.unfitLastDoor, false, 'the last door cannot be removed');
  assert.ok(String(edges.doorReason).includes('door'), 'the last-door refusal names the door');
  assert.equal(edges.addDoor, true, 'a second door can be fitted');
  assert.equal(edges.unfitOneDoor, true, 'with two doors, one may be removed');

  // ---- (c) canonical caravan prototype ----
  const proto = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => y * 7 + x;
    g.grid = new Array(7 * 5).fill(null); g.gridRot = {}; g.gridFrom = {}; g.edgeLayer = [];
    g.gridW = 5; g.gridH = 2;
    g.grid[c(4, 0)] = 'cockpit'; g.gridRot[c(4, 0)] = 0;
    g.grid[c(3, 1)] = 'door'; g.gridRot[c(3, 1)] = 0;
    g.av.inside = true; g.av.lx = 0; g.av.ly = 0; g.av.tx = 0; g.av.ty = 0; g.av.idleT = 1e9;
    g.computeStats(); g.relocateDriver();
    const out = {};
    out.hold = g.placeModule(c(0, 0), 'hold', 0);
    out.steam = g.placeModule(c(2, 0), 'steam', 0);
    out.bunk = g.placeModule(c(0, 1), 'bunk', 0);
    out.window = g.placeModule(c(1, 1), 'window', 0);
    out.partition = g.placeEdge('partition', c(1, 0), 'e');
    out.cat = window.__wanderhausDebug.adoptDebugCat();
    out.grid = [g.grid[c(0, 0)], g.grid[c(0, 1)], g.grid[c(1, 0)], g.grid[c(2, 0)], g.grid[c(3, 0)], g.grid[c(4, 0)], g.grid[c(3, 1)]];
    out.rot = { hold: g.gridRot[c(0, 0)], steam: g.gridRot[c(2, 0)] };
    out.edge = g.edgeLayer.map((e) => ({ id: e.id, cell: e.cell, side: e.side }));
    out.access = window.__wanderhausDebug.layoutProbe().access;
    out.cells = [...g.st.cells.values()].map((e) => ({ id: e.def.id, idx: e.idx, cells: e.cells.length }));
    g.roofMode = 'closed';
    g.time = 170; g.particles.length = 0; g.popups.length = 0; g.toasts = [];
    g.v.x = g.homeX; g.v.y = g.homeY; g.v.angle = 0; g.v.speed = 0; g.speedNow = 0;
    g.cam.x = g.v.x; g.cam.y = g.v.y; g.cam.zoom = 3.2;
    g.av.lx = 0; g.av.ly = 0; g.av.tx = 0; g.av.ty = 0; g.av.idleT = 1e9; g.av.sitting = false;
    return out;
  })()`);
  log('prototype: ' + JSON.stringify(proto));
  assert.equal(proto.hold, true, 'prototype: the 2×1 vault fits');
  assert.equal(proto.steam, true, 'prototype: the 2×1 boiler fits');
  assert.equal(proto.partition, true, 'prototype: an interior partition fits');
  assert.ok(proto.cat && proto.cat.name, 'prototype: the family cat is present');
  assert.equal(proto.edge.length, 1, 'prototype: the partition edge is persisted in the layer');
  assert.equal(proto.access.ok, true, 'prototype: driver, helm and door are connected');
  assert.ok(proto.cells.some((e) => e.id === 'hold' && e.cells === 2), 'prototype: the vault covers two cells in Stats');
  assert.ok(proto.cells.some((e) => e.id === 'steam' && e.cells === 2), 'prototype: the boiler covers two cells in Stats');

  await page.pause(600);
  await screenshot('m3-caravan-closed.png');

  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.roofMode = 'cutaway'; g.cam.zoom = 4.4; g.cam.x = g.v.x; g.cam.y = g.v.y;
  })()`);
  await page.pause(600);
  await screenshot('m3-caravan-cutaway.png');

  // Workshop controls: the manual roof reading and the edge palette are reachable.
  await page.press('KeyG');
  await page.waitFor("document.body.innerText.includes('Workshop')");
  await page.waitFor("!!document.querySelector('canvas.cursor-pointer')");
  await page.pause(300);
  const ui = await page.evaluate(`(() => {
    const click = (text) => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === text);
      b?.click();
      return !!b;
    };
    const out = {};
    out.workshop = document.body.innerText.includes('Workshop');
    out.roofButtons = ['Auto', 'Closed', 'Cutaway'].every((t) => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === t));
    out.clickedClosed = click('Closed');
    out.closedMode = window.__wanderhaus.roofMode;
    out.clickedCutaway = click('Cutaway');
    out.cutawayMode = window.__wanderhaus.roofMode;
    const edgeButton = [...document.querySelectorAll('button')].find((x) => /Edge/.test(x.textContent) && !/Interior|Railing/.test(x.textContent));
    out.clickedEdge = !!edgeButton;
    edgeButton?.click();
    return out;
  })()`);
  await page.pause(250);
  const edgeUi = await page.evaluate(`(() => ({
    edgeModeText: document.body.innerText.includes('Place an edge'),
    edgePalette: ['Interior Wall', 'Interior Partition', 'Interior Doorway', 'Railing'].every((t) => [...document.querySelectorAll('button')].some((b) => b.textContent.includes(t))),
  }))()`);
  log('workshop UI: ' + JSON.stringify({ ...ui, ...edgeUi }));
  assert.equal(ui.closedMode, 'closed', 'Workshop Closed toggle sets the roof preference');
  assert.equal(ui.cutawayMode, 'cutaway', 'Workshop Cutaway toggle sets the roof preference');
  assert.equal(edgeUi.edgeModeText, true, 'Workshop Edge mode is discoverable');
  assert.equal(edgeUi.edgePalette, true, 'Workshop edge palette lists walls, partitions, doorways and railings');
  await page.evaluate('document.activeElement?.blur()');
  await page.press('Escape');
  await page.pause(250);

  // ---- (d) save v10 round-trip ----
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.roofMode = 'cutaway';
    globalThis.__wanderhausNoSave = false;
    g.save();
    globalThis.__wanderhausNoSave = true;
  })()`);
  const rawVersion = await page.evaluate('JSON.parse(localStorage.getItem("wanderhaus-save-v1")).v');
  assert.equal(rawVersion, 10, 'the run save is version 10');
  await page.reload();
  await page.waitFor('window.__APP_READY__ === true');
  await page.pause(500);
  const round = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => y * 7 + x;
    return {
      gridW: g.gridW, gridH: g.gridH,
      hold: g.grid[c(0, 0)], steam: g.grid[c(2, 0)], door: g.grid[c(3, 1)],
      rotHold: g.gridRot[c(0, 0)], rotSteam: g.gridRot[c(2, 0)],
      edge: g.edgeLayer.map((e) => ({ id: e.id, cell: e.cell, side: e.side })),
      roofMode: g.roofMode,
      holdCells: g.st.cells.get(c(0, 0))?.cells.length,
      doorCount: g.layoutCache?.anchors.filter((a) => a.id === 'door').length,
    };
  })()`);
  log('save round-trip: ' + JSON.stringify(round));
  assert.equal(round.gridW, 5, 'save v10 keeps the active deck width');
  assert.equal(round.gridH, 2, 'save v10 keeps the active deck height');
  assert.equal(round.hold, 'hold', 'save v10 keeps the multi-cell vault');
  assert.equal(round.steam, 'steam', 'save v10 keeps the multi-cell boiler');
  assert.equal(round.door, 'door', 'save v10 keeps the door');
  assert.equal(round.rotHold, 0, 'save v10 keeps rotation');
  assert.equal(round.rotSteam, 0, 'save v10 keeps rotation for the boiler anchor');
  assert.deepEqual(round.edge, [{ id: 'partition', cell: 1, side: 'e' }], 'save v10 keeps the edge layer');
  assert.equal(round.roofMode, 'cutaway', 'save v10 keeps the roof preference');
  assert.equal(round.holdCells, 2, 'save v10 rebuilds derived footprint coverage');
  assert.equal(round.doorCount, 1, 'save v10 keeps the single canonical door');

  console.log(JSON.stringify({ mechanics, edges, proto, round }));
}
