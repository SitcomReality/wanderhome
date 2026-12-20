// M6 acceptance: fabrication, expansion as a project, the dressing layer and save v12.
// Covers crafting from recipes/fallbacks without learning the blueprint, refined-material
// growth costs and staging, the stat-free quarter-cell dressing layer, a Workshop UI check,
// a dressed-caravan capture, and a v12 save round-trip that repairs invalid dressing data.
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
    const windowCost = g.craftCost('window');
    const beforeWindow = g.locker.window ?? 0;
    const windowCraft = g.craftPart('window');
    const afterWindow = g.locker.window ?? 0;
    // Reading a cost never spends anything.
    const beforeCall = { coins: g.coins, stone: g.res.stone, metal: g.res.metal };
    g.craftCost('steam');
    const afterCall = { coins: g.coins, stone: g.res.stone, metal: g.res.metal };
    return {
      costFallback, fallback, afterFallback, costRecipe, beforeRecipe, recipe, afterRecipe,
      criticalFallback, rocketCost, rocket, rocketReason, beforeRocket, afterRocket,
      cockpit, cockpitCost, windowCost, beforeWindow, windowCraft, afterWindow,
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
  assert.ok(craft.windowCost && craft.windowCost.improvised === false, 'a basic starter part is craftable from its normal cost');
  assert.deepEqual(craft.windowCost.cost, { wood: 6, fiber: 4 }, 'the basic crafting recipe defaults to the part cost');
  assert.equal(craft.windowCraft, true, 'the basic part craft succeeds');
  assert.equal(craft.afterWindow, craft.beforeWindow + 1, 'the basic craft lands in the locker');
  assert.deepEqual(craft.beforeCall, craft.afterCall, 'asking for a craft cost is side-effect free');
  assert.equal(craft.gridHasSmelter, false, 'crafting never changes the fitted grid');

  // ---------------------------------------------------------------- (b) dressing layer + expansion
  const expansion = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => y * 7 + x;
    const cell = c(1, 1);
    const before = { weight: g.st.weight, cargoCap: g.st.cargoCap, powerMax: g.st.powerMax, joints: g.st.network.joints.length };
    const placed = ['mug', 'books', 'lamp', 'plant'].map((id, i) => g.placeDressing(id, cell, i));
    const dup = g.placeDressing('bowl', cell, 0);
    const badId = g.placeDressing('nope', cell, 1);
    const badSlot = g.placeDressing('mug', cell, 7);
    const badCell = g.placeDressing('mug', c(6, 4), 0);
    const countAfterPlace = g.dressing.length;
    const removed = g.removeDressing(cell, 1);
    const removedAgain = g.removeDressing(cell, 1);
    const countAfterRemove = g.dressing.length;
    g.computeStats();
    const after = { weight: g.st.weight, cargoCap: g.st.cargoCap, powerMax: g.st.powerMax, joints: g.st.network.joints.length };
    const oldCell = g.dressing.find((d) => d.id === 'mug').cell;
    g.res = Object.fromEntries(Object.keys(g.res).map((k) => [k, 500]));
    g.coins = 5000;
    const expand1 = g.expand('w');
    const after1 = {
      gridW: g.gridW, gridH: g.gridH, cell: g.dressing.find((d) => d.id === 'mug').cell,
      fx: g.expandFxT, dir: g.expandFxDir, particles: g.particles.length,
      log: g.log.some((m) => m.msg.includes('Chassis expanded')),
    };
    g.planGoal('expand', 'next');
    const goalCost = g.goalCost();
    const planned = g.goal && g.goal.kind;
    const coinsBefore2 = g.coins;
    const ropeBefore = g.res.rope ?? 0;
    const expand2 = g.expand('w');
    const after2 = {
      gridW: g.gridW, cell: g.dressing.find((d) => d.id === 'mug').cell,
      coinsSpent: coinsBefore2 - g.coins, ropeSpent: ropeBefore - (g.res.rope ?? 0),
      fx: g.expandFxT, goal: g.goal,
    };
    return {
      before, placed, dup, badId, badSlot, badCell, countAfterPlace, removed, removedAgain, countAfterRemove,
      after, oldCell, expand1, after1, goalCost, planned, expand2, after2, dressing: g.dressing,
    };
  })()`);
  log('expansion: ' + JSON.stringify(expansion));
  assert.deepEqual(expansion.placed, [true, true, true, true], 'four quarter-cell props fit in one cell');
  assert.equal(expansion.dup, false, 'a quarter-cell slot takes only one prop');
  assert.equal(expansion.badId, false, 'unknown dressing props are refused');
  assert.equal(expansion.badSlot, false, 'invalid quarter slots are refused');
  assert.equal(expansion.badCell, false, 'dressing outside the active deck is refused');
  assert.equal(expansion.countAfterPlace, 4, 'the dressing layer holds four props');
  assert.equal(expansion.removed, true, 'a dressing prop can be removed');
  assert.equal(expansion.removedAgain, false, 'removing an empty quarter slot is a no-op');
  assert.equal(expansion.countAfterRemove, 3, 'the dressing layer shrinks on removal');
  assert.deepEqual(expansion.before, expansion.after, 'dressing is stat-free: weight, cargo, power and topology are unchanged');
  assert.equal(expansion.expand1, true, 'the first width expansion succeeds');
  assert.equal(expansion.after1.gridW, 4, 'the deck grows to 4 wide');
  assert.equal(expansion.after1.gridW * expansion.after1.gridH, 8, 'the room is 4×2');
  assert.equal(expansion.after1.cell, expansion.oldCell + 1, 'width growth shifts dressing props with the deck');
  assert.ok(expansion.after1.fx > 0, 'the expansion starts a short staging effect');
  assert.equal(expansion.after1.dir, 'w', 'the staging remembers the growth direction');
  assert.ok(expansion.after1.particles > 0, 'the expansion throws a little dust');
  assert.equal(expansion.after1.log, true, 'the expansion is logged');
  assert.ok(expansion.planned === 'expand', 'a generic expansion plan is set');
  assert.ok((expansion.goalCost.rope ?? 0) > 0, 'growth at 4×2 asks for refined rope');
  assert.equal(expansion.expand2, true, 'the second width expansion succeeds');
  assert.equal(expansion.after2.gridW, 5, 'the deck reaches 5 wide');
  assert.ok(expansion.after2.ropeSpent > 0, 'the second growth spends its refined rope');
  assert.ok(expansion.after2.coinsSpent > 0, 'growth spends its coins');
  assert.equal(expansion.after2.cell, expansion.oldCell + 2, 'dressing shifts again with the second width growth');
  assert.ok(expansion.after2.fx > 0, 'the second expansion also plays staging');
  assert.equal(expansion.after2.goal, null, 'growing clears the expansion plan');

  // ---------------------------------------------------------------- (c) Workshop crafting + dressing UI
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.legacyOn = false;
  })()`);
  await page.press('KeyG');
  await page.waitFor("document.body.innerText.includes('Workshop')");
  await page.pause(350);
  const ui = await page.evaluate(`(() => {
    const text = document.body.innerText;
    const craftButtons = [...document.querySelectorAll('button')].filter((b) => (b.textContent || '').includes('Craft to locker'));
    const dressBtn = [...document.querySelectorAll('button')].find((b) => /Dress/i.test(b.textContent || '') || /dress/i.test(b.getAttribute('title') || ''));
    return {
      hasCraftButton: craftButtons.length > 0,
      craftLabels: craftButtons.slice(0, 3).map((b) => (b.textContent || '').trim()),
      hasDressButton: !!dressBtn,
      dressLabel: dressBtn ? (dressBtn.textContent || '').trim() : '',
      hasNetworkPanel: text.toLowerCase().includes('networks'),
    };
  })()`);
  log('ui: ' + JSON.stringify(ui));
  assert.equal(ui.hasCraftButton, true, 'the Workshop catalogue offers a Craft action');
  assert.equal(ui.hasDressButton, true, 'the Workshop offers a dressing mode');
  if (ui.hasCraftButton) {
    const crafted = await page.evaluate(`(() => {
      const g = window.__wanderhaus;
      const before = Object.values(g.locker).reduce((a, b) => a + b, 0);
      const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('Craft to locker') && !x.disabled);
      if (!b) return { clicked: false };
      b.click();
      return { clicked: true, before, after: Object.values(g.locker).reduce((a, b) => a + b, 0) };
    })()`);
    log('craft click: ' + JSON.stringify(crafted));
    assert.equal(crafted.clicked, true, 'a Craft button is clickable');
    assert.equal(crafted.after, crafted.before + 1, 'clicking Craft adds one finished part to the locker');
  }
  if (ui.hasDressButton) {
    const dress = await page.evaluate(`(() => {
      const b = [...document.querySelectorAll('button')].find((x) => /Dress/i.test(x.textContent || '') || /dress/i.test(x.getAttribute('title') || ''));
      b.click();
      return true;
    })()`);
    await page.pause(350);
    const palette = await page.evaluate(`(() => {
      const text = document.body.innerText;
      return {
        mug: text.includes('Warm Mug'),
        plant: text.includes('Little Clay Plant'),
        hint: /quarter/i.test(text),
      };
    })()`);
    log('dress palette: ' + JSON.stringify(palette));
    assert.equal(dress, true, 'the Dress toggle can be clicked');
    assert.equal(palette.mug, true, 'the dressing palette lists the mug');
    assert.equal(palette.plant, true, 'the dressing palette lists the plant');
  }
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

  // ---------------------------------------------------------------- (d) save v12 round-trip with dressing repair
  const saved = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => y * 7 + x;
    g.placeDressing('bowl', c(1, 0), 1);
    const valid = g.dressing.map((d) => ({ ...d }));
    // Corrupt entries must be dropped on load, not crash or duplicate a quarter slot.
    g.dressing.push({ id: 'not-a-prop', cell: c(1, 0), slot: 0 });
    g.dressing.push({ id: 'mug', cell: c(6, 4), slot: 0 });
    g.dressing.push({ id: 'mug', cell: c(1, 0), slot: 9 });
    g.dressing.push({ id: 'books', cell: c(3, 1), slot: 0 });
    g.networkSeen = ['heat:0-2-3-7-8'];
    globalThis.__wanderhausNoSave = false;
    g.save();
    globalThis.__wanderhausNoSave = true;
    return { v: JSON.parse(localStorage.getItem('wanderhaus-save-v1')).v, valid, rawDressing: g.dressing.length };
  })()`);
  log('saved: ' + JSON.stringify({ v: saved.v, valid: saved.valid.length, rawDressing: saved.rawDressing }));
  assert.equal(saved.v, 12, 'the run save is version 12');
  await page.reload();
  await page.waitFor('window.__APP_READY__ === true');
  await page.pause(500);
  const round = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    return {
      gridW: g.gridW, gridH: g.gridH, grid: g.grid.join(','),
      dressing: g.dressing.map((d) => ({ ...d })),
      networkSeen: g.networkSeen.slice(),
      row0: [0, 1, 2, 3, 4].map((x) => g.grid[x]),
      row1: [0, 1, 2, 3, 4].map((x) => g.grid[7 + x]),
    };
  })()`);
  log('round-trip: ' + JSON.stringify({ gridW: round.gridW, gridH: round.gridH, dressing: round.dressing, networkSeen: round.networkSeen }));
  assert.equal(round.gridW, 5, 'save v12 keeps the expanded deck width');
  assert.equal(round.gridH, 2, 'save v12 keeps the deck height');
  const expect = saved.valid.map((d) => `${d.id}@${d.cell}:${d.slot}`).sort();
  const got = round.dressing.map((d) => `${d.id}@${d.cell}:${d.slot}`).sort();
  assert.deepEqual(got, expect, 'eligible dressing props survive save/load in their quarter slots');
  assert.equal(round.dressing.length, saved.valid.length, 'invalid or duplicate dressing entries are dropped on load');
  assert.equal(round.dressing.every((d) => ['mug', 'books', 'lamp', 'pot', 'plant', 'bowl'].includes(d.id)), true, 'every restored dressing prop is a known content id');
  assert.equal(round.dressing.some((d) => d.id === 'not-a-prop'), false, 'unknown dressing ids are repaired away');
  assert.ok(round.networkSeen.includes('heat:0-2-3-7-8'), 'network completion guards still round-trip at v12');

  console.log(JSON.stringify({ craft, expansion, ui, round }));
}
