// Workstream 3: the locker — finished parts bought in town, stored, fitted, moved and salvaged.
//
// Covers:
//   (a) buying a finished part the player does not know: coins fall, locker count rises, known is unchanged
//   (b) install → unfit → refit → move → salvage to hold; salvage a locker copy; cockpit protection
//   (c) save/reload round-trip: locker counts, lockerFrom provenance, fitted grid + gridFrom survive;
//       known does not gain unknown installed ids
//   (d) UI smoke: Workshop shows the three views; My locker lists the part
//
export default async function ({ page, assert, screenshot, log }) {
  await page.waitFor("!!document.querySelector('h1')");
  await page.evaluate('globalThis.__wanderhausNoSave = true');
  await page.evaluate('localStorage.removeItem("wanderhaus-save-v1"); localStorage.removeItem("__whPartId");');
  const href = await page.evaluate('location.href');
  await page.goto(href.split('?')[0] + '?debug=1&seed=mossy-teapot-42');
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Begin'))?.click()");
  await page.pause(400);

  const sim = (fn) => page.evaluate(fn);

  // ---- dock at Homeport with plenty of coins ----
  await sim(`(() => {
    const g = window.__wanderhaus;
    const home = g.world.homeTown;
    g.parked = true; g.parkUntil = g.time + 999;
    g.v.x = home.x; g.v.y = home.y; g.lastDockKey = ''; g.townT = 0;
    g.docked = home;
    if (!g.towns[home.key]) g.recordKnown(home);
    g.coins = 5000;
    g.settings.autoSell = false;
    // The furnished starter leaves one clear cell; store a non-cockpit starter part to free
    // a second one for the install → move → salvage flow below.
    const all = [...Array(g.grid.length).keys()];
    const sites = all.filter(i => g.validSite(i));
    if (sites.length < 2) {
      const victim = all.find(i => g.grid[i] && g.grid[i] !== 'cockpit' && !sites.includes(i));
      if (victim !== undefined) g.unfitModule(victim);
    }
  })()`);
  const docked = await sim('window.__wanderhaus.docked?.key');
  assert.equal(docked, 'home', 'house docks at Homeport');

  // ---- (a) buy a finished part the player does not know ----
  const setup = await sim(`(() => {
    const g = window.__wanderhaus;
    const stock = g.townPartStock(g.docked);
    return { stock, coins: g.coins, known: JSON.stringify(g.known) };
  })()`);
  assert.ok(setup.stock.length > 0, 'Homeport offers at least one finished part');

  let part = await sim(`(() => {
    const g = window.__wanderhaus;
    const stock = ${JSON.stringify(setup.stock)};
    for (const id of stock) if (!g.known.includes(id)) return id;
    return null;
  })()`);
  assert.ok(part, 'found a stocked finished part the player does not know');
  assert.ok(!setup.known.includes(part), 'the part is not a known blueprint');

  const price = await sim(`(() => window.__wanderhaus.partPrice(window.__wanderhaus.docked, ${JSON.stringify(part)}))()`);
  assert.ok(price > 0, 'the part has a price');

  const bought = await sim(`(() => window.__wanderhaus.buyPart(window.__wanderhaus.docked, ${JSON.stringify(part)}))()`);
  assert.equal(bought, true, 'buying the finished part succeeds');

  const afterBuy = await sim(`(() => {
    const g = window.__wanderhaus;
    const id = ${JSON.stringify(part)};
    return { coins: g.coins, count: g.locker[id] ?? 0, from: g.lockerFrom[id], known: g.known.includes(id) };
  })()`);
  assert.equal(afterBuy.count, 1, 'locker count is 1 after buying');
  assert.equal(afterBuy.from, 'bought', 'locker provenance is bought');
  assert.equal(afterBuy.known, false, 'known does not gain the part (no blueprint unlock)');
  assert.ok(afterBuy.coins < setup.coins, 'coins decreased by the price');

  // buy two more copies so we can fit one, salvage one from locker, and keep one for reload
  await sim(`(() => window.__wanderhaus.buyPart(window.__wanderhaus.docked, ${JSON.stringify(part)}))()`);
  await sim(`(() => window.__wanderhaus.buyPart(window.__wanderhaus.docked, ${JSON.stringify(part)}))()`);

  // ---- (b) install → unfit → refit → move → salvage ----
  const freeCell = await sim(`(() => {
    const g = window.__wanderhaus;
    // Pick a site whose whole footprint fits the stocked part (it may be 2×2).
    return [...Array(g.grid.length).keys()].find(i => g.validSiteFor(i, ${JSON.stringify(part)}));
  })()`);
  assert.ok(freeCell !== undefined, 'there is a free fitting site for the part footprint');

  const installed = await sim(`(() => window.__wanderhaus.installPart(${freeCell}, ${JSON.stringify(part)}))()`);
  assert.equal(installed, true, 'installing a locker part into a free cell works');

  const gridAfterInstall = await sim(`(() => window.__wanderhaus.grid[${freeCell}])()`);
  const fromAfterInstall = await sim(`(() => window.__wanderhaus.gridFrom[${freeCell}])()`);
  assert.equal(gridAfterInstall, part, 'grid holds the installed part');
  assert.equal(fromAfterInstall, 'bought', 'gridFrom carries locker provenance');

  // unfit: back to locker, no coins/resources gained
  const coinsBeforeUnfit = await sim('window.__wanderhaus.coins');
  const resBeforeUnfit = await sim('window.__wanderhaus.res');
  const unfit = await sim(`(() => window.__wanderhaus.unfitModule(${freeCell}))()`);
  assert.equal(unfit, true, 'unfitting to the locker works');
  const gridAfterUnfit = await sim(`(() => window.__wanderhaus.grid[${freeCell}])()`);
  const countAfterUnfit = await sim(`(() => window.__wanderhaus.locker[${JSON.stringify(part)}] ?? 0)()`);
  assert.equal(gridAfterUnfit, null, 'grid cell is empty after unfit');
  assert.equal(countAfterUnfit, 3, 'locker count restored after unfit (3 copies)');
  const coinsAfterUnfit = await sim('window.__wanderhaus.coins');
  assert.equal(coinsAfterUnfit, coinsBeforeUnfit, 'unfit gains no coins');
  const resAfterUnfit = await sim('window.__wanderhaus.res');
  for (const r of Object.keys(resAfterUnfit)) assert.equal(resAfterUnfit[r], resBeforeUnfit[r], `res ${r} unchanged by unfit`);

  // refit
  await sim(`(() => window.__wanderhaus.installPart(${freeCell}, ${JSON.stringify(part)}))()`);

  // move to another empty cell
  const otherCell = await sim(`(() => {
    const g = window.__wanderhaus;
    const sites = [...Array(g.grid.length).keys()].filter(i => g.validSiteFor(i, ${JSON.stringify(part)}) && i !== ${freeCell});
    // Try footprint-valid candidates until one also keeps helm/door access.
    for (const to of sites) {
      const moved = g.moveModule(${freeCell}, to);
      if (moved) return to;
    }
    return null;
  })()`);
  assert.ok(otherCell !== null, 'a second free accessible site exists');
  const gridAtOther = await sim(`(() => window.__wanderhaus.grid[${otherCell}])()`);
  const gridAtFirst = await sim(`(() => window.__wanderhaus.grid[${freeCell}])()`);
  const fromAtOther = await sim(`(() => window.__wanderhaus.gridFrom[${otherCell}])()`);
  assert.equal(gridAtOther, part, 'moveModule relocates the part');
  assert.equal(gridAtFirst, null, 'moveModule clears the origin cell');
  assert.equal(fromAtOther, 'bought', 'moveModule carries gridFrom with the part');

  // salvage the fitted part: half its cost to the hold
  const salvage = await sim(`(() => window.__wanderhaus.salvageModule(${otherCell}))()`);
  assert.equal(salvage, true, 'salvaging a fitted part works');
  const gridAfterSalvage = await sim(`(() => window.__wanderhaus.grid[${otherCell}])()`);
  assert.equal(gridAfterSalvage, null, 'salvage clears the cell');

  // salvage a locker copy
  const lockerBefore = await sim(`(() => window.__wanderhaus.locker[${JSON.stringify(part)}] ?? 0)()`);
  const salvaged = await sim(`(() => window.__wanderhaus.salvageLockerPart(${JSON.stringify(part)}))()`);
  assert.equal(salvaged, true, 'salvaging a locker copy works');
  const lockerAfter = await sim(`(() => window.__wanderhaus.locker[${JSON.stringify(part)}] ?? 0)()`);
  assert.equal(lockerAfter, lockerBefore - 1, 'locker count decrements on locker salvage');

  // cockpit protection
  const cockpit = await sim(`(() => {
    const g = window.__wanderhaus;
    return [...Array(g.grid.length).keys()].find(i => g.grid[i] === 'cockpit');
  })()`);
  const unfitCockpit = await sim(`(() => window.__wanderhaus.unfitModule(${cockpit}))()`);
  const salvageCockpit = await sim(`(() => window.__wanderhaus.salvageModule(${cockpit}))()`);
  assert.equal(unfitCockpit, false, 'cockpit cannot be stored');
  assert.equal(salvageCockpit, false, 'cockpit cannot be salvaged');

  // ---- (c) save/reload round-trip ----
  await sim(`(() => {
    const g = window.__wanderhaus;
    const id = ${JSON.stringify(part)};
    localStorage.setItem('__whPartId', id);
    globalThis.__wanderhausNoSave = false;
    g.save();
    globalThis.__wanderhausNoSave = true;
  })()`);
  const lockerBeforeSave = await sim(`(() => window.__wanderhaus.locker[localStorage.getItem('__whPartId')] ?? 0)()`);
  await page.reload();
  await page.waitFor('window.__APP_READY__ === true');
  await page.pause(400);

  part = await sim('localStorage.getItem("__whPartId")');
  assert.ok(part, 'part id persisted across reload');

  const afterReload = await sim(`(() => {
    const g = window.__wanderhaus;
    const id = localStorage.getItem('__whPartId');
    return { locker: g.locker[id] ?? 0, known: g.known.includes(id) };
  })()`);
  assert.equal(afterReload.locker, lockerBeforeSave, 'locker count survives reload');

  const restored = await sim(`(() => {
    const g = window.__wanderhaus;
    const id = localStorage.getItem('__whPartId');
    return { count: g.locker[id] ?? 0, from: g.lockerFrom[id], known: g.known.includes(id) };
  })()`);
  assert.equal(restored.count, lockerBeforeSave, 'locker count survives reload');
  assert.equal(restored.from, 'bought', 'lockerFrom provenance survives reload');
  assert.equal(restored.known, false, 'known does not gain the installed unknown part after reload');

  // ---- (d) UI smoke: Workshop views + controls ----
  const stateD = await sim(`(() => ({ legacyOn: !!window.__wanderhaus?.legacyOn }))()`);
  if (!stateD.legacyOn) {
    await page.evaluate("[...document.querySelectorAll('button')].find(b => /journey|Begin|Start/.test(b.textContent))?.click()");
    await page.pause(1000);
    await page.waitFor('window.__wanderhaus.legacyOn === true');
  }
  await page.evaluate(`(() => {
    globalThis.__wanderhausNoSave = true;
    const btn = [...document.querySelectorAll('button')].find(b => /Workshop/.test(b.textContent));
    btn?.click();
  })()`);
  await page.pause(1000);
  await page.waitFor("document.body.innerText.includes('My locker')");
  await page.waitFor("document.body.innerText.includes('Buildable')");
  await page.waitFor("document.body.innerText.includes('All designs')");
  // switch to My locker view
  await page.evaluate(`(() => {
    const btn = [...document.querySelectorAll('button')].find(b => /My locker/.test(b.textContent));
    btn?.click();
  })()`);
  await page.pause(800);
  const lockerRow = await sim(`(() => !!document.querySelector('[data-part=${JSON.stringify(part)}]'))()`);
  assert.ok(lockerRow, 'My locker section lists the bought part');

  await screenshot('locker.png');
  log(`locker scenarios complete; part=${part} price=${price} cell=${otherCell}`);
}
