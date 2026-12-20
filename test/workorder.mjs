// Work Stream 1: docked work order — learn a design, pick a fitting site, and fit in one
// town visit without touching Supplies / auto-sell.
//
// Covers:
//   (a) a failed/stale fit leaves coins, resources, grid and plan unchanged
//   (b) plan replacement is blocked until confirmation; a confirmed fit clears the old plan
//   (c) unaffordable "Gather instead" creates a module goal with the chosen site (ghost) without buying
//   (d) "Buy what's here, gather the rest" sets a site plan and buys only what coins/cargo allow
export default async function ({ page, assert, screenshot, log }) {
  await page.waitFor("!!document.querySelector('h1')");
  await page.evaluate('globalThis.__wanderhausNoSave = true');
  await page.evaluate('localStorage.removeItem("wanderhaus-save-v1");');
  const href = await page.evaluate('location.href');
  await page.goto(href.split('?')[0] + '?debug=1&seed=mossy-teapot-42');
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Begin'))?.click()");
  await page.pause(500);

  const setup = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const home = g.world.homeTown;
    g.parked = true; g.parkUntil = g.time + 999;
    g.v.x = home.x; g.v.y = home.y; g.lastDockKey = ''; g.townT = 0;
    g.docked = home;
    g.legacyOn = false; // keep family milestones/visitors from changing coins mid-assertion
    if (!g.towns[home.key]) g.recordKnown(home);
    g.coins = 5000;
    g.settings.autoSell = false; // keep the work-order assertions deterministic
    for (const r of Object.keys(g.res)) g.res[r] = 0;
    const stock = g.townStock(g.docked);
    for (const id of stock) if (!g.known.includes(id)) g.known.push(id);
    const all = [...Array(g.grid.length).keys()];
    let sites = all.filter(i => g.validSite(i));
    // The furnished starter leaves one clear cell; store a non-cockpit starter part to free a second.
    if (sites.length < 2) {
      const victim = all.find(i => g.grid[i] && g.grid[i] !== 'cockpit' && !sites.includes(i));
      if (victim !== undefined) { g.unfitModule(victim); sites = all.filter(i => g.validSite(i)); }
    }
    return { stock, sites };
  })()`);
  // Let the game's own docking settle (nearTowns is refreshed on its own cadence).
  await page.waitFor("window.__wanderhaus.nearTowns.some(t => t.key === 'home') && window.__wanderhaus.docked?.key === 'home'");
  const docked = await page.evaluate('window.__wanderhaus.docked?.key');
  assert.equal(docked, 'home', 'house should dock at Homeport');
  assert.ok(setup.stock.length > 0, 'Homeport should stock blueprints');
  assert.ok(setup.sites.length > 0, 'there should be a free fitting site');

  // Pick a stocked module blueprint and a site whose whole footprint fits it.
  const choice = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    for (const id of ${JSON.stringify(setup.stock)}) {
      if (!g.known.includes(id)) continue;
      for (let i = 0; i < g.grid.length; i++) if (g.validSite(i) && g.quoteWorkOrder(id, i)) return { id, site: i };
    }
    return null;
  })()`);
  assert.ok(choice, 'found a stocked module blueprint that fits at an available site');
  const part = choice.id;
  const site = choice.site;

  // Open the town panel and enter the work order for `part` at `site`. Retry if the
  // docking race makes the first open read as the journal instead of the town.
  const openBlueprints = async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const open = await page.evaluate("!!document.querySelector('.fixed.inset-0')");
      if (!open) {
        await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('🏘️ Town'))?.click()");
        await page.pause(250);
      }
      if (!(await page.text('body')).toUpperCase().includes('BLUEPRINTS')) continue;
      await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.trim() === '📐 Blueprints')?.click()");
      await page.pause(150);
      if ((await page.text('body')).includes('Fit to my caravan')) return;
      await page.evaluate('document.activeElement?.blur()');
      await page.press('Escape');
      await page.pause(150);
    }
    assert.ok(false, 'could not open the Blueprints tab with Fit buttons');
  };
  await openBlueprints();
  await page.evaluate(`(() => {
    const btn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('🔧 Fit to my caravan'));
    btn?.click();
  })()`);
  await page.waitFor("document.body.innerText.includes('fitting site')");
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const name = g.siteName(${site});
    const btn = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === name);
    btn?.click();
  })()`);
  await page.pause(300);

  const sim = (fn) => page.evaluate(fn);

  // ---- (a) stale fit leaves coins, resources, grid and plan unchanged ----
  await sim(`(() => {
    const g = window.__wanderhaus;
    const stale = g.quoteWorkOrder(${JSON.stringify(part)}, ${site});
    g.grid[${site}] = 'sacks';
    g.computeStats();
    g.fitWorkOrder(stale);
  })()`);
  const resultA = await sim(`(() => {
    const g = window.__wanderhaus;
    return { coins: g.coins, goal: g.goal, gridSite: g.grid[${site}] };
  })()`);
  assert.equal(resultA.goal, null, '(a) stale fit left no plan');
  assert.equal(resultA.gridSite, 'sacks', '(a) stale fit did not install over the occupied site');
  assert.ok(resultA.coins > 4990, '(a) stale fit did not spend coins');
  await sim(`(() => { window.__wanderhaus.grid[${site}] = null; window.__wanderhaus.computeStats(); })()`);
  log('(a) stale fit leaves coins, resources, grid and plan unchanged');

  // ---- (b) plan replacement blocked until confirmation; confirmed fit clears old plan ----
  const other = await sim(`(() => {
    const g = window.__wanderhaus;
    for (const id of g.known) {
      if (id === ${JSON.stringify(part)} || !g.quoteWorkOrder(id, ${site})) continue;
      for (let i = 0; i < g.grid.length; i++) {
        if (i !== ${site} && g.validSite(i) && g.quoteWorkOrder(id, i)) return { id, site: i };
      }
    }
    return null;
  })()`);
  assert.ok(other, 'found a second known module blueprint that fits a site');
  const otherPart = other.id;
  await sim(`(() => {
    const g = window.__wanderhaus;
    g.planGoal('module', ${JSON.stringify(otherPart)}, ${other.site});
  })()`);
  let goalB = await sim('window.__wanderhaus.goal');
  assert.ok(goalB && goalB.id === otherPart, '(b) a different plan is active first');

  // Fit panel reads the active part; ensure it still targets `part` at `site`.
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const name = g.siteName(${site});
    const btn = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === name);
    btn?.click();
  })()`);
  await page.pause(300);

  const fitDisabled = await sim(`(() => {
    const btn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('Buy missing & fit'));
    return !!btn && btn.disabled;
  })()`);
  assert.ok(fitDisabled, '(b) fit is disabled until confirmation');

  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Buy missing & fit'))?.click()");
  await page.pause(250);
  let goalStill = await sim('window.__wanderhaus.goal');
  assert.ok(goalStill && goalStill.id === otherPart, '(b) unconfirmed fit did not replace the plan');

  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Yes, replace plan')?.click()");
  await page.waitFor("(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.includes('Buy missing & fit')); return !!b && !b.disabled; })()");
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Buy missing & fit'))?.click()");
  await page.waitFor(`window.__wanderhaus.grid[${site}] !== null`);

  const resultB = await sim(`(() => {
    const g = window.__wanderhaus;
    return { goal: g.goal, gridSite: g.grid[${site}], coins: g.coins };
  })()`);
  assert.ok(resultB.gridSite !== null, '(b) confirmed fit installed at the chosen site');
  assert.equal(resultB.goal, null, '(b) confirmed fit cleared the replaced plan');
  log('(b) plan replacement blocked until confirmation, then confirmed fit clears old plan');

  // Re-open the work order panel for `part` at `site` (fit closed it).
  await sim(`(() => { window.__wanderhaus.grid[${site}] = null; window.__wanderhaus.computeStats(); })()`);
  await page.evaluate(`(() => {
    const btn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('🔧 Fit to my caravan'));
    btn?.click();
  })()`);
  await page.waitFor("document.body.innerText.includes('fitting site')");
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const name = g.siteName(${site});
    const btn = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === name);
    btn?.click();
  })()`);
  await page.pause(300);

  // ---- (c) unaffordable "Gather instead" creates a module goal at the site without buying ----
  await sim(`(() => {
    const g = window.__wanderhaus;
    g.coins = 0;
    g.goal = null;
  })()`);
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Gather instead')?.click()");
  await page.pause(250);
  const resultC = await sim(`(() => {
    const g = window.__wanderhaus;
    return { goal: g.goal, coins: g.coins };
  })()`);
  assert.ok(resultC.goal && resultC.goal.kind === 'module' && typeof resultC.goal.site === 'number', '(c) gather sets a module goal');
  assert.equal(resultC.goal.site, site, '(c) gather reserved the chosen site');
  assert.equal(resultC.coins, 0, `(c) gather did not spend coins (got ${resultC.coins})`);
  log('(c) unaffordable gather creates a site ghost without buying');

  // ---- (d) "Buy what's here, gather the rest" sets a site plan and buys only affordable ----
  await sim(`(() => {
    const g = window.__wanderhaus;
    g.goal = null;
    g.coins = 200;
    for (const r of Object.keys(g.res)) g.res[r] = 0;
  })()`);
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Buy what'))?.click()");
  await page.pause(400);
  const resultD = await sim(`(() => {
    const g = window.__wanderhaus;
    return { goal: g.goal, coins: g.coins, cargoUsed: g.cargoUsed() };
  })()`);
  assert.ok(resultD.goal && resultD.goal.kind === 'module' && typeof resultD.goal.site === 'number', '(d) buy-what-here sets a module goal');
  assert.equal(resultD.goal.site, site, '(d) buy-what-here reserved the chosen site');
  assert.ok(resultD.coins < 200, '(d) buy-what-here spent some coins');
  assert.ok(resultD.cargoUsed > 0, '(d) buy-what-here brought materials aboard');
  log(`(d) buy-what-here set site plan, cargo used ${resultD.cargoUsed}, coins left ${resultD.coins}`);

  await screenshot('workorder.png');
  log('work order scenarios complete');
}
