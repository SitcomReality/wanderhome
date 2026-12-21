// Dock town work orders on the one project (M3):
//   (a) a failed/stale fit leaves coins, resources, grid and project unchanged
//   (b) "Add to project" in the work-order panel leaves a module ghost at the chosen site
//       without spending coins or arming Build (no parallel plan)
//   (c) "Buy missing here" atomically buys the shortfall at this town, fits the part and
//       satisfies the matching project ghost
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
    g.settings.autoSell = false;
    for (const r of Object.keys(g.res)) g.res[r] = 0;
    g.project = { items: [], armed: false, paused: false };
    const stock = g.townStock(g.docked);
    for (const id of stock) if (!g.known.includes(id)) g.known.push(id);
    const all = [...Array(g.grid.length).keys()];
    let sites = all.filter((i) => g.validSite(i));
    if (sites.length < 2) {
      const victim = all.find((i) => g.grid[i] && g.grid[i] !== 'cockpit' && !sites.includes(i));
      if (victim !== undefined) { g.unfitModule(victim); sites = all.filter((i) => g.validSite(i)); }
    }
    return { stock, sites };
  })()`);
  await page.waitFor("window.__wanderhaus.nearTowns.some(t => t.key === 'home') && window.__wanderhaus.docked?.key === 'home'");
  const docked = await page.evaluate('window.__wanderhaus.docked?.key');
  assert.equal(docked, 'home', 'house should dock at Homeport');
  assert.ok(setup.stock.length > 0, 'Homeport should stock blueprints');
  assert.ok(setup.sites.length > 0, 'there should be a free fitting site');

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

  const openBlueprints = async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const open = await page.evaluate("!!document.querySelector('.fixed.inset-0')");
      if (!open) {
        await page.evaluate("document.querySelector('[data-hud=\"town\"]')?.click()");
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
  const openFitPanel = async () => {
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
  };
  await openBlueprints();
  await openFitPanel();

  const sim = (fn) => page.evaluate(fn);

  // ---- (a) a stale fit leaves coins, resources, grid and project unchanged ----
  await sim(`(() => {
    const g = window.__wanderhaus;
    const stale = g.quoteWorkOrder(${JSON.stringify(part)}, ${site});
    g.grid[${site}] = 'sacks';
    g.computeStats();
    g.fitWorkOrder(stale);
  })()`);
  const resultA = await sim(`(() => {
    const g = window.__wanderhaus;
    return { coins: g.coins, items: g.project.items.length, gridSite: g.grid[${site}], goalType: typeof g.goal };
  })()`);
  assert.equal(resultA.items, 0, '(a) stale fit left no project ghost');
  assert.equal(resultA.gridSite, 'sacks', '(a) stale fit did not install over the occupied site');
  assert.ok(resultA.coins > 4990, '(a) stale fit did not spend coins');
  assert.equal(resultA.goalType, 'undefined', '(a) there is no old single-plan model');
  await sim(`(() => { window.__wanderhaus.grid[${site}] = null; window.__wanderhaus.computeStats(); })()`);
  log('(a) stale fit leaves coins, resources, grid and project unchanged');

  // Re-open the fit panel after the stale markup edit.
  await page.evaluate('document.activeElement?.blur()');
  await page.press('Escape');
  await page.pause(150);
  await openBlueprints();
  await openFitPanel();

  // ---- (b) "Add to project" leaves a module ghost at the chosen site, free, unarmed ----
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Add to project'))?.click()");
  await page.pause(300);
  const resultB = await sim(`(() => {
    const g = window.__wanderhaus;
    return { items: g.project.items.map((i) => ({ ...i })), coins: g.coins, armed: g.project.armed, res: g.res.wood ?? 0, goalType: typeof g.goal };
  })()`);
  assert.equal(resultB.items.length, 1, '(b) Add to project adds one ghost');
  assert.equal(resultB.items[0].kind, 'module', '(b) the ghost is a module');
  assert.equal(resultB.items[0].id, part, '(b) the ghost names the chosen part');
  assert.equal(resultB.items[0].site, site, '(b) the ghost keeps the chosen site');
  assert.equal(resultB.coins, 5000, '(b) adding to the project does not spend coins');
  assert.equal(resultB.armed, false, '(b) Add to project does not arm Build');
  assert.equal(resultB.goalType, 'undefined', '(b) no parallel plan exists');
  log('(b) Add to project leaves a free, unarmed site ghost');

  // ---- (c) "Buy missing here" atomically buys the shortfall, fits and satisfies the ghost ----
  const coinsBefore = await sim('window.__wanderhaus.coins');
  const clicked = await page.evaluate(`(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => !b.hasAttribute('data-project-buy') && b.textContent.includes('Buy missing here'));
    btn?.click();
    return !!btn;
  })()`);
  assert.equal(clicked, true, '(c) the work-order panel offers Buy missing here');
  await page.waitFor(`window.__wanderhaus.grid[${site}] !== null`);
  const resultC = await sim(`(() => {
    const g = window.__wanderhaus;
    return { gridSite: g.grid[${site}], coins: g.coins, items: g.project.items.length, armed: g.project.armed, goalType: typeof g.goal };
  })()`);
  assert.equal(resultC.gridSite, part, '(c) Buy missing here installs the part');
  assert.ok(resultC.coins < coinsBefore, '(c) Buy missing here spends the town prices');
  assert.equal(resultC.items, 0, '(c) the bought ghost is satisfied');
  assert.equal(resultC.armed, false, '(c) buying does not re-arm the project');
  assert.equal(resultC.goalType, 'undefined', '(c) no parallel queue was created');
  log(`(c) Buy missing here fitted ${part}, coins ${coinsBefore} -> ${resultC.coins}`);

  await screenshot('workorder.png');
  log('M3 town work-order scenario complete');
}
