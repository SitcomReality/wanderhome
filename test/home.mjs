// Workstream 2 part A: a home you can picture — site kinds, the furnished starter,
// and the rear alcove.
//
// Covers:
//   (a) new-game starter: cockpit, claw, bunk, door, window, exactly one clear floor cell;
//       every starter part gridFrom 'crafted'; door/window/bunk known without a shop
//   (b) cargo: starting hold fits (cargoUsed <= cargoCap) with room left to gather
//   (c) site rules: exterior parts need a hull edge in a larger grid; floor/domestic fit any
//       active cell; moveModule rejects swaps that strand an exterior part indoors
//   (d) rear alcove: cost tuned to {coins 30, wood 20, stone 20} at 3×2 and affordable around
//       a first town visit; expandAlcove shifts the house rearward, preserves provenance,
//       lights a second window at (0,0), leaves one new bay free, and clears both plans
//   (e) generic expansion still works and cross-clears the alcove plan (and vice versa)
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
  const idx = (x, y) => y * 7 + x; // GRID_MAX_W = 7

  // ---- (a) the furnished starter ----
  const starter = await sim(`(() => {
    const g = window.__wanderhaus;
    const active = [];
    for (let y = 0; y < g.gridH; y++) for (let x = 0; x < g.gridW; x++) if (g.grid[y * 7 + x] !== null) active.push(g.grid[y * 7 + x]);
    const empties = [];
    for (let y = 0; y < g.gridH; y++) for (let x = 0; x < g.gridW; x++) if (g.grid[y * 7 + x] === null) empties.push([x, y]);
    return {
      gridW: g.gridW, gridH: g.gridH,
      cockpit: g.grid[${idx(2, 0)}], claw: g.grid[${idx(2, 1)}], bunk: g.grid[${idx(0, 0)}],
      door: g.grid[${idx(0, 1)}], window: g.grid[${idx(1, 0)}],
      empty11: g.grid[${idx(1, 1)}],
      filledCount: active.length, empties,
      froms: [${idx(2, 0)}, ${idx(2, 1)}, ${idx(0, 0)}, ${idx(0, 1)}, ${idx(1, 0)}].map((i) => g.gridFrom[i]),
      knowsDoor: g.known.includes('door'), knowsWindow: g.known.includes('window'), knowsBunk: g.known.includes('bunk'),
    };
  })()`);
  assert.equal(starter.gridW, 3, 'starter grid is 3 wide');
  assert.equal(starter.gridH, 2, 'starter grid is 2 tall');
  assert.equal(starter.cockpit, 'cockpit', 'cockpit at (2,0)');
  assert.equal(starter.claw, 'claw', 'claw at (2,1)');
  assert.equal(starter.bunk, 'bunk', 'bunk at (0,0)');
  assert.equal(starter.door, 'door', 'door at (0,1)');
  assert.equal(starter.window, 'window', 'window at (1,0)');
  assert.equal(starter.empty11, null, '(1,1) is the clear floor cell');
  assert.equal(starter.filledCount, 5, 'five parts fill the furnished starter');
  assert.deepEqual(starter.empties, [[1, 1]], 'exactly one empty cell: (1,1)');
  assert.deepEqual(starter.froms, ['crafted', 'crafted', 'crafted', 'crafted', 'crafted'], 'every starter part is gridFrom crafted');
  assert.ok(starter.knowsDoor && starter.knowsWindow && starter.knowsBunk, 'door, window and bunk are starter-known blueprints');
  log('(a) furnished starter: cockpit/claw/bunk/door/window + one clear floor cell, all crafted');

  // ---- (b) the starting hold fits, with room to gather ----
  const cargo = await sim('(() => { const g = window.__wanderhaus; return { used: g.cargoUsed(), cap: g.cargoCap, free: g.cargoFree() }; })()');
  assert.ok(cargo.used <= cargo.cap, `cargoUsed (${cargo.used}) <= cargoCap (${cargo.cap})`);
  assert.ok(cargo.free > 0, 'a fresh game has cargo room left so the autopilot can gather');
  log(`(b) cargo ${cargo.used}/${cargo.cap}, free ${cargo.free}`);

  // ---- (d, first half) alcove cost + plan on the pristine 3×2 ----
  const cost = await sim(`(() => {
    const g = window.__wanderhaus;
    return { planned: g.planGoal('alcove', 'alcove'), goal: g.goal, label: g.goalLabel(), goalCost: g.goalCost() };
  })()`);
  assert.equal(cost.planned, true, 'an alcove plan can be set');
  assert.equal(cost.goal && cost.goal.kind, 'alcove', 'goal kind is alcove');
  assert.equal(cost.label, 'Build a rear alcove', 'the plan is labelled Build a rear alcove');
  assert.deepEqual(cost.goalCost, { coins: 30, wood: 20, stone: 20 }, 'first alcove costs {coins 30, wood 20, stone 20} at 3×2');

  const afford = await sim(`(() => {
    const g = window.__wanderhaus;
    // Fresh-game starting state: 150 coins, wood 15, stone 20, fiber 10, scrap 15.
    g.coins = 150; g.res.wood = 15; g.res.stone = 20;
    const before = g.canAfford(g.goalCost());
    g.res.wood += 5; // one short node of wood
    return { before, after: g.canAfford(g.goalCost()) };
  })()`);
  assert.equal(afford.before, false, 'a fresh game is a few wood short — reachable on a first outing');
  assert.equal(afford.after, true, 'topping up a handful of wood makes the first alcove affordable');
  log('(d) alcove plan + first-visit affordability tuned at {coins 30, wood 20, stone 20}');

  // ---- (d, second half) build it ----
  const built = await sim(`(() => {
    const g = window.__wanderhaus;
    g.gridFrom[${idx(2, 1)}] = 'bought'; // mark the claw so we can watch provenance shift
    return { ok: g.expandAlcove(), gridW: g.gridW, gridH: g.gridH };
  })()`);
  assert.equal(built.ok, true, 'expandAlcove succeeds when affordable');
  assert.equal(built.gridW, 4, 'the alcove adds one column: 4 wide');
  assert.equal(built.gridH, 2, 'and 2 tall');

  const after = await sim(`(() => {
    const g = window.__wanderhaus;
    return {
      cockpit: g.grid[${idx(3, 0)}], claw: g.grid[${idx(3, 1)}], bunk: g.grid[${idx(1, 0)}],
      door: g.grid[${idx(1, 1)}], window: g.grid[${idx(2, 0)}],
      newWindow: g.grid[${idx(0, 0)}], newWindowFrom: g.gridFrom[${idx(0, 0)}],
      freeBay: g.grid[${idx(0, 1)}], freeBaySite: g.validSite(${idx(0, 1)}),
      clawFrom: g.gridFrom[${idx(3, 1)}],
      goal: g.goal,
      rearLog: g.log.some((m) => m.msg.includes('rear wall') && m.msg.includes('window')),
    };
  })()`);
  assert.equal(after.cockpit, 'cockpit', 'cockpit shifted to (3,0)');
  assert.equal(after.claw, 'claw', 'claw shifted to (3,1)');
  assert.equal(after.bunk, 'bunk', 'bunk shifted to (1,0)');
  assert.equal(after.door, 'door', 'door shifted to (1,1)');
  assert.equal(after.window, 'window', 'window shifted to (2,0)');
  assert.equal(after.newWindow, 'window', 'a second window lights the road at (0,0)');
  assert.equal(after.newWindowFrom, 'crafted', 'the alcove window is gridFrom crafted');
  assert.equal(after.freeBay, null, 'the other new rear bay stays free');
  assert.equal(after.freeBaySite, true, 'the free rear bay is an active fitting site');
  assert.equal(after.clawFrom, 'bought', 'shifted parts keep their provenance');
  assert.equal(after.goal, null, 'building the alcove clears the alcove plan');
  assert.ok(after.rearLog, 'the log tells the player the rear wall moved back and a window lit up');
  log('(d) expandAlcove: 3×2 → 4×2, shifted parts + provenance, window at (0,0), plan cleared');
  await screenshot('home-alcove.png');

  // ---- (e) generic expansion still works, and cross-clears ----
  await sim(`(() => {
    const g = window.__wanderhaus;
    g.coins = 20000;
    for (const r of Object.keys(g.res)) g.res[r] = 500;
  })()`);
  const gen1 = await sim(`(() => {
    const g = window.__wanderhaus;
    const planned = g.planGoal('expand', 'next');
    return { planned, kind: g.goal?.kind, label: g.goalLabel(), ok: g.expandAlcove(), gridW: g.gridW, goalAfter: g.goal };
  })()`);
  assert.equal(gen1.planned, true, 'a generic chassis plan can still be set');
  assert.ok(String(gen1.label).includes('Chassis expansion'), 'the generic plan keeps its HUD label');
  assert.equal(gen1.ok, true, 'completing an alcove while an expansion is planned still builds');
  assert.equal(gen1.gridW, 5, 'second alcove: 5 wide');
  assert.equal(gen1.goalAfter, null, 'building the alcove also clears the generic expansion plan');

  const gen2 = await sim(`(() => {
    const g = window.__wanderhaus;
    const planned = g.planGoal('alcove', 'alcove');
    const widened = g.expand('w');
    return { planned, widened, gridW: g.gridW, goalAfter: g.goal };
  })()`);
  assert.equal(gen2.planned, true, 'an alcove plan can be set again');
  assert.equal(gen2.widened, true, 'a generic width expansion still works');
  assert.equal(gen2.gridW, 6, 'generic widen: 6 wide');
  assert.equal(gen2.goalAfter, null, 'building a width expansion clears an alcove plan');

  const gen3 = await sim(`(() => {
    const g = window.__wanderhaus;
    const tall = g.expand('h');
    const wide = g.expand('w');
    const alcoveAtMax = g.expandAlcove();
    const planAtMax = g.planGoal('alcove', 'alcove');
    return { tall, wide, gridW: g.gridW, gridH: g.gridH, alcoveAtMax, planAtMax, goal: g.goal };
  })()`);
  assert.equal(gen3.tall, true, 'a generic height expansion still works');
  assert.equal(gen3.wide, true, 'a second generic width expansion works');
  assert.equal(gen3.gridW, 7, 'the chassis reaches its 7-wide max');
  assert.equal(gen3.alcoveAtMax, false, 'no alcove at max width');
  assert.equal(gen3.planAtMax, false, 'no alcove plan at max width');
  assert.equal(gen3.goal, null, 'no plan stuck at max width');
  log('(e) generic expand works; alcove and expand plans cross-clear; maxed width refuses');

  // ---- (c) site rules on a larger grid (now 7×3, so interior cells exist) ----
  const rules = await sim(`(() => {
    const g = window.__wanderhaus;
    const inside = ${idx(2, 1)};  // (2,1): not on any edge of the 7×3 grid
    const inside2 = ${idx(3, 1)};
    const edgeCell = ${idx(0, 1)}; // rear rail
    g.coins = 500;
    g.res.wood = 200; g.res.stone = 200; g.res.fiber = 200;
    const clawInside = g.placeModule(inside, 'claw');
    const doorInside = g.placeModule(inside, 'door');
    const plantInside = g.placeModule(inside, 'plant');
    const windowInside = g.placeModule(inside2, 'window');
    const doorEdge = g.placeModule(edgeCell, 'door');
    return {
      inside, inside2, edgeCell,
      clawInside, doorInside, plantInside, windowInside, doorEdge,
      clawFitsInside: g.siteFits(inside, 'claw'),
      clawFitsEdge: g.siteFits(edgeCell, 'claw'),
      windowFitsInside: g.siteFits(inside, 'window'),
      plantAt: g.grid[inside], windowAt: g.grid[inside2], doorAt: g.grid[edgeCell],
      woodAfter: g.res.wood,
    };
  })()`);
  assert.equal(rules.clawInside, false, 'an exterior claw is refused in an interior cell');
  assert.equal(rules.doorInside, false, 'an exterior door is refused in an interior cell');
  assert.equal(rules.plantInside, true, 'a domestic plant fits an interior cell');
  assert.equal(rules.windowInside, true, 'a domestic window fits an interior cell');
  assert.equal(rules.doorEdge, true, 'an exterior door fits an edge cell');
  assert.equal(rules.clawFitsInside, false, 'siteFits says the claw needs an edge');
  assert.equal(rules.clawFitsEdge, true, 'siteFits allows the claw on the edge');
  assert.equal(rules.windowFitsInside, true, 'siteFits allows a window anywhere active');
  assert.equal(rules.plantAt, 'plant', 'the plant is where it was placed');
  assert.ok(rules.woodAfter < 200, 'successful placements were paid for');

  const moves = await sim(`(() => {
    const g = window.__wanderhaus;
    // After several rearward shifts the claw hangs on the front rail; swapping it into the
    // plant's interior cell must be refused, and a domestic↔domestic swap allowed.
    const clawCell = g.grid.findIndex((id, i) => id === 'claw' && i % 7 < g.gridW && Math.floor(i / 7) < g.gridH);
    const plantCell = ${idx(2, 1)};
    const windowCell = ${idx(3, 1)};
    const clawCellBefore = g.grid[clawCell], plantBefore = g.grid[plantCell];
    const badSwap = g.moveModule(clawCell, plantCell);
    const unchanged = [g.grid[clawCell], g.grid[plantCell]];
    const goodSwap = g.moveModule(plantCell, windowCell);
    const swapped = [g.grid[plantCell], g.grid[windowCell]];
    const selfMove = g.moveModule(plantCell, plantCell);
    const emptyMove = g.moveModule(${idx(0, 2)}, ${idx(2, 2)});
    return { clawCell, badSwap, unchanged, goodSwap, swapped, selfMove, emptyMove, clawCellBefore, plantBefore };
  })()`);
  assert.ok(moves.clawCell >= 0, 'found the claw on the grid');
  assert.equal(moves.badSwap, false, 'moveModule refuses a swap that strands the claw indoors');
  assert.deepEqual(moves.unchanged, [moves.clawCellBefore, moves.plantBefore], 'a refused swap changes nothing');
  assert.equal(moves.goodSwap, true, 'moveModule allows a domestic↔domestic swap');
  assert.deepEqual(moves.swapped, ['window', 'plant'], 'the allowed swap exchanged the two parts');
  assert.equal(moves.selfMove, false, 'moving a cell onto itself does nothing');
  assert.equal(moves.emptyMove, false, 'swapping two empty cells does nothing');
  log('(c) site rules: exterior on the hull edge only; floor/domestic anywhere active; swaps respect it');
  await screenshot('home-sites.png');

  log('home scenarios complete');
}
