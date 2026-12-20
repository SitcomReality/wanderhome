// M0 home scenario: the 6×4 furnished starter, site rules, the rear alcove and growth.
// Covers:
//   (a) new-game starter: 2×2 cockpit at (4,0), 1×2 bunk at (0,0), crate at (2,0), claw at
//       (5,2); door/window are hull-edge items with no floor tile; 16 free floor tiles
//   (b) cargo fits the starting hold, with room left to gather
//   (c) site rules: exterior fittings need a hull edge; floor/domestic fit any active cell;
//       domestic↔floor swaps work and remove nothing
//   (d) rear alcove: cost {coins 30, wood 20, stone 20} at 6×4, shifts anchors one column,
//       adds a rear-hull window edge (no floor window), keeps the door on the hull, clears plans
//   (e) generic expansion cross-clears the alcove plan; envelope/support are checked in m0-grid
export default async function ({ page, assert, screenshot, log }) {
  await page.waitFor("!!document.querySelector('h1')");
  await page.evaluate('globalThis.__wanderhausNoSave = true');
  await page.evaluate('localStorage.removeItem("wanderhaus-save-v1");');
  const href = await page.evaluate('location.href');
  await page.goto(href.split('?')[0] + '?debug=1');
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Begin'))?.click()");
  await page.pause(400);

  const sim = (fn) => page.evaluate(fn);

  // ---- (a) the furnished 6×4 starter ----
  const starter = await sim(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => g.cellIndex(x, y);
    const active = [];
    for (let y = 0; y < g.gridH; y++) for (let x = 0; x < g.gridW; x++) if (g.grid[c(x, y)] !== null) active.push([x, y, g.grid[c(x, y)]]);
    const empties = [];
    for (let y = 0; y < g.gridH; y++) for (let x = 0; x < g.gridW; x++) if (g.layout.isFree(c(x, y))) empties.push([x, y]);
    return {
      gridW: g.gridW, gridH: g.gridH,
      cockpit: g.grid[c(4, 0)], cockpitCells: g.st.cells.get(c(4, 0))?.cells.length,
      bunk: g.grid[c(0, 0)], bunkCells: g.st.cells.get(c(0, 0))?.cells.length,
      crate: g.grid[c(2, 0)], claw: g.grid[c(5, 2)],
      edges: g.edgeLayer.map((e) => [e.id, e.cell, e.side]),
      active, empties,
      froms: [c(4, 0), c(0, 0), c(2, 0), c(5, 2)].map((i) => g.gridFrom[i]),
      knowsBunk: g.known.includes('bunk'), knowsClaw: g.known.includes('claw'), knowsPlant: g.known.includes('plant'),
      knowsDoor: g.known.includes('door'), knowsWindow: g.known.includes('window'),
      gridHasDoorWindow: g.grid.includes('door') || g.grid.includes('window'),
      comfort: g.st.comfort, weight: g.st.weight,
      probe: window.__wanderhausDebug.layoutProbe(),
    };
  })()`);
  log('(a) starter: ' + JSON.stringify({ w: starter.gridW, h: starter.gridH, active: starter.active, edges: starter.edges, free: starter.empties.length }));
  assert.equal(starter.gridW, 6, 'starter grid is 6 wide');
  assert.equal(starter.gridH, 4, 'starter grid is 4 tall');
  assert.equal(starter.cockpit, 'cockpit', '2×2 cockpit anchored at (4,0)');
  assert.equal(starter.cockpitCells, 4, 'cockpit covers four floor tiles');
  assert.equal(starter.bunk, 'bunk', '1×2 bunk anchored at (0,0)');
  assert.equal(starter.bunkCells, 2, 'bunk covers two floor tiles');
  assert.equal(starter.crate, 'crate', 'crate at (2,0)');
  assert.equal(starter.claw, 'claw', 'claw at (5,2) on the front rail');
  assert.equal(starter.active.length, 4, 'four floor anchors furnish the starter');
  assert.equal(starter.empties.length, 16, 'the 6×4 starter leaves 16 free floor tiles');
  assert.deepEqual(starter.edges, [['door', 44, 's'], ['window', 2, 'n']], 'door and window are hull-edge items, no floor tile');
  assert.equal(starter.gridHasDoorWindow, false, 'door/window are not floor modules');
  assert.deepEqual(starter.froms, ['crafted', 'crafted', 'crafted', 'crafted'], 'every starter anchor is gridFrom crafted');
  assert.ok(starter.knowsBunk && starter.knowsClaw && starter.knowsPlant, 'bunk, claw and plant are starter-known blueprints');
  assert.equal(starter.knowsDoor || starter.knowsWindow, false, 'door/window are edge fittings, not floor blueprints');
  assert.equal(starter.comfort, 3, 'starter comfort: bunk +2, edge window +1');
  assert.equal(Math.round(starter.weight * 10) / 10, 13.9, 'starter weight: frame, loco, parts and edge door/window');
  assert.ok(starter.probe.access.ok, 'starter driver reaches helm and door');
  log('(a) 6×4 starter: cockpit 2×2 + bunk 1×2 + crate + claw; edge door/window; 16 free tiles');

  // ---- (b) cargo fits ----
  const cargo = await sim('(() => { const g = window.__wanderhaus; return { used: g.cargoUsed(), cap: g.cargoCap, free: g.cargoFree() }; })()');
  assert.ok(cargo.used <= cargo.cap, `cargoUsed (${cargo.used}) <= cargoCap (${cargo.cap})`);
  assert.ok(cargo.free > 0, 'a fresh game has cargo room left so the autopilot can gather');
  log(`(b) cargo ${cargo.used}/${cargo.cap}, free ${cargo.free}`);

  // ---- (c) site rules ----
  const rules = await sim(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => g.cellIndex(x, y);
    g.coins = 5000; for (const k of Object.keys(g.res)) g.res[k] = 500;
    for (const id of ['plant', 'crate', 'hearth', 'hold']) if (!g.known.includes(id)) g.known.push(id);
    const interior = c(1, 2), edge = c(0, 2), interior2 = c(4, 2);
    const out = {
      clawInterior: g.siteFits(interior, 'claw'), clawEdge: g.siteFits(edge, 'claw'),
      plantInterior: g.siteFits(interior, 'plant'), plantEdge: g.siteFits(edge, 'plant'),
      holdInterior: g.validSiteFor(interior, 'hold'), holdEdge: g.validSiteFor(edge, 'hold'),
      placeClawInterior: g.placeModule(interior, 'claw'), placeClawInteriorReason: g.lastPlaceError,
      placePlant: g.placeModule(interior, 'plant'),
      placeClawEdge: g.placeModule(edge, 'claw'),
    };
    // domestic ↔ floor swap: plant at (1,2), crate at (2,0); both fit anywhere active.
    out.swap = g.moveModule(interior, c(2, 0));
    out.swapped = [g.grid[interior], g.grid[c(2, 0)]];
    out.swapBack = g.moveModule(interior, c(2, 0));
    out.restored = [g.grid[interior], g.grid[c(2, 0)]];
    // Clean up the temporary fittings so the alcove starts from the furnished starter.
    if (g.grid[interior] === 'plant') g.unfitModule(interior);
    if (g.grid[edge] === 'claw') g.unfitModule(edge);
    out.cleaned = [g.grid[interior], g.grid[edge]];
    out.access = window.__wanderhausDebug.layoutProbe().access;
    return out;
  })()`);
  log('(c) site rules: ' + JSON.stringify({ clawInterior: rules.clawInterior, clawEdge: rules.clawEdge, swap: rules.swap, swapped: rules.swapped, cleaned: rules.cleaned }));
  assert.equal(rules.clawInterior, false, 'an exterior claw is refused in an interior cell');
  assert.equal(rules.clawEdge, true, 'an exterior claw fits a hull-edge cell');
  assert.equal(rules.plantInterior, true, 'a domestic plant fits an interior cell');
  assert.equal(rules.clawEdge && rules.plantEdge, true, 'domestic/floor parts also fit hull cells');
  assert.equal(rules.placeClawInterior, false, 'placing an exterior fitting indoors is refused');
  assert.ok(String(rules.placeClawInteriorReason).length > 0, 'interior-claw refusal has a reason');
  assert.equal(rules.placePlant, true, 'the plant is placed inside');
  assert.equal(rules.placeClawEdge, true, 'the claw is placed on the hull edge');
  assert.equal(rules.swap, true, 'a domestic part can swap with a floor part');
  assert.deepEqual(rules.swapped, ['crate', 'plant'], 'the swap exchanged the two parts');
  assert.equal(rules.swapBack, true, 'the swap can be reversed');
  assert.deepEqual(rules.restored, ['plant', 'crate'], 'the original placement is restored');
  assert.deepEqual(rules.cleaned, [null, null], 'temporary fittings were removed before the alcove test');
  assert.equal(rules.access.ok, true, 'access survives the site-rule edits');
  await screenshot('home-sites.png');

  // ---- (d) the rear alcove at 6×4 ----
  const cost = await sim(`(() => {
    const g = window.__wanderhaus;
    return { planned: g.planGoal('alcove', 'alcove'), goal: g.goal, label: g.goalLabel(), goalCost: g.goalCost() };
  })()`);
  assert.equal(cost.planned, true, 'an alcove plan can be set');
  assert.equal(cost.goal && cost.goal.kind, 'alcove', 'goal kind is alcove');
  assert.equal(cost.label, 'Build a rear alcove', 'the plan is labelled Build a rear alcove');
  assert.deepEqual(cost.goalCost, { coins: 30, wood: 20, stone: 20 }, 'first alcove from the 6×4 starter costs {coins 30, wood 20, stone 20}');

  const built = await sim(`(() => {
    const g = window.__wanderhaus;
    g.coins = 5000; for (const k of Object.keys(g.res)) g.res[k] = 500;
    g.gridFrom[g.cellIndex(5, 2)] = 'bought'; // watch provenance shift on the claw
    return { ok: g.expandAlcove(), gridW: g.gridW, gridH: g.gridH };
  })()`);
  assert.equal(built.ok, true, 'expandAlcove succeeds when affordable');
  assert.equal(built.gridW, 7, 'the alcove adds one rear column: 7 wide');
  assert.equal(built.gridH, 4, 'and stays 4 tall');

  const after = await sim(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => g.cellIndex(x, y);
    const doors = g.edgeLayer.filter((e) => e.id === 'door');
    const windows = g.edgeLayer.filter((e) => e.id === 'window');
    return {
      cockpit: g.grid[c(5, 0)], bunk: g.grid[c(1, 0)], crate: g.grid[c(3, 0)], claw: g.grid[c(6, 2)],
      clawFrom: g.gridFrom[c(6, 2)],
      edges: g.edgeLayer.map((e) => [e.id, e.cell, e.side]),
      door: doors[0], windows,
      newRearWindow: windows.find((e) => e.side === 'w' && e.cell % 14 === 0),
      gridHasWindow: g.grid.includes('window'), gridHasDoor: g.grid.includes('door'),
      freeBay: g.grid[c(0, 1)], rearWindowCells: windows.map((e) => [e.cell % 14, Math.floor(e.cell / 14), e.side]),
      goal: g.goal,
      comfort: g.st.comfort,
      rearLog: g.log.some((m) => m.msg.includes('rear wall') && m.msg.includes('window')),
      access: window.__wanderhausDebug.layoutProbe().access,
    };
  })()`);
  log('(d) alcove: ' + JSON.stringify({ w: built.gridW, anchors: [after.cockpit, after.bunk, after.crate, after.claw], edges: after.edges, comfort: after.comfort, access: after.access.ok }));
  assert.equal(after.cockpit, 'cockpit', 'cockpit shifted to (5,0)');
  assert.equal(after.bunk, 'bunk', 'bunk shifted to (1,0)');
  assert.equal(after.crate, 'crate', 'crate shifted to (3,0)');
  assert.equal(after.claw, 'claw', 'claw shifted to (6,2), still on the front rail');
  assert.equal(after.clawFrom, 'bought', 'shifted parts keep their provenance');
  assert.equal(after.door.side, 's', 'the door stays on the south hull');
  assert.equal(after.door.cell % 14, 3, 'the door cell shifted one column with its row');
  assert.ok(after.newRearWindow, 'a second window edge sits on the new rear hull at x=0');
  assert.equal(after.gridHasWindow, false, 'the alcove adds no floor window');
  assert.equal(after.gridHasDoor, false, 'no floor door appears');
  assert.equal(after.freeBay, null, 'the other new rear bay stays free floor');
  assert.equal(after.goal, null, 'building the alcove clears the plan');
  assert.ok(after.comfort > 3, 'the rear-hull window adds comfort');
  assert.ok(after.rearLog, 'the log tells the player the rear wall moved and a window lit');
  assert.ok(after.access.ok, 'access survives the alcove');
  await screenshot('home-alcove.png');
  log('(d) expandAlcove: 6×4 → 7×4; anchors shift; rear-hull window; door stays on hull; plan clears');

  // ---- (e) generic expansion cross-clears the alcove plan ----
  await sim(`(() => {
    const g = window.__wanderhaus;
    g.coins = 1e9; for (const k of Object.keys(g.res)) g.res[k] = 1e9;
  })()`);
  const gen1 = await sim(`(() => {
    const g = window.__wanderhaus;
    const planned = g.planGoal('expand', 'next');
    return { planned, kind: g.goal?.kind, label: g.goalLabel(), ok: g.expandAlcove(), gridW: g.gridW, goalAfter: g.goal };
  })()`);
  assert.equal(gen1.planned, true, 'a generic chassis plan can still be set');
  assert.ok(String(gen1.label).includes('Chassis expansion'), 'the generic plan keeps its HUD label');
  assert.equal(gen1.ok, true, 'completing an alcove while an expansion is planned still builds');
  assert.equal(gen1.gridW, 8, 'second alcove: 8 wide');
  assert.equal(gen1.goalAfter, null, 'building the alcove also clears the generic expansion plan');

  const gen2 = await sim(`(() => {
    const g = window.__wanderhaus;
    const planned = g.planGoal('alcove', 'alcove');
    const widened = g.expand('w');
    return { planned, widened, gridW: g.gridW, goalAfter: g.goal };
  })()`);
  assert.equal(gen2.planned, true, 'an alcove plan can be set again');
  assert.equal(gen2.widened, true, 'a generic width expansion still works');
  assert.equal(gen2.gridW, 9, 'generic widen: 9 wide');
  assert.equal(gen2.goalAfter, null, 'building a width expansion clears an alcove plan');

  const gen3 = await sim(`(() => {
    const g = window.__wanderhaus;
    const tall = g.expand('h');
    const h = g.gridH;
    return { tall, h };
  })()`);
  assert.equal(gen3.tall, true, 'a generic height expansion still works');
  assert.equal(gen3.h, 5, 'height grows to 5');
  log('(e) generic expand works; alcove and expand plans cross-clear; max envelope/support covered by m0-grid');

  log('home scenarios complete');
}
