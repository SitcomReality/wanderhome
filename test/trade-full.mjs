// Full-cargo trade recovery and harvesting clarity (M3 playtest follow-up).
// Run: node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/trade-full.mjs
//
// Covers: default auto-sell for every resource; a full hold of an auto-sell-off resource
// stops harvesting without a trade run and shows a clear blocked status (not "Foraging ·
// FULL") with one journal line and a short retry; a manual sale frees room and harvesting
// resumes; ticking the real Supplies auto-sell checkbox departs within a couple of seconds,
// docks, sells, frees the hold and resumes harvesting (a direct autoSellRes mutation recovers
// within the short retry too); an arrival where the rest of the hold cannot be sold does not
// bounce between towns; an armed project that reserves the hold explains itself and resumes
// when paused; a locked hold unlocks via the Supplies Lock control; and "Trade runs off"
// explains itself before the real HUD switch wakes the run again.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const SEED = 'mossy-teapot-42';
const EVIDENCE_DIR = resolve(process.cwd(), '.artifacts/m3/trade');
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

  const sim = (code) => page.evaluate(code);

  // ---- phase 0: fresh-game defaults ----
  const defaults = await sim(`(() => {
    const g = window.__wanderhaus;
    return {
      keys: Object.keys(g.res),
      auto: { ...g.autoSellRes },
      keep: { ...g.keep },
      settings: { autoSell: g.settings.autoSell, returnWhenFull: g.settings.returnWhenFull },
      cap: g.cargoCap,
    };
  })()`);
  assert.ok(defaults.keys.length >= 8, 'the hold has a full set of resources');
  const offByDefault = Object.entries(defaults.auto).filter(([, on]) => on !== true).map(([r]) => r);
  assert.deepEqual(offByDefault, [], 'every resource auto-sells by default');
  assert.equal(defaults.settings.autoSell, true, 'auto-sell at towns defaults on');
  assert.equal(defaults.settings.returnWhenFull, true, 'trade runs default on');
  log('defaults: ' + JSON.stringify({ cap: defaults.cap, resources: defaults.keys.length }));

  // Page-side test helpers: reset to a clean hold, place the house near Homeport in open
  // ground, make Homeport the preferred trade target, and snapshot live HUD/state.
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const tt = {
      defaultKeep: { ...g.keep },
      reset() {
        const g = window.__wanderhaus;
        const keep = tt.defaultKeep;
        g.legacyOn = false;
        g.parked = false; g.parkUntil = 0;
        g.manual = false; g.waypoint = null; g.tradeRun = null; g.tradeCd = 0; g.tradeRunT = 0;
        g.docked = null; g.lastDockKey = ''; g.dockPause = 0; g.townT = 0; g.autoSellT = 0;
        g.mode = 'forage';
        g.settings.autoSell = true; g.settings.returnWhenFull = true;
        g.project = { items: [], armed: false, paused: false };
        g.unreachable = {};
        for (const r of Object.keys(g.res)) {
          g.res[r] = 0; g.autoSellRes[r] = true; g.collectCap[r] = -1; g.keep[r] = keep[r] ?? 0;
        }
        if (!g.seenRes.includes('crystal')) g.seenRes.push('crystal');
        g.computeStats(); g.relocateDriver();
        g.forageTarget = null; g.forageT = 0; g.nodeBlacklist.clear();
        g.pickups.length = 0; g.buildFx.length = 0;
        g.nav = { follow: false, side: 1, bestD: 1e9, startD: 0, noProg: 0, followT: 0, key: '' };
        g.stuckT = 0; g.stuckCheckT = 0;
        // Suppress landmark rewards around Homeport for the run: their coin/resource pickups
        // would otherwise be indistinguishable from (and could mask) harvesting gains.
        for (const lm of g.world.landmarksNear(g.homeX, g.homeY, 3000)) {
          g.visited[lm.key] = { t: g.time + 1e6, x: lm.x, y: lm.y, id: lm.id };
        }
        g.log.length = 0;
      },
      /** Put the house 240-300 px from Homeport's gate on open ground. faceToward=true points it at town. */
      place(faceToward) {
        const g = window.__wanderhaus;
        const gate = g.townApproach(g.world.homeTown);
        let p = null;
        for (const [dx, dy] of [[240, 120], [240, -120], [-240, 120], [-240, -120], [300, 0], [-300, 0], [0, 300], [0, -300], [210, 160], [-210, 160]]) {
          const x = gate.x + dx, y = gate.y + dy;
          if (g.terrMult(x, y) > 0 && g.terrMult(x + 18, y) > 0 && g.terrMult(x - 18, y) > 0 && g.terrMult(x, y + 18) > 0 && g.terrMult(x, y - 18) > 0) { p = [x, y]; break; }
        }
        if (!p) return null;
        const toward = Math.atan2(gate.y - p[1], gate.x - p[0]);
        g.v.x = p[0]; g.v.y = p[1]; g.v.speed = 0;
        g.v.angle = faceToward ? toward : toward + Math.PI;
        g.wanderA = g.v.angle; g.steerAngle = g.v.angle;
        g.docked = null; g.lastDockKey = ''; g.dockPause = 0; g.townT = 0; g.tradeRun = null; g.tradeRunT = 0;
        g.forageTarget = null; g.forageT = 0;
        g.lastPos = { x: p[0], y: p[1] }; g.stuckT = 0; g.stuckCheckT = 0;
        g.nav = { follow: false, side: 1, bestD: 1e9, startD: 0, noProg: 0, followT: 0, key: '' };
        return { x: Math.round(p[0]), y: Math.round(p[1]), dist: Math.round(Math.hypot(gate.x - p[0], gate.y - p[1])) };
      },
      /** Prefer Homeport for the next trade run: mark other towns visited, leave Homeport unvisited. */
      preferHomeport() {
        const g = window.__wanderhaus;
        for (const t of g.world.townsNear(g.homeX, g.homeY, 11000)) if (t.key !== 'home') g.recordKnown(t);
        delete g.towns.home;
        g.unreachable = {};
      },
      snap() {
        const g = window.__wanderhaus;
        const st = document.querySelector('[data-hud="status"]');
        const nt = document.querySelector('[data-hud="cargo-notice"]');
        return {
          t: Math.round(g.time * 10) / 10,
          mode: g.mode,
          cargo: Math.round(g.cargoUsed() * 10) / 10,
          free: Math.round(g.cargoFree() * 10) / 10,
          cap: g.cargoCap,
          tradeRun: g.tradeRun ? g.tradeRun.name : null,
          tradeCd: Math.round(g.tradeCd * 10) / 10,
          docked: g.docked ? g.docked.name : null,
          forageTarget: g.forageTarget ? g.forageTarget.key : null,
          activeHarvs: g.harvs.filter((h) => h.active).length,
          harvested: g.stats.harvested,
          res: Object.fromEntries(Object.entries(g.res).filter(([, v]) => v > 0).map(([k, v]) => [k, Math.round(v * 10) / 10])),
          coins: Math.floor(g.coins),
          hasSellable: g.hasSellable(),
          autoCrystal: g.autoSellRes.crystal,
          returnWhenFull: g.settings.returnWhenFull,
          project: { armed: g.project.armed, paused: g.project.paused, items: g.project.items.length },
          // Read the visible label span, not the whole row: the status/notice icon carries
          // its own native SVG <title> tooltip, and SVG title text counts in textContent.
          status: st ? (st.querySelector('span')?.textContent ?? '').trim() : null,
          notice: nt ? (nt.querySelector('span')?.textContent ?? '').trim() : null,
          log: g.log.map((l) => l.msg),
        };
      },
    };
    globalThis.__tt = tt;
    return true;
  })()`);

  // Snapshot waits for the HUD's 200 ms refresh tick so DOM status/notice reflect the state.
  const snap = async () => { await page.pause(350); return sim('__tt.snap()'); };
  const step = (ticks) => sim(`(() => { const g = window.__wanderhaus; for (let i = 0; i < ${ticks}; i++) g.update(0.1); return true; })()`);

  // ---------------------------------------------------------------- 1. full hold, auto-sell off
  const setup1 = await sim(`(() => {
    __tt.reset();
    const g = window.__wanderhaus;
    g.autoSellRes.crystal = false;
    g.res.crystal = g.cargoCap;
    g.coins = 0;
    __tt.preferHomeport();
    const placed = __tt.place(false);
    g.log.length = 0;
    return { placed, cap: g.cargoCap, cargo: g.cargoUsed(), keepCrystal: g.keep.crystal };
  })()`);
  assert.ok(setup1.placed, 'placed the house in open ground near Homeport');
  assert.equal(setup1.cargo, setup1.cap, 'the hold starts completely full of crystals');
  assert.ok(setup1.cap >= 40, 'the starter hold is a real cargo capacity');

  // Let the autopilot notice the full, unsellable hold (3 s) and inspect the HUD.
  await step(30);
  const blocked = await snap();
  log('blocked: ' + JSON.stringify({ status: blocked.status, notice: blocked.notice, tradeCd: blocked.tradeCd, cargo: blocked.cargo, tradeRun: blocked.tradeRun }));
  assert.equal(blocked.mode, 'forage', 'mode stays forage while the full hold blocks gathering');
  assert.equal(blocked.cargo, blocked.cap, 'the hold is still full');
  assert.equal(blocked.tradeRun, null, 'no trade run departs when nothing can be sold');
  assert.equal(blocked.hasSellable, false, 'hasSellable() is false for an auto-sell-off crystal hold');
  assert.equal(blocked.forageTarget, null, 'the autopilot sets no forage target with no cargo room');
  assert.equal(blocked.activeHarvs, 0, 'harvesters are inactive with no cargo room');
  assert.equal(blocked.status, 'Cargo full — nothing set to auto-sell', 'the HUD status names the blocked hold instead of "Foraging · FULL"');
  assert.ok(blocked.notice && blocked.notice.includes('Auto-sell') && blocked.notice.includes('Supplies (I)'), 'the notice points at the action (tick Auto-sell in Supplies)');
  assert.ok(blocked.notice && blocked.notice.includes('make room'), 'the notice explains what will unblock the house');
  assert.ok(blocked.tradeCd > 0 && blocked.tradeCd <= 4.2, 'a blocked hold waits a few seconds, not a minute');
  assert.ok(blocked.log.some((m) => m.includes('Cargo is full') && m.includes('nothing aboard is set to auto-sell')), 'the blocked hold is logged with its reason');
  await screenshot(evidence('trade-full-blocked.png'));

  // 24 more seconds: no trade run, no gathering, and the reason is logged only once.
  const blockedWait = await sim(`(() => {
    const g = window.__wanderhaus;
    const start = { t: g.time, harvested: g.stats.harvested, cargo: g.cargoUsed(), res: { ...g.res } };
    let runs = 0, maxActive = 0;
    for (let i = 0; i < 240; i++) {
      const had = !!g.tradeRun;
      g.update(0.1);
      if (!had && g.tradeRun) runs++;
      maxActive = Math.max(maxActive, g.harvs.filter((h) => h.active).length);
    }
    return {
      runs, maxActive,
      harvested: g.stats.harvested - start.harvested,
      cargo: g.cargoUsed(),
      crystal: g.res.crystal,
      blockedLogs: g.log.filter((l) => l.msg.includes('Cargo is full') && l.msg.includes('nothing aboard is set to auto-sell')).length,
      tradeCd: g.tradeCd,
      t: g.time - start.t,
    };
  })()`);
  log('blockedWait: ' + JSON.stringify(blockedWait));
  assert.equal(blockedWait.runs, 0, 'a blocked hold never departs on a trade run');
  assert.equal(blockedWait.maxActive, 0, 'no harvester wakes while the hold is full');
  assert.equal(blockedWait.harvested, 0, 'nothing is harvested while the hold is full');
  assert.equal(blockedWait.cargo, setup1.cap, 'the hold does not change while blocked');
  assert.equal(blockedWait.blockedLogs, 1, 'the blocked reason is logged once, not every retry');
  assert.ok(blockedWait.tradeCd > 0 && blockedWait.tradeCd <= 4.2, 'the blocked retry stays on the short timer');
  assert.ok(blockedWait.t >= 23.5, 'the blocked wait covered 24 simulated seconds');

  // ---------------------------------------------------------------- 2. a manual sale frees room -> harvesting resumes
  const manual = await sim(`(() => {
    const g = window.__wanderhaus;
    __tt.place(false);
    g.tradeCd = 0;
    const sellAmt = Math.ceil(g.cargoCap * 0.3);
    const before = { cargo: g.cargoUsed(), coins: g.coins };
    const sold = g.sell(g.world.homeTown, 'crystal', sellAmt); // the Market's manual sell path, with crystal auto-sell still off
    g.log.length = 0;
    return { sellAmt, sold, before, cargo: g.cargoUsed(), free: g.cargoFree(), autoCrystal: g.autoSellRes.crystal, coins: g.coins };
  })()`);
  log('manual: ' + JSON.stringify(manual));
  assert.equal(manual.autoCrystal, false, 'the manual sale runs with crystal auto-sell still off');
  assert.ok(manual.cargo < setup1.cap * 0.8, 'the manual sale leaves real cargo room');
  assert.ok(manual.coins > manual.before.coins, 'the manual sale pays coins');

  const resume = await sim(`(() => {
    const g = window.__wanderhaus;
    const start = { t: g.time, harvested: g.stats.harvested, earned: g.stats.earned, res: Object.values(g.res).reduce((a, b) => a + b, 0), cargo: g.cargoUsed() };
    const sumRes = () => Object.values(g.res).reduce((a, b) => a + b, 0);
    let sawForage = false, firstForageT = null, maxActive = 0, gainT = null, gainKind = null, minCargo = start.cargo, maxCargo = start.cargo;
    for (let i = 0; i < 1500; i++) {
      g.update(0.1);
      minCargo = Math.min(minCargo, g.cargoUsed()); maxCargo = Math.max(maxCargo, g.cargoUsed());
      const active = g.harvs.filter((h) => h.active).length;
      maxActive = Math.max(maxActive, active);
      if (!sawForage && (g.forageTarget || active)) { sawForage = true; firstForageT = +(g.time - start.t).toFixed(2); }
      const resGain = sumRes() > start.res + 0.5;
      const earnedGain = g.stats.earned > start.earned + 0.5;
      const nodeGain = g.stats.harvested > start.harvested;
      if (gainT === null && (resGain || earnedGain || nodeGain)) {
        gainT = +(g.time - start.t).toFixed(2);
        gainKind = resGain ? 'resources' : earnedGain ? 'coins' : 'node';
      }
      if (sawForage && gainT !== null) break;
    }
    return {
      sawForage, firstForageT, maxActive, gainT, gainKind, minCargo, maxCargo,
      t: +(g.time - start.t).toFixed(2), mode: g.mode, cargo: +g.cargoUsed().toFixed(1), free: +g.cargoFree().toFixed(1),
      autoCrystal: g.autoSellRes.crystal,
      forageTarget: g.forageTarget ? g.forageTarget.key : null,
      log: g.log.slice(-6).map((l) => l.msg),
    };
  })()`);
  log('manual-resume: ' + JSON.stringify(resume));
  assert.equal(resume.sawForage, true, 'the autopilot sets out to forage again once cargo has room');
  assert.ok(resume.maxActive >= 1, 'a harvester comes back online once cargo has room');
  assert.ok(resume.gainT !== null, 'the resumed foraging actually brings something in (resources, coins or a depleted node)');
  assert.ok(resume.maxCargo > manual.cargo, 'resources are collected into the freed cargo room');
  assert.equal(resume.autoCrystal, false, 'harvesting resumed with crystal auto-sell still off and no trade run needed');

  // ---------------------------------------------------------------- 3. real Supplies auto-sell checkbox -> prompt trade run -> sell -> forage
  const setup3 = await sim(`(() => {
    __tt.reset();
    const g = window.__wanderhaus;
    g.autoSellRes.crystal = false;
    g.res.crystal = g.cargoCap;
    g.coins = 0;
    __tt.preferHomeport();
    const placed = __tt.place(true);
    g.log.length = 0;
    return { placed, cap: g.cargoCap, cargo: g.cargoUsed() };
  })()`);
  assert.ok(setup3.placed, 'placed for the Supplies auto-sell test');
  await step(20);
  const preUi = await snap();
  assert.equal(preUi.status, 'Cargo full — nothing set to auto-sell', 'the hold is blocked before the checkbox is ticked');
  assert.equal(preUi.tradeRun, null, 'still no trade run before auto-sell is enabled');
  await screenshot(evidence('trade-full-blocked-before-ui.png'));

  // Open Supplies; the crystal row shows the per-resource auto-sell checkbox.
  await page.press('KeyI');
  await page.waitFor("!!document.querySelector('[data-autosell=\"crystal\"]')");
  await page.pause(250);
  await sim(`(() => { document.querySelector('[data-autosell="crystal"]').scrollIntoView({ block: 'center' }); return true; })()`);
  await page.pause(250);
  await screenshot(evidence('trade-supplies-autosell-off.png'));

  // Tick the real checkbox and run one synchronous simulation pass: the click must clear
  // the blocked wait immediately (tradeCd=5 beforehand) and the house must set out, dock,
  // sell, free the hold and resume foraging. Clicking and stepping in one page call keeps a
  // real animation frame from slipping in between the click and the start of the journey.
  const run = await sim(`(() => {
    const g = window.__wanderhaus;
    __tt.place(true); // clean open ground, facing Homeport, not docked
    __tt.preferHomeport();
    g.tradeCd = 5; g.docked = null; g.lastDockKey = ''; g.dockPause = 0; g.tradeRun = null; g.tradeRunT = 0;
    g.forageTarget = null; g.forageT = 0; g.autoSellT = 0;
    g.log.length = 0;
    const cb = document.querySelector('[data-autosell="crystal"]');
    cb.click();
    const ui = { checked: cb.checked, auto: g.autoSellRes.crystal, tradeCd: g.tradeCd, docked: !!g.docked };

    const start = { t: g.time, coins: g.coins, earned: g.stats.earned, harvested: g.stats.harvested, cargo: g.cargoUsed() };
    const sumRes = () => Object.values(g.res).reduce((a, b) => a + b, 0);
    let firstRun = null, firstRunT = null, runs = 0, soldT = null, cargoAfterSale = null, coinsAfterSale = null, saleTown = null;
    let earnedAtSale = 0, resAtSale = 0, sawForage = false, firstForageT = null, maxActive = 0, gainT = null, gainKind = null;
    const dockedTowns = [];
    for (let i = 0; i < 3600; i++) {
      const hadRun = !!g.tradeRun;
      g.update(0.1);
      if (!hadRun && g.tradeRun) {
        runs++;
        if (firstRun === null) { firstRun = g.tradeRun.name; firstRunT = +(g.time - start.t).toFixed(2); }
      }
      if (g.docked && !dockedTowns.includes(g.docked.name)) dockedTowns.push(g.docked.name);
      // The trade-run arrival sells the full crystal hold: the cargo drop (not a stray coin
      // pickup) is the reliable signal that the sale happened.
      if (soldT === null && g.cargoUsed() < start.cargo - 1) {
        soldT = +(g.time - start.t).toFixed(2);
        cargoAfterSale = +g.cargoUsed().toFixed(2);
        coinsAfterSale = Math.floor(g.coins);
        saleTown = g.docked ? g.docked.name : null;
        earnedAtSale = g.stats.earned; resAtSale = sumRes();
      }
      if (soldT !== null) {
        const active = g.harvs.filter((h) => h.active).length;
        maxActive = Math.max(maxActive, active);
        if (!sawForage && (g.forageTarget || active)) { sawForage = true; firstForageT = +(g.time - start.t).toFixed(2); }
        const resGain = sumRes() > resAtSale + 0.5;
        const earnedGain = g.stats.earned > earnedAtSale + 0.5;
        const nodeGain = g.stats.harvested > start.harvested;
        if (gainT === null && (resGain || earnedGain || nodeGain)) {
          gainT = +(g.time - start.t).toFixed(2);
          gainKind = resGain ? 'resources' : earnedGain ? 'coins' : 'node';
        }
        if (sawForage && gainT !== null) break;
      }
    }
    return {
      ui,
      runs, firstRun, firstRunT, soldT, saleTown, cargoAfterSale, coinsAfterSale,
      sawForage, firstForageT, maxActive, gainT, gainKind, dockedTowns,
      t: +(g.time - start.t).toFixed(2), cargo: +g.cargoUsed().toFixed(1), free: +g.cargoFree().toFixed(1),
      mode: g.mode, docked: g.docked ? g.docked.name : null, tradeRun: g.tradeRun ? g.tradeRun.name : null,
      harvested: g.stats.harvested - start.harvested,
      log: g.log.map((l) => l.msg),
    };
  })()`);
  const ui = run.ui;
  const journey = run;
  log('ui auto-sell click: ' + JSON.stringify(ui));
  log('journey: ' + JSON.stringify({ ...journey, ui: undefined, log: undefined }));
  assert.equal(ui.checked, true, 'the real Supplies checkbox renders as checked after the click');
  assert.equal(ui.auto, true, 'the real Supplies checkbox ticks auto-sell for crystal');
  assert.equal(ui.tradeCd, 0, 'the UI handler clears the blocked trade cooldown immediately');
  assert.equal(ui.docked, false, 'the house is not already docked for the departure check');
  assert.equal(journey.firstRun, 'Homeport', 'the trade run heads for the nearby town');
  assert.ok(journey.firstRunT !== null && journey.firstRunT <= 2, 'the trade run starts within a couple of seconds of ticking the checkbox');
  assert.ok(journey.soldT !== null, 'the house docks and sells the crystals');
  assert.equal(journey.saleTown, 'Homeport', 'the sale happens at the trade-run town');
  assert.ok(journey.cargoAfterSale !== null && journey.cargoAfterSale <= 1, 'auto-selling the crystals empties the hold');
  assert.ok(journey.coinsAfterSale > 100, 'the sale pays coins');
  assert.equal(journey.sawForage, true, 'foraging resumes once the hold is free');
  assert.ok(journey.maxActive >= 1, 'a harvester comes back online after the sale');
  assert.ok(journey.gainT !== null, 'the resumed foraging brings in resources/coins or depletes a node');
  assert.ok(journey.log.some((m) => m.includes('Heading to Homeport to trade')), 'the departure is journaled');
  assert.ok(journey.log.some((m) => m.includes('Sold goods for')), 'the sale is journaled');
  assert.ok(!journey.log.some((m) => m.includes('nothing aboard is set to auto-sell')), 'no blocked-hold line appears once auto-sell is on');
  assert.equal(journey.mode, 'forage', 'the house is back in forage mode after trading');

  await page.evaluate('document.activeElement?.blur()');
  await page.press('Escape');
  await page.pause(350);
  const afterJourney = await snap();
  log('afterJourney: ' + JSON.stringify({ status: afterJourney.status, notice: afterJourney.notice, cargo: afterJourney.cargo, free: afterJourney.free, res: afterJourney.res }));
  assert.notEqual(afterJourney.status, 'Cargo full — nothing set to auto-sell', 'the HUD no longer reports the blocked hold');
  assert.equal(afterJourney.notice, null, 'the blocked-hold notice is gone after recovery');
  assert.ok(afterJourney.free > 0, 'the hold has room again');
  await screenshot(evidence('trade-full-resumed.png'));

  // ---------------------------------------------------------------- 3b. direct autoSellRes mutation still recovers fast
  // A test or another UI path may flip `game.autoSellRes` without calling wakeTrade; the short
  // blocked retry must still get the house on the road within a few seconds, not a minute.
  const directSetup = await sim(`(() => {
    __tt.reset();
    const g = window.__wanderhaus;
    g.autoSellRes.crystal = false;
    g.res.crystal = g.cargoCap;
    g.coins = 0;
    __tt.preferHomeport();
    const placed = __tt.place(true);
    g.log.length = 0;
    return { placed, cap: g.cargoCap };
  })()`);
  assert.ok(directSetup.placed, 'placed for the direct autoSellRes recovery test');
  await step(20);
  const direct = await sim(`(() => {
    const g = window.__wanderhaus;
    __tt.place(true);
    __tt.preferHomeport();
    g.tradeCd = 4; // the blocked retry is pending
    g.autoSellRes.crystal = true; // direct mutation, no UI wake
    const start = g.time;
    let firstRun = null, firstRunT = null;
    for (let i = 0; i < 100; i++) {
      const had = !!g.tradeRun;
      g.update(0.1);
      if (!had && g.tradeRun) { firstRun = g.tradeRun.name; firstRunT = +(g.time - start).toFixed(2); break; }
    }
    return { firstRun, firstRunT, docked: !!g.docked };
  })()`);
  log('direct autoSellRes: ' + JSON.stringify(direct));
  assert.equal(direct.firstRun, 'Homeport', 'a direct autoSellRes change still starts the trade run');
  assert.ok(direct.firstRunT !== null && direct.firstRunT <= 4.5, 'a direct autoSellRes change recovers on the short blocked retry, not a minute');

  // ---------------------------------------------------------------- 4. arrival with residual unsellable cargo does not bounce
  const setup4 = await sim(`(() => {
    __tt.reset();
    const g = window.__wanderhaus;
    // Only scrap is sellable: 1 unit, with crystal (the rest of the full hold) auto-sell off.
    for (const r of Object.keys(g.autoSellRes)) g.autoSellRes[r] = false;
    g.autoSellRes.scrap = true;
    g.res.crystal = g.cargoCap - 1;
    g.res.scrap = 1;
    g.coins = 0;
    g.harvs.length = 0; // isolate the travel loop: a lucky pickup must not legitimately trigger a second run
    __tt.preferHomeport();
    const placed = __tt.place(true);
    g.log.length = 0;
    return { placed, cap: g.cargoCap, cargo: g.cargoUsed(), hasSellable: g.hasSellable() };
  })()`);
  assert.ok(setup4.placed, 'placed for the arrival/no-sellable test');
  assert.equal(setup4.cargo, setup4.cap, 'the hold is full before the trade run');
  assert.equal(setup4.hasSellable, true, 'one scrap unit is sellable, so the run may depart');

  const arrival = await sim(`(() => {
    const g = window.__wanderhaus;
    const start = { t: g.time, coins: g.coins, cargo: g.cargoUsed() };
    // A real animation frame may already have set the run between setup and this probe.
    const activeAtStart = g.tradeRun ? g.tradeRun.name : null;
    let departed = activeAtStart ? 1 : 0, runName = activeAtStart, arrived = false, soldT = null, cargoAfterSale = null, depAfterArrival = 0;
    const dockedTowns = [];
    for (let i = 0; i < 3600; i++) {
      const hadRun = !!g.tradeRun;
      g.update(0.1);
      if (!hadRun && g.tradeRun) {
        departed++;
        if (runName === null) runName = g.tradeRun.name;
        if (arrived) depAfterArrival++;
      }
      if (g.docked && !dockedTowns.includes(g.docked.key)) dockedTowns.push(g.docked.key);
      // Only the 1 sellable scrap unit leaves; the crystal hold stays near-full.
      if (!arrived && g.cargoUsed() < start.cargo - 0.5) {
        arrived = true;
        soldT = +(g.time - start.t).toFixed(2);
        cargoAfterSale = +g.cargoUsed().toFixed(2);
      }
      // Watch six short retries after the arrival: enough to catch an immediate bounce, short
      // enough that aimless wandering cannot reach the next town 48 tiles away.
      if (arrived && g.time - start.t > soldT + 25) break;
    }
    return {
      departed, runName, arrived, soldT, cargoAfterSale, depAfterArrival, dockedTowns,
      t: +(g.time - start.t).toFixed(2), cargo: +g.cargoUsed().toFixed(1), free: +g.cargoFree().toFixed(1),
      tradeRun: g.tradeRun ? g.tradeRun.name : null, hasSellable: g.hasSellable(),
      tradeCd: +g.tradeCd.toFixed(1), docked: g.docked ? g.docked.name : null,
      log: g.log.map((l) => l.msg),
    };
  })()`);
  log('arrival: ' + JSON.stringify({ ...arrival, log: undefined }));
  assert.equal(arrival.departed, 1, 'exactly one trade run departs to sell the scrap');
  assert.equal(arrival.runName, 'Homeport', 'the run goes to the nearby town');
  assert.equal(arrival.arrived, true, 'the house reaches the town and sells the sellable goods');
  assert.ok(arrival.cargoAfterSale !== null && Math.abs(arrival.cargoAfterSale - (setup4.cap - 1)) < 0.01, 'only the scrap sells; the crystal hold stays near-full');
  assert.ok(arrival.soldT !== null && arrival.t > arrival.soldT + 24, 'the scenario watches 25 seconds (six short retries) after the sale');
  assert.equal(arrival.depAfterArrival, 0, 'the house does not bounce to another town after the sale');
  assert.equal(arrival.tradeRun, null, 'no trade run is active after the arrival');
  assert.equal(arrival.hasSellable, false, 'nothing aboard is sellable after the sale');
  assert.equal(arrival.dockedTowns.length, 1, 'only the one destination town is visited');
  assert.equal(arrival.dockedTowns[0], 'home', 'the one destination is Homeport');
  assert.equal(arrival.log.filter((m) => m.includes('Heading to')).length, 1, 'only one departure is journaled');
  assert.equal(arrival.log.filter((m) => m.includes('Sold goods for')).length, 1, 'only one sale is journaled');
  assert.equal(arrival.log.filter((m) => m.includes('Cargo is nearly full') && m.includes('nothing aboard is set to auto-sell')).length, 1, 'the still-near-full reason is journaled once');
  assert.ok(arrival.log.some((m) => m.includes('Cargo is nearly full') && m.includes('nothing aboard is set to auto-sell')), 'the arrival explains why the rest of the hold cannot be sold');
  assert.ok(arrival.tradeCd >= 0 && arrival.tradeCd <= 4.2, 'the hold waits on the short blocked retry, not the old 90s cooldown');

  const afterArrival = await snap();
  log('afterArrival: ' + JSON.stringify({ status: afterArrival.status, notice: afterArrival.notice, cargo: afterArrival.cargo, docked: afterArrival.docked }));
  assert.ok(afterArrival.notice && afterArrival.notice.includes('Auto-sell'), 'the HUD notice still points at auto-sell for the unsellable remainder');
  if (afterArrival.docked) {
    assert.ok(afterArrival.status.startsWith('Passing through Homeport'), 'a docked house keeps its normal docked status');
  } else {
    assert.ok(afterArrival.status.startsWith('Foraging · cargo '), 'near-full unsellable cargo keeps the foraging label plus the reason');
    assert.ok(afterArrival.status.includes('nothing set to auto-sell'), 'the near-full status names the blocker');
  }

  // ---------------------------------------------------------------- 5. armed project reserves a full hold
  const setup5 = await sim(`(() => {
    __tt.reset();
    const g = window.__wanderhaus;
    g.coins = 0; // keeps the first expansion from being affordable, so the project stays armed
    const adds = [
      g.addProjectItem({ kind: 'expand', id: 'w' }),
      g.addProjectItem({ kind: 'expand', id: 'h' }),
      g.addProjectItem({ kind: 'alcove', id: 'alcove' }),
    ];
    const armed = g.armProject();
    const needs = g.planNeeds();
    const cap = g.cargoCap;
    // Fill the hold entirely with goods the project is holding back (wood up to its need, rest stone).
    const wood = Math.min(Math.ceil(needs.wood ?? 0), cap);
    g.res.wood = wood;
    g.res.stone = cap - wood;
    __tt.preferHomeport();
    const placed = __tt.place(false);
    g.log.length = 0;
    return {
      adds, armed, placed, cap, wood, stone: g.res.stone, needs: { wood: needs.wood, stone: needs.stone },
      protectedAll: g.res.wood <= Math.ceil(needs.wood ?? 0) && g.res.stone <= Math.ceil(needs.stone ?? 0),
      hasSellable: g.hasSellable(),
    };
  })()`);
  log('project setup: ' + JSON.stringify(setup5));
  assert.ok(setup5.adds.every((r) => r.ok), 'the growth ghosts were added to the project');
  assert.equal(setup5.armed.ok, true, 'the project is armed');
  assert.ok(setup5.protectedAll, 'the full hold is entirely within what the armed project reserves');
  assert.equal(setup5.hasSellable, false, 'the project reservation leaves nothing sellable');

  await step(30);
  const projectBlocked = await snap();
  log('project blocked: ' + JSON.stringify({ status: projectBlocked.status, notice: projectBlocked.notice, cargo: projectBlocked.cargo, project: projectBlocked.project, tradeRun: projectBlocked.tradeRun }));
  assert.equal(projectBlocked.project.armed, true, 'the project is still armed while waiting');
  assert.equal(projectBlocked.project.items, 3, 'the project has not built without coins');
  assert.equal(projectBlocked.cargo, setup5.cap, 'the hold is full of project-reserved goods');
  assert.equal(projectBlocked.hasSellable, false, 'project-reserved goods are not sellable');
  assert.equal(projectBlocked.tradeRun, null, 'no trade run departs with the hold reserved');
  assert.equal(projectBlocked.forageTarget, null, 'no forage target with no cargo room');
  assert.equal(projectBlocked.activeHarvs, 0, 'harvesters are inactive with no cargo room');
  assert.equal(projectBlocked.status, 'Cargo full — reserved for the project', 'the HUD explains that the armed project reserves the hold');
  assert.ok(projectBlocked.notice && projectBlocked.notice.includes('project') && projectBlocked.notice.includes('Supplies (I)'), 'the notice points at the project controls in Supplies');
  assert.ok(projectBlocked.log.some((m) => m.includes('Cargo is full') && m.includes('reserved for the armed project')), 'the project reservation is journaled');
  await screenshot(evidence('trade-project-blocked.png'));

  // Pausing the project frees the protected goods -> the trade run starts on the short retry.
  const projectRecovery = await sim(`(() => {
    const g = window.__wanderhaus;
    __tt.preferHomeport();
    const paused = g.pauseProject();
    const sellableAfterPause = g.hasSellable();
    const start = g.time;
    let firstRun = null, firstRunT = null, runs = 0;
    for (let i = 0; i < 160; i++) {
      const had = !!g.tradeRun;
      g.update(0.1);
      if (!had && g.tradeRun) {
        runs++;
        if (firstRun === null) { firstRun = g.tradeRun.name; firstRunT = +(g.time - start).toFixed(2); }
        break;
      }
    }
    return { paused, sellableAfterPause, firstRun, firstRunT, runs, armed: g.project.armed, pausedFlag: g.project.paused, log: g.log.slice(-5).map((l) => l.msg) };
  })()`);
  log('project recovery: ' + JSON.stringify(projectRecovery));
  assert.equal(projectRecovery.paused, true, 'the project can be paused');
  assert.equal(projectRecovery.sellableAfterPause, true, 'pausing the project makes the lock-sellable surplus sellable');
  assert.ok(projectRecovery.firstRun !== null, 'the house sets out to trade once the project stops reserving the hold');
  assert.ok(projectRecovery.firstRunT !== null && projectRecovery.firstRunT <= 5, 'the trade run starts within the short retry after pausing');
  assert.equal(projectRecovery.armed, true, 'the paused project stays queued');

  // ---------------------------------------------------------------- 6. locks and Trade runs off
  // 6a: locked hold -> real Supplies Lock "0" button unlocks and wakes the trade run.
  const setup6 = await sim(`(() => {
    __tt.reset();
    const g = window.__wanderhaus;
    g.keep.wood = g.cargoCap;
    g.res.wood = g.cargoCap;
    g.coins = 0;
    __tt.preferHomeport();
    const placed = __tt.place(false);
    g.log.length = 0;
    return { placed, cap: g.cargoCap, hasSellable: g.hasSellable(), keepWood: g.keep.wood };
  })()`);
  assert.ok(setup6.placed, 'placed for the locked-hold test');
  assert.equal(setup6.keepWood, setup6.cap, 'the whole wood hold is locked');
  assert.equal(setup6.hasSellable, false, 'a fully locked hold has nothing sellable');
  await step(30);
  const locked = await snap();
  log('locked: ' + JSON.stringify({ status: locked.status, notice: locked.notice, tradeRun: locked.tradeRun, cargo: locked.cargo }));
  assert.equal(locked.status, 'Cargo full — all locked from auto-sell', 'the HUD distinguishes an all-locked hold');
  assert.ok(locked.notice && locked.notice.includes('Lock') && locked.notice.includes('Supplies (I)'), 'the notice points at the Lock control in Supplies');
  assert.equal(locked.tradeRun, null, 'a locked hold does not depart');
  assert.ok(locked.log.some((m) => m.includes('Cargo is full') && m.includes('locked from auto-sell')), 'the locked hold is journaled');
  await screenshot(evidence('trade-locked.png'));

  await page.press('KeyI');
  await page.waitFor("!!document.querySelector('[data-autosell=\"wood\"]')");
  await page.pause(250);
  const lockedUi = await sim(`(() => {
    const g = window.__wanderhaus;
    __tt.place(true);
    __tt.preferHomeport();
    g.tradeCd = 5; g.docked = null; g.lastDockKey = ''; g.dockPause = 0; g.tradeRun = null; g.tradeRunT = 0;
    g.log.length = 0;
    const row = document.querySelector('[data-autosell="wood"]').closest('tr');
    const unlock = [...row.querySelectorAll('button')].find((b) => b.textContent.trim() === '0');
    if (!unlock) return { error: 'no unlock button' };
    unlock.click();
    const afterClick = { keepWood: g.keep.wood, tradeCd: g.tradeCd };
    const start = g.time;
    let firstRun = null, firstRunT = null;
    for (let i = 0; i < 160; i++) {
      const had = !!g.tradeRun;
      g.update(0.1);
      if (!had && g.tradeRun) {
        firstRun = g.tradeRun.name; firstRunT = +(g.time - start).toFixed(2);
        break;
      }
    }
    return { ...afterClick, firstRun, firstRunT, docked: !!g.docked, log: g.log.slice(-4).map((l) => l.msg) };
  })()`);
  log('locked unlock: ' + JSON.stringify(lockedUi));
  assert.ok(!lockedUi.error, 'the Supplies Lock row exposes an unlock control');
  assert.equal(lockedUi.keepWood, 0, 'the real Lock "0" control unlocks the wood hold');
  assert.equal(lockedUi.tradeCd, 0, 'lowering a Lock clears the blocked trade cooldown');
  assert.equal(lockedUi.firstRun, 'Homeport', 'the newly sellable hold sets out for Homeport');
  assert.ok(lockedUi.firstRunT !== null && lockedUi.firstRunT <= 2, 'the trade run starts promptly after unlocking');
  await page.evaluate('document.activeElement?.blur()');
  await page.press('Escape');
  await page.pause(250);

  // 6b: sellable full hold with Trade runs off -> status explains it; the real HUD switch wakes it.
  const setup6b = await sim(`(() => {
    __tt.reset();
    const g = window.__wanderhaus;
    g.res.wood = g.cargoCap; // default wood Lock=20 leaves plenty sellable
    g.settings.returnWhenFull = false;
    g.coins = 0;
    __tt.preferHomeport();
    const placed = __tt.place(false);
    g.log.length = 0;
    return { placed, cap: g.cargoCap, hasSellable: g.hasSellable() };
  })()`);
  assert.ok(setup6b.placed, 'placed for the trade-runs-off test');
  assert.equal(setup6b.hasSellable, true, 'the sellable hold could trade if Trade runs were on');
  await step(30);
  const tradeOff = await snap();
  log('trade-off: ' + JSON.stringify({ status: tradeOff.status, notice: tradeOff.notice, tradeRun: tradeOff.tradeRun, returnWhenFull: tradeOff.returnWhenFull }));
  assert.equal(tradeOff.status, 'Cargo full — trade runs are off', 'the HUD explains that Trade runs are switched off');
  assert.ok(tradeOff.notice && tradeOff.notice.includes('Trade runs'), 'the notice points at the Trade runs switch');
  assert.equal(tradeOff.tradeRun, null, 'no run departs while Trade runs are off');
  assert.equal(tradeOff.returnWhenFull, false, 'the setting is still off (the game did not silently flip it)');

  // Let the HUD re-render the switch as off, then toggle it through the real button.
  await page.pause(350);
  const switchOn = await sim(`(() => {
    const g = window.__wanderhaus;
    __tt.preferHomeport();
    g.tradeCd = 5; // a blocked wait the UI handler must clear
    const btn = document.querySelector('[data-hud="trade-runs"]');
    if (!btn) return { error: 'no trade-runs switch' };
    const wasChecked = btn.getAttribute('aria-checked');
    btn.click();
    const afterClick = { returnWhenFull: g.settings.returnWhenFull, tradeCd: g.tradeCd, wasChecked };
    const start = g.time;
    let firstRun = null, firstRunT = null;
    for (let i = 0; i < 80; i++) {
      const had = !!g.tradeRun;
      g.update(0.1);
      if (!had && g.tradeRun) {
        firstRun = g.tradeRun.name; firstRunT = +(g.time - start).toFixed(2);
        break;
      }
    }
    return { ...afterClick, firstRun, firstRunT };
  })()`);
  log('trade-runs switch: ' + JSON.stringify(switchOn));
  assert.ok(!switchOn.error, 'the HUD has a Trade runs switch');
  assert.equal(switchOn.wasChecked, 'false', 'the HUD switch reads as off before toggling');
  assert.equal(switchOn.returnWhenFull, true, 'the real HUD switch turns Trade runs back on');
  assert.equal(switchOn.tradeCd, 0, 'switching Trade runs on clears the blocked cooldown');
  assert.equal(switchOn.firstRun, 'Homeport', 'the trade run departs for Homeport once Trade runs are on');
  assert.ok(switchOn.firstRunT !== null && switchOn.firstRunT <= 2, 'the run starts within a couple of seconds of the switch');

  log('trade-full scenarios complete');
}
