// M3 human-review regression scenario.
// Run: node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/m3-review.mjs
//
// Covers the five observations from the first player review of the M0–M3 slice:
//   1/5. Catalogue hover must not move cards; the Workshop right panel starts dense
//        enough that the first part row is visible above the fold.
//   2.   Driver (at the helm inside the 2x2 cockpit) and cat (on the 1x2 bunk) render
//        above the furniture they occupy, verified by sampling their distinctive
//        art colours from the Workshop canvas.
//   6.   Roof Closed gates canvas interaction: no selection, no placement, and a clear
//        "open the roof" refusal while a hand is active.
//   7.   Hull-edge door/window art can be selected (and a fitting placed) from just
//        outside the deck, without first targeting the grid cell.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const SEED = 'mossy-teapot-42';
const EVIDENCE_DIR = resolve(process.cwd(), '.artifacts/m3/review');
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
  await page.pause(600);

  const sim = (fn) => page.evaluate(fn);
  const probe = () => page.evaluate('window.__wanderhausDebug.workshopProbe()');
  const tap = async (sel) => {
    const found = await page.evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); el?.click(); return !!el; })()`);
    await page.pause(240);
    return found;
  };
  const press = async (k) => { await page.press(k); await page.pause(220); };
  const openWorkshop = async () => {
    if (!(await page.evaluate("!!document.querySelector('[data-workshop-root]')"))) {
      await page.evaluate("document.querySelector('[data-hud=\"workshop\"]')?.click()");
      await page.waitFor("!!document.querySelector('[data-workshop-root]')");
      await page.pause(700);
    }
  };
  const movePoint = async (clientX, clientY, settle = 200) => {
    await page.evaluate(`(() => {
      const cv = document.querySelector('canvas.cursor-pointer');
      cv.dispatchEvent(new MouseEvent('mousemove', { clientX: ${clientX}, clientY: ${clientY}, bubbles: true }));
    })()`);
    await page.pause(settle);
  };
  const clickPoint = async (clientX, clientY) => {
    // Move first, settle a frame (React updates the hover preview), then click — the same
    // order a real mouse produces. A fully synchronous move+click can leave the click
    // handler reading stale hover state.
    await movePoint(clientX, clientY, 120);
    await page.evaluate(`(() => {
      const cv = document.querySelector('canvas.cursor-pointer');
      cv.dispatchEvent(new MouseEvent('click', { clientX: ${clientX}, clientY: ${clientY}, bubbles: true }));
    })()`);
    await page.pause(280);
  };
  const clickCell = async (gx, gy) => {
    const p = await page.evaluate(`window.__wanderhausDebug.workbenchPoint(${gx}, ${gy})`);
    await clickPoint(p.clientX, p.clientY);
  };

  // ---- deterministic slice state: driver settled at the helm, cat asleep far from the bunk ----
  const setup = await sim(`(() => {
    const g = window.__wanderhaus;
    const d = window.__wanderhausDebug;
    g.legacyOn = false;
    g.parked = true; g.parkUntil = g.time + 1e9; g.av.idleT = 1e9;
    g.v.x = g.homeX; g.v.y = g.homeY; g.v.angle = 0; g.v.speed = 0;
    g.roofMode = 'cutaway';
    d.adoptDebugCat();
    for (let i = 0; i < 30; i++) g.update(0.05);
    const helm = d.layoutProbe().helms[0];
    const hc = g.cellLocal(helm);
    g.manual = true;
    g.av.inside = true; g.av.lx = hc.x; g.av.ly = hc.y; g.av.idleT = 0;
    g.computeStats(); g.relocateDriver();
    for (let i = 0; i < 90; i++) g.update(0.05);
    g.av.idleT = 1e9;
    // Cat far from the bunk for the control sample; it sleeps there until moved below.
    const far = g.cellLocal(g.cellIndex(4, 3));
    g.cat.x = far.x; g.cat.y = far.y; g.cat.z = 0; g.cat.mode = 'sleep'; g.cat.modeT = 30;
    g.cat.pounceT = 100; g.cat.onPerch = false; g.cat.pendingPerch = null; g.cat.path = null; g.cat.jump = null;
    return { helm, driver: d.driverProbe(), cat: d.catProbe(), gridW: g.gridW, gridH: g.gridH };
  })()`);
  assert.equal(setup.gridW, 6, 'the review starts on the 6×4 starter');
  assert.equal(setup.gridH, 4, 'the review starts on the 6×4 starter');
  assert.equal(setup.driver.inside, true, 'the driver is in the home');
  assert.equal(setup.driver.cell, setup.helm, 'the driver is settled at the helm');
  assert.equal(setup.cat.ready, true, 'the cat is alive');
  await openWorkshop();
  await page.pause(500);

  // ---- 1. right-panel density ----
  const density = await page.evaluate(`(() => {
    const root = document.querySelector('[data-workshop-root]');
    const part = document.querySelector('[data-part]');
    const r = part?.getBoundingClientRect();
    const tops = (sel) => [...root.querySelectorAll(sel)].map((el) => Math.round(el.getBoundingClientRect().top));
    const project = root.querySelector('[data-project-card]')?.getBoundingClientRect();
    const search = root.querySelector('input[aria-label="Search parts"]');
    return {
      firstTop: r?.top ?? null,
      firstBottom: r?.bottom ?? null,
      shelfTops: tops('[data-shelf]'),
      shelfLabels: [...root.querySelectorAll('[data-shelf]')].map((el) => (el.textContent || '').trim()),
      catTops: tops('[data-cat]'),
      catCount: root.querySelectorAll('[data-cat]').length,
      projectHeight: project?.height ?? null,
      projectText: root.querySelector('[data-project-card]')?.innerText || '',
      searchLabels: [...root.querySelectorAll('label')].filter((el) => /Search parts/i.test(el.textContent || '') && el.getBoundingClientRect().height > 0).length,
      hasSearch: !!search,
      searchTop: search?.getBoundingClientRect().top ?? null,
    };
  })()`);
  assert.ok(density.firstTop !== null, 'the Buildable shelf shows part cards');
  assert.ok(density.firstTop < 400, 'the first part row is visible above the fold (top=' + density.firstTop + ')');
  assert.ok(density.firstTop > 100, 'the first part row is not hidden under the header (top=' + density.firstTop + ')');
  assert.equal(density.shelfLabels.length, 4, 'all four shelves remain');
  assert.ok(Math.max(...density.shelfTops) - Math.min(...density.shelfTops) <= 2, 'the shelf tabs sit on one row (' + density.shelfTops.join(',') + ')');
  assert.ok(density.catCount >= 10, 'the category strip is complete (' + density.catCount + ' chips)');
  assert.ok(Math.max(...density.catTops) - Math.min(...density.catTops) <= 2, 'category chips sit on one non-wrapping row (' + density.catTops.join(',') + ')');
  assert.ok(density.projectHeight !== null && density.projectHeight < 80, 'the empty project card is compact (' + density.projectHeight + 'px)');
  assert.ok(/No project yet/i.test(density.projectText), 'the compact project card still says there is no project');
  assert.equal(density.searchLabels, 0, 'the Search parts label is gone');
  assert.equal(density.hasSearch, true, 'the search input remains (found by aria-label)');
  await screenshot(evidence('review-panel.png'));
  log('density: ' + JSON.stringify({ firstTop: density.firstTop, projectHeight: density.projectHeight, shelfTops: density.shelfTops, catCount: density.catCount }));

  // ---- 1. hover must never move the cards ----
  const cardRects = () => page.evaluate(`[...document.querySelectorAll('[data-part]')].map((el) => {
    const r = el.getBoundingClientRect();
    return [el.getAttribute('data-part'), Math.round(r.left * 10) / 10, Math.round(r.top * 10) / 10, Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10];
  })`);
  const beforeHover = await cardRects();
  assert.ok(await page.evaluate("!!document.querySelector('[data-part=\"plant\"]')"), 'the known Potted Plant card is in the catalogue');
  await page.evaluate(`(() => {
    const el = document.querySelector('[data-part="plant"]');
    el?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    el?.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
  })()`);
  await page.pause(260);
  const afterHover = await cardRects();
  assert.deepEqual(afterHover, beforeHover, 'hovering a design does not move any part card');
  const hoverInfo = await page.evaluate(`(() => {
    const h = document.querySelector('[data-part-hover]');
    const r = h?.getBoundingClientRect();
    const st = h ? getComputedStyle(h) : null;
    return {
      present: !!h,
      teaching: document.querySelector('[data-teaching-line]')?.innerText || '',
      text: h?.innerText || '',
      position: st?.position || null,
      pointerEvents: st?.pointerEvents || null,
      top: r?.top ?? null,
      bottom: r?.bottom ?? null,
      firstCardTop: document.querySelector('[data-part]')?.getBoundingClientRect().top ?? null,
    };
  })()`);
  assert.equal(hoverInfo.present, true, 'hovering shows the design slip');
  assert.ok(/Potted Plant/i.test(hoverInfo.text), 'the hover slip names the hovered design');
  assert.ok(/Cozy anywhere inside/i.test(hoverInfo.teaching), 'the hover slip keeps the teaching line (' + hoverInfo.teaching.slice(0, 60) + ')');
  assert.ok(hoverInfo.position === 'absolute' || hoverInfo.position === 'fixed', 'the hover slip is out of flow (' + hoverInfo.position + ')');
  assert.equal(hoverInfo.pointerEvents, 'none', 'the hover slip cannot steal hover from the cards');
  assert.ok(hoverInfo.bottom <= hoverInfo.firstCardTop + 1, 'the hover slip sits at the top of the panel without covering the cards (' + hoverInfo.bottom + ' vs ' + hoverInfo.firstCardTop + ')');
  await screenshot(evidence('review-hover.png'));
  await page.evaluate(`(() => {
    const el = document.querySelector('[data-part="plant"]');
    el?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
    el?.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
  })()`);
  await page.pause(160);
  log('hover: stable; slip=' + JSON.stringify({ position: hoverInfo.position, top: hoverInfo.top, bottom: hoverInfo.bottom, firstCardTop: hoverInfo.firstCardTop }));

  // The preview is pinned beside the scrolling panel, not inside the scrolled content, so
  // it must stay readable when the catalogue is scrolled to its last cards.
  await page.evaluate(`(() => { const a = document.querySelector('[data-workshop-root] aside > div'); a.scrollTop = a.scrollHeight; })()`);
  await page.pause(250);
  await page.evaluate(`(() => {
    const el = document.querySelector('[data-part="catapult"]');
    el?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    el?.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
  })()`);
  await page.pause(220);
  const scrolledHover = await page.evaluate(`(() => {
    const h = document.querySelector('[data-part-hover]');
    const r = h?.getBoundingClientRect();
    const a = document.querySelector('[data-workshop-root] aside > div');
    return { present: !!h, top: r?.top ?? null, bottom: r?.bottom ?? null, scrollTop: a?.scrollTop ?? null, text: h?.innerText || '' };
  })()`);
  assert.equal(scrolledHover.present, true, 'hovering a lower card while scrolled still shows the slip');
  assert.ok(scrolledHover.scrollTop > 100, 'the catalogue actually scrolled (' + scrolledHover.scrollTop + ')');
  assert.ok(scrolledHover.top !== null && scrolledHover.top >= 60, 'the hover slip stays pinned at the top of the panel while scrolled (top=' + scrolledHover.top + ')');
  assert.ok(scrolledHover.bottom !== null && scrolledHover.bottom < 400, 'the hover slip remains on screen while scrolled (bottom=' + scrolledHover.bottom + ')');
  assert.ok(/Rock Lobber/i.test(scrolledHover.text), 'the scrolled hover slip names the lower design');
  await screenshot(evidence('review-hover-scrolled.png'));
  await page.evaluate(`(() => {
    const el = document.querySelector('[data-part="catapult"]');
    el?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
    el?.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
    const a = document.querySelector('[data-workshop-root] aside > div');
    if (a) a.scrollTop = 0;
  })()`);
  await page.pause(220);
  log('hover while scrolled: top=' + scrolledHover.top + ', scrollTop=' + scrolledHover.scrollTop);

  // ---- 2. driver and cat draw above the cockpit and bunk ----
  // Sample distinctive avatar/cat colours from the Workshop canvas. With the cat far
  // away, the bunk region has no cat-coloured pixels; with the cat on the bunk it must
  // show ~1,300 pixels if the cat is drawn over the bed. The driver's shirt is only in
  // the avatar, and is absent when he is hidden behind the cockpit.
  const pixelProbe = () => page.evaluate(`(() => {
    const cv = document.querySelector('canvas.cursor-pointer');
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const img = ctx.getImageData(0, 0, W, H);
    const g = window.__wanderhaus;
    const p = window.__wanderhausDebug.workbenchProbe();
    const S = p.scale;
    const bunk = g.cellLocal(0);
    const bx = W / 2 + bunk.x * S, by = H / 2 + bunk.y * S;
    const near = (x, y, t, tol) => {
      const i = (y * W + x) * 4;
      return Math.abs(img.data[i] - t[0]) + Math.abs(img.data[i + 1] - t[1]) + Math.abs(img.data[i + 2] - t[2]) <= tol;
    };
    let catAtBunk = 0, shirt = 0;
    for (let y = Math.max(0, Math.floor(by - 9 * S)); y < Math.min(H, Math.ceil(by + 9 * S)); y++) {
      for (let x = Math.max(0, Math.floor(bx - 9 * S)); x < Math.min(W, Math.ceil(bx + 9 * S)); x++) {
        if (near(x, y, [232, 168, 124], 24)) catAtBunk++;
      }
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (near(x, y, [255, 122, 89], 24)) shirt++;
    return { W, H, scale: S, catAtBunk, shirt, bunkCenter: [Math.round(bx), Math.round(by)] };
  })()`);
  const control = await pixelProbe();
  assert.ok(control.catAtBunk <= 20, 'control: no cat-coloured pixels in the bunk region while the cat is elsewhere (' + control.catAtBunk + ')');
  assert.ok(control.shirt > 250, 'the driver shirt is visible in the cockpit (' + control.shirt + ' px)');
  await sim(`(() => {
    const g = window.__wanderhaus;
    const bunk = g.cellLocal(0);
    g.cat.x = bunk.x; g.cat.y = bunk.y; g.cat.z = 0; g.cat.mode = 'sleep'; g.cat.modeT = 30;
    g.cat.pounceT = 100; g.cat.onPerch = false; g.cat.pendingPerch = null; g.cat.path = null; g.cat.jump = null;
    return true;
  })()`);
  await page.pause(360);
  const catOnBunk = await pixelProbe();
  assert.ok(catOnBunk.catAtBunk > 400, 'the cat on the bunk is drawn above the bed (' + catOnBunk.catAtBunk + ' cat px)');
  assert.ok(catOnBunk.shirt > 250, 'the driver at the helm is drawn above the cockpit (' + catOnBunk.shirt + ' shirt px)');
  await screenshot(evidence('review-zorder.png'));
  log('z-order: cat px ' + control.catAtBunk + ' → ' + catOnBunk.catAtBunk + ', driver shirt px ' + catOnBunk.shirt);

  // ---- 6. Roof Closed blocks the inside ----
  await tap('[data-roof="closed"]');
  await page.pause(500);
  let p = await probe();
  assert.equal(p.roofView, 'closed', 'Roof Closed sets the closed view');
  assert.equal(p.grid, 'quiet', 'closed roof reports no live placement grid');
  await clickCell(2, 0); // the crate cell — previously clickable through the roof
  p = await probe();
  assert.equal(p.selection, 'none', 'clicking the closed roof does not select the crate under it');
  const stillThere = await sim(`(() => { const g = window.__wanderhaus; return { crate: g.grid[g.cellIndex(2, 0)], status: window.__wanderhausDebug.workshopProbe().status }; })()`);
  assert.equal(stillThere.crate, 'crate', 'the crate is still on the deck');
  assert.ok(!/Selected/i.test(stillThere.status), 'the closed roof does not report a selection');
  await screenshot(evidence('review-roof-closed.png'));

  // With a part in hand, clicking inside the closed roof must not place it or spend the locker copy.
  await sim(`(() => { const g = window.__wanderhaus; g.locker.plant = 1; g.lockerFrom.plant = 'crafted'; return true; })()`);
  await tap('[data-shelf="locker"]');
  await tap('[data-part="plant"]');
  p = await probe();
  assert.equal(p.hand, 'part', 'the locker part is in hand');
  await clickCell(3, 1);
  p = await probe();
  const refused = await sim(`(() => { const g = window.__wanderhaus; return { grid: g.grid[g.cellIndex(3, 1)] ?? null, locker: g.locker.plant ?? 0 }; })()`);
  assert.equal(refused.grid, null, 'the closed roof refuses placing a part onto the inside grid');
  assert.equal(refused.locker, 1, 'the refused placement keeps the locker copy');
  assert.equal(p.hand, 'part', 'the refused placement keeps the part in hand');
  assert.ok(/roof/i.test(p.failure || '') && /open/i.test(p.failure || ''), 'the refusal tells the player to open the roof (' + p.failure + ')');
  await screenshot(evidence('review-roof-refusal.png'));

  // Opening the roof restores the same placement.
  await tap('[data-roof="open"]');
  await page.pause(450);
  p = await probe();
  assert.equal(p.roofView, 'open', 'Roof Open restores the cutaway');
  await clickCell(3, 1);
  p = await probe();
  const placed = await sim(`(() => { const g = window.__wanderhaus; return { grid: g.grid[g.cellIndex(3, 1)] ?? null, locker: g.locker.plant ?? 0 }; })()`);
  assert.equal(placed.grid, 'plant', 'the part places once the roof is open');
  assert.equal(placed.locker, 0, 'the placement consumes the locker copy');
  assert.equal(p.hand, 'empty', 'the hand clears after the placement');
  log('roof: closed blocks selection and placement; open restores placement');

  // ---- 7. Clicking hull-edge art from outside the grid ----
  // (The roof section ended with an empty hand and no selection; Esc here would close the
  // Workshop because there is nothing left to cancel.)
  const door = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const e = g.edgeLayer.find((x) => x.id === 'door');
    const p = g.cellLocal(e.cell);
    const probe = window.__wanderhausDebug.workbenchProbe();
    const cv = document.querySelector('canvas.cursor-pointer');
    const r = cv.getBoundingClientRect();
    // 2.8 world px outside the south hull rim: the visible door step/leaf, outside the grid.
    const lx = p.x, ly = g.hh + 2.8;
    return { edge: { cell: e.cell, side: e.side }, clientX: r.left + r.width / 2 + lx * probe.scale, clientY: r.top + r.height / 2 + ly * probe.scale, inside: g.hh + 2.8 <= g.hh };
  })()`);
  assert.equal(door.inside, false, 'the test click is outside the deck grid');
  await clickPoint(door.clientX, door.clientY);
  p = await probe();
  assert.equal(p.selection, 'edge', 'clicking the outer door art selects the fitting');
  assert.equal(p.selectionIdx, door.edge.cell, 'the selected fitting is the front door boundary');
  const inspector = await page.evaluate("document.querySelector('[data-inspector]')?.innerText || ''");
  assert.ok(/Front Door/i.test(inspector), 'the inspector names the Front Door (' + inspector.replace(/\\n/g, ' ').slice(0, 80) + ')');
  await screenshot(evidence('review-edge-outside.png'));

  // A hand-held hull fitting can likewise be placed by clicking just outside a free rim.
  await press('Escape');
  await tap('[data-shelf="buildable"]');
  await tap('[data-cat="structure"]');
  await tap('[data-edge="window"]');
  p = await probe();
  assert.equal(p.hand, 'edge', 'choosing a Window puts a hull fitting in hand');
  // A valid hand preview opens the "On release" receipt, which shortens the stage. Move
  // once to let the receipt settle, then re-aim at the same local point before clicking —
  // exactly what a player seeing the home shift does before placing.
  const edgeCell = await page.evaluate('window.__wanderhaus.cellIndex(5, 3)');
  const p1 = await page.evaluate('window.__wanderhausDebug.workbenchPoint(5, 3, 1.31, 0.5)');
  await movePoint(p1.clientX, p1.clientY, 260);
  const p2 = await page.evaluate('window.__wanderhausDebug.workbenchPoint(5, 3, 1.31, 0.5)');
  await movePoint(p2.clientX, p2.clientY, 180);
  await page.evaluate(`(() => {
    const cv = document.querySelector('canvas.cursor-pointer');
    cv.dispatchEvent(new MouseEvent('click', { clientX: ${p2.clientX}, clientY: ${p2.clientY}, bubbles: true }));
  })()`);
  await page.pause(300);
  const newWindow = await sim(`(() => { const g = window.__wanderhaus; return g.edgeLayer.find((x) => x.cell === ${edgeCell} && x.side === 'e')?.id ?? null; })()`);
  assert.equal(newWindow, 'window', 'clicking outside the east rim places the held window on that boundary');
  await press('Escape');
  const edgeCount = await sim(`window.__wanderhaus.edgeLayer.length`);
  assert.ok(edgeCount >= 3, 'the placed window joins the edge layer (' + edgeCount + ' fittings)');
  await screenshot(evidence('review-edge-placed.png'));

  log('M3 review regression verified: stable hover, dense panel, character z-order, closed-roof gating, outside edge clicks');
}
