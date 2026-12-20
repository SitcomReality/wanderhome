// M0 acceptance: the person-sized tile home. Covers:
//   (a) 6×4 starter, 14×10 envelope, frame support, explicit footprints and edge items
//   (b) door/window are hull-edge openings (no floor tile, no floor module), last-door guard
//   (c) growth keeps a rear door/window on the new hull; alcove adds a rear-hull window
//   (d) 14×10 is reachable and stays accessible; wicker support stops growth cleanly
//   (e) current v14 save round-trips; driver exits/enters through the hull door
const SEED = 'mossy-teapot-42';

export default async function ({ page, assert, screenshot, log }) {
  await page.waitFor("!!document.querySelector('h1')");
  await page.evaluate('globalThis.__wanderhausNoSave = true');
  await page.evaluate('localStorage.removeItem("wanderhaus-save-v1")');
  const href = await page.evaluate('location.href');
  const fresh = async () => {
    await page.goto(href.split('?')[0] + '?debug=1&seed=' + SEED);
    await page.waitFor('window.__APP_READY__ === true');
    await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Begin'))?.click()");
    await page.pause(400);
    await page.evaluate(`(() => {
      const g = window.__wanderhaus;
      g.legacyOn = false; g.parked = true; g.parkUntil = g.time + 1e9;
      g.settings.clouds = false; g.settings.ambient = false; g.settings.shake = 0;
      g.toasts = []; g.popups.length = 0;
    })()`);
  };
  await fresh();

  // ---- (a) contract, starter, footprint and edge audit ----
  const starter = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const D = window.__wanderhausDebug;
    const audit = D.contentAudit();
    const c = (x, y) => g.cellIndex(x, y);
    const cells = [];
    for (let y = 0; y < g.gridH; y++) for (let x = 0; x < g.gridW; x++) {
      const i = c(x, y);
      if (g.grid[i] || g.st.cells.has(i)) cells.push({ x, y, id: g.grid[i] ?? null, fp: g.st.cells.get(i)?.cells?.length ?? 0 });
    }
    const freeCells = [];
    for (let y = 0; y < g.gridH; y++) for (let x = 0; x < g.gridW; x++) if (g.layout.isFree(c(x, y))) freeCells.push([x, y]);
    const probe = D.layoutProbe();
    // Audit every module: explicit footprint, stations/perches/ports inside, no door/window modules.
    const badFp = audit.modules.filter((m) => !m.footprint || !Number.isInteger(m.footprint.w) || !Number.isInteger(m.footprint.h) || m.footprint.w < 1 || m.footprint.h < 1);
    const badStations = audit.modules.filter((m) => m.stations.some((s) => !Number.isInteger(s.x) || !Number.isInteger(s.y) || s.x < 0 || s.y < 0 || s.x >= m.footprint.w || s.y >= m.footprint.h));
    const badPerch = audit.modules.filter((m) => m.perch.some((p) => p.x < 0 || p.y < 0 || p.x >= m.footprint.w || p.y >= m.footprint.h));
    const badPorts = audit.modules.filter((m) => m.ports.some((p) => p.cell && (p.cell.x < 0 || p.cell.y < 0 || p.cell.x >= m.footprint.w || p.cell.y >= m.footprint.h)));
    return {
      audit, cells, freeCount: freeCells.length, probe,
      badFp: badFp.map((m) => m.id), badStations: badStations.map((m) => m.id), badPerch: badPerch.map((m) => m.id), badPorts: badPorts.map((m) => m.id),
      hasDoorModule: audit.modules.some((m) => m.id === 'door'), hasWindowModule: audit.modules.some((m) => m.id === 'window'),
      gridHasDoorWindow: g.grid.includes('door') || g.grid.includes('window'),
      knownDoorWindow: g.known.includes('door') || g.known.includes('window'),
      gridW: g.gridW, gridH: g.gridH, edges: g.edgeLayer.map((e) => ({ id: e.id, cell: e.cell, side: e.side, from: e.from })),
      weight: g.st.weight, comfort: g.st.comfort, power: g.st.powerMax,
      froms: [c(4, 0), c(0, 0), c(2, 0), c(5, 2)].map((i) => g.gridFrom[i]),
      empty: [g.grid[c(0, 3)], g.grid[c(3, 0)]],
    };
  })()`);
  log('starter: ' + JSON.stringify({ w: starter.gridW, h: starter.gridH, free: starter.freeCount, cells: starter.cells, edges: starter.edges }));
  assert.equal(starter.gridW, 6, 'starter is 6 tiles wide');
  assert.equal(starter.gridH, 4, 'starter is 4 tiles tall');
  assert.equal(starter.audit.grid.maxW, 14, 'max envelope width is 14');
  assert.equal(starter.audit.grid.maxH, 10, 'max envelope height is 10');
  assert.equal(starter.audit.grid.starterTiles, 24, 'starter has 24 floor tiles');
  assert.equal(starter.freeCount, 16, 'starter leaves 16 free floor tiles');
  assert.equal(starter.cells.find((c) => c.id === 'cockpit')?.fp, 4, 'cockpit is a 2×2 helm');
  assert.equal(starter.cells.find((c) => c.id === 'bunk')?.fp, 2, 'bunk is a 1×2 bed');
  assert.equal(starter.cells.find((c) => c.id === 'crate')?.fp, 1, 'crate is 1×1');
  assert.equal(starter.cells.find((c) => c.id === 'claw')?.fp, 1, 'claw is 1×1');
  assert.deepEqual(starter.edges.map((e) => [e.id, e.cell, e.side]), [['door', 44, 's'], ['window', 2, 'n']], 'door and window are hull-edge items on the 6×4 starter');
  assert.equal(starter.gridHasDoorWindow, false, 'door/window consume no floor tile');
  assert.equal(starter.hasDoorModule || starter.hasWindowModule, false, 'door/window are no longer floor modules');
  assert.equal(starter.knownDoorWindow, false, 'door/window are edge items, not known floor blueprints');
  assert.ok(starter.probe.access.ok, 'starter driver reaches helm and door');
  assert.equal(starter.probe.doors.length, 1, 'one door edge');
  assert.equal(starter.probe.windows.length, 1, 'one window edge');
  assert.deepEqual(starter.froms, ['crafted', 'crafted', 'crafted', 'crafted'], 'starter anchors keep crafted provenance');
  assert.equal(starter.comfort, 3, 'starter comfort is bunk +1 edge window');
  assert.equal(Math.round(starter.weight * 10) / 10, 13.9, 'starter weight includes 2×2 cockpit, bunk, crate, claw, frame, loco and edge door/window');
  assert.equal(starter.audit.scale.adultHeight, 8, 'SCALE.adultHeight is 8');
  assert.equal(starter.audit.scale.childHeight, 6, 'SCALE.childHeight is 6');
  assert.equal(starter.audit.scale.catHeight, 4, 'SCALE.catHeight is 4');
  assert.equal(starter.audit.scale.doorHeight, 8, 'SCALE.doorHeight is 8');
  assert.equal(starter.audit.scale.doorWidth, 5, 'SCALE.doorWidth is 5');
  assert.equal(starter.audit.scale.windowSize, 5, 'SCALE.windowSize is 5');
  assert.equal(starter.audit.modules.length, 79, '79 floor modules remain after moving door/window to edges');
  assert.deepEqual(starter.badFp, [], 'every module has an explicit valid footprint');
  assert.deepEqual(starter.badStations, [], 'every station sits inside its footprint');
  assert.deepEqual(starter.badPerch, [], 'every perch sits inside its footprint');
  assert.deepEqual(starter.badPorts, [], 'every explicit port cell sits inside its footprint');
  assert.deepEqual(starter.audit.frames.map((f) => [f.id, f.support]), [['f_timber', 140], ['f_wicker', 96], ['f_bone', 120], ['f_iron', 140], ['f_living', 132], ['f_glass', 112]], 'frames define support limits');
  assert.equal(starter.audit.edges.find((e) => e.id === 'door')?.mount, 'hull', 'door mounts on the hull');
  assert.equal(starter.audit.edges.find((e) => e.id === 'window')?.mount, 'hull', 'window mounts on the hull');
  assert.equal(starter.audit.edges.find((e) => e.id === 'window')?.comfort, 1, 'edge window keeps +1 comfort');
  assert.equal(starter.audit.edges.find((e) => e.id === 'door')?.weight, 1, 'edge door has weight');
  assert.equal(starter.audit.edges.find((e) => e.id === 'window')?.weight, 0.5, 'edge window has weight');
  assert.deepEqual(starter.audit.modules.filter((m) => m.tags.includes('edge')).map((m) => m.id).every((id) => starter.audit.modules.find((m) => m.id === id).footprint.w * starter.audit.modules.find((m) => m.id === id).footprint.h <= 4), true, 'edge mounts have sane footprints');
  log('(a) 6×4 starter, 14×10 envelope, 79 explicit footprints, 6 frames with support');

  // ---- (b) edge placement rules and last-door guard ----
  const edges = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const D = window.__wanderhausDebug;
    const c = (x, y) => g.cellIndex(x, y);
    g.coins = 5000; for (const k of Object.keys(g.res)) g.res[k] = 500;
    const out = {};
    out.door0 = g.edgeLayer.find((e) => e.id === 'door');
    out.winInterior = g.placeEdge('window', c(2, 1), 'e'); out.winInteriorReason = g.lastPlaceError;
    out.wallHull = g.placeEdge('wall', c(2, 3), 's'); out.wallHullReason = g.lastPlaceError;
    out.doorInterior = g.placeEdge('door', c(2, 1), 'e'); out.doorInteriorReason = g.lastPlaceError;
    out.rmLast = g.removeEdge(out.door0.cell, out.door0.side); out.rmLastReason = g.lastPlaceError;
    out.comfortBeforeWindow = g.st.comfort;
    out.hullWindow = g.placeEdge('window', c(3, 0), 'n'); out.hullWindowReason = g.lastPlaceError;
    out.comfortAfterWindow = g.st.comfort;
    out.windowEdges = D.layoutProbe().windowEdges;
    out.secondDoor = g.placeEdge('door', c(0, 2), 'w'); out.secondReason = g.lastPlaceError;
    out.rmFirst = g.removeEdge(out.door0.cell, out.door0.side); out.rmFirstReason = g.lastPlaceError;
    out.afterSwap = g.edgeLayer.map((e) => [e.id, e.cell, e.side]);
    out.accessAfterSwap = D.layoutProbe().access;
    out.rmSecond = g.removeEdge(c(0, 2), 'w'); out.rmSecondReason = g.lastPlaceError;
    out.doors = D.layoutProbe().doors;
    out.windows = D.layoutProbe().windows;
    return out;
  })()`);
  log('edges: ' + JSON.stringify(edges));
  assert.equal(edges.winInterior, false, 'a window must sit on the hull, not an interior wall');
  assert.ok(String(edges.winInteriorReason).includes('hull'), 'window refusal names the hull');
  assert.equal(edges.wallHull, false, 'an interior wall cannot be fitted on the hull rim');
  assert.equal(edges.doorInterior, false, 'a door must sit on the hull, not an interior wall');
  assert.equal(edges.rmLast, false, 'the last door cannot be removed');
  assert.ok(String(edges.rmLastReason).includes('door'), 'last-door refusal names the door');
  assert.equal(edges.hullWindow, true, 'a window fits an empty hull rim');
  assert.equal(edges.comfortBeforeWindow, 3, 'starter comfort before the extra window');
  assert.equal(edges.comfortAfterWindow, 4, 'edge window contributes +1 comfort');
  assert.equal(edges.windowEdges.length, 2, 'two window edges after adding one');
  assert.equal(edges.secondDoor, true, 'a second hull door can be fitted');
  assert.equal(edges.rmFirst, true, 'with two doors, the first can be removed');
  assert.equal(edges.accessAfterSwap.ok, true, 'access survives moving the door to the west hull');
  assert.equal(edges.afterSwap.filter(([id]) => id === 'door').length, 1, 'one door edge remains');
  assert.equal(edges.rmSecond, false, 'the remaining door is guarded');
  assert.equal(edges.doors.length, 1, 'door probe still reports the door cell');
  assert.equal(edges.windows.length, 2, 'window probe reports both windows');
  log('(b) hull-edge doors/windows, +1 comfort, last-door guard');

  // ---- (c) alcove adds a rear-hull window (not a floor window) and remaps edges ----
  const alcove = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const D = window.__wanderhausDebug;
    g.coins = 1e15; for (const k of Object.keys(g.res)) g.res[k] = 1e15;
    const before = { w: g.gridW, h: g.gridH, edges: g.edgeLayer.map((e) => [e.id, e.cell, e.side]), comfort: g.st.comfort, gridHasWindow: g.grid.includes('window') };
    const ok = g.expandAlcove();
    const c = (x, y) => g.cellIndex(x, y);
    return {
      ok, before,
      w: g.gridW, h: g.gridH,
      edges: g.edgeLayer.map((e) => [e.id, e.cell, e.side]),
      comfort: g.st.comfort, gridHasWindow: g.grid.includes('window'),
      newAnchors: [g.grid[c(5, 0)], g.grid[c(1, 0)], g.grid[c(3, 0)], g.grid[c(6, 2)]],
      access: D.layoutProbe().access,
      door: g.edgeLayer.find((e) => e.id === 'door'),
    };
  })()`);
  log('alcove: ' + JSON.stringify(alcove));
  assert.equal(alcove.ok, true, 'alcove grows from the 6×4 starter');
  assert.equal(alcove.w, 7, 'alcove adds one rear column');
  assert.equal(alcove.h, 4, 'alcove keeps four rows');
  assert.equal(alcove.gridHasWindow, false, 'alcove adds no floor window');
  assert.equal(alcove.comfort, alcove.before.comfort + 1, 'alcove adds one rear-hull window comfort');
  assert.equal(alcove.edges.filter(([id]) => id === 'window').length, 3, 'alcove adds a second rear-hull window (plus the extra north one)');
  assert.ok(alcove.edges.some(([id, cell, side]) => id === 'window' && cell === 0 && side === 'w'), 'new window sits on the rear hull at x=0');
  assert.deepEqual(alcove.newAnchors, ['cockpit', 'bunk', 'crate', 'claw'], 'anchors shifted one column forward; claw stays on the front rail');
  assert.equal(alcove.door.side, 'w', 'the rear (west) door stays on the new rear hull');
  assert.equal(alcove.door.cell % 14, 0, 'the rear door is on x=0 after the rear column is added');
  assert.equal(alcove.access.ok, true, 'access survives the alcove');

  // ---- (d) reach the 14×10 envelope; hull edges stay valid; envelope refuses ----
  const env = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const D = window.__wanderhausDebug;
    g.coins = 1e15; for (const k of Object.keys(g.res)) g.res[k] = 1e15;
    const history = [];
    for (let guard = 0; guard < 40 && (g.gridW < 14 || g.gridH < 10); guard++) {
      if (g.gridW < 14) history.push(['w', g.expand('w')]);
      if (g.gridH < 10) history.push(['h', g.expand('h')]);
    }
    const maxW = D.contentAudit().grid.maxW, maxH = D.contentAudit().grid.maxH;
    const onHull = (e) => { const x = e.cell % maxW, y = Math.floor(e.cell / maxW); return (e.side === 'n' && y === 0) || (e.side === 's' && y === g.gridH - 1) || (e.side === 'w' && x === 0) || (e.side === 'e' && x === g.gridW - 1); };
    const probe = D.layoutProbe();
    return {
      history, w: g.gridW, h: g.gridH,
      atMax: g.expand('w'), atMaxH: g.expand('h'), maxReason: g.lastPlaceError,
      edges: g.edgeLayer.map((e) => ({ id: e.id, cell: e.cell, side: e.side, hull: onHull(e) })),
      probe,
      avCell: g.driverCell(),
      cockpitAt: g.grid.findIndex((id, i) => id === 'cockpit' && i % maxW < g.gridW && Math.floor(i / maxW) < g.gridH),
      cellsMax: [...g.st.cells.values()].length,
    };
  })()`);
  log('envelope: ' + JSON.stringify({ history: env.history, w: env.w, h: env.h, edges: env.edges, access: env.probe.access, driverCell: env.avCell }));
  assert.ok(env.history.every(([, ok]) => ok), 'every expansion step to the envelope succeeds');
  assert.equal(env.w, 14, 'reaches 14 wide');
  assert.equal(env.h, 10, 'reaches 10 tall');
  assert.equal(env.atMax, false, 'no width growth past 14');
  assert.equal(env.atMaxH, false, 'no height growth past 10');
  assert.ok(String(env.maxReason).includes('envelope'), 'envelope refusal names the envelope');
  assert.ok(env.edges.every((e) => e.hull), 'all doors/windows remain on the hull rim at 14×10');
  assert.equal(env.edges.filter((e) => e.id === 'door').length, 1, 'exactly one door edge after growing to 14×10');
  assert.ok(env.edges.filter((e) => e.id === 'window').length >= 2, 'windows survive growth');
  assert.ok(env.probe.access.ok, 'driver, helm and door remain connected at 14×10');
  assert.ok(env.probe.reach.length > 100, 'driver reach covers the large home');
  assert.equal(env.cockpitAt >= 0, true, 'the cockpit stayed inside the grown deck');
  assert.ok(env.cellsMax >= 4, 'parts remain counted after growth');

  // ---- (e) v14 save round-trip at 14×10 ----
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.v.x = g.homeX; g.v.y = g.homeY; g.v.angle = 0; g.v.speed = 0;
    globalThis.__wanderhausNoSave = false; g.save(); globalThis.__wanderhausNoSave = true;
  })()`);
  const raw = await page.evaluate('JSON.parse(localStorage.getItem("wanderhaus-save-v1"))');
  assert.equal(raw.v, 14, 'the run save is version 14');
  await page.reload();
  await page.waitFor('window.__APP_READY__ === true');
  await page.pause(500);
  const round = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    return {
      w: g.gridW, h: g.gridH, edges: g.edgeLayer.map((e) => [e.id, e.cell, e.side, e.from]),
      cockpit: g.grid.findIndex((id, i) => id === 'cockpit' && i % 14 < g.gridW && Math.floor(i / 14) < g.gridH),
      bunk: g.grid.findIndex((id, i) => id === 'bunk' && i % 14 < g.gridW && Math.floor(i / 14) < g.gridH),
      probe: window.__wanderhausDebug.layoutProbe(),
      comfort: g.st.comfort,
    };
  })()`);
  log('round: ' + JSON.stringify({ w: round.w, h: round.h, edges: round.edges, cockpit: round.cockpit, access: round.probe.access }));
  assert.equal(round.w, 14, 'v14 keeps the 14-wide deck');
  assert.equal(round.h, 10, 'v14 keeps the 10-tall deck');
  assert.ok(round.cockpit >= 0 && round.bunk >= 0, 'v14 keeps the shifted anchors');
  assert.ok(round.edges.filter(([id]) => id === 'door').length === 1, 'v14 keeps the door edge');
  assert.ok(round.edges.some(([id, , side]) => id === 'window' && side === 'w'), 'v14 keeps the rear-hull window');
  assert.ok(round.probe.access.ok, 'v14 reload keeps helm/door access');

  // ---- (f) fresh page: wicker frame support stops growth; timber takes over; door exit/enter ----
  await page.evaluate('localStorage.removeItem("wanderhaus-save-v1")');
  await fresh();
  const wicker = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.coins = 1e15; for (const k of Object.keys(g.res)) g.res[k] = 1e15;
    g.ownedFrames.push('f_wicker'); g.frame = 'f_wicker'; g.computeStats();
    const steps = [];
    for (let guard = 0; guard < 40; guard++) {
      const before = [g.gridW, g.gridH];
      const dir = g.gridW < 12 ? 'w' : g.gridH < 8 ? 'h' : 'w';
      const ok = g.expand(dir);
      steps.push([dir, before, [g.gridW, g.gridH], ok, ok ? null : g.lastPlaceError]);
      if (!ok) break;
    }
    const areaAtStop = g.gridW * g.gridH;
    const stopReason = g.lastPlaceError;
    const wStop = g.expand('w'), hStop = g.expand('h');
    g.ownedFrames.push('f_timber');
    const timber = g.buildFrame('f_timber');
    const timberW = g.expand('w');
    return { areaAtStop, steps, stopReason, wStop, hStop, timber, frame: g.frame, timberW, w: g.gridW, h: g.gridH };
  })()`);
  log('wicker: ' + JSON.stringify({ area: wicker.areaAtStop, stop: wicker.stopReason, timber: wicker.timber, frame: wicker.frame, w: wicker.w, h: wicker.h }));
  assert.equal(wicker.areaAtStop, 96, 'wicker support stops growth at its 96-tile limit');
  assert.ok(String(wicker.stopReason).includes('Wicker') && String(wicker.stopReason).includes('96'), 'support refusal names the frame and its limit');
  assert.equal(wicker.wStop || wicker.hStop, false, 'no growth over wicker support');
  assert.equal(wicker.timber, true, 'switching to the owned timber frame succeeds');
  assert.equal(wicker.frame, 'f_timber', 'timber frame is active');
  assert.equal(wicker.timberW, true, 'timber frame allows growth again');
  assert.equal(wicker.w, 13, 'timber grows past the wicker limit');

  const door = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.parked = true; g.parkUntil = g.time + 1e9; g.legacyOn = false;
    const out = {};
    g.exitVehicle();
    for (let i = 0; i < 500 && g.av.inside; i++) g.update(0.05);
    out.outside = !g.av.inside;
    g.enterVehicle();
    for (let i = 0; i < 500 && !g.av.inside; i++) g.update(0.05);
    out.inside = g.av.inside;
    out.cell = g.driverCell();
    return out;
  })()`);
  log('door: ' + JSON.stringify(door));
  assert.equal(door.outside, true, 'driver steps outside through a hull door on the grown home');
  assert.equal(door.inside, true, 'driver re-enters through the hull door');
  await page.evaluate(`(() => { const g = window.__wanderhaus; g.v.x = g.homeX; g.v.y = g.homeY; g.v.angle = 0; g.cam.zoom = 2.4; g.roofMode = 'cutaway'; g.time = 170; })()`);
  await page.pause(500);
  await screenshot('m0-grid-home.png');

  log('m0-grid scenarios complete');
}
