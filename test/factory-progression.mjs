// Fabrication/dressing acceptance: fabrication, expansion as a project, the dressing layer and save v16.
// (Home Rework M0 revision: stride 14 grids, 6×4 starter growing through explicit footprints, growth
// costs rebased to the 24-tile starter, hull-edge doors/windows; Home Rework M2: free tile-local
// dressing positions.)
// Covers crafting from recipes/fallbacks without learning the blueprint, refined-material
// growth costs and staging, the stat-free free-position dressing layer, a Workshop UI check,
// a dressed-caravan capture, and a v16 save round-trip that repairs invalid dressing data.
export default async function ({ page, assert, screenshot, log }) {
  await page.waitFor("!!document.querySelector('h1')");
  await page.evaluate('globalThis.__wanderhausNoSave = true');
  await page.evaluate('localStorage.removeItem("wanderhaus-save-v1");');
  const href = await page.evaluate('location.href');
  await page.goto(href.split('?')[0] + '?debug=1');
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Begin'))?.click()");
  await page.pause(400);
  // Synthetic stat/resource setup: keep milestones/visitors from changing numbers mid-assertion.
  await page.evaluate('window.__wanderhaus.legacyOn = false');

  // ---------------------------------------------------------------- (a) fabrication
  const craft = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.coins = 5000;
    for (const r of Object.keys(g.res)) g.res[r] = 500;
    g.known = g.known.filter((id) => id !== 'smelter');
    const costFallback = g.craftCost('smelter');
    const fallback = g.craftPart('smelter');
    const afterFallback = {
      coins: g.coins, stone: g.res.stone, wood: g.res.wood, locker: g.locker.smelter ?? 0,
      from: g.lockerFrom.smelter, known: g.known.includes('smelter'), gridSmelter: g.grid.includes('smelter'),
    };
    g.known.push('smelter');
    const costRecipe = g.craftCost('smelter');
    g.res.stone = 500; g.res.metal = 500; g.res.gears = 500;
    const beforeRecipe = { stone: g.res.stone, metal: g.res.metal, gears: g.res.gears, locker: g.locker.smelter ?? 0 };
    const recipe = g.craftPart('smelter');
    const afterRecipe = { stone: g.res.stone, metal: g.res.metal, gears: g.res.gears, locker: g.locker.smelter ?? 0 };
    // Every critical progression machine has an improvised fallback when its blueprint is missing.
    const critical = ['smelter', 'kiln', 'distill', 'tinker', 'combust'];
    const criticalFallback = {};
    for (const id of critical) {
      const had = g.known.includes(id);
      g.known = g.known.filter((x) => x !== id);
      const cc = g.craftCost(id);
      criticalFallback[id] = { hadBlueprint: had, hasCost: !!cc, improvised: !!(cc && cc.improvised) };
      if (had) g.known.push(id);
    }
    // A rare blueprint with no fallback still needs its blueprint.
    g.known = g.known.filter((id) => id !== 'rocket');
    const rocketCost = g.craftCost('rocket');
    const beforeRocket = g.locker.rocket ?? 0;
    const rocket = g.craftPart('rocket');
    const rocketReason = g.lastPlaceError;
    const afterRocket = g.locker.rocket ?? 0;
    // Core parts are not craftable; basic starter parts use their normal cost.
    const cockpit = g.craftPart('cockpit');
    const cockpitCost = g.craftCost('cockpit');
    const crateCost = g.craftCost('crate');
    const beforeCrate = g.locker.crate ?? 0;
    const crateCraft = g.craftPart('crate');
    const afterCrate = g.locker.crate ?? 0;
    // Reading a cost never spends anything.
    const beforeCall = { coins: g.coins, stone: g.res.stone, metal: g.res.metal };
    g.craftCost('steam');
    const afterCall = { coins: g.coins, stone: g.res.stone, metal: g.res.metal };
    return {
      costFallback, fallback, afterFallback, costRecipe, beforeRecipe, recipe, afterRecipe,
      criticalFallback, rocketCost, rocket, rocketReason, beforeRocket, afterRocket,
      cockpit, cockpitCost, crateCost, beforeCrate, crateCraft, afterCrate,
      beforeCall, afterCall, gridHasSmelter: g.grid.includes('smelter'),
    };
  })()`);
  log('craft: ' + JSON.stringify(craft));
  assert.ok(craft.costFallback && craft.costFallback.improvised === true, 'an unknown critical part reports an improvised fallback recipe');
  assert.deepEqual(craft.costFallback.cost, { coins: 90, stone: 60, wood: 30 }, 'the smelter fallback recipe is the tuned raw-resource recipe');
  assert.equal(craft.fallback, true, 'the smelter can be improvised into the locker without its blueprint');
  assert.equal(craft.afterFallback.locker, 1, 'the fallback craft lands one part in the locker');
  assert.equal(craft.afterFallback.from, 'crafted', 'a crafted part records its crafted provenance');
  assert.equal(craft.afterFallback.known, false, 'an improvised craft does not teach the blueprint');
  assert.equal(craft.afterFallback.coins, 4910, 'the fallback recipe spends its coins');
  assert.equal(craft.afterFallback.stone, 440, 'the fallback recipe spends its stone');
  assert.equal(craft.afterFallback.wood, 470, 'the fallback recipe spends its wood');
  assert.equal(craft.afterFallback.gridSmelter, false, 'crafting never auto-fits a part');
  assert.ok(craft.costRecipe && craft.costRecipe.improvised === false, 'a known blueprint uses its efficient recipe');
  assert.deepEqual(craft.costRecipe.cost, { stone: 20, metal: 4, gears: 1 }, 'the smelter recipe uses refined goods');
  assert.equal(craft.recipe, true, 'the smelter recipe can be crafted');
  assert.equal(craft.afterRecipe.locker, 2, 'the crafted part stacks into the locker');
  assert.equal(craft.beforeRecipe.stone - craft.afterRecipe.stone, 20, 'the recipe spends its stone');
  assert.equal(craft.beforeRecipe.metal - craft.afterRecipe.metal, 4, 'the recipe spends metal');
  assert.equal(craft.beforeRecipe.gears - craft.afterRecipe.gears, 1, 'the recipe spends gears');
  for (const id of ['smelter', 'kiln', 'distill', 'tinker', 'combust']) {
    assert.equal(craft.criticalFallback[id].hasCost, true, `${id}: a fallback cost is available without the blueprint`);
    assert.equal(craft.criticalFallback[id].improvised, true, `${id}: the no-blueprint cost is marked improvised`);
  }
  assert.equal(craft.rocketCost, null, 'a part with no fallback has no craft cost while unknown');
  assert.equal(craft.rocket, false, 'crafting a part without blueprint or fallback is refused');
  assert.ok(String(craft.rocketReason).includes('blueprint'), 'the refusal explains the missing blueprint');
  assert.equal(craft.afterRocket, craft.beforeRocket, 'a refused craft never adds a locker part');
  assert.equal(craft.cockpit, false, 'the cockpit cannot be crafted');
  assert.equal(craft.cockpitCost, null, 'the cockpit has no crafting recipe');
  assert.ok(craft.crateCost && craft.crateCost.improvised === false, 'a basic starter part is craftable from its normal cost');
  assert.deepEqual(craft.crateCost.cost, { wood: 12 }, 'the basic crafting recipe defaults to the part cost');
  assert.equal(craft.crateCraft, true, 'the basic part craft succeeds');
  assert.equal(craft.afterCrate, craft.beforeCrate + 1, 'the basic craft lands in the locker');
  assert.deepEqual(craft.beforeCall, craft.afterCall, 'asking for a craft cost is side-effect free');
  assert.equal(craft.gridHasSmelter, false, 'crafting never changes the fitted grid');

  // ---------------------------------------------------------------- (b) dressing layer + expansion
  // The 6×4 starter grows three rear columns: 6×4 -> 7×4 -> 8×4 -> 9×4. The first expansion
  // from 24 tiles costs exactly {coins 40, wood 28, stone 34}; refined goods (rope) enter
  // the growth curve only from 32 tiles (n = 8).
  const expansion = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => g.cellIndex(x, y);
    const cell = c(1, 1);
    const other = c(3, 1);
    const other2 = c(4, 1);
    const before = { weight: g.st.weight, cargoCap: g.st.cargoCap, powerMax: g.st.powerMax, joints: g.st.network.joints.length };
    // Free tile-local positions: four props share one tile at the old quarter slots.
    const quarters = [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]];
    const placed = ['mug', 'books', 'lamp', 'plant'].map((id, i) => g.placeDressing(id, cell, quarters[i][0], quarters[i][1]));
    const dup = g.placeDressing('bowl', cell, -0.25, -0.25);
    const crowd = g.placeDressing('bowl', cell, 0, 0);
    const badId = g.placeDressing('nope', other, 0, 0);
    const badCell = g.placeDressing('mug', c(6, 4), 0, 0);
    // Gentle snapping pulls a near-centre click onto the tile centre.
    g.placeDressing('bowl', other, 0.04, -0.07);
    const snapped = g.dressing.find((d) => d.id === 'bowl');
    // A free offset away from the snap grid keeps its position (in its own tile here:
    // the snapped bowl already claims the centre of that tile).
    const freeSpot = g.placeDressing('pot', other2, 0.35, 0.15);
    const pot = g.dressing.find((d) => d.id === 'pot');
    const countAfterPlace = g.dressing.length;
    const removed = g.removeDressing(g.dressing.findIndex((d) => d.id === 'books'));
    const removedAgain = g.removeDressing(g.dressing.findIndex((d) => d.id === 'books'));
    const countAfterRemove = g.dressing.length;
    g.computeStats();
    const after = { weight: g.st.weight, cargoCap: g.st.cargoCap, powerMax: g.st.powerMax, joints: g.st.network.joints.length };
    const oldCell = g.dressing.find((d) => d.id === 'mug').cell;
    g.res = Object.fromEntries(Object.keys(g.res).map((k) => [k, 500]));
    g.coins = 5000;
    const wallet1 = { coins: g.coins, wood: g.res.wood, stone: g.res.stone };
    const expand1 = g.expand('w');
    const cost1 = { coins: wallet1.coins - g.coins, wood: wallet1.wood - g.res.wood, stone: wallet1.stone - g.res.stone };
    const after1 = {
      gridW: g.gridW, gridH: g.gridH, cell: g.dressing.find((d) => d.id === 'mug').cell,
      fx: g.expandFxT, dir: g.expandFxDir, particles: g.particles.length,
      log: g.log.some((m) => m.msg.includes('Chassis expanded')),
    };
    // Second growth ebbs through the one project: planning is free, Build spends.
    const add2 = g.addProjectItem({ kind: 'expand', id: 'w' });
    const planned2 = g.project.items.map((i) => i.kind + ':' + i.id);
    const coinsBefore2 = g.coins;
    const ropeBefore2 = g.res.rope ?? 0;
    const arm2 = g.armProject();
    const after2 = {
      gridW: g.gridW, cell: g.dressing.find((d) => d.id === 'mug').cell,
      coinsSpent: coinsBefore2 - g.coins, ropeSpent: ropeBefore2 - (g.res.rope ?? 0),
      fx: g.expandFxT, items: g.project.items.length, armed: g.project.armed,
    };
    // Third growth (8×4 → 9×4) is the refined stage: the ghost costs rope before arm.
    const ropeBefore3 = g.res.rope ?? 0;
    const add3 = g.addProjectItem({ kind: 'expand', id: 'w' });
    const ropeAfterAdd3 = g.res.rope ?? 0;
    const coinsBefore3 = g.coins;
    const arm3 = g.armProject();
    const after3 = {
      gridW: g.gridW, cell: g.dressing.find((d) => d.id === 'mug').cell,
      coinsSpent: coinsBefore3 - g.coins, ropeSpent: ropeAfterAdd3 - (g.res.rope ?? 0),
      fx: g.expandFxT, items: g.project.items.length, armed: g.project.armed,
    };
    return {
      before, placed, dup, crowd, badId, badCell, snapped: { x: snapped.x, y: snapped.y },
      freeSpot, pot: { x: pot.x, y: pot.y }, countAfterPlace, removed, removedAgain, countAfterRemove,
      after, oldCell, expand1, cost1, after1, add2, planned2, arm2, after2, add3, ropeBefore3, ropeAfterAdd3, arm3, after3, dressing: g.dressing,
    };
  })()`);
  log('expansion: ' + JSON.stringify(expansion));
  assert.deepEqual(expansion.placed, [true, true, true, true], 'four props fit one tile at the old quarter offsets');
  assert.equal(expansion.dup, false, 'a tile-local spot takes only one prop');
  assert.equal(expansion.crowd, false, 'props keep their ~0.42-tile spacing inside a tile');
  assert.equal(expansion.badId, false, 'unknown dressing props are refused');
  assert.equal(expansion.badCell, false, 'dressing outside the active deck is refused');
  assert.equal(expansion.snapped.x, 0, 'gentle snapping pulls a near-centre x onto the centre');
  assert.equal(expansion.snapped.y, 0, 'gentle snapping pulls a near-centre y onto the centre');
  assert.equal(expansion.freeSpot, true, 'a free offset away from the snap grid is accepted');
  assert.equal(expansion.pot.x, 0.35, 'the free x offset keeps its position');
  assert.equal(expansion.pot.y, 0.15, 'the free y offset keeps its position');
  assert.equal(expansion.countAfterPlace, 6, 'the dressing layer holds six props');
  assert.equal(expansion.removed, true, 'a dressing prop can be removed by index');
  assert.equal(expansion.removedAgain, false, 'removing a stale prop index is a no-op');
  assert.equal(expansion.countAfterRemove, 5, 'the dressing layer shrinks on removal');
  assert.deepEqual(expansion.before, expansion.after, 'dressing is stat-free: weight, cargo, power and topology are unchanged');
  assert.equal(expansion.expand1, true, 'the first width expansion succeeds');
  assert.equal(expansion.after1.gridW, 7, 'the deck grows to 7 wide');
  assert.equal(expansion.after1.gridW * expansion.after1.gridH, 28, 'the room is 7×4');
  assert.deepEqual(expansion.cost1, { coins: 40, wood: 28, stone: 34 }, 'the first expansion from the 6×4 starter costs the rebased raw price');
  assert.equal(expansion.after1.cell, expansion.oldCell + 1, 'width growth shifts dressing props with the deck');
  assert.ok(expansion.after1.fx > 0, 'the expansion starts a short staging effect');
  assert.equal(expansion.after1.dir, 'w', 'the staging remembers the growth direction');
  assert.ok(expansion.after1.particles > 0, 'the expansion throws a little dust');
  assert.equal(expansion.after1.log, true, 'the expansion is logged');
  assert.equal(expansion.add2.ok, true, 'the second growth ghost joins the project');
  assert.deepEqual(expansion.planned2, ['expand:w'], 'the project holds the growth ghost before Build');
  assert.equal(expansion.arm2.ok, true, 'Build arms and completes the second width expansion');
  assert.equal(expansion.after2.gridW, 8, 'the deck reaches 8 wide');
  assert.equal(expansion.after2.ropeSpent, 0, 'the 7×4→8×4 growth still asks no refined goods');
  assert.ok(expansion.after2.coinsSpent > 0, 'growth spends its coins');
  assert.equal(expansion.after2.cell, expansion.oldCell + 2, 'dressing shifts again with the second width growth');
  assert.ok(expansion.after2.fx > 0, 'the second expansion also plays staging');
  assert.equal(expansion.after2.items, 0, 'the built expansion leaves the project');
  assert.equal(expansion.after2.armed, false, 'the completed expansion project disarms');
  assert.equal(expansion.add3.ok, true, 'the third growth ghost joins the project');
  assert.equal(expansion.ropeAfterAdd3, expansion.ropeBefore3, 'planning the 8×4 growth ghost spends no rope');
  assert.equal(expansion.arm3.ok, true, 'Build completes the third width expansion');
  assert.equal(expansion.after3.gridW, 9, 'the deck reaches 9 wide');
  assert.equal(expansion.after3.ropeSpent, 1, 'the 8×4→9×4 growth spends its refined rope');
  assert.ok(expansion.after3.coinsSpent > 0, 'the refined stage also spends coins');
  assert.equal(expansion.after3.cell, expansion.oldCell + 3, 'dressing shifts once more with the third width growth');
  assert.equal(expansion.after3.items, 0, 'the third expansion also leaves the project empty');
  assert.equal(expansion.after3.armed, false, 'the third expansion project is disarmed');

  // ---------------------------------------------------------------- (c) Workshop crafting + decor UI
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.legacyOn = false;
  })()`);
  await page.press('KeyG');
  await page.waitFor("!!document.querySelector('[data-workshop-root]')");
  await page.pause(400);
  // Make for locker is a detail action now (Home Rework M3): open the crate's details first.
  await page.evaluate(`(() => {
    const card = document.querySelector('[data-part="crate"]');
    if (!card) return;
    if (![...card.querySelectorAll('button')].some((b) => /Make for locker/i.test(b.textContent || ''))) card.querySelector('[aria-label^="Details"]')?.click();
  })()`);
  await page.pause(250);
  const ui = await page.evaluate(`(() => {
    const root = document.querySelector('[data-workshop-root]');
    const card = root.querySelector('[data-part="crate"]');
    const makeButtons = card ? [...card.querySelectorAll('button')].filter((b) => !b.disabled && /Make for locker/i.test(b.textContent || '')) : [];
    return {
      hasMakeButton: makeButtons.length > 0,
      makeLabels: makeButtons.slice(0, 3).map((b) => (b.textContent || '').trim()),
      hasDressMode: !!root.querySelector('[data-mode="dress"]'),
      hasOldCraftLabel: /Craft to locker/i.test(root.innerText),
    };
  })()`);
  log('ui: ' + JSON.stringify(ui));
  assert.equal(ui.hasMakeButton, true, 'the Workshop catalogue offers a Make for locker detail action');
  assert.equal(ui.hasDressMode, false, 'there is no Dress mode');
  assert.equal(ui.hasOldCraftLabel, false, 'Craft to locker is no longer the catalogue wording');
  const crafted = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const before = Object.values(g.locker).reduce((a, b) => a + b, 0);
    const card = document.querySelector('[data-part="crate"]');
    const b = card ? [...card.querySelectorAll('button')].find((x) => /Make for locker/i.test(x.textContent || '')) : null;
    if (!b) return { clicked: false };
    b.click();
    return { clicked: true, before, after: Object.values(g.locker).reduce((a, b) => a + b, 0) };
  })()`);
  log('craft click: ' + JSON.stringify(crafted));
  assert.equal(crafted.clicked, true, 'a Make for locker button is clickable');
  assert.equal(crafted.after, crafted.before + 1, 'clicking Make for locker adds one finished part to the locker');
  await page.evaluate("document.querySelector('[data-cat=\"decor\"]')?.click()");
  await page.pause(350);
  const palette = await page.evaluate(`(() => {
    const text = document.body.innerText;
    return {
      mug: text.includes('Warm Mug'),
      plant: text.includes('Little Clay Plant'),
      hint: /quarter/i.test(text),
      cards: document.querySelectorAll('[data-dressing]').length,
    };
  })()`);
  log('decor catalogue: ' + JSON.stringify(palette));
  assert.equal(palette.mug, true, 'the Decor category lists the mug');
  assert.equal(palette.plant, true, 'the Decor category lists the plant');
  assert.equal(palette.cards, 6, 'all six decor props are in the catalogue');
  assert.equal(palette.hint, false, 'no quarter-cell wording remains');
  await page.evaluate('document.activeElement?.blur()');
  await page.press('Escape');
  await page.pause(300);

  // A dressed caravan capture for visual review (cutaway, parked).
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.roofMode = 'cutaway';
    g.park(600);
    g.v.speed = 0; g.speedNow = 0;
    g.cam.x = g.v.x; g.cam.y = g.v.y; g.cam.zoom = 6.5;
    g.particles.length = 0; g.popups.length = 0; g.toasts = [];
  })()`);
  await page.pause(450);
  await screenshot('factory-progression.png');

  // ---------------------------------------------------------------- (d) save v16 round-trip with dressing repair
  const saved = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => g.cellIndex(x, y);
    g.placeDressing('bowl', c(1, 0), 0.35, 0.15); // a free tile-local position
    const valid = g.dressing.map((d) => ({ ...d }));
    const mugCell = g.dressing.find((d) => d.id === 'mug').cell;
    // Corrupt entries must be repaired or dropped on load, not crash.
    g.dressing.push({ id: 'not-a-prop', cell: c(1, 0), x: 0, y: 0 }); // unknown id
    g.dressing.push({ id: 'mug', cell: c(12, 4), x: 0, y: 0 }); // outside the 9×4 active deck
    g.dressing.push({ id: 'lamp', cell: c(2, 2), x: NaN, y: 0.5 }); // repairs to the centre, y clamps inside
    g.dressing.push({ id: 'plant', cell: mugCell, x: -0.25, y: -0.25 }); // sits on the mug → dropped
    g.networkSeen = ['heat:0-2-3-7-8'];
    globalThis.__wanderhausNoSave = false;
    g.save();
    globalThis.__wanderhausNoSave = true;
    return { v: JSON.parse(localStorage.getItem('wanderhaus-save-v1')).v, valid, repairedLamp: c(2, 2), rawDressing: g.dressing.length };
  })()`);
  log('saved: ' + JSON.stringify({ v: saved.v, valid: saved.valid.length, rawDressing: saved.rawDressing }));
  assert.equal(saved.v, 16, 'the run save is version 16');
  await page.reload();
  await page.waitFor('window.__APP_READY__ === true');
  await page.pause(500);
  const round = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    return {
      gridW: g.gridW, gridH: g.gridH,
      anchors: [g.grid[g.cellIndex(7, 0)], g.grid[g.cellIndex(3, 0)], g.grid[g.cellIndex(5, 0)], g.grid[g.cellIndex(8, 2)]],
      edges: g.edgeLayer.map((e) => [e.id, e.cell, e.side]),
      dressing: g.dressing.map((d) => ({ ...d })),
      networkSeen: g.networkSeen.slice(),
    };
  })()`);
  log('round-trip: ' + JSON.stringify({ gridW: round.gridW, gridH: round.gridH, anchors: round.anchors, edges: round.edges, dressing: round.dressing, networkSeen: round.networkSeen }));
  assert.equal(round.gridW, 9, 'save v16 keeps the expanded deck width');
  assert.equal(round.gridH, 4, 'save v16 keeps the deck height');
  assert.deepEqual(round.anchors, ['cockpit', 'bunk', 'crate', 'claw'], 'save v16 keeps the shifted stride-14 anchors');
  assert.deepEqual(round.edges.map(([id, , side]) => [id, side]), [['door', 's'], ['window', 'n']], 'save v16 keeps the hull door and window, shifted with the deck');
  const key = (d) => `${d.id}@${d.cell}:${d.x}:${d.y}`;
  const expect = [...saved.valid.map(key), `lamp@${saved.repairedLamp}:0:0.4`].sort();
  const got = round.dressing.map(key).sort();
  assert.deepEqual(got, expect, 'eligible dressing props survive save/load at their free positions, damaged offsets repaired');
  assert.equal(round.dressing.length, saved.valid.length + 1, 'invalid or crowding dressing entries are dropped on load');
  assert.equal(round.dressing.every((d) => typeof d.x === 'number' && typeof d.y === 'number' && Math.abs(d.x) <= 0.4 && Math.abs(d.y) <= 0.4), true, 'every restored prop keeps free offsets inside its tile');
  assert.ok(round.dressing.some((d) => d.id === 'mug' && d.x === -0.25 && d.y === -0.25), 'the old quarter offsets round-trip as free x/y');
  assert.equal(round.dressing.every((d) => ['mug', 'books', 'lamp', 'pot', 'plant', 'bowl'].includes(d.id)), true, 'every restored dressing prop is a known content id');
  assert.equal(round.dressing.some((d) => d.id === 'not-a-prop'), false, 'unknown dressing ids are repaired away');
  assert.ok(round.networkSeen.includes('heat:0-2-3-7-8'), 'network completion guards still round-trip at v16');

  console.log(JSON.stringify({ craft, expansion, ui, round }));
}
