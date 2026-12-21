// M3 acceptance scenario: "Imagine and build".
// Run: node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/m3-project.mjs
//
// Covers: the mode-free shell (no Plan/Edge/Dress/Net/Leads/Cutaway controls), the one
// shared project card in Workshop/Supplies/HUD, catalogue Add/Remove-from-project + Make
// for locker details, an unaffordable ghost that survives save (v16)/reload/offline and
// completes without double-spending, ghost edits (move/rotate/delete/reorder/remove) with
// undo/redo before Build, Build clearing undo so completed construction cannot be rolled
// back, pause/resume/cancel, Run diagnosing a power-starved Claw Arm including ghosts
// (side-effect-free, Show power), one rectangular expansion with ghost-site remapping, and
// town "buy missing here".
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
  const probe = () => page.evaluate('window.__wanderhausDebug.workshopProbe()');
  const point = (gx, gy, fx = 0.5, fy = 0.5) => page.evaluate(`window.__wanderhausDebug.workbenchPoint(${gx}, ${gy}, ${fx}, ${fy})`);
  const cvExpr = "document.querySelector('canvas.cursor-pointer')";
  const tap = async (sel) => {
    const found = await page.evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); el?.click(); return !!el; })()`);
    await page.pause(220);
    return found;
  };
  const clickCell = async (idx, fx = 0.5, fy = 0.5) => {
    const gx = idx % 14, gy = Math.floor(idx / 14);
    const p = await point(gx, gy, fx, fy);
    await page.evaluate(`(() => { const cv = ${cvExpr}; cv.dispatchEvent(new MouseEvent('mousemove', { clientX: ${p.clientX}, clientY: ${p.clientY}, bubbles: true })); cv.dispatchEvent(new MouseEvent('click', { clientX: ${p.clientX}, clientY: ${p.clientY}, bubbles: true })); })()`);
    await page.pause(250);
  };
  const dragCells = async (fromIdx, toIdx) => {
    const a = await point(fromIdx % 14, Math.floor(fromIdx / 14));
    const b = await point(toIdx % 14, Math.floor(toIdx / 14));
    await page.evaluate(`(() => { const cv = ${cvExpr}; cv.dispatchEvent(new MouseEvent('mousedown', { clientX: ${a.clientX}, clientY: ${a.clientY}, button: 0, buttons: 1, bubbles: true })); })()`);
    await page.pause(100);
    await page.evaluate(`(() => { const cv = ${cvExpr}; cv.dispatchEvent(new MouseEvent('mousemove', { clientX: ${b.clientX}, clientY: ${b.clientY}, buttons: 1, bubbles: true })); })()`);
    await page.pause(140);
    await page.evaluate(`window.dispatchEvent(new MouseEvent('mouseup', { clientX: ${b.clientX}, clientY: ${b.clientY}, button: 0, bubbles: true }))`);
    await page.pause(300);
  };
  const press = async (k) => { await page.press(k); await page.pause(220); };
  const ctrlZ = async (shift = false) => {
    await page.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true, shiftKey: ${shift}, bubbles: true, cancelable: true }))`);
    await page.pause(240);
  };
  const openWorkshop = async () => {
    if (!(await page.evaluate("!!document.querySelector('[data-workshop-root]')"))) {
      await page.evaluate("document.querySelector('[data-hud=\"workshop\"]')?.click()");
      await page.waitFor("!!document.querySelector('[data-workshop-root]')");
      await page.pause(500);
    }
  };
  const closeWorkshop = async () => {
    if (await page.evaluate("!!document.querySelector('[data-workshop-root]')")) {
      await page.evaluate("document.querySelector('[data-workshop-root] [data-workshop-close]')?.click()");
      await page.pause(300);
    }
  };
  const itemAt = (id, rot = 0) => sim(`(() => {
    const g = window.__wanderhaus;
    for (let i = 0; i < g.grid.length; i++) if (g.validSiteFor(i, ${JSON.stringify(id)}, ${rot})) return i;
    return -1;
  })()`);
  const itemFitsBothRots = (id) => sim(`(() => {
    const g = window.__wanderhaus;
    for (let i = 0; i < g.grid.length; i++) if (g.validSiteFor(i, ${JSON.stringify(id)}, 0) && g.validSiteFor(i, ${JSON.stringify(id)}, 1)) return i;
    return -1;
  })()`);
  const addGhost = (kind, id, extra = {}) => sim(`(() => {
    const g = window.__wanderhaus;
    const base = { kind: ${JSON.stringify(kind)}, id: ${JSON.stringify(id)}, ...${JSON.stringify(extra)} };
    if (base.kind !== 'module') return g.addProjectItem(base);
    const start = Number.isInteger(base.site) ? base.site : 0;
    for (let n = 0; n < g.grid.length; n++) {
      for (const site of [start + n, (g.grid.length - n - 1)]) {
        if (site < 0 || site >= g.grid.length) continue;
        const r = g.addProjectItem({ ...base, site });
        if (r.ok) return { ok: true, site };
      }
    }
    return { ok: false, reason: 'no site' };
  })()`);

  // ---- stock a deterministic, unaffordable run ----
  const setup = await sim(`(() => {
    const g = window.__wanderhaus;
    g.legacyOn = false;
    g.parked = true; g.parkUntil = g.time + 1e9; g.av.idleT = 1e9;
    g.v.x = g.homeX; g.v.y = g.homeY; g.v.angle = 0; g.v.speed = 0;
    for (const r of Object.keys(g.res)) g.res[r] = 0;
    g.coins = 0;
    for (const id of ['plant', 'bunk', 'crate', 'shield', 'starcore']) if (!g.known.includes(id)) g.known.push(id);
    g.locker = {}; g.lockerFrom = {};
    g.project = { items: [], armed: false, paused: false };
    g.computeStats(); g.relocateDriver();
    g.harvs.length = 0; g.weapons.length = 0;
    return { w: g.gridW, h: g.gridH, goalType: typeof g.goal, hasProject: !!g.project };
  })()`);
  assert.equal(setup.w, 6, 'the slice starts on the 6×4 home');
  assert.equal(setup.h, 4, 'the slice starts on the 6×4 home');
  assert.equal(setup.goalType, 'undefined', 'the old single plan goal is gone');
  assert.equal(setup.hasProject, true, 'the one project model exists');

  await openWorkshop();
  await page.pause(500);

  // ---- 1. shell: no forbidden visible controls or old plan hooks ----
  const shell = await page.evaluate(`(() => {
    const root = document.querySelector('[data-workshop-root]');
    const labels = [...document.querySelectorAll('button')].map((b) => (b.textContent || '').trim());
    const forbidden = labels.filter((t) => /^(Edge|Dress|Net|Plan|Leads|Cutaway|Chassis)$/i.test(t));
    const text = document.body.innerText || '';
    return {
      forbidden,
      planHooks: document.querySelectorAll('[data-plan]').length,
      words: /\b(Plan|Plans|Leads|Cutaway|Edge|Dress|Net)\b/.test(text) ? (text.match(/\b(Plan|Plans|Leads|Cutaway|Edge|Dress|Net)\b/g) || []).slice(0, 8) : [],
      projectCard: !!root.querySelector('[data-project-card]'),
    };
  })()`);
  assert.deepEqual(shell.forbidden, [], 'no visible Edge/Dress/Net/Plan/Leads/Cutaway controls');
  assert.equal(shell.planHooks, 0, 'no legacy data-plan hooks remain');
  assert.deepEqual(shell.words, [], 'the visible interface has no Plan/Edge/Dress/Net/Leads/Cutaway wording');
  assert.equal(shell.projectCard, true, 'the Workshop shows the shared project card');

  // ---- 2. catalogue Add to project -> ghost hand -> click a valid site ----
  assert.ok(await tap('[data-shelf="all"]'), 'the all-designs shelf opens');
  assert.ok(await page.evaluate("!!document.querySelector('[data-part=\"plant\"] [data-add-project=\"plant\"]')"), 'a known unowned blueprint has Add to project as its primary');
  await tap('[data-part="plant"] [data-add-project="plant"]');
  let p = await probe();
  assert.equal(p.hand, 'projectPart', 'Add to project puts a blueprint ghost in hand');
  const plantSite = await itemAt('plant');
  assert.ok(plantSite >= 0, 'the starter has a free site for the plant ghost');
  await clickCell(plantSite);
  const ghostState = await sim(`(() => { const g = window.__wanderhaus; return { items: g.project.items.map((i) => ({ ...i })), armed: g.project.armed, grid: g.grid[${plantSite}] }; })()`);
  assert.equal(ghostState.items.length, 1, 'clicking the site adds one ghost to the project');
  assert.equal(ghostState.items[0].kind, 'module', 'the ghost is a module item');
  assert.equal(ghostState.items[0].id, 'plant', 'the ghost names the chosen part');
  assert.equal(ghostState.items[0].site, plantSite, 'the ghost keeps its site');
  assert.equal(ghostState.armed, false, 'planning is free — the project is not armed');
  assert.equal(ghostState.grid, null, 'a ghost is not a real part');
  p = await probe();
  assert.equal(p.hand, 'empty', 'one ghost is placed per pick');
  assert.ok(await page.evaluate("!!document.querySelector('[data-part=\"plant\"] [data-remove-project=\"plant\"]')"), 'the card primary becomes Remove from project');
  assert.ok(await page.evaluate("!!document.querySelector('[data-workshop-root] [data-project-item=\"0\"]')"), 'the project card lists the ghost');
  assert.ok(await page.evaluate("!!document.querySelector('[data-part=\"plant\"]')"), 'the plant card is still present');
  // Make for locker is a details action now, not the primary.
  await tap('[data-part="plant"] [aria-label^="Details"]');
  assert.ok(await page.evaluate("[...document.querySelectorAll('[data-part=\"plant\"] button')].some(b => /Make for locker/i.test(b.textContent || ''))"), 'Make for locker remains a detail action');
  await screenshot(evidence('m3-ghost-in-project.png'));
  log('ghost: ' + JSON.stringify({ site: plantSite, item: ghostState.items[0] }));

  // ---- 3. the same shared project card in Workshop, Supplies and the world HUD ----
  const workshopCard = await page.evaluate("document.querySelector('[data-workshop-root] [data-project-card]')?.innerText || ''");
  assert.ok(/Build Potted Plant/i.test(workshopCard), 'the Workshop project card shows the ghost');
  await closeWorkshop();
  const hudCard = await page.evaluate("document.querySelector('[data-surface=\"ink\"] [data-project-card]')?.innerText || ''");
  assert.ok(/Build Potted Plant/i.test(hudCard), 'the world HUD shows the same project card');
  await page.press('KeyI');
  await page.pause(350);
  const storesCards = await page.evaluate("[...document.querySelectorAll('[data-project-card]')].map((c) => c.innerText || '')");
  assert.ok(storesCards.some((t) => /Build Potted Plant/i.test(t)), 'Supplies shows the same project card');
  await page.press('Escape');
  await page.pause(250);
  await openWorkshop();

  // ---- 4. unaffordable ghost + Build (armed), pause/resume before save ----
  assert.equal(await sim("window.__wanderhaus.canAfford({ wood: 4, fiber: 4 })"), false, 'the ghost is unaffordable at planning time');
  await tap('[data-workshop-root] [data-project-build]');
  let armed = await sim(`(() => { const g = window.__wanderhaus; return { armed: g.project.armed, items: g.project.items.length, wood: g.res.wood, fiber: g.res.fiber, grid: g.grid[${plantSite}], blocked: g.projectBlocked }; })()`);
  assert.equal(armed.armed, true, 'Build arms the project');
  assert.equal(armed.items, 1, 'an unaffordable ghost stays in the armed project');
  assert.equal(armed.wood, 0, 'arming does not spend missing materials');
  assert.equal(armed.fiber, 0, 'arming does not spend missing materials');
  assert.equal(armed.grid, null, 'an unaffordable ghost is not built');
  assert.ok(await page.evaluate("!!document.querySelector('[data-workshop-root] [data-project-pause]')"), 'an armed project offers Pause');
  await tap('[data-workshop-root] [data-project-pause]');
  assert.equal(await sim('window.__wanderhaus.project.paused'), true, 'Pause pauses the armed project');
  await tap('[data-workshop-root] [data-project-resume]');
  assert.equal(await sim('window.__wanderhaus.project.paused'), false, 'Resume unpauses the armed project');
  assert.equal(await sim('window.__wanderhaus.project.armed'), true, 'the project is still armed');
  await screenshot(evidence('m3-ghost-armed.png'));

  // Save (v16), then reload: the ghost and armed state must survive.
  const saved = await sim(`(() => {
    const g = window.__wanderhaus;
    globalThis.__wanderhausNoSave = false; g.save(); globalThis.__wanderhausNoSave = true;
    return JSON.parse(localStorage.getItem('wanderhaus-save-v1'));
  })()`);
  assert.equal(saved.v, 16, 'the run save is version 16');
  assert.equal(saved.project.armed, true, 'the saved project is armed');
  assert.equal(saved.project.items.length, 1, 'the saved project keeps its ghost');
  assert.equal(saved.project.items[0].site, plantSite, 'the saved ghost keeps its site');
  await page.reload();
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate('globalThis.__wanderhausNoSave = true');
  const reloaded = await sim(`(() => { const g = window.__wanderhaus; return { armed: g.project.armed, items: g.project.items.map((i) => ({ ...i })), wood: g.res.wood, grid: g.grid[${plantSite}] }; })()`);
  assert.equal(reloaded.armed, true, 'the project reloads armed');
  assert.equal(reloaded.items.length, 1, 'the ghost survives reload');
  assert.equal(reloaded.wood, 0, 'reload does not spend the missing materials');
  assert.equal(reloaded.grid, null, 'reload does not build the ghost');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Continue'))?.click()");
  await page.pause(300);
  await sim(`(() => {
    const g = window.__wanderhaus;
    g.legacyOn = false; g.parked = true; g.parkUntil = g.time + 1e9;
    g.harvs.length = 0; g.weapons.length = 0;
    for (const r of Object.keys(g.res)) g.res[r] = 0;
    g.coins = 0; g.rates = { wood: 1, fiber: 1 }; g.rateT = 0; g.rateSnap = g.snapshotTotals();
    return true;
  })()`);

  // ---- 5. offline completion through the one offline path, exactly once ----
  const offline = await sim(`(() => {
    const g = window.__wanderhaus;
    const before = { wood: g.res.wood, fiber: g.res.fiber, grid: g.grid[${plantSite}], items: g.project.items.length, armed: g.project.armed };
    const realNow = Date.now;
    const from = realNow();
    Date.now = () => from + 600000;
    const rep = window.__wanderhausDebug.offlineApply(from, 60);
    const after1 = {
      wood: g.res.wood, fiber: g.res.fiber, grid: g.grid[${plantSite}],
      items: g.project.items.length, armed: g.project.armed,
      events: rep ? rep.events.slice() : null, gains: rep ? rep.gains : null,
    };
    const rep2 = window.__wanderhausDebug.offlineApply(from, 60);
    const after2 = { rep2, wood: g.res.wood, fiber: g.res.fiber, grid: g.grid[${plantSite}], items: g.project.items.length, armed: g.project.armed };
    Date.now = realNow;
    return { before, after1, after2 };
  })()`);
  log('offline: ' + JSON.stringify(offline));
  assert.equal(offline.before.grid, null, 'the ghost is still only a ghost before the away credit');
  assert.equal(offline.after1.grid, 'plant', 'the armed ghost builds while away');
  assert.equal(offline.after1.items, 0, 'the built ghost leaves the project');
  assert.equal(offline.after1.armed, false, 'the completed project disarms once');
  assert.equal(offline.after1.wood, 0, 'the offline build consumed the gathered wood exactly once');
  assert.equal(offline.after1.fiber, 0, 'the offline build consumed the gathered fiber exactly once');
  assert.ok(offline.after1.events && offline.after1.events.some((e) => /crew built/i.test(e)), 'the away report acknowledges the crew build');
  assert.equal(offline.after2.rep2, null, 'a second offline call credits nothing');
  assert.equal(offline.after2.grid, 'plant', 'a second offline call does not duplicate the part');
  assert.equal(offline.after2.wood, 0, 'a second offline call does not double-spend materials');
  assert.equal(offline.after2.fiber, 0, 'a second offline call does not double-spend materials');
  await openWorkshop();
  await page.pause(300);
  await screenshot(evidence('m3-offline-built.png'));

  // ---- 6. ghost edits before Build are undoable; Build clears undo ----
  await sim(`(() => {
    const g = window.__wanderhaus;
    for (const r of Object.keys(g.res)) g.res[r] = 0;
    g.coins = 0;
    return true;
  })()`);
  assert.equal(await sim("window.__wanderhaus.project.items.length"), 0, 'the completed project is empty');
  const bunkSite = await itemFitsBothRots('bunk');
  assert.ok(bunkSite >= 0, 'found a site where the 1×2 bunk fits in both rotations');
  assert.ok((await addGhost('module', 'bunk', { site: bunkSite, rot: 0 })).ok, 'added a bunk ghost');
  await page.pause(250);
  // rotate the only ghost first, so no other ghost can block its second footprint
  await clickCell(bunkSite);
  let sel = await probe();
  assert.equal(sel.selection, 'project', 'clicking a ghost selects its project item');
  await press('r');
  assert.equal(await sim("window.__wanderhaus.project.items.find((i) => i.id === 'bunk').rot"), 1, 'R rotates the selected ghost');
  await ctrlZ();
  assert.equal(await sim("window.__wanderhaus.project.items.find((i) => i.id === 'bunk').rot"), 0, 'rotating a ghost is undoable');
  // two more ghosts for order/removal checks
  assert.ok((await addGhost('module', 'crate', {})).ok, 'added a crate ghost');
  assert.ok((await addGhost('module', 'plant', {})).ok, 'added a third ghost');
  await page.pause(300);
  const order = await sim('window.__wanderhaus.project.items.map((i) => i.id)');
  assert.equal(order.length, 3, 'three ghosts are in the project');
  assert.equal(await page.evaluate("document.querySelectorAll('[data-workshop-root] [data-project-item]').length"), 3, 'the project card lists all three ghosts');
  const beforeReorder = await probe();
  await tap('[data-workshop-root] [data-project-up="1"]');
  const reordered = await sim('window.__wanderhaus.project.items.map((i) => i.id)');
  assert.equal(reordered[0], order[1], 'reorder moves the second ghost up');
  assert.equal((await probe()).historyIndex, beforeReorder.historyIndex + 1, 'reorder is one undo entry');
  await ctrlZ();
  assert.deepEqual(await sim('window.__wanderhaus.project.items.map((i) => i.id)'), order, 'undo restores the project order');
  await ctrlZ(true);
  assert.deepEqual(await sim('window.__wanderhaus.project.items.map((i) => i.id)'), reordered, 'redo re-applies the order');
  // remove one ghost, then undo it
  await tap('[data-workshop-root] [data-project-remove="2"]');
  assert.equal(await sim('window.__wanderhaus.project.items.length'), 2, 'Remove from project removes one ghost');
  await ctrlZ();
  assert.equal(await sim('window.__wanderhaus.project.items.length'), 3, 'undo restores a removed ghost');

  // ghost canvas drag: select the bunk ghost, drag it to another valid empty site
  const bunkGhost = await sim(`(() => { const g = window.__wanderhaus; const i = g.project.items.findIndex((x) => x.id === 'bunk'); return { site: g.project.items[i].site, rot: g.project.items[i].rot ?? 0 }; })()`);
  await clickCell(bunkGhost.site);
  assert.equal((await probe()).selection, 'project', 'the bunk ghost can be selected');
  const targetSite = await sim(`(() => {
    const g = window.__wanderhaus;
    const idx = g.project.items.findIndex((x) => x.id === 'bunk');
    const old = g.project.items[idx].site;
    const rot = g.project.items[idx].rot ?? 0;
    for (let j = 0; j < g.grid.length; j++) {
      if (j === old) continue;
      if (!g.validSiteFor(j, 'bunk', rot)) continue;
      if (g.moveProjectItem(idx, j)) { g.moveProjectItem(idx, old); return j; }
    }
    return -1;
  })()`);
  assert.ok(targetSite >= 0, 'found a target for moving the ghost');
  await dragCells(bunkGhost.site, targetSite);
  assert.equal(await sim("window.__wanderhaus.project.items.find((i) => i.id === 'bunk').site"), targetSite, 'dragging moves the ghost to the new site');
  // delete the selected ghost, then undo
  await clickCell(targetSite);
  assert.equal((await probe()).selection, 'project', 'the moved ghost is selectable');
  await press('Delete');
  assert.ok(!(await sim("window.__wanderhaus.project.items.some((i) => i.id === 'bunk')")), 'Delete removes the selected ghost');
  await ctrlZ();
  assert.ok(await sim("window.__wanderhaus.project.items.some((i) => i.id === 'bunk')"), 'undo restores the deleted ghost');

  // Now arm with plenty of resources and let Build finish immediately.
  await sim(`(() => {
    const g = window.__wanderhaus;
    for (const r of Object.keys(g.res)) g.res[r] = 9000;
    g.coins = 1000000;
    return true;
  })()`);
  const beforeArm = await sim("window.__wanderhaus.project.items.length");
  assert.equal(beforeArm, 3, 'three ghosts are ready to build');
  const historyBefore = await probe();
  await tap('[data-workshop-root] [data-project-build]');
  await page.pause(400);
  const afterBuild = await sim(`(() => {
    const g = window.__wanderhaus;
    return { items: g.project.items.length, armed: g.project.armed, serial: g.buildSerial, fx: g.buildFx.length, grid: g.grid.filter(Boolean).length };
  })()`);
  assert.equal(afterBuild.items, 0, 'Build completed all affordable ghosts immediately');
  assert.equal(afterBuild.armed, false, 'the completed project disarmed');
  assert.ok(afterBuild.serial >= 3, 'three crew builds were recorded');
  assert.ok(historyBefore.historyDepth > 0, 'there was undo history before Build');
  const postBuildProbe = await probe();
  assert.equal(postBuildProbe.historyDepth, 0, 'Build clears the session undo history');
  assert.equal(postBuildProbe.canUndo, false, 'undo is unavailable after committed construction');
  const gridAfterBuild = await sim('window.__wanderhaus.grid.filter(Boolean).length');
  await ctrlZ();
  assert.equal(await sim('window.__wanderhaus.grid.filter(Boolean).length'), gridAfterBuild, 'undo cannot roll back completed construction');
  assert.equal(await sim('window.__wanderhaus.project.items.length'), 0, 'undo does not resurrect the built ghosts');

  // ---- 7. pause/resume/cancel + ghost edits refused while armed ----
  await sim(`(() => {
    const g = window.__wanderhaus;
    for (const r of Object.keys(g.res)) g.res[r] = 0;
    g.coins = 0;
    return true;
  })()`);
  assert.ok((await addGhost('module', 'plant', {})).ok, 'added a new unaffordable ghost after the build');
  await page.pause(250);
  await tap('[data-workshop-root] [data-project-build]');
  assert.equal(await sim('window.__wanderhaus.project.armed'), true, 'the new project is armed');
  const refused = await sim(`(() => { const g = window.__wanderhaus; return { removed: g.removeProjectItem(0), reason: g.lastPlaceError }; })()`);
  assert.equal(refused.removed, false, 'ghost edits are refused while the project is armed');
  assert.ok(refused.reason && /armed|pause|cancel/i.test(refused.reason), 'the refusal is readable (' + refused.reason + ')');
  await tap('[data-workshop-root] [data-project-pause]');
  assert.equal(await sim('window.__wanderhaus.project.paused'), true, 'the project pauses');
  await sim('(() => { const g = window.__wanderhaus; for (let i = 0; i < 5; i++) g.update(0.05); return true; })()');
  assert.equal(await sim('window.__wanderhaus.project.items.length'), 1, 'a paused project does not build');
  await tap('[data-workshop-root] [data-project-resume]');
  assert.equal(await sim('window.__wanderhaus.project.paused'), false, 'the project resumes');
  await tap('[data-workshop-root] [data-project-cancel]');
  const cancelled = await sim(`(() => { const g = window.__wanderhaus; return { items: g.project.items.length, armed: g.project.armed, paused: g.project.paused }; })()`);
  assert.equal(cancelled.items, 0, 'Cancel clears the ghosts that were not built');
  assert.equal(cancelled.armed, false, 'Cancel disarms the project');
  assert.equal(cancelled.paused, false, 'Cancel clears the paused flag');

  // ---- 8. Run: side-effect-free diagnostic including ghosts ----
  // A 7-wide starter with the claw moved to the east hull edge (still coupled to the
  // cockpit) and an installed Tesla Coil at (3,0) drawing 6: supply 5 vs demand 7 starves
  // the active Claw Arm. The fix is a Star Core *ghost* at (4,2) — Run must include it.
  const runSetup = await sim(`(() => {
    const g = window.__wanderhaus;
    g.grid = new Array(g.grid.length).fill(null);
    g.gridRot = {}; g.gridFrom = {}; g.gridW = 7; g.gridH = 4;
    g.setCell(4, 0, 'cockpit'); g.setCell(0, 0, 'bunk'); g.setCell(2, 0, 'crate'); g.setCell(5, 2, 'claw');
    g.gridFrom = { [g.cellIndex(4, 0)]: 'crafted', [g.cellIndex(0, 0)]: 'crafted', [g.cellIndex(2, 0)]: 'crafted', [g.cellIndex(5, 2)]: 'crafted' };
    g.edgeLayer = [
      { id: 'door', cell: g.cellIndex(2, 3), side: 's', from: 'crafted' },
      { id: 'window', cell: g.cellIndex(2, 0), side: 'n', from: 'crafted' },
    ];
    for (const id of ['tesla', 'starcore', 'claw']) if (!g.known.includes(id)) g.known.push(id);
    for (const r of Object.keys(g.res)) g.res[r] = 9000;
    g.coins = 1000000;
    g.computeStats(); g.relocateDriver();
    const moved = g.moveModule(g.cellIndex(5, 2), g.cellIndex(6, 0), 0);
    const coil = g.placeModule(g.cellIndex(3, 0), 'tesla', 0);
    g.computeStats(); g.relocateDriver();
    g.harvs.length = 0; g.weapons.length = 0;
    return { moved, coil, claw: g.grid[g.cellIndex(6, 0)], tesla: g.grid[g.cellIndex(3, 0)], w: g.gridW };
  })()`);
  log('run setup: ' + JSON.stringify(runSetup));
  assert.equal(runSetup.moved, true, 'the claw can move to the coupled east hull edge');
  assert.equal(runSetup.coil, true, 'the Tesla Coil installs coupled to the cockpit');
  assert.equal(runSetup.claw, 'claw', 'the claw is on the coupled east edge');
  assert.equal(runSetup.tesla, 'tesla', 'the Tesla Coil is installed');
  await sim(`(() => {
    const g = window.__wanderhaus;
    for (const r of Object.keys(g.res)) g.res[r] = 0;
    g.coins = 0; g.rates = {}; g.harvs.length = 0; g.weapons.length = 0;
    return true;
  })()`);
  const runBefore = await sim(`JSON.stringify({ res: window.__wanderhaus.res, coins: window.__wanderhaus.coins, grid: window.__wanderhaus.grid, project: window.__wanderhaus.project, networkSeen: window.__wanderhaus.networkSeen, media: window.__wanderhaus.mediaBuffers })`);
  await tap('[data-workshop-root] [data-run]');
  await page.pause(250);
  const runStarved = await page.evaluate(`(() => {
    const panel = document.querySelector('[data-run-panel]');
    return { open: !!panel, summary: panel?.querySelector('[data-run-summary]')?.innerText || '', ok: panel?.getAttribute('data-run-ok'), show: panel?.querySelector('[data-run-show]')?.getAttribute('data-run-show-media') || null };
  })()`);
  log('run starved: ' + JSON.stringify(runStarved));
  assert.equal(runStarved.open, true, 'Run opens its diagnostic panel');
  assert.ok(/Claw Arm/i.test(runStarved.summary), 'Run names the power-starved Claw Arm (' + runStarved.summary + ')');
  assert.ok(/power/i.test(runStarved.summary), 'Run explains the power shortage (' + runStarved.summary + ')');
  assert.equal(runStarved.show, 'power', 'Run offers to show the power overlay');
  const runAfter = await sim(`JSON.stringify({ res: window.__wanderhaus.res, coins: window.__wanderhaus.coins, grid: window.__wanderhaus.grid, project: window.__wanderhaus.project, networkSeen: window.__wanderhaus.networkSeen, media: window.__wanderhaus.mediaBuffers })`);
  assert.equal(runAfter, runBefore, 'Run does not mutate resources, grid, project, networkSeen or buffers');
  await screenshot(evidence('m3-run-starved.png'));
  await tap('[data-workshop-root] [data-run-show]');
  assert.equal(await probe().then((x) => x.overlay), 'power', 'Show power turns on the power overlay');
  // Fix the design with a Star Core ghost before committing; Run should go green.
  const fixSite = 2 * 14 + 4;
  const fixAdded = await sim(`window.__wanderhaus.addProjectItem({ kind: 'module', id: 'starcore', site: ${fixSite} })`);
  assert.equal(fixAdded.ok, true, 'the Star Core ghost joins the project');
  await tap('[data-workshop-root] [data-run-close]');
  await tap('[data-workshop-root] [data-run]');
  await page.pause(250);
  const runFixed = await page.evaluate(`(() => { const p = document.querySelector('[data-run-panel]'); return { summary: p?.querySelector('[data-run-summary]')?.innerText || '', ok: p?.getAttribute('data-run-ok') }; })()`);
  log('run fixed: ' + JSON.stringify(runFixed));
  assert.equal(runFixed.ok, 'true', 'Run reports the design as runnable once the power ghost is added');
  assert.ok(!/Claw Arm.*power is short/i.test(runFixed.summary), 'Run no longer reports the claw starved (' + runFixed.summary + ')');
  await screenshot(evidence('m3-run-fixed.png'));
  await tap('[data-workshop-root] [data-run-close]');
  // Discard the fix ghost without building (Run never spent it) and restore the starter.
  await sim(`(() => {
    const g = window.__wanderhaus;
    while (g.project.items.length) g.removeProjectItem(g.project.items.length - 1);
    g.grid = new Array(g.grid.length).fill(null);
    g.gridRot = {}; g.gridFrom = {}; g.gridW = 6; g.gridH = 4;
    g.setCell(4, 0, 'cockpit'); g.setCell(0, 0, 'bunk'); g.setCell(2, 0, 'crate'); g.setCell(5, 2, 'claw');
    g.gridFrom = { [g.cellIndex(4, 0)]: 'crafted', [g.cellIndex(0, 0)]: 'crafted', [g.cellIndex(2, 0)]: 'crafted', [g.cellIndex(5, 2)]: 'crafted' };
    g.edgeLayer = [
      { id: 'door', cell: g.cellIndex(2, 3), side: 's', from: 'crafted' },
      { id: 'window', cell: g.cellIndex(2, 0), side: 'n', from: 'crafted' },
    ];
    g.computeStats(); g.relocateDriver();
    g.harvs.length = 0; g.weapons.length = 0;
    for (const r of Object.keys(g.res)) g.res[r] = 0;
    g.coins = 0;
    return true;
  })()`);

  // ---- 9. town "buy missing here" on the same project ----
  const dockedSetup = await sim(`(() => {
    const g = window.__wanderhaus;
    const home = g.world.homeTown;
    g.parked = true; g.parkUntil = g.time + 999;
    g.v.x = home.x; g.v.y = home.y; g.lastDockKey = ''; g.townT = 0;
    g.docked = home;
    g.settings.autoSell = false;
    g.coins = 5000;
    for (const r of Object.keys(g.res)) g.res[r] = 0;
    if (!g.known.includes('plant')) g.known.push('plant');
    return { key: home.key };
  })()`);
  await page.waitFor("window.__wanderhaus.nearTowns.some(t => t.key === 'home') && window.__wanderhaus.docked?.key === 'home'");
  log('docked: ' + JSON.stringify(dockedSetup));
  const buySite = await itemAt('plant');
  assert.ok(buySite >= 0, 'found a fitting site for the buy-missing part');
  const buyGhost = await sim(`window.__wanderhaus.addProjectItem({ kind: 'module', id: 'plant', site: ${buySite} })`);
  assert.equal(buyGhost.ok, true, 'the module ghost is in the project for the town purchase');
  await page.pause(300);
  const buyBtn = await page.evaluate("!!document.querySelector('[data-workshop-root] [data-project-buy]')");
  assert.equal(buyBtn, true, 'the project card offers Buy missing here while docked');
  const coinsBeforeBuy = await sim('window.__wanderhaus.coins');
  await tap('[data-workshop-root] [data-project-buy]');
  const bought = await sim(`(() => { const g = window.__wanderhaus; return { grid: g.grid[${buySite}], coins: g.coins, items: g.project.items.length, goalType: typeof g.goal }; })()`);
  assert.equal(bought.grid, 'plant', 'Buy missing here fits the part atomically');
  assert.ok(bought.coins < coinsBeforeBuy, 'Buy missing here spends the town prices');
  assert.equal(bought.items, 0, 'the bought ghost is satisfied and leaves the project');
  assert.equal(bought.goalType, 'undefined', 'there is no parallel goal while buying');

  // ---- 10. one expansion through the rectangular growth route + ghost-site remap ----
  await sim(`(() => {
    const g = window.__wanderhaus;
    for (const r of Object.keys(g.res)) g.res[r] = 9000;
    g.coins = 1000000;
    return true;
  })()`);
  const w0 = await sim('window.__wanderhaus.gridW');
  // Use (2,0): the starter crate sits there; remove it so the ghost at (2,0) shifts to
  // (3,0) on width growth while the old (2,0) becomes the previously empty (1,0).
  const crateSite = await sim(`(() => {
    const g = window.__wanderhaus;
    const idx = g.cellIndex(2, 0);
    if (g.grid[idx] === 'crate') g.unfitModule(idx);
    if (g.grid[${buySite}] === 'plant') g.unfitModule(${buySite});
    g.computeStats(); g.relocateDriver();
    return idx;
  })()`);
  assert.equal(await sim(`window.__wanderhaus.validSiteFor(${crateSite}, 'crate')`), true, 'the pre-expansion ghost has a valid site');
  const crateAdded = await sim(`window.__wanderhaus.addProjectItem({ kind: 'module', id: 'crate', site: ${crateSite} })`);
  assert.equal(crateAdded.ok, true, 'added a crate ghost before the expansion');
  const expandAdded = await sim("window.__wanderhaus.addProjectItem({ kind: 'expand', id: 'w' })");
  assert.equal(expandAdded.ok, true, 'added a width-expansion ghost');
  await page.pause(250);
  // expansion is second; move it up to build first
  await tap('[data-workshop-root] [data-project-up="1"]');
  const expOrder = await sim('window.__wanderhaus.project.items.map((i) => `${i.kind}:${i.id}`)');
  assert.equal(expOrder[0], 'expand:w', 'the expansion is ordered before the module ghost');
  await tap('[data-workshop-root] [data-project-build]');
  await page.pause(500);
  const expanded = await sim(`(() => { const g = window.__wanderhaus; return { w: g.gridW, h: g.gridH, items: g.project.items.length, armed: g.project.armed, shifted: g.grid[${crateSite + 1}], old: g.grid[${crateSite}], serial: g.buildSerial }; })()`);
  log('expansion: ' + JSON.stringify(expanded));
  assert.equal(expanded.w, w0 + 1, 'the rectangular growth route adds one column');
  assert.equal(expanded.items, 0, 'the expansion and the crate ghost both built');
  assert.equal(expanded.armed, false, 'the expansion project completed');
  assert.equal(expanded.shifted, 'crate', 'the pre-expansion module ghost site was remapped by the width growth');
  assert.equal(expanded.old, null, 'the old unshifted site stays empty');
  await screenshot(evidence('m3-expanded.png'));

  // ---- 11. final v16 save/reload: completed construction is not duplicated ----
  const finalSave = await sim(`(() => {
    const g = window.__wanderhaus;
    globalThis.__wanderhausNoSave = false; g.save(); globalThis.__wanderhausNoSave = true;
    return JSON.parse(localStorage.getItem('wanderhaus-save-v1'));
  })()`);
  assert.equal(finalSave.v, 16, 'the final save is version 16');
  assert.equal(finalSave.gridW, w0 + 1, 'the saved home keeps the expansion');
  assert.equal(finalSave.project.items.length, 0, 'the saved project is complete');
  assert.equal(finalSave.project.armed, false, 'the saved project is not armed');
  const beforeFinalParts = await sim('window.__wanderhaus.grid.filter(Boolean).length');
  await page.reload();
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate('globalThis.__wanderhausNoSave = true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Continue'))?.click()");
  await page.pause(400);
  const finalRound = await sim(`(() => { const g = window.__wanderhaus; return { v: JSON.parse(localStorage.getItem('wanderhaus-save-v1')).v, w: g.gridW, parts: g.grid.filter(Boolean).length, items: g.project.items.length, armed: g.project.armed, crate: g.grid[${crateSite + 1}] }; })()`);
  assert.equal(finalRound.v, 16, 'reload reads the v16 save');
  assert.equal(finalRound.w, w0 + 1, 'reload keeps the expanded home');
  assert.equal(finalRound.parts, beforeFinalParts, 'reload does not duplicate or lose built parts');
  assert.equal(finalRound.items, 0, 'reload does not resurrect the completed project');
  assert.equal(finalRound.armed, false, 'reload does not rearm the completed project');
  assert.equal(finalRound.crate, 'crate', 'the expansion-shifted module survives the final reload');

  await screenshot(evidence('m3-final-home.png'));
  log('M3 project scenario verified: ghost → reload → offline build → Run → buy missing → expansion');
}
