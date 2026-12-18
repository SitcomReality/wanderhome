// Work Stream 1: docked work order — learn a design, pick a fitting site, and fit in one
// town visit without touching Supplies / auto-sell.
export default async function ({ page, assert, screenshot, log }) {
  await page.waitFor("!!document.querySelector('h1')");
  await page.evaluate('globalThis.__wanderhausNoSave = true');
  const href = await page.evaluate('location.href');
  await page.goto(href.split('?')[0] + '?debug=1');
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Begin'))?.click()");
  await page.pause(700);

  // Dock properly at Homeport, then give the test every stock blueprint and plenty of goods.
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const home = g.world.homeTown;
    g.parked = true; g.parkUntil = g.time + 999;
    g.v.x = home.x; g.v.y = home.y; g.lastDockKey = ''; g.townT = 0;
  })()`);
  await page.pause(800);
  const docked = await page.evaluate('window.__wanderhaus.docked?.key');
  assert.equal(docked, 'home', 'house should dock at Homeport');

  const setup = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.coins = 5000;
    for (const r of Object.keys(g.res)) g.res[r] = 999;
    const stock = g.townStock(g.docked);
    for (const id of stock) if (!g.known.includes(id)) g.known.push(id);
    return { stock, sites: [...Array(g.gridW * g.gridH).keys()].filter(i => g.validSite(i)) };
  })()`);
  assert.ok(setup.stock.length > 0, 'Homeport should stock blueprints');
  assert.ok(setup.sites.length > 0, 'there should be a free fitting site');

  // Open the town panel (docked → Blueprints tab) and enter a work order.
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('🏘️ Town'))?.click()");
  await page.waitFor("document.body.innerText.toUpperCase().includes('BLUEPRINTS')");
  await page.waitFor("document.body.innerText.includes('Fit to my caravan')");
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Fit to my caravan'))?.click()");
  await page.waitFor("document.body.innerText.includes('fitting site')");

  // Pick the first free fitting site by its displayed name.
  const site = setup.sites[0];
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const name = g.siteName(${JSON.stringify(site)});
    const btn = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === name);
    btn?.click();
  })()`);
  await page.pause(150);

  const before = await page.evaluate('window.__wanderhaus.grid.slice()');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Buy missing & fit'))?.click()");
  await page.pause(300);

  const result = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    return { fitted: g.grid[${JSON.stringify(site)}], goal: g.goal, coins: g.coins };
  })()`);
  assert.ok(!!result.fitted, 'a part should be fitted at the chosen site');
  assert.ok(before[site] === null, 'the chosen site was empty before the fit');
  assert.equal(result.goal, null, 'the work order goal should clear on fit');
  await screenshot('workorder-fit.png');
  log(`work order fitted ${result.fitted} at site ${site}`);
}
