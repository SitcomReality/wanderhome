// Workstream 4: journal filters/sort/grouping, remembered panel state, pin/hide towns,
// and the simulation-side best-known buy/sell intel shown as chips in Supplies.
export default async function ({ page, assert, screenshot, log }) {
  await page.waitFor("!!document.querySelector('h1')");
  await page.evaluate('globalThis.__wanderhausNoSave = true');
  await page.evaluate('localStorage.removeItem("wanderhaus-save-v1");');
  const href = await page.evaluate('location.href');
  await page.goto(href.split('?')[0] + '?debug=1');
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Begin'))?.click()");
  await page.pause(400);

  // Seed a few dozen real towns so the journal is long enough to paginate and group.
  const setup = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const home = g.world.homeTown;
    g.parked = true; g.parkUntil = g.time + 999;
    // Stay on the open road so B opens the travel journal, not a town's tabs.
    g.v.x = home.x + 600; g.v.y = home.y; g.docked = null; g.lastDockKey = '';
    const towns = [];
    if (!g.towns[home.key]) g.recordKnown(home);
    towns.push({ key: home.key, name: home.name, biome: home.biome, tier: home.tier, wealth: 0 });
    for (let ry = -6; ry <= 6; ry++) for (let rx = -6; rx <= 6; rx++) {
      if (rx === 0 && ry === 0) continue;
      const t = g.world.townInRegion(rx, ry);
      if (!t) continue;
      g.recordKnown(t);
      towns.push({ key: t.key, name: t.name, biome: t.biome, tier: t.tier, wealth: 0 });
    }
    // A deliberately rich target town for the prosperity sort/filter.
    const target = towns.find(t => t.key !== 'home');
    if (target) g.townWealth[target.key] = 100;
    return { count: towns.length, target, homeKey: home.key, homeName: home.name };
  })()`);
  log('seeded ' + setup.count + ' towns');
  assert.ok(setup.count > 40, 'journal should have more than 40 known towns for pagination');

  // ---- simulation intel ----
  const intel = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const r = 'wood';
    let bestSell = null, secondSell = null, bestBuy = null;
    for (const [key, kt] of Object.entries(g.towns)) {
      const p = kt.sell[r];
      if (bestSell === null || p > bestSell.price) { secondSell = bestSell; bestSell = { key, name: kt.name, price: p }; }
      else if (secondSell === null || p > secondSell.price) secondSell = { key, name: kt.name, price: p };
      const bp = Math.ceil(kt.sell[r] * 1.3);
      if (bestBuy === null || bp < bestBuy.price) bestBuy = { key, name: kt.name, price: bp };
    }
    const gotSell = g.bestSell(r);
    const gotBuy = g.bestBuy(r);
    const exclude = g.bestSell(r, bestSell.key);
    return { bestSell, gotSell, gotBuy, bestBuy, exclude, secondSell };
  })()`);
  assert.equal(intel.gotSell?.key, intel.bestSell.key, 'bestSell finds the highest known sell price');
  assert.equal(intel.gotSell?.price, intel.bestSell.price, 'bestSell carries the price');
  assert.equal(intel.gotBuy?.key, intel.bestBuy.key, 'bestBuy finds the lowest known buy price');
  assert.equal(intel.gotBuy?.price, intel.bestBuy.price, 'bestBuy carries the price');
  if (intel.secondSell) {
    assert.equal(intel.exclude?.key, intel.secondSell.key, 'bestSell excluding the best key returns the second best');
  }
  log(`intel best sell ${intel.gotSell?.name} ${intel.gotSell?.price.toFixed(1)}, buy ${intel.gotBuy?.name} ${intel.gotBuy?.price}`);

  // ---- open the journal and check pagination/grouping ----
  await page.press('KeyB');
  await page.waitFor("document.body.innerText.includes('Travel Journal')");
  assert.equal(await page.evaluate('!!document.querySelector(\'input[aria-label="Search towns by name"]\')'), true, 'journal has a labelled name search');
  assert.equal(await page.evaluate('!!document.querySelector(\'select[aria-label="Sort towns"]\')'), true, 'journal has a labelled sort control');
  const pageCount = await page.evaluate(`document.body.innerText.match(/Page (\\d+) \\/ (\\d+)/)?.slice(1).map(Number) || null`);
  assert.ok(pageCount && pageCount[1] > 1, 'journal paginates more than 40 towns');

  const setInput = async (selector, value) => page.evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  const setSelect = async (selector, value) => page.evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  const townCount = async () => page.evaluate(`(() => {
    const m = document.body.innerText.match(/(\\d+) of (\\d+) town/);
    return m ? { shown: Number(m[1]), total: Number(m[2]) } : null;
  })()`);

  // search by name
  await setInput('input[aria-label="Search towns by name"]', setup.homeName);
  await page.pause(150);
  const searched = await townCount();
  assert.equal(searched?.shown, 1, 'name search narrows to Homeport');
  assert.ok((await page.text('body')).includes(setup.homeName), 'Homeport row remains after search');
  assert.equal(await page.evaluate('!!document.querySelector(\'button[aria-label="Pin Homeport"]\')'), true, 'Homeport row has a labelled pin button');
  // clear search again
  await setInput('input[aria-label="Search towns by name"]', '');
  await page.pause(150);

  // pin Homeport, then filter to pinned
  await page.evaluate("document.querySelector('button[aria-label=\"Pin Homeport\"]')?.click()");
  await page.pause(100);
  assert.ok(await page.evaluate("window.__wanderhaus.townPins.includes('home')"), 'pinning adds the town key');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Pinned'))?.click()");
  await page.pause(150);
  const pinnedCount = await townCount();
  assert.equal(pinnedCount?.shown, 1, 'Pinned filter shows only pinned towns');
  // unpin and clear the filter
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Pinned')?.click()");
  await page.pause(100);
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Clear filters'))?.click()");
  await page.pause(150);

  // prosperity sort: the target town with wealth 100 comes first
  await setSelect('select[aria-label="Sort towns"]', 'prosperity');
  await page.pause(150);
  const firstTown = await page.evaluate(`(() => {
    for (const tr of document.querySelectorAll('tbody tr')) {
      if (tr.querySelector('button[aria-label^="Pin "], button[aria-label^="Unpin "]')) return tr.querySelector('td')?.innerText ?? '';
    }
    return '';
  })()`);
  assert.ok(firstTown.includes(setup.target?.name ?? ''), 'sorting by prosperity puts the richest town first');

  // pin/hide + show hidden
  const targetName = setup.target?.name;
  const targetKey = setup.target?.key;
  await page.evaluate(`document.querySelector('button[aria-label=${JSON.stringify('Hide ' + targetName)}]')?.click()`);
  await page.pause(150);
  assert.ok(await page.evaluate(`window.__wanderhaus.townHidden.includes(${JSON.stringify(targetKey)})`), 'hide adds the town key');
  assert.equal(await page.evaluate(`!!document.querySelector('button[aria-label=${JSON.stringify('Hide ' + targetName)}]')`), false, 'hidden town row leaves the journal');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Show hidden'))?.click()");
  await page.pause(150);
  assert.equal(await page.evaluate(`!!document.querySelector('button[aria-label=${JSON.stringify('Unhide ' + targetName)}]')`), true, 'Show hidden reveals the hidden town with an Unhide action');
  await page.evaluate(`document.querySelector('button[aria-label=${JSON.stringify('Unhide ' + targetName)}]')?.click()`);
  await page.pause(150);
  assert.equal(await page.evaluate(`window.__wanderhaus.townHidden.includes(${JSON.stringify(targetKey)})`), false, 'unhide restores the town');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Show hidden'))?.click()");
  await page.pause(100);

  // remembered prefs across close/reopen
  await setInput('input[aria-label="Search towns by name"]', 'Home');
  await setSelect('select[aria-label="Sort towns"]', 'name');
  await page.pause(150);
  await page.evaluate('document.activeElement?.blur()');
  await page.press('Escape');
  await page.pause(200);
  await page.press('KeyB');
  await page.waitFor("document.body.innerText.includes('Travel Journal')");
  assert.equal(await page.evaluate('document.querySelector(\'input[aria-label="Search towns by name"]\').value'), 'Home', 'journal search is remembered');
  assert.equal(await page.evaluate('document.querySelector(\'select[aria-label="Sort towns"]\').value'), 'name', 'journal sort is remembered');
  await screenshot('journal.png');

  // Stores best-known chips
  await page.evaluate('document.activeElement?.blur()');
  await page.press('Escape');
  await page.pause(150);
  await page.press('KeyI');
  await page.waitFor("document.body.innerText.includes('Supplies & Plans')");
  const chip = await page.evaluate(`(() => {
    const b = document.querySelector('button[title^="Best known place to sell"]');
    return b ? { text: b.innerText, title: b.title } : null;
  })()`);
  assert.ok(chip, 'Supplies shows a best-sell chip');
  assert.ok(chip.text.startsWith('Sell'), 'the best-sell chip is labelled');
  log('supplies chip: ' + chip.text);
  await screenshot('supplies-intel.png');

  // save/reload: pins, hidden, remembered prefs survive
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.townPins = ['home', ${JSON.stringify(targetKey)}];
    g.townHidden = [${JSON.stringify(targetKey)}];
    g.uiPrefs.town = { ...(g.uiPrefs.town ?? {}), tab: 'journal', query: 'Home', sort: 'name', page: 1 };
    globalThis.__wanderhausNoSave = false;
    g.save();
    globalThis.__wanderhausNoSave = true;
  })()`);
  await page.reload();
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Continue journey'))?.click()");
  await page.waitFor('window.__wanderhaus?.legacyOn === true');
  await page.pause(300);
  const restored = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    return { pins: g.townPins, hidden: g.townHidden, prefs: g.uiPrefs.town, saveV: JSON.parse(localStorage.getItem('wanderhaus-save-v1') || '{}').v };
  })()`);
  assert.ok(restored.pins.includes('home'), 'pinned towns survive reload');
  assert.ok(restored.hidden.includes(targetKey), 'hidden towns survive reload');
  assert.equal(restored.prefs.query, 'Home', 'journal query survives reload');
  assert.equal(restored.prefs.sort, 'name', 'journal sort survives reload');
  assert.equal(restored.prefs.page, 1, 'journal page survives reload');
  assert.equal(restored.saveV, 10, 'run save version bumped to 10');
  await page.press('KeyB');
  await page.waitFor("document.body.innerText.includes('Travel Journal')");
  assert.equal(await page.evaluate('document.querySelector(\'input[aria-label="Search towns by name"]\').value'), 'Home', 'remembered search restored after reload');
  log('journal, intel, pin/hide and prefs verified');
}
