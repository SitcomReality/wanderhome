// M3 second playtest: icon tooltips across the whole interface.
// Run: node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/icon-tooltips.mjs
//
// The player review found no tooltips on the icons next to the Project progress bars, then
// asked that icons in the UI always have tooltips. This scenario does two things:
//  1. an automated audit of every main surface (title, HUD, Workshop + every sub-panel,
//     Supplies, Town's three tabs, Settings, Memories, Family, command palette): every
//     visible SVG must carry a native tooltip/accessible name on itself/its control, or be
//     explicitly aria-hidden as decorative; every icon-only/symbol-only button must carry a
//     title or aria-label. This catches raw SVGs and lost primitives.
//  2. targeted assertions for the informational glyphs the primitives cannot judge on
//     their own: resource/coin glyphs in the HUD, VehiclePanel stat glyphs, the minimap
//     legend, PartTraits chips, the Work order, Catalogue, Inspector, network panel, and the
//     emoji-era screens (Supplies/Market tables, journal, title, palette, settings, family).
//
// The minimap legend stays compact (Town/Wish/Sight only): its explanations are hidden in
// title attributes, never in visible text under the map. Purely decorative glyphs stay
// aria-hidden (button/heading icons next to their own label, the Project collapse chevron,
// card art, emoji expressive writing) and are counted in the audit log.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const SEED = 'mossy-teapot-42';
const EVIDENCE_DIR = resolve(process.cwd(), '.artifacts/m3/evidence');
const evidence = (name) => resolve(EVIDENCE_DIR, name);

// Surfaces that only exist as overlays. `.fixed.inset-0.z-40` is the legacy Modal shell
// (Supplies, Town, Settings, Memories, Family, command palette); the Workshop root carries
// its own hook, and the title screen is the z-50 overlay.
const MODAL = '.fixed.inset-0.z-40:not([data-workshop-root])';
const TITLE = '.absolute.inset-0.z-50';

/** In-page audit: visible SVGs must have a tooltip / accessible name or be aria-hidden;
 *  icon-only and symbol-only buttons must have a title or aria-label. */
function auditScript(selector) {
  return `(() => {
    const root = document.querySelector(${JSON.stringify(selector)});
    if (!root) return { missing: true };
    const visible = (el) => {
      for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
        const s = getComputedStyle(e);
        if (s.display === 'none' || s.visibility === 'hidden') return false;
      }
      const r = el.getBoundingClientRect();
      return r.width > 0.5 && r.height > 0.5;
    };
    // A native tooltip: the SVG's own <title>, its own title/aria-label, an ancestor title
    // (native title inheritance), or the aria-label of the button/link that owns the icon.
    const tipOf = (svg) => {
      const ownTitle = (svg.querySelector(':scope > title')?.textContent || '').trim();
      const ownAttr = (svg.getAttribute('title') || '').trim();
      const ownAria = (svg.getAttribute('aria-label') || '').trim();
      if (ownTitle) return { text: ownTitle, source: 'svg-title' };
      if (ownAttr) return { text: ownAttr, source: 'title-attr' };
      if (ownAria) return { text: ownAria, source: 'aria-label' };
      for (let e = svg.parentElement; e; e = e.parentElement) {
        const t = (e.getAttribute('title') || '').trim();
        if (t) return { text: t, source: 'ancestor-title' };
        if (e.matches('button, a, [role="button"]')) {
          const a = (e.getAttribute('aria-label') || '').trim();
          if (a) return { text: a, source: 'control-aria-label' };
        }
      }
      return null;
    };
    const decorativeOf = (svg) => {
      for (let e = svg; e; e = e.parentElement) {
        if (e.getAttribute && e.getAttribute('aria-hidden') === 'true') return true;
      }
      return false;
    };
    const where = (el) => {
      const btn = el.closest('button');
      if (btn) return 'button: ' + ((btn.getAttribute('aria-label') || btn.getAttribute('title') || btn.innerText || '').trim().replace(/\\s+/g, ' ').slice(0, 36));
      const sec = el.closest('[data-hud], [data-part-hover], [data-inspector], [data-home-inspector], [data-network-panel], [data-work-order], [data-run-panel], [data-project-card], [data-part]');
      if (!sec) return 'page';
      const hud = sec.getAttribute('data-hud');
      if (hud) return 'hud:' + hud;
      return Object.keys(sec.dataset).map((k) => k + '=' + sec.dataset[k]).slice(0, 2).join(',');
    };
    const svgs = [...root.querySelectorAll('svg')].filter(visible);
    const icons = svgs.map((svg) => ({
      icon: svg.getAttribute('data-icon') || svg.getAttribute('data-resource') || 'raw-svg',
      tip: tipOf(svg)?.text ?? null,
      source: tipOf(svg)?.source ?? null,
      decorative: decorativeOf(svg),
    }));
    const untitled = svgs.filter((svg) => !tipOf(svg) && !decorativeOf(svg)).map((svg) => ({ icon: svg.getAttribute('data-icon') || svg.getAttribute('data-resource') || 'raw-svg', where: where(svg) }));
    const symbolOnly = (text) => {
      const t = (text || '').trim();
      return !t || !/[\\p{L}\\p{N}]/u.test(t);
    };
    const bareControls = [...root.querySelectorAll('button')].filter(visible).filter((b) => {
      const label = (b.getAttribute('aria-label') || '').trim() || (b.getAttribute('title') || '').trim();
      if (label) return false;
      return symbolOnly(b.innerText || '');
    }).map((b) => ({ text: (b.innerText || '').trim().replace(/\\s+/g, ' ').slice(0, 24), where: where(b), html: b.outerHTML.replace(/\\s+/g, ' ').slice(0, 160) }));
    return {
      missing: false,
      total: svgs.length,
      tooltipped: icons.filter((i) => !!i.tip).length,
      decorative: icons.filter((i) => !i.tip && i.decorative).length,
      bySource: icons.reduce((acc, i) => { if (i.tip) acc[i.source] = (acc[i.source] || 0) + 1; return acc; }, {}),
      untitled,
      bareControls,
      decorativeIcons: icons.filter((i) => !i.tip && i.decorative).map((i) => i.icon),
    };
  })()`;
}

