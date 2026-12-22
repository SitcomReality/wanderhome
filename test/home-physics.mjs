// Physical-vehicle scenario (pre-rework physical-vehicle workstream, revised in Home Rework M0):
// 2×2/2×1 footprints, rotation, occupancy, hull-edge doors/windows, interior wall blocking
// + reachability, last-door guard, relocation, the
// cutaway/closed caravan prototype, and a v16 save round-trip.
const SEED = 'mossy-teapot-42';
const S = 14;
const c = (x, y) => y * S + x;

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

  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.settings.clouds = false; g.settings.ambient = false; g.settings.shake = 0;
    g.legacyOn = false; g.toasts = []; g.popups.length = 0; g.coins = 5000;
    for (const k of Object.keys(g.res)) g.res[k] = 500;
    g.parked = true; g.parkUntil = g.time + 1e9;
  })()`);
  // Ensure all known modules (even if the exploratory boot above threw before pushing).
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    for (const id of ['hold', 'steam', 'hottub', 'smelter', 'bunk', 'plant', 'crate', 'claw']) if (!g.known.includes(id)) g.known.push(id);
    g.coins = 5000; for (const k of Object.keys(g.res)) g.res[k] = 500;
    g.parked = true; g.parkUntil = g.time + 1e9;
  })()`);
  const seed = await page.evaluate('window.__wanderhaus.seedStr');
  assert.equal(seed, SEED, 'booted with the fixed seed');
  log('seed=' + seed);

  // ---- (a) footprints, rotation, overlap, movement, release and relocation ----
  const mechanics = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const S = 14, c = (x, y) => y * S + x;
    g.grid = new Array(14 * 10).fill(null); g.gridRot = {}; g.gridFrom = {}; g.edgeLayer = [];
    g.gridW = 10; g.gridH = 5;
    g.grid[c(8, 0)] = 'cockpit'; g.grid[c(8, 0) + 1] = null;
    g.edgeLayer = [{ id: 'door', cell: c(0, 4), side: 's', from: 'crafted' }];
    g.av.inside = true; g.av.lx = g.cellLocal(c(4, 2)).x; g.av.ly = g.cellLocal(c(4, 2)).y; g.av.idleT = 1e9;
    g.computeStats(); g.relocateDriver();
    const out = {};
    out.driver0 = g.driverCell();
    const beforeWeight = g.st.weight;
    out.placeHold = g.placeModule(c(1, 0), 'hold', 0);
    out.holdCells = [g.grid[c(1, 0)], g.grid[c(2, 0)], g.grid[c(1, 1)], g.grid[c(2, 1)], g.gridRot[c(1, 0)]];
    out.holdCellEff = g.st.cells.get(c(1, 0))?.cells.slice() ?? [];
    out.holdOnlyAnchor = !g.st.cells.has(c(2, 0));
    out.weightDelta = Math.round((g.st.weight - beforeWeight) * 10) / 10;
    out.overlap = g.placeModule(c(2, 0), 'hold', 0);
    out.overlapReason = g.lastPlaceError;
    out.rotate = g.rotateModule(c(1, 0), 1);
    out.rotCells = [g.grid[c(1, 0)], g.grid[c(2, 0)], g.grid[c(1, 1)], g.grid[c(2, 1)], g.gridRot[c(1, 0)]];
    out.rotateBack = g.rotateModule(c(1, 0), 0);
    out.move = g.moveModule(c(1, 0), c(5, 0));
    out.moveOld = [g.grid[c(1, 0)], g.grid[c(2, 0)], g.grid[c(1, 1)], g.grid[c(2, 1)]];
    out.moveNew = [g.grid[c(5, 0)], g.grid[c(6, 0)], g.grid[c(5, 1)], g.grid[c(6, 1)]];
    out.unfit = g.unfitModule(c(5, 0));
    out.unfitCells = [g.grid[c(5, 0)], g.grid[c(6, 0)], g.grid[c(5, 1)], g.grid[c(6, 1)]];
    out.holdLocker = g.locker.hold ?? 0;

    // 2x2 hottub on the driver's cells (3,2)-(4,3): relocation + occupied footprint cells.
    const driverBefore = g.driverCell();
    out.hot = g.placeModule(c(3, 2), 'hottub', 0);
    out.hotCells = [g.grid[c(3, 2)], g.grid[c(4, 2)], g.grid[c(3, 3)], g.grid[c(4, 3)], g.gridRot[c(3, 2)]];
    out.driverBefore = driverBefore;
    out.driverAfter = g.driverCell();
    out.accessAfterHot = window.__wanderhausDebug.layoutProbe().access;
    out.unfitHot = g.unfitModule(c(3, 2));
    out.hotReleased = [g.grid[c(3, 2)], g.grid[c(4, 2)], g.grid[c(3, 3)], g.grid[c(4, 3)]];
    return out;
  })()`);
  log('mechanics: ' + JSON.stringify(mechanics));
  assert.equal(mechanics.placeHold, true, 'a 2×2 vault fits its anchor and four cells');
  assert.deepEqual(mechanics.holdCells, ['hold', null, null, null, 0], 'only the anchor stores the part; rotation is stored once');
  assert.ok(mechanics.holdCellEff.length === 4, 'CellEff exposes the whole 2×2 footprint');
  assert.equal(mechanics.holdOnlyAnchor, true, 'a multi-cell part is counted once in Stats');
  assert.equal(mechanics.weightDelta, 3.5, 'a 2×2 vault adds its weight once (3.5)');
  assert.equal(mechanics.overlap, false, 'a second footprint cannot overlap the first');
  assert.ok(String(mechanics.overlapReason).length > 0, 'overlap refusal has a message');
  assert.equal(mechanics.rotate, true, 'rotating a 2×2 part in place works');
  assert.deepEqual(mechanics.rotCells, ['hold', null, null, null, 1], 'rotation is stored at the anchor only');
  assert.equal(mechanics.rotateBack, true, 'rotating back works');
  assert.equal(mechanics.move, true, 'moving a multi-cell part works');
  assert.deepEqual(mechanics.moveOld, [null, null, null, null], 'moving releases every old covered cell');
  assert.deepEqual(mechanics.moveNew, ['hold', null, null, null], 'moving stores the new anchor only');
  assert.equal(mechanics.unfit, true, 'unfitting a multi-cell part works');
  assert.deepEqual(mechanics.unfitCells, [null, null, null, null], 'unfitting releases the whole footprint');
  assert.ok(mechanics.holdLocker >= 1, 'unfitting returns one finished part to the locker');
  assert.equal(mechanics.hot, true, 'a 2×2 hottub fits');
  assert.deepEqual(mechanics.hotCells, ['hottub', null, null, null, 0], 'the 2×2 hottub stores only its anchor id; covered cells stay empty');
  assert.notEqual(mechanics.driverBefore, mechanics.driverAfter, 'the driver steps off a cell that becomes solid');
  assert.equal(mechanics.accessAfterHot.ok, true, 'relocation keeps the driver connected to helm and door');
  assert.equal(mechanics.unfitHot, true, 'unfitting the hottub works');
  assert.deepEqual(mechanics.hotReleased, [null, null, null, null], 'the 2×2 footprint is fully released');

  // ---- (b) edge layer: interior walls, hull door/window, reachability guard and last door ----
  const edges = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const S = 14, c = (x, y) => y * S + x;
    g.grid = new Array(14 * 10).fill(null); g.gridRot = {}; g.gridFrom = {}; g.edgeLayer = [];
    g.gridW = 8; g.gridH = 4;
    g.grid[c(6, 0)] = 'cockpit'; // 2×2 at (6,0)-(7,1)
    g.edgeLayer = [{ id: 'door', cell: c(0, 3), side: 's', from: 'crafted' }];
    g.av.inside = true; g.av.lx = g.cellLocal(c(2, 2)).x; g.av.ly = g.cellLocal(c(2, 2)).y; g.av.idleT = 1e9;
    g.computeStats(); g.relocateDriver();
    const out = {};
    // Interior partitions can box in the helm; the last one is refused.
    out.wall1 = g.placeEdge('partition', c(5, 0), 'e');
    out.wall2 = g.placeEdge('partition', c(5, 1), 'e');
    out.wall3 = g.placeEdge('partition', c(6, 1), 's');
    out.wall4 = g.placeEdge('partition', c(7, 1), 's');
    out.wall4Reason = g.lastPlaceError;
    out.edgeCount = g.edgeLayer.length;
    out.removeWall4 = g.removeEdge(c(6, 1), 's');
    out.wall4b = g.placeEdge('partition', c(7, 1), 's');
    out.removeWalls = [g.removeEdge(c(5, 0), 'e'), g.removeEdge(c(5, 1), 'e'), g.removeEdge(c(7, 1), 's')];
    // Doors/windows: hull only; interior placements refused.
    out.doorInterior = g.placeEdge('door', c(2, 2), 'e'); out.doorInteriorReason = g.lastPlaceError;
    out.windowInterior = g.placeEdge('window', c(2, 2), 'e'); out.windowInteriorReason = g.lastPlaceError;
    out.wallHull = g.placeEdge('wall', c(3, 3), 's'); out.wallHullReason = g.lastPlaceError;
    out.windowHull = g.placeEdge('window', c(4, 3), 's');
    out.doorway = g.placeEdge('doorway', c(2, 1), 'e');
    // Last door guard; with a second hull door one can go.
    out.unfitLastDoor = g.removeEdge(c(0, 3), 's');
    out.doorReason = g.lastPlaceError;
    out.addDoor = g.placeEdge('door', c(0, 2), 'w');
    out.removeOneDoor = g.removeEdge(c(0, 3), 's');
    out.doorsAfterSwap = window.__wanderhausDebug.layoutProbe().doors;
    out.windows = window.__wanderhausDebug.layoutProbe().windows;
    out.removeLastDoor = g.removeEdge(c(0, 2), 'w');
    out.removeLastDoorReason = g.lastPlaceError;
    out.access = window.__wanderhausDebug.layoutProbe().access;
    return out;
  })()`);
  log('edges: ' + JSON.stringify(edges));
  assert.equal(edges.wall1, true, 'a partition that leaves a route is accepted');
  assert.equal(edges.wall2, true, 'a second partition that still leaves a route is accepted');
  assert.equal(edges.wall3, true, 'a third partition still leaves one way into the cockpit');
  assert.equal(edges.wall4, false, 'the final partition that would isolate the helm is refused');
  assert.ok(String(edges.wall4Reason).includes('helm'), 'the refusal names the helm');
  assert.equal(edges.edgeCount, 4, 'the refused wall was not added');
  assert.equal(edges.removeWall4, true, 'removing an interior partition works');
  assert.equal(edges.wall4b, true, 'with a gap reopened, the wall can be fitted again');
  assert.deepEqual(edges.removeWalls, [true, true, true], 'interior walls can be removed');
  assert.equal(edges.doorInterior, false, 'a door must sit on the hull rim');
  assert.ok(String(edges.doorInteriorReason).includes('hull'), 'door refusal names the hull');
  assert.equal(edges.windowInterior, false, 'a window must sit on the hull rim');
  assert.equal(edges.wallHull, false, 'an interior wall cannot be fitted on the hull rim');
  assert.equal(edges.windowHull, true, 'a window fits an empty hull rim');
  assert.equal(edges.doorway, true, 'an interior doorway can be fitted');
  assert.equal(edges.unfitLastDoor, false, 'the last door cannot be removed');
  assert.ok(String(edges.doorReason).includes('door'), 'the last-door refusal names the door');
  assert.equal(edges.addDoor, true, 'a second hull door can be fitted');
  assert.equal(edges.removeOneDoor, true, 'with two doors, one may be removed');
  assert.equal(edges.doorsAfterSwap.length, 1, 'one door remains after the swap');
  assert.equal(edges.windows.length, 1, 'the hull window remains');
  assert.equal(edges.removeLastDoor, false, 'the remaining door is guarded');
  assert.ok(String(edges.removeLastDoorReason).includes('door'), 'the final-door guard still names the door');
  assert.equal(edges.access.ok, true, 'access survives all edge edits');

  // ---- (c) caravan prototype: closed roof vs cutaway, 8×4 home ----
  const proto = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const S = 14, c = (x, y) => y * S + x;
    g.grid = new Array(14 * 10).fill(null); g.gridRot = {}; g.gridFrom = {}; g.edgeLayer = [];
    g.gridW = 8; g.gridH = 4;
    g.grid[c(0, 0)] = 'hold'; g.grid[c(2, 0)] = 'steam'; g.grid[c(0, 2)] = 'bunk';
    g.grid[c(6, 0)] = 'cockpit';
    g.edgeLayer = [
      { id: 'door', cell: c(4, 3), side: 's', from: 'crafted' },
      { id: 'window', cell: c(4, 0), side: 'n', from: 'crafted' },
      { id: 'partition', cell: c(3, 1), side: 'e', from: 'crafted' },
    ];
    g.av.inside = true; g.av.lx = g.cellLocal(c(5, 2)).x; g.av.ly = g.cellLocal(c(5, 2)).y; g.av.idleT = 1e9;
    g.computeStats(); g.relocateDriver();
    const out = {};
    out.hold = g.grid[c(0, 0)]; out.steam = g.grid[c(2, 0)]; out.bunk = g.grid[c(0, 2)]; out.cockpit = g.grid[c(6, 0)];
    out.partition = g.edgeLayer.some((e) => e.id === 'partition');
    out.cat = window.__wanderhausDebug.adoptDebugCat();
    out.access = window.__wanderhausDebug.layoutProbe().access;
    out.cells = [...g.st.cells.values()].map((e) => ({ id: e.def.id, cells: e.cells.length }));
    g.roofMode = 'closed';
    g.time = 170; g.particles.length = 0; g.popups.length = 0; g.toasts = [];
    g.v.x = g.homeX; g.v.y = g.homeY; g.v.angle = 0; g.v.speed = 0; g.speedNow = 0;
    g.cam.x = g.v.x; g.cam.y = g.v.y; g.cam.zoom = 3.2;
    g.av.lx = g.cellLocal(c(5, 2)).x; g.av.ly = g.cellLocal(c(5, 2)).y; g.av.tx = g.av.lx; g.av.ty = g.av.ly; g.av.idleT = 1e9; g.av.sitting = false;
    return out;
  })()`);
  log('prototype: ' + JSON.stringify(proto));
  assert.equal(proto.hold, 'hold', 'prototype: the 2×2 vault fits');
  assert.equal(proto.steam, 'steam', 'prototype: the 2×1 boiler fits');
  assert.equal(proto.bunk, 'bunk', 'prototype: the 1×2 bunk fits');
  assert.equal(proto.partition, true, 'prototype: an interior partition fits');
  assert.ok(proto.cat && proto.cat.name, 'prototype: the family cat is present');
  assert.equal(proto.access.ok, true, 'prototype: driver, helm and door are connected');
  assert.ok(proto.cells.some((e) => e.id === 'hold' && e.cells === 4), 'prototype: the vault covers four cells in Stats');
  assert.ok(proto.cells.some((e) => e.id === 'steam' && e.cells === 2), 'prototype: the boiler covers two cells in Stats');

  await page.pause(600);
  await screenshot('m3-caravan-closed.png');
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.roofMode = 'cutaway'; g.cam.zoom = 4.4; g.cam.x = g.v.x; g.cam.y = g.v.y;
  })()`);
  await page.pause(600);
  await screenshot('m3-caravan-cutaway.png');

  // Workshop controls: roof modes in the canvas corner, structure catalogue and home inspector.
  await page.press('KeyG');
  await page.waitFor("!!document.querySelector('[data-workshop-root]')");
  await page.waitFor("!!document.querySelector('canvas.cursor-pointer')");
  await page.pause(400);
  const ui = await page.evaluate(`(() => {
    const click = (text) => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === text);
      b?.click();
      return !!b;
    };
    const out = {};
    out.workshop = document.body.innerText.includes('Workshop');
    out.roofButtons = ['Auto', 'Open', 'Closed'].every((t) => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === t));
    out.clickedClosed = click('Closed');
    out.closedMode = window.__wanderhaus.roofMode;
    out.clickedOpen = click('Open');
    out.openMode = window.__wanderhaus.roofMode;
    out.autoBack = click('Auto');
    out.overlayButtons = ['None', 'Power', 'Heat', 'Fuel'].every((t) => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === t));
    return out;
  })()`);
  await page.pause(250);
  await page.evaluate("document.querySelector('[data-shelf=\"buildable\"]')?.click()");
  await page.pause(200);
  await page.evaluate("document.querySelector('[data-cat=\"structure\"]')?.click()");
  await page.pause(300);
  const edgeUi = await page.evaluate(`(() => ({
    edgePalette: ['Front Door', 'Window', 'Interior Wall', 'Interior Partition', 'Interior Doorway', 'Railing'].every((t) => [...document.querySelectorAll('[data-edge]')].some((b) => (b.innerText || '').includes(t))),
  }))()`);
  await page.evaluate("document.querySelector('[data-home]')?.click()");
  await page.pause(300);
  const chassisCopy = await page.evaluate("document.body.innerText.includes('Max 14×10')");
  log('workshop UI: ' + JSON.stringify({ ...ui, ...edgeUi, chassisCopy }));
  assert.equal(ui.closedMode, 'closed', 'Roof Closed sets the roof preference');
  assert.equal(ui.openMode, 'cutaway', 'player-facing Roof Open sets the internal open cutaway');
  assert.equal(ui.overlayButtons, true, 'overlay toggles are None/Power/Heat/Fuel in the canvas corner');
  assert.equal(edgeUi.edgePalette, true, 'Structure lists door, window, walls, doorways and railings');
  assert.equal(chassisCopy, true, 'the home inspector shows the 14×10 envelope');
  await page.evaluate('document.activeElement?.blur()');
  await page.press('Escape');
  await page.pause(250);

  // ---- (d) save v16 round-trip ----
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.roofMode = 'cutaway';
    globalThis.__wanderhausNoSave = false;
    g.save();
    globalThis.__wanderhausNoSave = true;
  })()`);
  const rawVersion = await page.evaluate('JSON.parse(localStorage.getItem("wanderhaus-save-v1")).v');
  assert.equal(rawVersion, 16, 'the run save is version 16');
  await page.reload();
  await page.waitFor('window.__APP_READY__ === true');
  await page.pause(500);
  const round = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const S = 14, c = (x, y) => y * S + x;
    const probe = window.__wanderhausDebug.layoutProbe();
    return {
      gridW: g.gridW, gridH: g.gridH,
      hold: g.grid[c(0, 0)], steam: g.grid[c(2, 0)], bunk: g.grid[c(0, 2)], cockpit: g.grid[c(6, 0)],
      edge: g.edgeLayer.map((e) => ({ id: e.id, cell: e.cell, side: e.side })),
      roofMode: g.roofMode,
      holdCells: g.st.cells.get(c(0, 0))?.cells.length,
      probe,
      doorCount: probe.doors.length,
      windowCount: probe.windows.length,
    };
  })()`);
  log('save round-trip: ' + JSON.stringify({ w: round.gridW, h: round.gridH, edge: round.edge, doors: round.doorCount, windows: round.windowCount, access: round.probe.access }));
  assert.equal(round.gridW, 8, 'save v16 keeps the active deck width');
  assert.equal(round.gridH, 4, 'save v16 keeps the active deck height');
  assert.equal(round.hold, 'hold', 'save v16 keeps the 2×2 vault');
  assert.equal(round.steam, 'steam', 'save v16 keeps the 2×1 boiler');
  assert.equal(round.bunk, 'bunk', 'save v16 keeps the 1×2 bunk');
  assert.equal(round.cockpit, 'cockpit', 'save v16 keeps the 2×2 cockpit');
  assert.deepEqual(round.edge.map((e) => [e.id, e.cell, e.side]), [['door', c(4, 3), 's'], ['window', c(4, 0), 'n'], ['partition', c(3, 1), 'e']], 'save v16 keeps the edge layer (door, window, partition)');
  assert.equal(round.roofMode, 'cutaway', 'save v16 keeps the roof preference');
  assert.equal(round.holdCells, 4, 'save v16 rebuilds derived 2×2 footprint coverage');
  assert.equal(round.doorCount, 1, 'save v16 keeps the single hull door');
  assert.equal(round.windowCount, 1, 'save v16 keeps the hull window');
  assert.equal(round.probe.access.ok, true, 'save v16 keeps helm/door access');

  console.log(JSON.stringify({ mechanics, edges, proto, round: { w: round.gridW, h: round.gridH, edge: round.edge, access: round.probe.access } }));
}
