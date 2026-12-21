// M3 playtest: icon tooltips across the Project panel and the Workshop surfaces it shares.
// Run: node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/icon-tooltips.mjs
//
// The player review found no tooltips on the icons next to the Project progress bars. This
// scenario audits the shared icon primitives and the informational icons in the Project
// card (Workshop/Supplies/HUD — the card itself is also covered by project-shopping.mjs),
// the Work order panel, the Catalogue (ports, fit/rail chips, cost chips), the Inspector
// (network chips), the Spec sheet (upkeep/net chips) and the Run panel (media rows).
// Purely decorative glyphs stay aria-hidden (e.g. the Project collapse chevron).
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const SEED = 'mossy-teapot-42';
const EVIDENCE_DIR = resolve(process.cwd(), '.artifacts/m3/evidence');
const evidence = (name) => resolve(EVIDENCE_DIR, name);

export default async function ({ page, assert, screenshot, log }) {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  await page.waitFor("!!document.querySelector('h1')");
  await page.evaluate('globalThis.__wanderhausNoSave = true');
  await page.evaluate('localStorage.removeItem("wanderhaus-save-v1")');
  const href = await page.evaluate('location.href');
  await page.goto(href.split('?')[0] + '?debug=1&seed=' + SEED);
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Begin'))?.click()");
  await page.pause(500);

  const sim = (fn) => page.evaluate(fn);
  // Dock at Homeport with a little wood aboard (so HUD cargo, cost chips and the work
  // order's missing rows all have something to show) and one growth ghost in the project.
  const setup = await sim(`(() => {
    const g = window.__wanderhaus;
    const home = g.world.homeTown;
    g.legacyOn = false; g.parked = true; g.parkUntil = g.time + 1e9; g.av.idleT = 1e9;
    g.v.x = home.x; g.v.y = home.y; g.v.angle = 0; g.v.speed = 0;
    g.lastDockKey = ''; g.townT = 0; g.docked = home;
    if (!g.towns[home.key]) g.recordKnown(home);
    g.settings.autoSell = false; g.settings.returnWhenFull = false;
    for (const r of Object.keys(g.keep)) g.keep[r] = 0;
    g.townSat = {};
    g.coins = 120;
    for (const r of Object.keys(g.res)) g.res[r] = 0;
    g.res.wood = 2;
    g.project = { items: [], armed: false, paused: false };
    g.projectBlocked = null; g.lastPlaceError = null;
    const added = g.addProjectItem({ kind: 'expand', id: 'w' });
    g.computeStats(); g.relocateDriver();
    return { added, w: g.gridW, h: g.gridH, docked: g.docked?.key, wood: g.res.wood };
  })()`);
  await page.waitFor("window.__wanderhaus.nearTowns.some(t => t.key === 'home') && window.__wanderhaus.docked?.key === 'home'");
  assert.equal(setup.docked, 'home', 'the house is docked at Homeport');
  assert.equal(setup.wood, 2, 'the hold starts with 2 wood for the cost/upkeep checks');
  log('setup: ' + JSON.stringify(setup));

  // ---- HUD-only icons outside the project card: the shared primitives' default titles ----
  const hudIcons = await page.evaluate(`(() => {
    const root = document.querySelector('[data-surface="ink"]');
    const coin = root?.querySelector('[data-hud="wallet"] svg[data-icon="coin"]');
    const cargo = root?.querySelector('[data-hud="cargo"] svg[data-resource="wood"]');
    return {
      coin: { title: coin?.querySelector('title')?.textContent ?? null, aria: coin?.getAttribute('aria-label') ?? null },
      cargo: { title: cargo?.querySelector('title')?.textContent ?? null, aria: cargo?.getAttribute('aria-label') ?? null },
      cargoButtonTitle: root?.querySelector('[data-hud="cargo"]')?.getAttribute('title') ?? null,
    };
  })()`);
  assert.equal(hudIcons.coin.title, 'Coins', 'a CoinIcon without an explicit title still gets a native "Coins" tooltip');
  assert.equal(hudIcons.coin.aria, 'Coins', 'a CoinIcon keeps Coins as its accessible name');
  assert.equal(hudIcons.cargo.title, 'Wood', 'a ResourceIcon without an explicit title gets its resource name as the native tooltip');
  assert.equal(hudIcons.cargo.aria, 'Wood', 'a ResourceIcon keeps the resource name as its accessible name');
  assert.ok(/Supplies/.test(hudIcons.cargoButtonTitle || ''), 'the HUD cargo button keeps its own tooltip (' + hudIcons.cargoButtonTitle + ')');
  log('HUD primitive title defaults: ' + JSON.stringify(hudIcons));

  // ---- open the Workshop ----
  await page.evaluate("document.querySelector('[data-hud=\"workshop\"]')?.click()");
  await page.waitFor("!!document.querySelector('[data-workshop-root]')");
  await page.pause(600);
  assert.equal(await page.evaluate("!!document.querySelector('[data-workshop-root] [data-project-card]')"), true, 'the Workshop shows the shared project card');

  // ---- 1. Project card: decorative chevron vs titled header; progress rows already covered ----
  const projIcons = await page.evaluate(`(() => {
    const card = document.querySelector('[data-workshop-root] [data-project-card]');
    const target = card?.querySelector('svg[data-icon="target"]');
    const toggle = card?.querySelector('[data-project-toggle]');
    const chevron = toggle?.querySelector('svg');
    return {
      target: { title: target?.querySelector('title')?.textContent ?? null, aria: target?.getAttribute('aria-label') ?? null },
      toggle: { title: toggle?.getAttribute('title') ?? null, aria: toggle?.getAttribute('aria-label') ?? null },
      chevron: { title: chevron?.querySelector('title')?.textContent ?? null, ariaHidden: chevron?.getAttribute('aria-hidden') ?? null },
      rowTitles: [...(card?.querySelectorAll('[data-project-row]') ?? [])].map((el) => el.getAttribute('title')),
    };
  })()`);
  assert.equal(projIcons.target.title, 'Current build project', 'the Project header icon exposes a native tooltip');
  assert.equal(projIcons.target.aria, 'Current build project', 'the Project header icon keeps an accessible name');
  assert.ok(/Collapse project/.test(projIcons.toggle.title || ''), 'the collapse IconButton keeps its own tooltip');
  assert.equal(projIcons.chevron.title, null, 'the decorative collapse chevron inside the button has no duplicate tooltip');
  assert.equal(projIcons.chevron.ariaHidden, 'true', 'the decorative collapse chevron stays aria-hidden');
  assert.ok(projIcons.rowTitles.length >= 2 && projIcons.rowTitles.every((t) => !!t), 'every Project progress row carries a tooltip (' + projIcons.rowTitles.length + ' rows)');

  // ---- 2. Spec sheet: upkeep and network chips name their medium in the icon tooltip ----
  await sim("window.__wanderhaus.st.upkeep = { wood: 0.5 }; true");
  await page.evaluate("document.querySelector('[data-stat-details]')?.click()");
  await page.pause(400);
  const spec = await page.evaluate(`(() => {
    const root = document.querySelector('[data-workshop-root]');
    const chip = (title) => {
      const el = [...root.querySelectorAll('span[title]')].find((s) => s.getAttribute('title') === title);
      const svg = el?.querySelector('svg');
      return el ? { title: el.getAttribute('title'), icon: svg?.getAttribute('data-icon') ?? svg?.getAttribute('data-resource') ?? null, iconTitle: svg?.querySelector('title')?.textContent ?? null, aria: svg?.getAttribute('aria-label') ?? null } : null;
    };
    const chips = [...root.querySelectorAll('span[title]')].filter((s) => /upkeep|network:/.test(s.getAttribute('title') || '')).map((s) => {
      const svg = s.querySelector('svg');
      return { title: s.getAttribute('title'), icon: svg?.getAttribute('data-icon') ?? null, iconTitle: svg?.querySelector('title')?.textContent ?? null };
    });
    return { upkeep: chip('Wood upkeep: 30.0/min'), chips };
  })()`);
  assert.ok(spec.upkeep, 'the Spec sheet upkeep chip exists for the mocked wood upkeep');
  assert.equal(spec.upkeep.icon, 'wood', 'the upkeep chip renders the wood glyph');
  assert.equal(spec.upkeep.iconTitle, 'Wood upkeep: 30.0/min', 'the upkeep icon <title> names the resource and rate');
  assert.equal(spec.upkeep.aria, 'Wood', 'the upkeep icon keeps the resource name as its accessible name');
  const netChips = spec.chips.filter((c) => / network:/.test(c.title || ''));
  assert.equal(netChips.length, 3, 'the Spec sheet shows Power, Heat and Fuel network chips');
  for (const c of netChips) {
    assert.ok(/^(Power|Heat|Fuel) network:/.test(c.title), 'a network chip title names its medium (' + c.title + ')');
    assert.equal(c.iconTitle, c.title, 'the network chip icon <title> matches its chip tooltip (' + c.title + ')');
  }
  await screenshot(evidence('icon-tooltips-spec-sheet.png'));
  await page.evaluate("document.querySelector('[data-stat-details]')?.click()");
  await page.pause(300);

  // ---- 3. Run panel: every supply/demand row names the medium + numbers ----
  await page.evaluate("document.querySelector('[data-workshop-root] [data-run]')?.click()");
  await page.pause(500);
  const run = await page.evaluate(`(() => {
    const panel = document.querySelector('[data-run-panel]');
    return [...(panel?.querySelectorAll('[data-run-media]') ?? [])].map((el) => {
      const svg = el.querySelector('svg');
      const bar = el.querySelector('.ui-progress-bar');
      return {
        media: el.getAttribute('data-run-media'),
        label: el.getAttribute('aria-label'),
        title: el.getAttribute('title'),
        icon: svg?.getAttribute('data-icon') ?? null,
        iconTitle: svg?.querySelector('title')?.textContent ?? null,
        barTitle: bar?.closest('[title]')?.getAttribute('title') ?? null,
      };
    });
  })()`);
  assert.equal(run.length, 3, 'the Run panel lists Power, Heat and Fuel rows');
  for (const row of run) {
    assert.ok(/^(Power|Heat|Fuel): [\d.]+ supply \/ [\d.]+ demand — (covered|short of supply)$/.test(row.title || ''), 'the Run row tooltip names medium and supply/demand (' + row.title + ')');
    assert.equal(row.iconTitle, row.title, 'the Run row icon <title> repeats the row tooltip');
    assert.equal(row.barTitle, row.title, 'the Run row progress bar inherits the row tooltip');
    assert.equal(row.icon, row.media, 'the Run row still draws its medium icon');
  }
  await screenshot(evidence('icon-tooltips-run-panel.png'));
  await page.evaluate("document.querySelector('[data-run-close]')?.click()");
  await page.pause(300);

  // ---- 4. Inspector: the network chip names the medium on the icon itself ----
  const pt = await page.evaluate("window.__wanderhausDebug.workbenchPoint(5, 2)");
  await page.evaluate(`(() => { const cv = document.querySelector('canvas.cursor-pointer'); cv.dispatchEvent(new MouseEvent('mousemove', { clientX: ${pt.clientX}, clientY: ${pt.clientY}, bubbles: true })); })()`);
  await page.pause(150);
  await page.evaluate(`(() => { const cv = document.querySelector('canvas.cursor-pointer'); cv.dispatchEvent(new MouseEvent('click', { clientX: ${pt.clientX}, clientY: ${pt.clientY}, bubbles: true })); })()`);
  await page.pause(400);
  const inspector = await page.evaluate(`(() => {
    const probe = window.__wanderhausDebug.workshopProbe();
    const card = document.querySelector('[data-inspector]');
    const chips = [...(card?.querySelectorAll('span[title]') ?? [])].map((el) => {
      const svg = el.querySelector('svg');
      return { title: el.getAttribute('title'), icon: svg?.getAttribute('data-icon') ?? null, iconTitle: svg?.querySelector('title')?.textContent ?? null, aria: svg?.getAttribute('aria-label') ?? null };
    });
    return { selection: probe?.selection, chips };
  })()`);
  assert.equal(inspector.selection, 'part', 'clicking the fitted Claw Arm selects it for the Inspector');
  const netChip = inspector.chips.find((c) => /^Power network:/.test(c.title || ''));
  assert.ok(netChip, 'the selected part has a Power network chip');
  assert.equal(netChip.icon, 'power', 'the network chip still draws the power glyph');
  assert.equal(netChip.iconTitle, netChip.title, 'the network chip icon <title> names the network and status');
  assert.equal(netChip.aria, netChip.title, 'the network chip icon carries the same accessible name');
  assert.ok(inspector.chips.some((c) => /port on the .* edge of the footprint/.test(c.title || '')), 'port chips keep a surrounding tooltip even though the port glyph itself is decorative');
  await screenshot(evidence('icon-tooltips-inspector.png'));

  // Escape clears the selection so the catalogue comes back.
  await page.press('Escape');
  await page.pause(400);
  assert.equal(await page.evaluate("window.__wanderhausDebug.workshopProbe()?.selection"), 'none', 'Escape clears the selection');
  assert.equal(await page.evaluate("!!document.querySelector('[data-part=\"loom\"]')"), true, 'the catalogue is visible again');

  // ---- 5. Catalogue hover slip: the port icon names the medium and direction ----
  await page.evaluate(`(() => { const el = document.querySelector('[data-part="loom"]'); el?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); el?.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true })); })()`);
  await page.pause(400);
  const slip = await page.evaluate(`(() => {
    const card = document.querySelector('[data-part-hover]');
    const port = [...(card?.querySelectorAll('[title]') ?? [])].find((el) => /^Power ports:/.test(el.getAttribute('title') || ''));
    const svg = port?.querySelector('svg');
    return {
      found: !!card,
      text: card?.innerText ?? '',
      portTitle: port?.getAttribute('title') ?? null,
      iconTitle: svg?.querySelector('title')?.textContent ?? null,
      icon: svg?.getAttribute('data-icon') ?? null,
    };
  })()`);
  assert.equal(slip.found, true, 'hovering the Loom card shows the hover slip');
  assert.ok(/PORTS/i.test(slip.text), 'the hover slip lists the ports (' + slip.text.replace(/\n/g, ' | ').slice(0, 80) + ')');
  assert.equal(slip.portTitle, 'Power ports: 4 in', 'the port group tooltip names the medium, count and direction');
  assert.equal(slip.iconTitle, slip.portTitle, 'the port icon <title> repeats the port group tooltip');
  assert.equal(slip.icon, 'power', 'the port icon still draws the power glyph');

  // ---- 6. Catalogue site focus: "fits here" / "needs a rail" explain themselves ----
  await page.evaluate(`(() => { const el = document.querySelector('[data-part="loom"]'); el?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true })); el?.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true })); })()`);
  await page.pause(200);
  const bay = await page.evaluate("window.__wanderhausDebug.workbenchPoint(1, 1)");
  await page.evaluate(`(() => { const cv = document.querySelector('canvas.cursor-pointer'); cv.dispatchEvent(new MouseEvent('click', { clientX: ${bay.clientX}, clientY: ${bay.clientY}, bubbles: true })); })()`);
  await page.pause(400);
  const fitChips = await page.evaluate(`(() => {
    const read = (id) => {
      const card = document.querySelector('[data-part="' + id + '"]');
      const el = [...(card?.querySelectorAll('span[title]') ?? [])].find((s) => /hull edge|focused fitting site|already planned/i.test(s.getAttribute('title') || ''));
      return { text: (card?.innerText || '').replace(/\\s+/g, ' ').slice(0, 120), title: el?.getAttribute('title') ?? null };
    };
    const plantCost = document.querySelector('[data-part="plant"] [data-cost-entry="wood"]');
    const plantIcon = plantCost?.querySelector('svg');
    return {
      rail: read('claw'),
      fits: read('bunk'),
      plantCost: {
        title: plantCost?.getAttribute('title') ?? null,
        iconTitle: plantIcon?.querySelector('title')?.textContent ?? null,
        icon: plantIcon?.getAttribute('data-resource') ?? null,
        aria: plantIcon?.getAttribute('aria-label') ?? null,
      },
      banner: document.body.innerText.includes('Fitting at'),
    };
  })()`);
  assert.equal(fitChips.banner, true, 'clicking an empty bay focuses a fitting site');
  assert.ok(/needs a rail/.test(fitChips.rail.text), 'an exterior part on an interior bay still says needs a rail');
  assert.equal(fitChips.rail.title, "This part must sit on the hull edge — pick a site on the home's outer rim.", 'the needs-a-rail chip explains what a hull-edge site is');
  assert.ok(/fits here/.test(fitChips.fits.text), 'a floor part on an interior bay still says fits here');
  assert.equal(fitChips.fits.title, 'Fits the focused fitting site.', 'the fits-here chip explains the focused site');
  assert.ok(/Wood: 2 \/ 4/.test(fitChips.plantCost.title || ''), 'the catalogue cost chip names Wood have/need (' + fitChips.plantCost.title + ')');
  assert.equal(fitChips.plantCost.iconTitle, fitChips.plantCost.title, 'the catalogue cost chip wood icon <title> matches its tooltip');
  assert.equal(fitChips.plantCost.icon, 'wood', 'the catalogue cost chip still draws the wood glyph');
  assert.equal(fitChips.plantCost.aria, 'Wood', 'the catalogue cost chip icon keeps Wood as its accessible name');
  await screenshot(evidence('icon-tooltips-catalogue.png'));
  // clear the fitting focus
  await page.evaluate("[...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('Clear fitting'))?.click()");
  await page.pause(300);

  // ---- 7. Work order panel: resource, coin and buy-button tooltips ----
  await page.evaluate("document.querySelector('[data-part=\"plant\"] [aria-label^=\"Details\"]')?.click()");
  await page.pause(350);
  const fitBtn = await page.evaluate(`(() => { const b = document.querySelector('[data-part="plant"] [data-fit]'); return { found: !!b, title: b?.getAttribute('title') ?? null }; })()`);
  assert.equal(fitBtn.found, true, 'a known module detail offers Fit to my caravan while docked');
  assert.ok(/buy the missing materials and fit/.test(fitBtn.title || ''), 'the fit button title explains buy-and-fit / add-to-project (' + fitBtn.title + ')');
  await page.evaluate("document.querySelector('[data-part=\"plant\"] [data-fit]')?.click()");
  await page.pause(500);
  const wo = await page.evaluate(`(() => {
    const panel = document.querySelector('[data-work-order]');
    if (!panel) return null;
    const missing = [...panel.querySelectorAll('[data-workorder-missing]')].map((el) => {
      const svgs = [...el.querySelectorAll('svg')];
      return {
        r: el.getAttribute('data-workorder-missing'),
        title: el.getAttribute('title'),
        res: svgs.filter((s) => s.getAttribute('data-resource')).map((s) => ({ icon: s.getAttribute('data-resource'), title: s.querySelector('title')?.textContent ?? null, aria: s.getAttribute('aria-label') ?? null })),
        coins: svgs.filter((s) => s.getAttribute('data-icon') === 'coin').map((s) => ({ title: s.querySelector('title')?.textContent ?? null, aria: s.getAttribute('aria-label') ?? null })),
      };
    });
    const coins = [...panel.querySelectorAll('svg[data-icon="coin"]')].map((s) => ({ title: s.querySelector('title')?.textContent ?? null, aria: s.getAttribute('aria-label') ?? null }));
    const buy = panel.querySelector('[data-workorder-buy]');
    const add = [...panel.querySelectorAll('button')].find((b) => (b.textContent || '').includes('Add to project'));
    return {
      text: panel.innerText.replace(/\\s+/g, ' '),
      missing,
      coins,
      buy: { title: buy?.getAttribute('title') ?? null, text: (buy?.textContent || '').trim(), coinTitle: buy?.querySelector('svg[data-icon="coin"] title')?.textContent ?? null },
      addTitle: add?.getAttribute('title') ?? null,
    };
  })()`);
  assert.ok(wo, 'Fit to my caravan opens the Work order panel');
  assert.equal(wo.missing.length, 2, 'the work order lists both missing materials (2 wood, 4 fibre)');
  for (const row of wo.missing) {
    assert.ok(/(Wood|Fiber): [\d.]+ aboard \/ [\d.]+ needed — buying [\d.]+ here at [\d.]+ coins each/.test(row.title || ''), 'a missing-materials row tooltip names the resource, have/need and town price (' + row.title + ')');
    const res = row.res[0];
    assert.equal(res.title, row.title, 'the missing-materials resource icon <title> matches its row tooltip');
    assert.ok(['Wood', 'Fiber'].includes(res.aria || ''), 'the missing-materials icon keeps its resource accessible name (' + res.aria + ')');
    assert.ok(row.coins.length === 1 && /coins each at Homeport/.test(row.coins[0].title || ''), 'the per-unit coin icon tooltip names the price and town (' + (row.coins[0]?.title || '') + ')');
    assert.equal(row.coins[0].aria, 'Coins', 'the per-unit coin icon keeps Coins as its accessible name');
  }
  assert.ok(wo.coins.length >= 4, 'the work order renders coin glyphs for the rows, total, buy-here line and buy button (' + wo.coins.length + ')');
  for (const c of wo.coins) {
    assert.ok(!!c.title && c.title.length > 0, 'every coin icon in the work order has a tooltip');
    assert.equal(c.aria, 'Coins', 'every coin icon in the work order keeps Coins as its accessible name');
  }
  assert.ok(wo.coins.some((c) => /coins to buy the missing materials and fit now/.test(c.title || '')), 'the Total to fit coin icon names what the price buys');
  assert.ok(wo.coins.some((c) => /coins for [\d.]+ missing unit/.test(c.title || '')), 'the Buy here coin icon names the units and price');
  assert.ok(/Buy-and-fit: buy the missing materials at this town's prices and fit the part now\./.test(wo.buy.title || ''), 'the buy button title explains buy-and-fit (' + wo.buy.title + ')');
  assert.ok(/\d+ coins for the missing materials and fit/.test(wo.buy.coinTitle || ''), 'the buy button coin icon names the price and what it buys (' + wo.buy.coinTitle + ')');
  assert.ok(/Add a project ghost at this site/.test(wo.addTitle || ''), 'Add to project keeps its own tooltip (' + wo.addTitle + ')');
  assert.ok(/Missing materials/.test(wo.text) && /Total to fit now/.test(wo.text), 'the work order flow keeps its missing-materials quote and total');
  await screenshot(evidence('icon-tooltips-work-order.png'));

  log('Icon tooltips verified: primitives, HUD defaults, Project card, Spec sheet, Run panel, Inspector, Catalogue (ports/fit/cost) and Work order');
}