export default async function ({ page, assert, screenshot, log }) {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  await page.waitFor("!!document.querySelector('h1')");
  await page.evaluate('globalThis.__wanderhausNoSave = true');
  await page.evaluate('localStorage.removeItem("wanderhaus-save-v1")');
  const href = await page.evaluate('location.href');
  await page.goto(href.split('?')[0] + '?debug=1&seed=' + SEED);
  await page.waitFor('window.__APP_READY__ === true');

  const auditLog = [];
  async function audit(label, selector) {
    const res = await page.evaluate(auditScript(selector));
    assert.equal(res.missing, false, label + ': audit root exists (' + selector + ')');
    assert.equal(res.untitled.length, 0, label + ': every visible SVG has a tooltip/title or is aria-hidden decorative — offending: ' + JSON.stringify(res.untitled));
    assert.equal(res.bareControls.length, 0, label + ': every icon-only/symbol-only button has a title or aria-label — offending: ' + JSON.stringify(res.bareControls));
    auditLog.push({ label, svgs: res.total, tooltipped: res.tooltipped, decorative: res.decorative, inherited: res.tooltipped - (res.bySource['svg-title'] || 0) });
    log('audit ' + label + ': ' + JSON.stringify(auditLog[auditLog.length - 1]));
    return res;
  }

  // ---- 0. title screen: no unlabeled SVGs, the random-seed glyph is a named control ----
  await audit('title screen', TITLE);
  const titleUi = await page.evaluate(`(() => {
    const seedBtn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('🎲'));
    return { title: seedBtn?.getAttribute('title') ?? null, aria: seedBtn?.getAttribute('aria-label') ?? null, text: (seedBtn?.innerText || '').trim() };
  })()`);
  assert.ok(/Random seed/.test(titleUi.title || ''), 'the title screen random-seed control has a tooltip (' + titleUi.title + ')');
  assert.equal(titleUi.aria, 'Random seed', 'the title screen random-seed control has an accessible name');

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
    g.keep.wood = 1; // one locked wood so the HUD cargo row shows its lock state glyph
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

  // ---- HUD audit + the stat/state glyphs that only the HUD shows ----
  await audit('HUD', '[data-surface="ink"]');
  const hudTips = await page.evaluate(`(() => {
    const root = document.querySelector('[data-surface="ink"]');
    const svgTitle = (sel) => root.querySelector(sel)?.querySelector('title')?.textContent ?? null;
    const attr = (sel, a) => root.querySelector(sel)?.getAttribute(a) ?? null;
    const mini = root.querySelector('[data-hud="minimap"]');
    const legend = [...(mini?.querySelectorAll(':scope > div > span') ?? [])].map((s) => ({ text: (s.innerText || '').replace(/\\s+/g, ' ').trim(), title: s.getAttribute('title') }));
    const status = root.querySelector('[data-hud="status"]');
    return {
      cargo: svgTitle('[data-hud="cargo"] svg[data-icon="cargo"]'),
      lock: svgTitle('[data-hud="cargo"] svg[data-icon="lock"]'),
      cargoRow: root.querySelector('[data-hud="cargo"] span[title^="Wood"]')?.getAttribute('title') ?? null,
      compass: svgTitle('[data-hud="vehicle"] svg[data-icon="compass"]'),
      day: svgTitle('[data-hud="vehicle"] svg[data-icon="sun"]') ?? svgTitle('[data-hud="vehicle"] svg[data-icon="moon"]'),
      hull: svgTitle('[data-hud="vehicle"] svg[data-icon="hull"]'),
      speed: svgTitle('[data-hud="vehicle"] svg[data-icon="speed"]'),
      power: svgTitle('[data-hud="vehicle"] svg[data-icon="power"]'),
      weight: svgTitle('[data-hud="vehicle"] svg[data-icon="weight"]'),
      comfort: svgTitle('[data-hud="vehicle"] svg[data-icon="comfort"]'),
      status: status?.getAttribute('title') ?? null,
      statusIcon: status?.querySelector('svg title')?.textContent ?? null,
      miniCard: mini?.getAttribute('title') ?? null,
      miniCanvas: mini?.querySelector('canvas')?.getAttribute('title') ?? null,
      legend,
      legendText: (mini?.innerText || '').replace(/\\s+/g, ' ').trim(),
      helpClose: { title: attr('[data-hud="help-close"]', 'title'), aria: attr('[data-hud="help-close"]', 'aria-label') },
      supplies: { title: attr('[data-hud="supplies"]', 'title'), aria: attr('[data-hud="supplies"]', 'aria-label') },
      memories: { title: attr('[data-hud="memories"]', 'title'), aria: attr('[data-hud="memories"]', 'aria-label') },
      legacy: { title: attr('[data-hud="legacy"]', 'title'), aria: attr('[data-hud="legacy"]', 'aria-label') },
      settings: { title: attr('[data-hud="settings"]', 'title'), aria: attr('[data-hud="settings"]', 'aria-label') },
      workshop: attr('[data-hud="workshop"]', 'title'),
      town: attr('[data-hud="town"]', 'title'),
      hide: attr('[data-hud="hide"]', 'title'),
    };
  })()`);
  assert.ok(/^Cargo hold: \d+ \/ \d+ used$/.test(hudTips.cargo || ''), 'the HUD cargo glyph names the hold and its used/capacity (' + hudTips.cargo + ')');
  assert.equal(hudTips.lock, 'Locked: kept back from auto-sell (1 in Supplies)', 'the HUD lock glyph explains the locked state');
  assert.equal(hudTips.cargoRow, 'Wood · locked 1', 'the HUD cargo row keeps its Wood / locked tooltip');
  assert.ok(/^Terrain: .+ — travel speed (×[\d.]+|impassable)$/.test(hudTips.compass || ''), 'the VehiclePanel compass names the terrain and its travel speed (' + hudTips.compass + ')');
  assert.ok(/^Daylight: \d+%$/.test(hudTips.day || ''), 'the VehiclePanel sun/moon glyph names the daylight reading (' + hudTips.day + ')');
  assert.ok(/^Hull: \d+ \/ \d+$/.test(hudTips.hull || ''), 'the VehiclePanel hull glyph names the hull reading (' + hudTips.hull + ')');
  assert.ok(/^Speed: \d+\.\d{2} tiles\/s$/.test(hudTips.speed || ''), 'the VehiclePanel speed glyph names tiles/s (' + hudTips.speed + ')');
  assert.ok(/^Power: \d+(\.\d+)? supplied$/.test(hudTips.power || ''), 'the VehiclePanel power glyph names power supply (' + hudTips.power + ')');
  assert.ok(/^Weight: \d+(\.\d+)?$/.test(hudTips.weight || ''), 'the VehiclePanel weight glyph names weight (' + hudTips.weight + ')');
  assert.ok(/^Comfort: -?[\d.]+$/.test(hudTips.comfort || ''), 'the VehiclePanel comfort glyph names comfort (' + hudTips.comfort + ')');
  assert.ok(!!hudTips.status && hudTips.statusIcon === hudTips.status, 'the VehiclePanel status glyph repeats the state row tooltip (' + hudTips.statusIcon + ')');
  assert.ok(/right-click/i.test(hudTips.miniCard || '') && /uncharted/i.test(hudTips.miniCard || ''), 'the minimap card keeps its waypoint/uncharted tooltip');
  assert.ok(/right-click/i.test(hudTips.miniCanvas || '') && /uncharted/i.test(hudTips.miniCanvas || ''), 'the minimap canvas keeps its waypoint/uncharted tooltip');
  assert.equal(hudTips.legend.length, 3, 'the minimap legend stays the three Town/Wish/Sight marks');
  assert.ok(/^Town: /.test(hudTips.legend[0]?.title || ''), 'the Town legend mark explains what a town dot means (' + hudTips.legend[0]?.title + ')');
  assert.ok(/^Wish: /.test(hudTips.legend[1]?.title || ''), 'the Wish legend mark explains what a wish town means (' + hudTips.legend[1]?.title + ')');
  assert.ok(/^Sight: /.test(hudTips.legend[2]?.title || ''), 'the Sight legend mark explains what a sight dot means (' + hudTips.legend[2]?.title + ')');
  assert.ok(/^■\s*town\s*■\s*wish\s*●\s*sight$/.test(hudTips.legendText), 'the legend keeps only the compact Town/Wish/Sight key, no explanatory text (' + hudTips.legendText + ')');
  assert.equal(hudTips.helpClose.title, 'Close help', 'the help close control keeps its tooltip');
  assert.equal(hudTips.helpClose.aria, 'Close help', 'the help close control keeps its accessible name');
  for (const key of ['supplies', 'memories', 'legacy', 'settings']) {
    assert.ok(!!hudTips[key].title && hudTips[key].title === hudTips[key].aria, 'the HUD ' + key + ' icon button carries the same tooltip and accessible name (' + hudTips[key].title + ')');
  }
  assert.ok(/Workshop/.test(hudTips.workshop || ''), 'the HUD Workshop button keeps its tooltip (' + hudTips.workshop + ')');
  assert.ok(/town panel/.test(hudTips.town || ''), 'the HUD Town button keeps its tooltip (' + hudTips.town + ')');
  assert.ok(/Hide the interface/.test(hudTips.hide || ''), 'the HUD Hide UI button keeps its tooltip (' + hudTips.hide + ')');
  log('HUD stat/state glyphs: ' + JSON.stringify({ cargo: hudTips.cargo, lock: hudTips.lock, compass: hudTips.compass, day: hudTips.day, hull: hudTips.hull, speed: hudTips.speed, power: hudTips.power, weight: hudTips.weight, comfort: hudTips.comfort, legend: hudTips.legend.map((l) => l.title) }));
  await screenshot(evidence('icon-tooltips-hud.png'));

  // ---- open the Workshop ----
  await page.evaluate("document.querySelector('[data-hud=\"workshop\"]')?.click()");
  await page.waitFor("!!document.querySelector('[data-workshop-root]')");
  await page.pause(600);
  assert.equal(await page.evaluate("!!document.querySelector('[data-workshop-root] [data-project-card]')"), true, 'the Workshop shows the shared project card');
  await audit('Workshop: catalogue + project', '[data-workshop-root]');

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
  await audit('Workshop: spec sheet open', '[data-workshop-root]');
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
  await audit('Workshop: run panel open', '[data-workshop-root]');
  const runClose = await page.evaluate("(() => { const b = document.querySelector('[data-run-close]'); return { title: b?.getAttribute('title') ?? null, aria: b?.getAttribute('aria-label') ?? null }; })()");
  assert.equal(runClose.aria, 'Close the run panel', 'the Run panel close icon button has an accessible name as well as a tooltip');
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
  const weightChip = inspector.chips.find((c) => c.title === 'Weight: 1.5');
  assert.ok(weightChip, 'the Claw Arm traits include a Weight chip with a tooltip');
  assert.equal(weightChip.icon, 'weight', 'the Weight chip draws the weight glyph');
  assert.equal(weightChip.iconTitle, 'Weight: 1.5', 'the Weight trait icon <title> names the stat and value');

  // The network panel is part of the selected-part view: its medium glyphs, throttle chips
  // and any warning rows all explain themselves without relying on colour.
  const netPanel = await page.evaluate(`(() => {
    const panel = document.querySelector('[data-network-panel]');
    if (!panel) return null;
    return {
      media: [...panel.querySelectorAll('svg[data-icon]')].map((s) => ({ icon: s.getAttribute('data-icon'), title: s.querySelector('title')?.textContent ?? null, ariaHidden: s.getAttribute('aria-hidden') })),
      chips: [...panel.querySelectorAll('.ui-chip')].map((c) => ({ title: c.getAttribute('title'), text: (c.innerText || '').replace(/\\s+/g, ' ').trim() })),
    };
  })()`);
  assert.ok(netPanel, 'selecting a part shows the network panel');
  for (const m of netPanel.media.filter((x) => ['power', 'heat', 'fuel'].includes(x.icon))) {
    assert.equal(m.title, `${m.icon[0].toUpperCase()}${m.icon.slice(1)} network — supply, demand and throttle`, 'the ' + m.icon + ' network glyph names its medium and what the block reads (' + m.title + ')');
  }
  assert.ok(netPanel.chips.length >= 3 && netPanel.chips.every((c) => !!c.title), 'every network-panel chip (throttle, tank) carries a tooltip (' + netPanel.chips.map((c) => c.title).join(' | ') + ')');
  assert.ok(netPanel.chips.some((c) => /^Power throttle: \d+% of demand met$/.test(c.title || '')), 'the bare power percentage chip explains that it is throttle (' + netPanel.chips.map((c) => c.title).join(' | ') + ')');
  await audit('Workshop: inspector + network', '[data-workshop-root]');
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
      titles: [...(card?.querySelectorAll('[title]') ?? [])].map((el) => el.getAttribute('title')),
      svgTitles: [...(card?.querySelectorAll('svg') ?? [])].map((s) => s.querySelector('title')?.textContent ?? null),
    };
  })()`);
  assert.equal(slip.found, true, 'hovering the Loom card shows the hover slip');
  assert.ok(/PORTS/i.test(slip.text), 'the hover slip lists the ports (' + slip.text.replace(/\n/g, ' | ').slice(0, 80) + ')');
  assert.equal(slip.portTitle, 'Power ports: 4 in', 'the port group tooltip names the medium, count and direction');
  assert.equal(slip.iconTitle, slip.portTitle, 'the port icon <title> repeats the port group tooltip');
  assert.equal(slip.icon, 'power', 'the port icon still draws the power glyph');
  // Every icon in the hover slip is informational: traits, port gist and cost. None may be
  // left without a title now that PartTraits names its stat glyphs.
  assert.ok(slip.svgTitles.length >= 4, 'the Loom hover slip draws its trait/port/cost glyphs (' + slip.svgTitles.length + ' svgs)');
  assert.ok(slip.svgTitles.every((t) => !!t), 'every hover-slip SVG carries a native <title> (' + JSON.stringify(slip.svgTitles) + ')');
  assert.ok(slip.titles.includes('Processor: 3 Fiber → 1 Rope every 4s'), 'the processor trait tooltip names the conversion and cadence (' + slip.titles.filter((t) => /Processor/.test(t || '')).join(' | ') + ')');
  assert.ok(slip.svgTitles.includes('Processor input: Fiber') && slip.svgTitles.includes('Processor output: Rope'), 'the processor input/output glyphs name their resource and role');
  assert.ok(slip.titles.includes('Weight: 1.5'), 'the Weight trait chip carries a tooltip (' + slip.titles.filter((t) => /Weight/.test(t || '')).join(' | ') + ')');
  assert.ok(slip.svgTitles.includes('Weight: 1.5'), 'the Weight trait glyph repeats the chip tooltip');

  // Hover the Cozy Bunk for a comfort glyph too (its compact traits hide the quiet tag).
  await page.evaluate(`(() => { const el = document.querySelector('[data-part="bunk"]'); el?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); el?.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true })); })()`);
  await page.pause(400);
  const bunkSlip = await page.evaluate(`(() => {
    const card = document.querySelector('[data-part-hover]');
    const titles = [...(card?.querySelectorAll('[title]') ?? [])].map((el) => el.getAttribute('title'));
    const comfort = card?.querySelector('svg[data-icon="comfort"]');
    return {
      found: !!card,
      text: (card?.innerText || '').replace(/\\s+/g, ' '),
      comfortChip: titles.find((t) => /^Comfort: /.test(t || '')) ?? null,
      comfortIcon: { title: comfort?.querySelector('title')?.textContent ?? null, aria: comfort?.getAttribute('aria-label') ?? null },
      weightChip: titles.find((t) => /^Weight: /.test(t || '')) ?? null,
      svgTitles: [...(card?.querySelectorAll('svg') ?? [])].map((s) => s.querySelector('title')?.textContent ?? null),
    };
  })()`);
  assert.equal(bunkSlip.found, true, 'hovering the Cozy Bunk shows its hover slip');
  assert.ok(/comfort/.test(bunkSlip.text), 'the Cozy Bunk hover slip shows its comfort trait (' + bunkSlip.text.slice(0, 90) + ')');
  assert.equal(bunkSlip.comfortChip, 'Comfort: +2', 'the Comfort trait chip names the stat and value');
  assert.equal(bunkSlip.comfortIcon.title, 'Comfort: +2', 'the comfort glyph repeats the chip tooltip');
  assert.equal(bunkSlip.comfortIcon.aria, 'Comfort: +2', 'the comfort glyph keeps its Comfort tooltip as its accessible name');
  assert.equal(bunkSlip.weightChip, 'Weight: 1.5', 'the Cozy Bunk Weight trait carries a tooltip');
  assert.ok(bunkSlip.svgTitles.length >= 4 && bunkSlip.svgTitles.every((t) => !!t), 'every SVG in the Cozy Bunk hover slip carries a native <title> (' + JSON.stringify(bunkSlip.svgTitles) + ')');
  await page.evaluate(`(() => { const el = document.querySelector('[data-part="bunk"]'); el?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true })); el?.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true })); })()`);
  await page.pause(200);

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
  await audit('Workshop: fitting site focus', '[data-workshop-root]');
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
  await audit('Workshop: work order', '[data-workshop-root]');
  await screenshot(evidence('icon-tooltips-work-order.png'));

  // ---- 8. Home inspector: frame/loco trait glyphs ----
  await page.evaluate("document.querySelector('[data-home]')?.click()");
  await page.waitFor("!!document.querySelector('[data-home-inspector]')");
  await page.pause(400);
  const homeInspect = await page.evaluate(`(() => {
    const root = document.querySelector('[data-home-inspector]');
    // The trait chips (not the decorative section-heading glyphs) carry the stat tooltips.
    const iconTitles = (n) => [...root.querySelectorAll('.ui-chip svg[data-icon="' + n + '"]')].map((s) => s.querySelector('title')?.textContent ?? null);
    return {
      weight: iconTitles('weight'), speed: iconTitles('speed'), hull: iconTitles('hull'),
      comfort: iconTitles('comfort'), sun: iconTitles('sun'), repair: iconTitles('repair'),
    };
  })()`);
  assert.ok(homeInspect.weight.length >= 2 && homeInspect.weight.every((t) => /^Weight: [\d.]+( per tile)?$/.test(t || '')), 'the Home inspector frame/loco weight glyphs name the stat and value (' + homeInspect.weight.join(' | ') + ')');
  assert.ok(homeInspect.speed.length >= 1 && homeInspect.speed.every((t) => /^Speed: ×[\d.]+$/.test(t || '')), 'the Home inspector loco speed glyphs name speed and multiplier (' + homeInspect.speed.join(' | ') + ')');
  for (const [name, list, re] of [
    ['hull', homeInspect.hull, /^Hull: [+-]?[\d.]+( per tile)?$/],
    ['comfort', homeInspect.comfort, /^Comfort: \+[\d.]+$/],
    ['sun', homeInspect.sun, /^Solar power: ×[\d.]+$/],
    ['repair', homeInspect.repair, /^Hull regen: \+[\d.]+(\/s per tile)?$/],
  ]) {
    assert.ok(list.every((t) => re.test(t || '')), 'the Home inspector ' + name + ' glyphs (when shown) name their stat (' + list.join(' | ') + ')');
  }
  await audit('Workshop: home inspector', '[data-workshop-root]');
  await page.press('Escape');
  await page.pause(400);
  assert.equal(await page.evaluate("!!document.querySelector('[data-home-inspector]')"), false, 'Escape leaves the home inspector');
  assert.equal(await page.evaluate("!!document.querySelector('[data-catalogue]')"), true, 'Escape returns to the catalogue');

  // Close the Workshop and re-dock so the Town panel opens on its tabs.
  await page.evaluate("document.querySelector('[data-workshop-close]')?.click()");
  await page.waitFor("!document.querySelector('[data-workshop-root]')");
  await page.pause(450);
  const redock = await sim(`(() => {
    const g = window.__wanderhaus;
    const home = g.world.homeTown;
    g.legacyOn = false; g.parked = true; g.parkUntil = g.time + 1e9; g.av.idleT = 1e9;
    g.v.x = home.x; g.v.y = home.y; g.v.angle = 0; g.v.speed = 0;
    g.lastDockKey = ''; g.townT = 0; g.docked = home;
    if (!g.towns[home.key]) g.recordKnown(home);
    g.townSat = {};
    g.settings.autoSell = false; g.settings.returnWhenFull = false;
    g.computeStats(); g.relocateDriver();
    return { docked: g.docked?.key, wood: g.res.wood, keep: g.keep.wood, used: g.cargoUsed(), cap: g.cargoCap };
  })()`);
  await page.waitFor("window.__wanderhaus.nearTowns.some(t => t.key === 'home') && window.__wanderhaus.docked?.key === 'home'");
  await page.pause(300);
  assert.equal(redock.docked, 'home', 'the house is docked at Homeport for the Town panel (' + JSON.stringify(redock) + ')');
  log('re-docked: ' + JSON.stringify(redock));

  // ---- 9. Town panel: Blueprints, Market and Journal tabs ----
  await page.evaluate("document.querySelector('[data-hud=\"town\"]')?.click()");
  // The tab labels are CSS-uppercased, so wait on the build-cost label instead.
  await page.waitFor("document.querySelectorAll('" + MODAL + "').length === 1 && document.body.innerText.includes('Build cost')");
  await page.pause(450);
  await audit('Town: Blueprints', MODAL);
  const bpTab = await page.evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(MODAL)});
    const icons = (n) => [...root.querySelectorAll('svg[data-icon="' + n + '"]')].map((s) => ({ title: s.querySelector('title')?.textContent ?? null, ariaHidden: s.getAttribute('aria-hidden') }));
    const cost = [...root.querySelectorAll('[data-cost-entry]')].map((el) => ({ key: el.getAttribute('data-cost-entry'), title: el.getAttribute('title') }));
    const tabs = [...root.querySelectorAll('button')].map((b) => (b.innerText || '').trim()).filter((t) => /^(📐|⚖️|📒)/.test(t));
    const close = root.querySelector('button[aria-label="Close"]');
    return {
      text: root.innerText.replace(/\\s+/g, ' '),
      tabs,
      weight: icons('weight'), speed: icons('speed'), hull: icons('hull'), comfort: icons('comfort'),
      cost,
      coinGlyphs: [...root.querySelectorAll('span[title^="Price: "]')].map((s) => s.getAttribute('title')),
      close: { title: close?.getAttribute('title') ?? null, aria: close?.getAttribute('aria-label') ?? null },
    };
  })()`);
  assert.equal(bpTab.tabs.length, 3, 'the Town panel offers Blueprints, Market and Journal tabs (' + bpTab.tabs.join(' | ') + ')');
  assert.ok(/Build cost:/.test(bpTab.text), 'the Blueprints tab shows build costs');
  assert.ok(bpTab.cost.length >= 1, 'the Blueprints tab renders a cost view for its stock (' + bpTab.cost.length + ' entries)');
  for (const c of bpTab.cost) {
    assert.ok(/^[A-Za-z ]+: [\d,]+ \/ [\d,]+$/.test(c.title || ''), 'the blueprint cost glyph ' + c.key + ' names the resource and have/need (' + c.title + ')');
  }
  assert.ok(bpTab.weight.length >= 1 && bpTab.weight.every((s) => /^Weight: /.test(s.title || '') && s.ariaHidden === null), 'the Blueprints tab trait weight glyphs carry a Weight tooltip (' + bpTab.weight.map((s) => s.title).join(' | ') + ')');
  for (const [name, list, re] of [
    ['speed', bpTab.speed, /^Speed: ×[\d.]+$/],
    ['hull', bpTab.hull, /^Hull: [+-]?[\d.]+$/],
    ['comfort', bpTab.comfort, /^Comfort: [+-]?[\d.]+$/],
  ]) {
    assert.ok(list.every((s) => re.test(s.title || '') && s.ariaHidden === null), 'the Blueprints tab ' + name + ' trait glyphs carry a tooltip (' + list.map((s) => s.title).join(' | ') + ')');
  }
  assert.ok(bpTab.coinGlyphs.length >= 1 && bpTab.coinGlyphs.every((t) => /^Price: [\d,]+ coins$/.test(t || '')), 'the finished-parts price coins/buttons name the price in coins (' + bpTab.coinGlyphs.join(' | ') + ')');
  assert.ok(bpTab.close.title === 'Close' && bpTab.close.aria === 'Close', 'the Town modal close control has a tooltip and accessible name');

  // Market tab (textContent: the tab labels are CSS-uppercased)
  await page.evaluate(`(() => { const root = document.querySelector(${JSON.stringify(MODAL)}); [...root.querySelectorAll('button')].find((b) => (b.textContent || '').includes('Market'))?.click(); })()`);
  await page.pause(500);
  await audit('Town: Market', MODAL);
  const market = await page.evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(MODAL)});
    const rows = [...root.querySelectorAll('table tbody tr')];
    const btn = (txt) => [...root.querySelectorAll('button')].filter((b) => (b.innerText || '').trim() === txt).map((b) => b.getAttribute('title'));
    return {
      rowCount: rows.length,
      resGlyphs: rows.map((tr) => tr.querySelector('td:first-child span[title]')?.getAttribute('title') ?? null),
      sell10: btn('−10'), buy1: btn('+1'), buy10: btn('+10'), sellUnlocked: btn('Sell unlocked'),
      go: btn('go'),
      lockLower: root.querySelectorAll('button[title="Lower the lock by 10"]').length,
      lockRaise: root.querySelectorAll('button[title="Raise the lock by 10"]').length,
      capLower: root.querySelectorAll('button[title="Lower the collection limit by 10"]').length,
      capRaise: root.querySelectorAll('button[title="Raise the collection limit by 10"]').length,
      lockInputs: [...root.querySelectorAll('input[aria-label^="Lock "]')].map((i) => i.getAttribute('aria-label')),
      lockStates: [...root.querySelectorAll('td > span > span[title^="Locked: keep"], td > span > span[title^="Unlocked: auto-sell"]')].map((s) => s.getAttribute('title')),
      autosell: [...root.querySelectorAll('input[type="checkbox"][title]')].map((c) => c.getAttribute('title')),
    };
  })()`);
  assert.ok(market.rowCount >= 1, 'the Market tab lists the resources the family has seen (' + market.rowCount + ' rows)');
  assert.ok(market.resGlyphs.every((t) => /^.+ — (common|uncommon|rare|epic|refined) resource$/.test(t || '')), 'every Market resource glyph names the resource and its tier (' + market.resGlyphs.join(' | ') + ')');
  for (const [label, list, re] of [
    ['−10', market.sell10, /^Sell 10$/],
    ['+1', market.buy1, /^Buy 1$/],
    ['+10', market.buy10, /^Buy 10$/],
    ['Sell unlocked', market.sellUnlocked, /^Sell everything above your lock$/],
  ]) {
    assert.equal(list.length, market.rowCount, 'one ' + label + ' button per Market row (' + list.length + ')');
    assert.ok(list.every((t) => re.test(t || '')), 'the Market ' + label + ' button carries its tooltip (' + list.join(' | ') + ')');
  }
  // "Best elsewhere" only shows a go button when another known town beats this one.
  assert.ok(market.go.every((t) => /^Set a waypoint to /.test(t || '')), 'any Market go button says where it sets a waypoint (' + market.go.join(' | ') + ')');
  for (const key of ['lockLower', 'lockRaise']) {
    assert.equal(market[key], market.rowCount, 'one ' + key + ' control per Market row (' + market[key] + ')');
  }
  assert.equal(market.capLower, 0, 'the Market tab has no collection-limit controls (those live in Supplies)');
  assert.equal(market.lockInputs.length, market.rowCount, 'every Market lock input has an accessible name (' + market.lockInputs.join(' | ') + ')');
  assert.ok(market.lockStates.every((t) => /^(Locked: keep \d+ back from auto-sell|Unlocked: auto-sell can take it all)$/.test(t || '')), 'every Market lock badge explains the lock state (' + market.lockStates.join(' | ') + ')');
  assert.ok(market.lockStates.includes('Locked: keep 1 back from auto-sell'), 'the locked Wood row shows the lock tooltip');
  assert.equal(market.autosell.length, market.rowCount, 'every Market auto-sell toggle carries a tooltip');
  assert.ok(market.autosell.every((t) => /^Auto-sell .+ when in a town$/.test(t || '')), 'the Market auto-sell toggles name the resource (' + market.autosell.join(' | ') + ')');

  // Journal tab
  await page.evaluate(`(() => { const root = document.querySelector(${JSON.stringify(MODAL)}); [...root.querySelectorAll('button')].find((b) => (b.textContent || '').includes('Journal'))?.click(); })()`);
  await page.pause(500);
  await audit('Town: Journal', MODAL);
  const journal = await page.evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(MODAL)});
    const pins = [...root.querySelectorAll('table tbody button[aria-label^="Pin "], table tbody button[aria-label^="Unpin "]')].map((b) => ({ aria: b.getAttribute('aria-label'), title: b.getAttribute('title') }));
    const hides = [...root.querySelectorAll('table tbody button[aria-label^="Hide "], table tbody button[aria-label^="Unhide "]')].map((b) => ({ aria: b.getAttribute('aria-label'), title: b.getAttribute('title') }));
    return {
      ths: [...root.querySelectorAll('table thead th[title]')].map((th) => th.getAttribute('title')),
      places: [...root.querySelectorAll('table tbody td span[title^="Prosperity: "]')].map((s) => s.getAttribute('title')),
      pins, hides,
      go: [...root.querySelectorAll('table tbody button')].filter((b) => (b.innerText || '').trim() === 'go').map((b) => b.getAttribute('title')),
      text: root.innerText.replace(/\\s+/g, ' '),
    };
  })()`);
  assert.ok(journal.ths.length >= 1 && journal.ths.every((t) => /^.+ — price this town pays$/.test(t || '')), 'the Journal resource-column glyphs name the resource and what the column means (' + journal.ths.join(' | ') + ')');
  assert.ok(journal.places.length >= 1, 'the Journal lists at least one known town (' + journal.places.length + ')');
  assert.ok(journal.places.every((t) => /^Prosperity: \d+ \/ 100$/.test(t || '')), 'the Journal prosperity glyph names the town prosperity reading (' + journal.places.join(' | ') + ')');
  assert.equal(journal.pins.length, journal.places.length, 'one Pin control per Journal town');
  assert.ok(journal.pins.every((b) => !!b.aria && !!b.title), 'the Journal Pin/Hide glyph buttons keep both an aria-label and a tooltip (' + JSON.stringify(journal.pins[0]) + ')');
  assert.equal(journal.hides.length, journal.places.length, 'one Hide control per Journal town');
  assert.ok(journal.hides.every((b) => !!b.aria && !!b.title), 'the Journal Hide glyph button keeps both an aria-label and a tooltip (' + JSON.stringify(journal.hides[0]) + ')');
  assert.equal(journal.go.length, journal.places.length, 'one go button per Journal town');
  assert.ok(journal.go.every((t) => /^Set a waypoint to /.test(t || '')), 'the Journal go buttons say where they set a waypoint (' + journal.go.join(' | ') + ')');
  assert.ok(/pin \/ hide/i.test(journal.text), 'the Journal keeps its Pin / Hide column');

  await page.press('Escape');
  await page.waitFor("document.querySelectorAll('" + MODAL + "').length === 0");
  await page.pause(350);

  // ---- 10. Supplies modal ----
  await page.evaluate("document.querySelector('[data-hud=\"supplies\"]')?.click()");
  await page.waitFor("document.querySelectorAll('" + MODAL + "').length === 1 && document.body.innerText.includes('Cargo')");
  await page.pause(450);
  await audit('Supplies', MODAL);
  const supplies = await page.evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(MODAL)});
    const rows = [...root.querySelectorAll('table tbody tr')];
    const btn = (txt) => [...root.querySelectorAll('button')].filter((b) => (b.innerText || '').includes(txt)).map((b) => b.getAttribute('title'));
    const close = root.querySelector('button[aria-label="Close"]');
    return {
      rowCount: rows.length,
      resGlyphs: rows.map((tr) => tr.querySelector('td:first-child span[title]')?.getAttribute('title') ?? null),
      lockBadge: [...root.querySelectorAll('td > span > span[title^="Locked: keep"], td > span > span[title^="Unlocked: auto-sell"]')].map((s) => s.getAttribute('title')),
      capBadge: [...root.querySelectorAll('td > span > span[title^="Collecting stops"], td > span > span[title="No collection limit"]')].map((s) => s.getAttribute('title')),
      lockLower: root.querySelectorAll('button[title="Lower the lock by 10"]').length,
      lockRaise: root.querySelectorAll('button[title="Raise the lock by 10"]').length,
      capLower: root.querySelectorAll('button[title="Lower the collection limit by 10"]').length,
      capRaise: root.querySelectorAll('button[title="Raise the collection limit by 10"]').length,
      lockInputs: [...root.querySelectorAll('input[aria-label^="Lock "]')].map((i) => i.getAttribute('aria-label')),
      capInputs: [...root.querySelectorAll('input[aria-label^="Collect "]')].map((i) => i.getAttribute('aria-label')),
      autoSell: btn('Auto-sell'), tradeRuns: btn('Trade runs'),
      projectRows: [...root.querySelectorAll('[data-project-row]')].map((el) => el.getAttribute('title')),
      close: { title: close?.getAttribute('title') ?? null, aria: close?.getAttribute('aria-label') ?? null },
    };
  })()`);
  assert.ok(supplies.rowCount >= 1, 'the Supplies table lists the resources the family has seen (' + supplies.rowCount + ' rows)');
  assert.ok(supplies.resGlyphs.every((t) => /^.+ — (common|uncommon|rare|epic|refined) resource$/.test(t || '')), 'every Supplies resource glyph names the resource and its tier (' + supplies.resGlyphs.join(' | ') + ')');
  assert.equal(supplies.lockBadge.length, supplies.rowCount, 'one lock-state badge per Supplies row');
  assert.ok(supplies.lockBadge.includes('Locked: keep 1 back from auto-sell'), 'the locked Wood row explains its lock (' + supplies.lockBadge.join(' | ') + ')');
  assert.equal(supplies.capBadge.length, supplies.rowCount, 'one collection-limit badge per Supplies row');
  assert.ok(supplies.capBadge.every((t) => /^(Collecting stops at \d+|No collection limit)$/.test(t || '')), 'every collection-limit badge explains itself (' + supplies.capBadge.join(' | ') + ')');
  for (const key of ['lockLower', 'lockRaise', 'capLower', 'capRaise']) {
    assert.equal(supplies[key], supplies.rowCount, 'one ' + key + ' step button per Supplies row (' + supplies[key] + ')');
  }
  assert.equal(supplies.lockInputs.length, supplies.rowCount, 'every Supplies lock input has an accessible name');
  assert.equal(supplies.capInputs.length, supplies.rowCount, 'every Supplies collection-limit input has an accessible name');
  assert.ok(supplies.autoSell.length === 1 && /automatically whenever parked in a town/.test(supplies.autoSell[0] || ''), 'the Supplies Auto-sell toggle explains itself (' + supplies.autoSell + ')');
  assert.ok(supplies.tradeRuns.length === 1 && /~90% full/.test(supplies.tradeRuns[0] || ''), 'the Supplies Trade runs toggle explains itself (' + supplies.tradeRuns + ')');
  assert.ok(supplies.projectRows.length >= 2 && supplies.projectRows.every((t) => !!t), 'the shared project card in Supplies keeps its progress-row tooltips (' + supplies.projectRows.join(' | ') + ')');
  assert.ok(supplies.close.title === 'Close' && supplies.close.aria === 'Close', 'the Supplies modal close control has a tooltip and accessible name');
  await screenshot(evidence('icon-tooltips-supplies.png'));
  await page.press('Escape');
  await page.waitFor("document.querySelectorAll('" + MODAL + "').length === 0");
  await page.pause(350);

  // ---- 11. Settings ----
  await page.evaluate("document.querySelector('[data-hud=\"settings\"]')?.click()");
  await page.waitFor("document.querySelectorAll('" + MODAL + "').length === 1 && document.body.innerText.includes('Settings & Journey')");
  await page.pause(450);
  await audit('Settings', MODAL);
  const settingsUi = await page.evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(MODAL)});
    const btn = (txt) => [...root.querySelectorAll('button')].find((b) => (b.innerText || '').includes(txt))?.getAttribute('title') ?? null;
    const close = root.querySelector('button[aria-label="Close"]');
    return {
      copy: btn('Copy save code'), download: btn('Download .json'), load: btn('Load file'),
      net: [...root.querySelectorAll('[title^="Net worth in coins:"]')].map((el) => el.getAttribute('title')),
      close: { title: close?.getAttribute('title') ?? null, aria: close?.getAttribute('aria-label') ?? null },
    };
  })()`);
  assert.ok(/copy the save code/i.test(settingsUi.copy || ''), 'the Settings copy-save button explains itself (' + settingsUi.copy + ')');
  assert.ok(/Download a save backup/i.test(settingsUi.download || ''), 'the Settings download-save button explains itself (' + settingsUi.download + ')');
  assert.ok(/Load a save backup/i.test(settingsUi.load || ''), 'the Settings load-file button explains itself (' + settingsUi.load + ')');
  assert.ok(settingsUi.net.length === 1 && /^Net worth in coins: [\d,]+$/.test(settingsUi.net[0] || ''), 'the Settings net-worth coin glyph names what the number is (' + settingsUi.net + ')');
  assert.ok(settingsUi.close.title === 'Close' && settingsUi.close.aria === 'Close', 'the Settings modal close control has a tooltip and accessible name');
  await page.press('Escape');
  await page.waitFor("document.querySelectorAll('" + MODAL + "').length === 0");
  await page.pause(350);

  // ---- 12. Memories (Scrapbook + Milestones) ----
  await page.evaluate("document.querySelector('[data-hud=\"memories\"]')?.click()");
  await page.waitFor("document.querySelectorAll('" + MODAL + "').length === 1 && document.body.innerText.includes('Family Memories')");
  await page.pause(450);
  await audit('Memories: Scrapbook', MODAL);
  const memories = await page.evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(MODAL)});
    const tabs = [...root.querySelectorAll('button')].filter((b) => /Scrapbook|Postcards|Milestones|Guestbook/.test(b.innerText || '')).map((b) => ({ text: (b.innerText || '').trim(), title: b.getAttribute('title') }));
    const cats = [...root.querySelectorAll('button')].map((b) => b.getAttribute('title') || '').filter((t) => /^[A-Za-z]+: \\d+ \\/ \\d+ found$/.test(t));
    return {
      tabs,
      cats,
      biomeGlyphs: [...root.querySelectorAll('[title^="Biome: "]')].map((s) => s.getAttribute('title')),
      biomeEntries: [...root.querySelectorAll('.grid > div')].length,
    };
  })()`);
  assert.equal(memories.tabs.length, 4, 'the Memories tabs are Scrapbook, Postcards, Milestones and Guestbook');
  assert.ok(memories.tabs.every((t) => !!t.title), 'every Memories tab carries a tooltip (' + memories.tabs.map((t) => t.title).join(' | ') + ')');
  assert.equal(memories.cats.length, 6, 'every Scrapbook category button names its found/total count in a tooltip (' + memories.cats.join(' | ') + ')');
  assert.ok(memories.biomeGlyphs.length >= 1 && memories.biomeGlyphs.every((t) => /^Biome: /.test(t || '')), 'every biome scrapbook glyph names its biome (' + memories.biomeGlyphs.slice(0, 3).join(' | ') + ')');
  // Resource category: the resource glyphs name their resource.
  await page.evaluate(`(() => { const root = document.querySelector(${JSON.stringify(MODAL)}); [...root.querySelectorAll('button')].find((b) => /^Resources: /.test(b.getAttribute('title') || ''))?.click(); })()`);
  await page.pause(350);
  const resGlyphs = await page.evaluate(`(() => { const root = document.querySelector(${JSON.stringify(MODAL)}); return [...root.querySelectorAll('[title^="Resource: "]')].map((s) => s.getAttribute('title')); })()`);
  assert.ok(resGlyphs.length >= 1 && resGlyphs.every((t) => /^Resource: /.test(t || '')), 'every resource scrapbook glyph names its resource (' + resGlyphs.slice(0, 3).join(' | ') + ')');
  // Milestones: the tier pips keep their Bronze/Silver/Gold/Done tooltips.
  await page.evaluate(`(() => { const root = document.querySelector(${JSON.stringify(MODAL)}); [...root.querySelectorAll('button')].find((b) => (b.innerText || '').includes('Milestones'))?.click(); })()`);
  await page.pause(400);
  const milestones = await page.evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(MODAL)});
    return [...root.querySelectorAll('span[title]')].map((s) => s.getAttribute('title')).filter((t) => /^(Bronze|Silver|Gold|Done)$/.test(t || ''));
  })()`);
  assert.ok(milestones.length >= 1, 'the milestone tier pips keep their tooltips (' + milestones.slice(0, 6).join(' | ') + ')');
  await audit('Memories: Milestones', MODAL);
  await page.press('Escape');
  await page.waitFor("document.querySelectorAll('" + MODAL + "').length === 0");
  await page.pause(350);

  // ---- 13. Family & Legacy ----
  await page.evaluate("document.querySelector('[data-hud=\"legacy\"]')?.click()");
  await page.waitFor("document.querySelectorAll('" + MODAL + "').length === 1 && document.body.innerText.includes('Rename family')");
  await page.pause(450);
  await audit('Family & Legacy', MODAL);
  const family = await page.evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(MODAL)});
    const close = root.querySelector('button[aria-label="Close"]');
    return {
      buy: [...root.querySelectorAll('button[title^="Buy rank "]')].map((b) => b.getAttribute('title')),
      pips: [...root.querySelectorAll('span[title^="Rank "]')].map((s) => s.getAttribute('title')),
      rename: [...root.querySelectorAll('button')].find((b) => (b.innerText || '').includes('Rename family'))?.getAttribute('title') ?? null,
      swatches: [...root.querySelectorAll('button[title]')].filter((b) => /^(Locked: |[A-Z])/.test(b.getAttribute('title') || '')).length,
      close: { title: close?.getAttribute('title') ?? null, aria: close?.getAttribute('aria-label') ?? null },
    };
  })()`);
  assert.ok(family.buy.length >= 1 && family.buy.every((t) => /^Buy rank \d of .+ for \d+ Legacy Sparks$/.test(t || '')), 'every family upgrade button names the rank, perk and Spark cost (' + family.buy.join(' | ') + ')');
  assert.ok(family.pips.length >= 1 && family.pips.every((t) => /^Rank \d (earned|not yet earned)$/.test(t || '')), 'every upgrade rank pip explains whether the rank is earned (' + family.pips.slice(0, 4).join(' | ') + ')');
  assert.ok(/Rename the family/.test(family.rename || ''), 'the Rename family control explains what it renames (' + family.rename + ')');
  assert.ok(family.swatches >= 4, 'the House style swatches keep their name/locked tooltips (' + family.swatches + ' titled controls)');
  assert.ok(family.close.title === 'Close' && family.close.aria === 'Close', 'the Family modal close control has a tooltip and accessible name');
  await page.press('Escape');
  await page.waitFor("document.querySelectorAll('" + MODAL + "').length === 0");
  await page.pause(350);

  // ---- 14. Command palette: panel, town, part and resource leads ----
  await page.evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', bubbles: true }))");
  await page.waitFor("document.body.innerText.includes('Command palette')");
  await page.pause(400);
  await audit('Command palette', MODAL);
  const palette = await page.evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(MODAL)});
    const t = (sel) => [...root.querySelectorAll(sel)].map((el) => el.getAttribute('title') ?? null);
    const close = root.querySelector('button[aria-label="Close"]');
    return {
      rows: root.querySelectorAll('button[role="option"]').length,
      panelLeads: t('[title^="Panel: "]'),
      townLeads: t('[title="Town"]'),
      inputLabel: root.querySelector('input')?.getAttribute('aria-label') ?? null,
      close: { title: close?.getAttribute('title') ?? null, aria: close?.getAttribute('aria-label') ?? null },
    };
  })()`);
  assert.ok(palette.rows >= 5, 'the palette lists its panels and recent towns (' + palette.rows + ' rows)');
  assert.ok(palette.panelLeads.length >= 5 && palette.panelLeads.includes('Panel: Workshop'), 'every palette panel lead names its panel (' + palette.panelLeads.join(' | ') + ')');
  assert.ok(palette.townLeads.length >= 1, 'palette town rows label their town glyph (' + palette.townLeads.length + ')');
  assert.ok(/search/i.test(palette.inputLabel || ''), 'the palette search input has an accessible name (' + palette.inputLabel + ')');
  assert.ok(palette.close.title === 'Close' && palette.close.aria === 'Close', 'the palette close control has a tooltip and accessible name');
  // Search for "wood": parts and the Wood resource appear and their leads are named.
  await page.evaluate(`(() => { const input = document.querySelector(${JSON.stringify(MODAL + ' input')}); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(input, 'wood'); input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await page.pause(450);
  const paletteSearch = await page.evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(MODAL)});
    const t = (sel) => [...root.querySelectorAll(sel)].map((el) => el.getAttribute('title') ?? null);
    return { resLeads: t('[title^="Resource: "]'), partLeads: t('[title^="Part: "]'), rows: root.querySelectorAll('button[role="option"]').length };
  })()`);
  assert.ok(paletteSearch.resLeads.includes('Resource: Wood'), 'the palette Wood row label names its resource glyph (' + paletteSearch.resLeads.join(' | ') + ')');
  assert.ok(paletteSearch.partLeads.length >= 1 && paletteSearch.partLeads.every((t) => /^Part: /.test(t || '')), 'the palette part rows label their part art (' + paletteSearch.partLeads.join(' | ') + ')');
  await audit('Command palette: search results', MODAL);
  await page.press('Escape');
  await page.waitFor("document.querySelectorAll('" + MODAL + "').length === 0");
  await page.pause(350);

  // ---- 15. HUD alert chips (fuel / ammo) + wind; then a network warning row ----
  const alerts = await sim(`(() => {
    const g = window.__wanderhaus;
    const home = g.world.homeTown;
    g.legacyOn = false; g.parked = true; g.parkUntil = g.time + 1e9; g.av.idleT = 1e9;
    g.v.x = home.x; g.v.y = home.y; g.v.speed = 0; g.lastDockKey = ''; g.townT = 0; g.docked = home;
    for (const r of Object.keys(g.res)) g.res[r] = 0;
    g.keep.wood = 0;
    g.setCell(3, 0, 'sail');   // wind reading in the VehiclePanel
    g.setCell(1, 1, 'steam');  // 2×1 boiler with no wood → Out of fuel
    g.setCell(0, 2, 'mg');     // edge weapon with no iron → Out of ammo
    g.computeStats(); g.relocateDriver();
    return { sail: g.grid[g.cellIndex(3, 0)], steam: g.grid[g.cellIndex(1, 1)], mg: g.grid[g.cellIndex(0, 2)] };
  })()`);
  await page.waitFor("window.__wanderhaus.starved.length > 0 && window.__wanderhaus.weapons.some((w) => w.def.id === 'mg')");
  await sim("(() => { const g = window.__wanderhaus; const w = g.weapons.find((w) => w.def.id === 'mg'); if (w) w.dry = true; return !!w; })()");
  await page.pause(600);
  const alertTips = await page.evaluate(`(() => {
    const v = document.querySelector('[data-hud="vehicle"]');
    const title = (name) => v?.querySelector('svg[data-icon="' + name + '"] title')?.textContent ?? null;
    let fuelChip = null, ammoChip = null;
    for (const el of v?.querySelectorAll('[title]') ?? []) {
      const t = el.getAttribute('title') || '';
      if (t.startsWith('Out of fuel')) fuelChip = t;
      if (t.startsWith('Out of ammo')) ammoChip = t;
    }
    return { wind: title('wind'), fuel: title('fuel'), ammo: title('firepower'), fuelChip, ammoChip, text: (v?.innerText || '').replace(/\\s+/g, ' ') };
  })()`);
  assert.ok(/^Wind: \d+% — sails scale with it$/.test(alertTips.wind || ''), 'the VehiclePanel wind glyph names the wind reading and what it drives (' + alertTips.wind + ')');
  assert.equal(alertTips.fuel, 'Out of fuel: Steam Boiler (Wood) — these parts will not run until their fuel is in the hold.', 'the VehiclePanel fuel glyph names the starved part and consequence (' + alertTips.fuel + ')');
  assert.equal(alertTips.ammo, 'Out of ammo: Iron Ore — weapons will not fire until their ammo is in the hold.', 'the VehiclePanel ammo glyph names the dry weapon and consequence (' + alertTips.ammo + ')');
  assert.equal(alertTips.fuelChip, alertTips.fuel, 'the Out-of-fuel chip repeats the icon tooltip');
  assert.equal(alertTips.ammoChip, alertTips.ammo, 'the Out-of-ammo chip repeats the icon tooltip');
  assert.ok(/Out of fuel: Steam Boiler \(Wood\)/.test(alertTips.text) && /Out of ammo: Iron Ore/.test(alertTips.text), 'the alert chips visibly name the part and missing resource (' + alertTips.text + ')');
  await audit('HUD: alert chips', '[data-surface="ink"]');

  // Select the starved boiler: the network panel's warning row names medium, part and fault.
  await page.evaluate("document.querySelector('[data-hud=\"workshop\"]')?.click()");
  await page.waitFor("!!document.querySelector('[data-workshop-root]')");
  await page.pause(650);
  const boilerPt = await page.evaluate("window.__wanderhausDebug.workbenchPoint(1, 1)");
  await page.evaluate(`(() => { const cv = document.querySelector('canvas.cursor-pointer'); cv.dispatchEvent(new MouseEvent('mousemove', { clientX: ${boilerPt.clientX}, clientY: ${boilerPt.clientY}, bubbles: true })); })()`);
  await page.pause(150);
  await page.evaluate(`(() => { const cv = document.querySelector('canvas.cursor-pointer'); cv.dispatchEvent(new MouseEvent('click', { clientX: ${boilerPt.clientX}, clientY: ${boilerPt.clientY}, bubbles: true })); })()`);
  await page.pause(550);
  const warning = await page.evaluate(`(() => {
    const inspector = document.querySelector('[data-inspector]');
    const panel = document.querySelector('[data-network-panel]');
    const rows = [...(panel?.querySelectorAll('[title]') ?? [])].map((el) => el.getAttribute('title')).filter((t) => /warning:/.test(t || ''));
    const icons = [...(panel?.querySelectorAll('svg[data-icon]') ?? [])].map((s) => ({ icon: s.getAttribute('data-icon'), title: s.querySelector('title')?.textContent ?? null, ariaHidden: s.getAttribute('aria-hidden') }));
    return {
      inspectorText: (inspector?.innerText || '').replace(/\\s+/g, ' '),
      warnings: rows,
      icons,
    };
  })()`);
  assert.ok(/Steam Boiler/.test(warning.inspectorText), 'clicking the starved boiler selects it for the Inspector (' + warning.inspectorText.slice(0, 70) + ')');
  assert.ok(warning.warnings.includes('Power warning: Steam Boiler — starved — no fuel'), 'the network warning row names the medium, part and fault (' + JSON.stringify(warning.warnings) + ')');
  assert.ok(warning.icons.some((i) => i.icon === 'power' && i.title === 'Power warning: Steam Boiler — starved — no fuel' && i.ariaHidden === null), 'the warning row draws the power glyph whose tooltip names the warning (' + JSON.stringify(warning.icons.filter((i) => i.title && /warning:/.test(i.title))) + ')');
  await audit('Workshop: network warning', '[data-workshop-root]');

  log('Audited surfaces: ' + JSON.stringify(auditLog));
  assert.ok(auditLog.length >= 18, 'the audit covered every main surface (' + auditLog.length + ' sections)');
  log('Icon tooltips verified: title, HUD (stat/state glyphs, minimap legend, fuel/ammo/wind alerts), Workshop (project, spec sheet, run, inspector + network, catalogue + hover slip, fitting focus, work order, home inspector, network warning), Town (Blueprints/Market/Journal), Supplies, Settings, Memories, Family and command palette');
}
