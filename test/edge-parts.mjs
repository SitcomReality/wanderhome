// M3 playtest edge-parts scenario: claw art overhang, hull-wall growth remap (real parts
// + project ghosts) and the edge-part site-refusal wording.
// Run: node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/edge-parts.mjs
//
// Covers three related player-review findings:
//   A. Edge-tagged art overhangs only the hull wall(s) its footprint actually touches:
//      a mid-front-edge Claw Arm juts +x alone (no sideways +y), a corner claw juts on
//      both walls; 2x1, 1x2 and 2x2 parts follow the same shared footprint rule.
//   B. Exterior parts and their project ghosts follow a hull wall that moves when the
//      chassis grows: a rear (west) hull part stays at x=0 after width/alcove growth, a
//      bottom (south) hull part moves down a row after height growth, a corner part
//      follows both walls; non-edge parts/ghosts keep shifting/normal behaviour and the
//      remapped ghosts stay valid and buildable.
//   C. Hovering an interior cell with an edge part in hand, a project ghost in hand, a
//      selected project ghost or a selected fitted edge part says "<Part> must be placed
//      on the hull edge." (not "There is no room for that footprint there."); an edge
//      site that is merely occupied still says there is no room.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const SEED = 'mossy-teapot-42';
const EVIDENCE_DIR = resolve(process.cwd(), '.artifacts/m3/edge-parts');
const evidence = (name) => resolve(EVIDENCE_DIR, name);
const REACH = 2.7; // CELL (9 px) * 0.3 outward art overhang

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
  const cvExpr = "document.querySelector('canvas.cursor-pointer')";
  const point = (gx, gy, fx = 0.5, fy = 0.5) => page.evaluate(`window.__wanderhausDebug.workbenchPoint(${gx}, ${gy}, ${fx}, ${fy})`);
  const tap = async (sel) => {
    const found = await page.evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); el?.click(); return !!el; })()`);
    await page.pause(240);
    return found;
  };
  const moveTo = async (gx, gy, settle = 260) => {
    const p = await point(gx, gy);
    await page.evaluate(`(() => { const cv = ${cvExpr}; cv.dispatchEvent(new MouseEvent('mousemove', { clientX: ${p.clientX}, clientY: ${p.clientY}, bubbles: true })); })()`);
    await page.pause(settle);
  };
  const clickAt = async (gx, gy) => {
    const p = await point(gx, gy);
    await page.evaluate(`(() => { const cv = ${cvExpr}; cv.dispatchEvent(new MouseEvent('mousemove', { clientX: ${p.clientX}, clientY: ${p.clientY}, bubbles: true })); })()`);
    await page.pause(160);
    await page.evaluate(`(() => { const cv = ${cvExpr}; cv.dispatchEvent(new MouseEvent('click', { clientX: ${p.clientX}, clientY: ${p.clientY}, bubbles: true })); })()`);
    await page.pause(300);
  };
  const chipInfo = () => page.evaluate(`(() => {
    const chip = document.querySelector('[data-site-reason]');
    const root = document.querySelector('[data-workshop-root]');
    return {
      present: !!chip,
      chip: (chip?.innerText || '').replace(/\\s+/g, ' ').trim(),
      reason: chip?.getAttribute('data-reason') || null,
      failure: root?.getAttribute('data-failure') || '',
      status: (document.querySelector('[data-status-line]')?.innerText || '').replace(/\\s+/g, ' ').trim(),
      hand: root?.getAttribute('data-hand') || '',
    };
  })()`);
  const near = (a, b) => typeof a === 'number' && Math.abs(a - b) < 1e-6;
  const at = (site) => [site % 14, Math.floor(site / 14)];

  // The deterministic 6×4 starter, with rich resources and known edge parts.
  const resetStarter = () => sim(`(() => {
    const g = window.__wanderhaus;
    g.legacyOn = false;
    g.parked = true; g.parkUntil = g.time + 1e9; g.av.idleT = 1e9;
    g.roofMode = 'cutaway';
    g.grid = new Array(g.grid.length).fill(null);
    g.gridRot = {}; g.gridFrom = {}; g.gridW = 6; g.gridH = 4;
    g.setCell(4, 0, 'cockpit'); g.setCell(0, 0, 'bunk'); g.setCell(2, 0, 'crate'); g.setCell(5, 2, 'claw');
    g.gridFrom = { [g.cellIndex(4, 0)]: 'crafted', [g.cellIndex(0, 0)]: 'crafted', [g.cellIndex(2, 0)]: 'crafted', [g.cellIndex(5, 2)]: 'crafted' };
    g.edgeLayer = [
      { id: 'door', cell: g.cellIndex(2, 3), side: 's', from: 'crafted' },
      { id: 'window', cell: g.cellIndex(2, 0), side: 'n', from: 'crafted' },
    ];
    g.project = { items: [], armed: false, paused: false };
    g.projectBlocked = null; g.buildSerial = 0; g.buildFx = [];
    g.lastPlaceError = null;
    g.locker = {}; g.lockerFrom = {};
    g.av.inside = true; g.av.lx = 0; g.av.ly = 0;
    for (const r of Object.keys(g.res)) g.res[r] = 9000;
    g.coins = 1000000;
    for (const id of ['claw', 'armor', 'ironplate', 'catapult', 'scythe', 'crate', 'plant']) if (!g.known.includes(id)) g.known.push(id);
    g.computeStats(); g.relocateDriver();
    g.harvs.length = 0; g.weapons.length = 0;
    return { w: g.gridW, h: g.gridH, driver: g.driverCell(), access: window.__wanderhausDebug.layoutProbe().access.ok };
  })()`);

  // ================================================================ B. growth wall-following
  // ---- B1. real parts: width growth keeps rear-hull parts on x=0; other parts shift ----
  await resetStarter();
  const b1 = await sim(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => g.cellIndex(x, y);
    const clawRear = g.placeModule(c(0, 2), 'claw', 0);
    const plateCorner = g.placeModule(c(0, 3), 'ironplate', 0);
    g.gridFrom[c(5, 2)] = 'bought'; // watch provenance shift on the starter claw
    const grew = g.expand('w');
    const occ = g.layoutCache.occupancy;
    return {
      clawRear, plateCorner, grew, w: g.gridW, h: g.gridH,
      clawAtRear: g.grid[c(0, 2)], oldClawShift: g.grid[c(1, 2)],
      plateAtCorner: g.grid[c(0, 3)], plateShiftAnchor: g.grid[c(2, 3)],
      plateCoversSecond: occ.get(c(1, 3)) === c(0, 3),
      bunk: g.grid[c(1, 0)], crate: g.grid[c(3, 0)], cockpit: g.grid[c(5, 0)],
      starterClaw: g.grid[c(6, 2)], starterClawFrom: g.gridFrom[c(6, 2)],
      oldRearEmpty: g.grid[c(0, 0)],
      access: window.__wanderhausDebug.layoutProbe().access.ok,
    };
  })()`);
  assert.equal(b1.clawRear, true, 'a claw fits the old rear (west) hull at (0,2)');
  assert.equal(b1.plateCorner, true, 'a 2×1 Iron Plating fits the rear/bottom corner at (0,3)');
  assert.equal(b1.grew, true, 'width growth succeeds');
  assert.equal(b1.w, 7, 'width growth adds one column');
  assert.equal(b1.h, 4, 'width growth keeps four rows');
  assert.equal(b1.clawAtRear, 'claw', 'the rear-hull claw stays at x=0 on the new rear wall');
  assert.equal(b1.oldClawShift, null, 'the rear-hull claw did not shift to x=1 (interior)');
  assert.equal(b1.plateAtCorner, 'ironplate', 'the 2×1 corner plating stays anchored at (0,3)');
  assert.equal(b1.plateShiftAnchor, null, 'the 2×1 corner plating did not shift to x=2');
  assert.equal(b1.plateCoversSecond, true, 'the 2×1 corner plating still covers its second cell (1,3)');
  assert.equal(b1.bunk, 'bunk', 'non-edge bunk shifted to (1,0)');
  assert.equal(b1.crate, 'crate', 'non-edge crate shifted to (3,0)');
  assert.equal(b1.cockpit, 'cockpit', 'non-edge cockpit shifted to (5,0)');
  assert.equal(b1.starterClaw, 'claw', 'the front-edge starter claw shifted to (6,2)');
  assert.equal(b1.starterClawFrom, 'bought', 'shifted parts keep their gridFrom provenance');
  assert.equal(b1.oldRearEmpty, null, 'the old x=0 cell is not a shifted part anchor');
  assert.equal(b1.access, true, 'access survives the width growth');
  log('B1 width real parts: ' + JSON.stringify({ w: b1.w, clawAtRear: b1.clawAtRear, plateCoversSecond: b1.plateCoversSecond }));

  // ---- B2. real parts: height growth moves bottom-hull parts with the new bottom row ----
  await resetStarter();
  const b2 = await sim(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => g.cellIndex(x, y);
    const catapult = g.placeModule(c(0, 2), 'catapult', 0); // 2×2 corner: rear + bottom
    const clawBottom = g.placeModule(c(4, 3), 'claw', 0);
    const grew = g.expand('h');
    const occ = g.layoutCache.occupancy;
    return {
      catapult, clawBottom, grew, w: g.gridW, h: g.gridH,
      catapultAt: g.grid[c(0, 3)], catapultOld: g.grid[c(0, 2)], catapultShiftOld: g.grid[c(1, 2)],
      catapultCovers: [occ.get(c(1, 3)) === c(0, 3), occ.get(c(1, 4)) === c(0, 3)],
      clawAt: g.grid[c(4, 4)], clawOld: g.grid[c(4, 3)],
      bunk: g.grid[c(0, 0)], crate: g.grid[c(2, 0)], cockpit: g.grid[c(4, 0)], starterClaw: g.grid[c(5, 2)],
      access: window.__wanderhausDebug.layoutProbe().access.ok,
    };
  })()`);
  assert.equal(b2.catapult, true, 'a 2×2 Rock Lobber fits the rear/bottom corner at (0,2)');
  assert.equal(b2.clawBottom, true, 'a claw fits the bottom (south) hull at (4,3)');
  assert.equal(b2.grew, true, 'height growth succeeds');
  assert.equal(b2.w, 6, 'height growth keeps six columns');
  assert.equal(b2.h, 5, 'height growth adds one row');
  assert.equal(b2.catapultAt, 'catapult', 'the 2×2 corner Rock Lobber moved down to (0,3)');
  assert.equal(b2.catapultOld, null, 'the 2×2 corner Rock Lobber left (0,2)');
  assert.equal(b2.catapultShiftOld, null, 'the 2×2 corner Rock Lobber did not stay at the old row');
  assert.deepEqual(b2.catapultCovers, [true, true], 'the 2×2 Rock Lobber covers its new bottom-row cells (0..1,3..4)');
  assert.equal(b2.clawAt, 'claw', 'the bottom-edge claw moved down to the new bottom row (4,4)');
  assert.equal(b2.clawOld, null, 'the bottom-edge claw left its old row (4,3)');
  assert.equal(b2.bunk, 'bunk', 'non-edge bunk keeps (0,0) on height growth');
  assert.equal(b2.crate, 'crate', 'non-edge crate keeps (2,0) on height growth');
  assert.equal(b2.cockpit, 'cockpit', 'non-edge cockpit keeps (4,0) on height growth');
  assert.equal(b2.starterClaw, 'claw', 'an exterior part away from the old bottom row keeps (5,2)');
  assert.equal(b2.access, true, 'access survives the height growth');
  log('B2 height real parts: ' + JSON.stringify({ h: b2.h, catapultAt: b2.catapultAt, clawAt: b2.clawAt }));

  // ---- B3. a rotated 1×2 corner part follows both moved walls, keeping rotation/provenance ----
  await resetStarter();
  const b3 = await sim(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => g.cellIndex(x, y);
    g.unfitModule(c(5, 2)); // clear the front rail for a vertical plate
    const placed = g.placeModule(c(5, 2), 'ironplate', 1); // rot 1 -> 1×2 at the east/south corner
    g.gridFrom[c(5, 2)] = 'bought';
    const grewW = g.expand('w');
    const afterW = {
      anchor: g.grid[c(6, 2)], old: g.grid[c(5, 2)], rot: g.gridRot[c(6, 2)] ?? 0,
      from: g.gridFrom[c(6, 2)], coversSecond: g.layoutCache.occupancy.get(c(6, 3)) === c(6, 2),
      w: g.gridW, h: g.gridH,
    };
    const grewH = g.expand('h');
    const afterH = {
      anchor: g.grid[c(6, 3)], old: g.grid[c(6, 2)], rot: g.gridRot[c(6, 3)] ?? 0,
      from: g.gridFrom[c(6, 3)], coversSecond: g.layoutCache.occupancy.get(c(6, 4)) === c(6, 3),
      w: g.gridW, h: g.gridH,
    };
    return { placed, grewW, grewH, afterW, afterH, access: window.__wanderhausDebug.layoutProbe().access.ok };
  })()`);
  assert.equal(b3.placed, true, 'a rotated 1×2 Iron Plating fits the east/south corner');
  assert.equal(b3.grewW, true, 'width growth succeeds');
  assert.equal(b3.grewH, true, 'height growth succeeds');
  assert.equal(b3.afterW.anchor, 'ironplate', 'after width growth the 1×2 plate sits at (6,2)');
  assert.equal(b3.afterW.old, null, 'the 1×2 plate left its old (5,2) anchor');
  assert.equal(b3.afterW.rot, 1, 'width growth keeps the 1×2 plate rotation');
  assert.equal(b3.afterW.from, 'bought', 'width growth keeps the 1×2 plate provenance');
  assert.equal(b3.afterW.coversSecond, true, 'after width growth the 1×2 plate covers (6,3)');
  assert.equal(b3.afterW.w, 7, 'width grew to seven');
  assert.equal(b3.afterH.anchor, 'ironplate', 'after height growth the 1×2 corner plate moves to (6,3)');
  assert.equal(b3.afterH.old, null, 'the 1×2 plate left its old (6,2) anchor');
  assert.equal(b3.afterH.rot, 1, 'height growth keeps the 1×2 plate rotation');
  assert.equal(b3.afterH.from, 'bought', 'height growth keeps the 1×2 plate provenance');
  assert.equal(b3.afterH.coversSecond, true, 'after height growth the 1×2 plate covers the new bottom cell (6,4)');
  assert.equal(b3.afterH.h, 5, 'height grew to five');
  assert.equal(b3.access, true, 'access survives both growths');
  log('B3 rotated corner: ' + JSON.stringify({ afterW: b3.afterW, afterH: b3.afterH }));

  // ---- B4. project ghosts follow the walls, stay valid, then build at their remapped sites ----
  await resetStarter();
  const b4 = await sim(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => g.cellIndex(x, y);
    const add = (id, x, y) => g.addProjectItem({ kind: 'module', id, site: c(x, y) });
    const adds = [add('claw', 0, 3), add('armor', 0, 2), add('crate', 1, 2), add('armor', 4, 3)];
    const snap = () => g.project.items.map((it) => ({ id: it.id, site: it.site, valid: g.validSiteFor(it.site, it.id, it.rot ?? 0) }));
    const before = snap();
    const grewW = g.expand('w');
    const afterW = snap();
    const grewH = g.expand('h');
    const afterH = snap();
    const arm = g.armProject();
    return {
      adds, before, grewW, afterW, grewH, afterH, arm,
      built: {
        clawCorner: g.grid[c(0, 4)], armorRear: g.grid[c(0, 2)], crateMid: g.grid[c(2, 2)], armorBottom: g.grid[c(5, 4)],
        items: g.project.items.length, armed: g.project.armed, blocked: g.projectBlocked,
        w: g.gridW, h: g.gridH, access: window.__wanderhausDebug.layoutProbe().access.ok,
      },
    };
  })()`);
  const ghosts = (list) => list.map((it) => [it.id, ...at(it.site)]);
  assert.deepEqual(b4.adds.map((r) => r.ok), [true, true, true, true], 'four edge/interior ghosts join the project before growth');
  assert.deepEqual(ghosts(b4.before), [['claw', 0, 3], ['armor', 0, 2], ['crate', 1, 2], ['armor', 4, 3]], 'ghosts start at their chosen sites');
  assert.ok(b4.before.every((it) => it.valid), 'all ghosts start valid');
  assert.equal(b4.grewW, true, 'width growth succeeds with ghosts planned');
  assert.deepEqual(ghosts(b4.afterW), [['claw', 0, 3], ['armor', 0, 2], ['crate', 2, 2], ['armor', 5, 3]],
    'width growth: exterior rear ghosts stay at x=0 while interior/east ghosts shift +1');
  assert.ok(b4.afterW.every((it) => it.valid), 'all ghosts remain valid after width growth');
  assert.equal(b4.grewH, true, 'height growth succeeds with ghosts planned');
  assert.deepEqual(ghosts(b4.afterH), [['claw', 0, 4], ['armor', 0, 2], ['crate', 2, 2], ['armor', 5, 4]],
    'height growth: bottom-touching exterior ghosts move down one row; other ghosts stay put');
  assert.ok(b4.afterH.every((it) => it.valid), 'all ghosts remain valid after height growth');
  assert.equal(b4.arm.ok, true, 'the remapped ghosts can be armed and built');
  assert.equal(b4.built.clawCorner, 'claw', 'the corner claw ghost built at its remapped (0,4) site');
  assert.equal(b4.built.armorRear, 'armor', 'the rear armor ghost built at its remapped (0,2) site');
  assert.equal(b4.built.crateMid, 'crate', 'the interior crate ghost built at its remapped (2,2) site');
  assert.equal(b4.built.armorBottom, 'armor', 'the bottom armor ghost built at its remapped (5,4) site');
  assert.equal(b4.built.items, 0, 'the completed project has no ghosts left');
  assert.equal(b4.built.armed, false, 'the completed project disarms');
  assert.equal(b4.built.blocked, null, 'no remapped ghost was blocked at build time');
  assert.equal(b4.built.w, 7, 'the built home is seven wide');
  assert.equal(b4.built.h, 5, 'the built home is five tall');
  assert.equal(b4.built.access, true, 'access survives building all remapped ghosts');
  log('B4 ghosts: ' + JSON.stringify({ afterW: ghosts(b4.afterW), afterH: ghosts(b4.afterH) }));

  // ---- B5. the rear alcove follows the same width rule for real parts and ghosts ----
  await resetStarter();
  const b5 = await sim(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => g.cellIndex(x, y);
    const clawRear = g.placeModule(c(0, 2), 'claw', 0);
    const ghostRear = g.addProjectItem({ kind: 'module', id: 'armor', site: c(0, 3) });
    const ghostInterior = g.addProjectItem({ kind: 'module', id: 'crate', site: c(1, 2) });
    const grew = g.expandAlcove();
    return {
      clawRear, ghostRear, ghostInterior, grew, w: g.gridW, h: g.gridH,
      clawAtRear: g.grid[c(0, 2)], oldClawShift: g.grid[c(1, 2)], bunk: g.grid[c(1, 0)],
      items: g.project.items.map((it) => ({ id: it.id, site: it.site, valid: g.validSiteFor(it.site, it.id, it.rot ?? 0) })),
      access: window.__wanderhausDebug.layoutProbe().access.ok,
    };
  })()`);
  assert.equal(b5.clawRear, true, 'a rear-hull claw fits before the alcove');
  assert.equal(b5.ghostRear.ok, true, 'a rear-corner ghost joins the project before the alcove');
  assert.equal(b5.ghostInterior.ok, true, 'an interior ghost joins the project before the alcove');
  assert.equal(b5.grew, true, 'the rear alcove builds');
  assert.equal(b5.w, 7, 'the alcove adds one column');
  assert.equal(b5.clawAtRear, 'claw', 'the alcove keeps the rear-hull claw at x=0');
  assert.equal(b5.oldClawShift, null, 'the alcove does not shift the rear-hull claw to x=1');
  assert.equal(b5.bunk, 'bunk', 'the alcove still shifts the non-edge bunk to (1,0)');
  assert.deepEqual(b5.items.map((it) => [it.id, ...at(it.site), it.valid]), [['armor', 0, 3, true], ['crate', 2, 2, true]],
    'the alcove keeps the exterior ghost at x=0, shifts the interior ghost +1, and both stay valid');
  assert.equal(b5.access, true, 'access survives the alcove');
  log('B5 alcove: ' + JSON.stringify({ w: b5.w, clawAtRear: b5.clawAtRear, ghosts: b5.items }));

  // ================================================================ C. refusal wording (primitives)
  await resetStarter();
  const cPrim = await sim(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => g.cellIndex(x, y);
    g.locker.claw = 1; g.lockerFrom.claw = 'crafted';
    const interior = c(2, 1);
    const placeOffDeck = g.placeModule(c(10, 0), 'claw');
    const placeOffDeckReason = g.lastPlaceError;
    const placeHang = g.placeModule(c(5, 3), 'bunk', 0);
    const placeHangReason = g.lastPlaceError;
    const addGhostOffDeck = g.addProjectItem({ kind: 'module', id: 'armor', site: c(10, 0) });
    const placeInterior = g.placeModule(interior, 'claw');
    const placeReason = g.lastPlaceError;
    const installInterior = g.installPart(interior, 'claw');
    const installReason = g.lastPlaceError;
    const moveInterior = g.moveModule(c(5, 2), interior);
    const moveReason = g.lastPlaceError;
    const platePlaced = g.placeModule(c(0, 3), 'ironplate', 0);
    const rotatePlate = g.rotateModule(c(0, 3), 1);
    const rotateReason = g.lastPlaceError;
    const addInterior = g.addProjectItem({ kind: 'module', id: 'armor', site: interior });
    const addOccupiedEdge = g.addProjectItem({ kind: 'module', id: 'armor', site: c(5, 0) });
    const addEdgeOk = g.addProjectItem({ kind: 'module', id: 'armor', site: c(0, 2) });
    const idxEdge = g.project.items.findIndex((it) => it.kind === 'module' && it.id === 'armor' && it.site === c(0, 2));
    const moveGhostInterior = g.moveProjectItem(idxEdge, interior);
    const moveGhostReason = g.lastPlaceError;
    const ghostSiteKept = g.project.items[idxEdge]?.site === c(0, 2);
    const addPlateGhost = g.addProjectItem({ kind: 'module', id: 'ironplate', site: c(4, 3) });
    const idxPlate = g.project.items.findIndex((it) => it.kind === 'module' && it.id === 'ironplate');
    const rotateGhost = g.rotateProjectItem(idxPlate, 1);
    const rotateGhostReason = g.lastPlaceError;
    const ghostRotAfter = g.project.items[idxPlate]?.rot ?? -1;
    return {
      placeOffDeck, placeOffDeckReason, placeHang, placeHangReason, addGhostOffDeck,
      placeInterior, placeReason, installInterior, installReason, moveInterior, moveReason,
      platePlaced, rotatePlate, rotateReason,
      addInterior, addOccupiedEdge, addEdgeOk,
      moveGhostInterior, moveGhostReason, ghostSiteKept,
      addPlateGhost, rotateGhost, rotateGhostReason, ghostRotAfter,
      access: window.__wanderhausDebug.layoutProbe().access.ok,
    };
  })()`);
  const EDGE_CLAW = 'Claw Arm must be placed on the hull edge.';
  const EDGE_SLAB = 'Stone Slab must be placed on the hull edge.';
  const HANG_PLATE = 'Iron Plating would hang off the deck.';
  const NO_ROOM = 'There is no room for that footprint there.';
  assert.equal(cPrim.placeOffDeck, false, 'placing a Claw Arm on an inactive off-deck cell is refused');
  assert.equal(cPrim.placeOffDeckReason, 'That site is not on the deck.', 'off-deck placement says the site is not on the deck');
  assert.equal(cPrim.placeHang, false, 'a 1×2 bunk whose footprint would overrun the deck is refused');
  assert.equal(cPrim.placeHangReason, 'Cozy Bunk would hang off the deck.', 'a hanging footprint names the part and says it would hang off the deck');
  assert.equal(cPrim.addGhostOffDeck.ok, false, 'adding a ghost on an inactive off-deck cell is refused');
  assert.equal(cPrim.addGhostOffDeck.reason, 'That site is not on the deck.', 'off-deck ghost placement says the site is not on the deck');
  assert.equal(cPrim.placeInterior, false, 'placing an owned Claw Arm on an interior cell is refused');
  assert.equal(cPrim.placeReason, EDGE_CLAW, 'placeModule names the hull edge for an interior claw');
  assert.equal(cPrim.installInterior, false, 'installing a locker Claw Arm on an interior cell is refused');
  assert.equal(cPrim.installReason, EDGE_CLAW, 'installPart names the hull edge for an interior claw');
  assert.equal(cPrim.moveInterior, false, 'moving a fitted Claw Arm to an interior cell is refused');
  assert.equal(cPrim.moveReason, EDGE_CLAW, 'moveModule names the hull edge for an interior claw');
  assert.equal(cPrim.platePlaced, true, 'the 2×1 Iron Plating fits the bottom hull at (0,3)');
  assert.equal(cPrim.rotatePlate, false, 'rotating the bottom-hull plating to a 1×2 footprint is refused');
  assert.equal(cPrim.rotateReason, HANG_PLATE, 'rotateModule says the rotated plating would hang off the deck');
  assert.equal(cPrim.addInterior.ok, false, 'adding a Stone Slab ghost on an interior cell is refused');
  assert.equal(cPrim.addInterior.reason, EDGE_SLAB, 'moduleGhostError names the hull edge for an interior ghost');
  assert.equal(cPrim.addOccupiedEdge.ok, false, 'an edge-corralled ghost cell that is occupied is still refused');
  assert.equal(cPrim.addOccupiedEdge.reason, NO_ROOM, 'an occupied edge site keeps the "no room for that footprint" wording');
  assert.equal(cPrim.addEdgeOk.ok, true, 'a Stone Slab ghost on the rear hull joins the project');
  assert.equal(cPrim.moveGhostInterior, false, 'moving the planned ghost to an interior cell is refused');
  assert.equal(cPrim.moveGhostReason, EDGE_SLAB, 'moveProjectItem names the hull edge for an interior ghost');
  assert.equal(cPrim.ghostSiteKept, true, 'a refused ghost move leaves the ghost at its planned site');
  assert.equal(cPrim.addPlateGhost.ok, true, 'a 2×1 Iron Plating ghost joins the project at the bottom hull');
  assert.equal(cPrim.rotateGhost, false, 'rotating the planned plating ghost to a hanging footprint is refused');
  assert.equal(cPrim.rotateGhostReason, HANG_PLATE, 'rotateProjectItem says the rotated ghost would hang off the deck');
  assert.equal(cPrim.ghostRotAfter, 0, 'a refused ghost rotation leaves its rotation unchanged');
  assert.equal(cPrim.access, true, 'the refused edits leave access intact');
  log('C primitives: ' + JSON.stringify({ place: cPrim.placeReason, install: cPrim.installReason, move: cPrim.moveReason, rotate: cPrim.rotateReason, ghostAdd: cPrim.addInterior.reason, ghostMove: cPrim.moveGhostReason, occupied: cPrim.addOccupiedEdge.reason }));

  // ================================================================ A. art overhang (live probe + captures)
  await page.evaluate("document.querySelector('[data-hud=\"workshop\"]')?.click()");
  await page.waitFor("!!document.querySelector('[data-workshop-root]')");
  await page.pause(700);
  await resetStarter();
  await page.pause(450);

  const artStarter = await sim(`(() => {
    const g = window.__wanderhaus;
    return { w: g.gridW, h: g.gridH, probe: window.__wanderhausDebug.edgeArtProbe() };
  })()`);
  assert.equal(artStarter.w, 6, 'the art probe starts on the 6×4 starter');
  assert.equal(artStarter.h, 4, 'the art probe starts on the 6×4 starter');
  assert.equal(artStarter.probe.length, 1, 'only the starter Claw Arm is edge-tagged');
  const midClaw = artStarter.probe[0];
  assert.equal(midClaw.id, 'claw', 'the mid-front-edge anchor is the Claw Arm');
  assert.equal(midClaw.x, 5, 'the mid-front-edge claw sits at x=5 (gx=gridW−1)');
  assert.equal(midClaw.y, 2, 'the mid-front-edge claw sits at y=2, below the centre row');
  assert.ok(near(midClaw.overhang.x, REACH), 'the mid-front-edge claw juts +x by 0.3 cell (' + midClaw.overhang.x + ')');
  assert.equal(midClaw.overhang.y, 0, 'the mid-front-edge claw has NO sideways +y offset');
  await page.pause(300);
  await screenshot(evidence('claw-mid-edge.png'), { selector: '[data-workshop-stage]' });
  log('A mid-front claw overhang: ' + JSON.stringify(midClaw.overhang));

  const artCorner = await sim(`(() => {
    const g = window.__wanderhaus;
    const placed = g.placeModule(g.cellIndex(5, 3), 'claw', 0); // east + south corner
    const D = window.__wanderhausDebug;
    return {
      placed, probe: D.edgeArtProbe(),
      synthetic: {
        midFront: D.edgeOverhangAt(5, 1, 1, 1, 6, 4),
        topRight: D.edgeOverhangAt(5, 0, 1, 1, 6, 4),
        bottomLeft: D.edgeOverhangAt(0, 3, 1, 1, 6, 4),
        rearMid: D.edgeOverhangAt(0, 2, 1, 1, 6, 4),
        interior: D.edgeOverhangAt(2, 1, 1, 1, 6, 4),
        plate2x1Front: D.edgeOverhangAt(4, 2, 2, 1, 6, 4),
        plate2x1Rear: D.edgeOverhangAt(0, 2, 2, 1, 6, 4),
        scythe1x2Corner: D.edgeOverhangAt(5, 2, 1, 2, 6, 4),
        rock2x2Corner: D.edgeOverhangAt(4, 2, 2, 2, 6, 4),
        rock2x2Interior: D.edgeOverhangAt(2, 1, 2, 2, 6, 4),
        rock2x2TopLeft: D.edgeOverhangAt(0, 0, 2, 2, 6, 4),
      },
      access: D.layoutProbe().access.ok,
    };
  })()`);
  assert.equal(artCorner.placed, true, 'a second Claw Arm fits the front/bottom corner at (5,3)');
  assert.equal(artCorner.probe.length, 2, 'the art probe reports both edge-tagged claws');
  const cornerClaw = artCorner.probe.find((p) => p.id === 'claw' && p.x === 5 && p.y === 3);
  assert.ok(!!cornerClaw, 'the corner claw is at (5,3)');
  assert.ok(near(cornerClaw.overhang.x, REACH), 'the corner claw juts +x (' + cornerClaw.overhang.x + ')');
  assert.ok(near(cornerClaw.overhang.y, REACH), 'the corner claw ALSO juts +y off the bottom hull (' + cornerClaw.overhang.y + ')');
  const stillMid = artCorner.probe.find((p) => p.id === 'claw' && p.x === 5 && p.y === 2);
  assert.ok(!!stillMid && near(stillMid.overhang.x, REACH) && stillMid.overhang.y === 0, 'the mid-front claw still only juts +x');
  await page.pause(320);
  await screenshot(evidence('claw-corner.png'), { selector: '[data-workshop-stage]' });
  log('A corner claw overhang: ' + JSON.stringify(cornerClaw.overhang));

  // Synthetic footprint coverage through the same shared helper.
  const syn = artCorner.synthetic;
  const expectOverhang = (name, actual, ex, ey) => {
    assert.ok(near(actual.x, ex) && near(actual.y, ey), name + ' overhang expected (' + ex + ',' + ey + '), got (' + actual.x + ',' + actual.y + ')');
  };
  expectOverhang('mid-front 1×1', syn.midFront, REACH, 0);
  expectOverhang('top-right corner 1×1', syn.topRight, REACH, -REACH);
  expectOverhang('bottom-left corner 1×1', syn.bottomLeft, -REACH, REACH);
  expectOverhang('rear-mid 1×1', syn.rearMid, -REACH, 0);
  expectOverhang('interior 1×1', syn.interior, 0, 0);
  expectOverhang('2×1 plating on the front hull', syn.plate2x1Front, REACH, 0);
  expectOverhang('2×1 plating on the rear hull', syn.plate2x1Rear, -REACH, 0);
  expectOverhang('1×2 Reaper Blades on the front/bottom corner', syn.scythe1x2Corner, REACH, REACH);
  expectOverhang('2×2 Rock Lobber on the front/bottom corner', syn.rock2x2Corner, REACH, REACH);
  expectOverhang('2×2 Rock Lobber in the interior', syn.rock2x2Interior, 0, 0);
  expectOverhang('2×2 Rock Lobber on the rear/top corner', syn.rock2x2TopLeft, -REACH, -REACH);
  assert.equal(artCorner.access, true, 'adding the corner claw leaves access intact');
  log('A synthetic overhang checks: 1×1 / 2×1 / 1×2 / 2×2 mid-wall and corners all match footprint contact');

  // ================================================================ C. live refusal chip
  await resetStarter();
  await sim("(() => { const g = window.__wanderhaus; g.locker.claw = 1; g.lockerFrom.claw = 'crafted'; return true; })()");
  await page.pause(400);
  assert.ok(await tap('[data-shelf="buildable"]'), 'the Buildable shelf opens');
  await page.pause(300);

  // ---- C1. owned edge part in hand hovered over an interior cell ----
  const tookPart = await page.evaluate("(() => { const el = document.querySelector('[data-part=\"claw\"] [data-primary]'); el?.click(); return !!el; })()");
  await page.pause(260);
  assert.equal(tookPart, true, 'the Claw Arm catalogue card offers Place from the locker');
  let p = await probe();
  assert.equal(p.hand, 'part', 'choosing the owned Claw Arm puts it in hand');
  assert.equal(p.handId, 'claw', 'the hand is the Claw Arm');
  await moveTo(2, 1);
  const ownedChip = await chipInfo();
  assert.equal(ownedChip.present, true, 'hovering an interior cell with an edge part in hand shows the site-reason chip');
  assert.equal(ownedChip.chip, EDGE_CLAW, 'the owned-part chip says the Claw Arm must be placed on the hull edge');
  assert.equal(ownedChip.reason, EDGE_CLAW, 'the chip data-reason is the hull-edge refusal');
  assert.equal(ownedChip.failure, EDGE_CLAW, 'the Workshop root data-failure carries the hull-edge refusal');
  assert.ok(ownedChip.status.includes(EDGE_CLAW), 'the status line carries the hull-edge refusal (' + ownedChip.status + ')');
  assert.equal(ownedChip.hand, 'part', 'the Claw Arm stays in hand while refused');
  assert.equal(await sim('window.__wanderhaus.grid[window.__wanderhaus.cellIndex(2, 1)]'), null, 'hovering never mutates the deck');
  await screenshot(evidence('refusal-owned-part.png'));
  await clickAt(2, 1);
  const ownedClick = await chipInfo();
  assert.equal(ownedClick.chip, EDGE_CLAW, 'clicking the interior cell keeps the hull-edge refusal on the chip');
  assert.equal(ownedClick.failure, EDGE_CLAW, 'clicking the interior cell keeps the data-failure refusal');
  assert.equal(ownedClick.hand, 'part', 'a refused click keeps the Claw Arm in hand');
  assert.equal(await sim('window.__wanderhaus.grid[window.__wanderhaus.cellIndex(2, 1)]'), null, 'a refused click places nothing');
  log('C1 owned part chip: ' + ownedClick.chip);
  await page.press('Escape');
  await page.pause(260);
  assert.equal((await probe()).hand, 'empty', 'Escape cancels the held part');

  // ---- C2. known unowned edge blueprint ghost in hand hovered over an interior cell ----
  const tookGhost = await page.evaluate("(() => { const el = document.querySelector('[data-part=\"armor\"] [data-add-project=\"armor\"]'); el?.click(); return !!el; })()");
  await page.pause(260);
  assert.equal(tookGhost, true, 'the known unowned Stone Slab card offers Add to project');
  p = await probe();
  assert.equal(p.hand, 'projectPart', 'choosing Add to project puts the blueprint ghost in hand');
  assert.equal(p.handId, 'armor', 'the hand is the Stone Slab ghost');
  await moveTo(2, 1);
  const ghostChip = await chipInfo();
  assert.equal(ghostChip.present, true, 'hovering an interior cell with a project ghost in hand shows the site-reason chip');
  assert.equal(ghostChip.chip, EDGE_SLAB, 'the project-ghost chip says the Stone Slab must be placed on the hull edge');
  assert.equal(ghostChip.reason, EDGE_SLAB, 'the project-ghost chip data-reason is the hull-edge refusal');
  assert.equal(ghostChip.failure, EDGE_SLAB, 'the root data-failure carries the project-ghost hull-edge refusal');
  assert.ok(ghostChip.status.includes(EDGE_SLAB), 'the status line carries the project-ghost hull-edge refusal (' + ghostChip.status + ')');
  await screenshot(evidence('refusal-project-ghost-hand.png'));
  await clickAt(2, 1);
  const ghostClick = await chipInfo();
  assert.equal(ghostClick.chip, EDGE_SLAB, 'clicking an interior cell with a ghost in hand keeps the hull-edge refusal');
  assert.equal(ghostClick.hand, 'projectPart', 'a refused ghost click keeps the ghost in hand');
  assert.equal(await sim('window.__wanderhaus.project.items.length'), 0, 'no ghost joins the project on an interior-cell click');
  log('C2 project-ghost hand chip: ' + ghostClick.chip);

  // A valid edge cell clears the live refusal; clicking it adds the ghost.
  await moveTo(0, 3);
  const validHover = await chipInfo();
  assert.equal(validHover.present, false, 'hovering a valid hull-edge cell clears the live site-reason chip');
  assert.equal(validHover.failure, '', 'hovering a valid hull-edge cell clears data-failure');
  await clickAt(0, 3);
  const added = await sim("(() => { const g = window.__wanderhaus; return { items: g.project.items.map((i) => ({ id: i.id, site: i.site })), hand: document.querySelector('[data-workshop-root]')?.getAttribute('data-hand') }; })()");
  assert.equal(added.items.length, 1, 'clicking a hull-edge cell adds the ghost to the project');
  assert.deepEqual([added.items[0].id, ...at(added.items[0].site)], ['armor', 0, 3], 'the ghost sits on the rear/bottom corner at (0,3)');
  assert.equal(added.hand, 'empty', 'adding the ghost consumes the hand');

  // ---- C3. selected project ghost hovered over an interior cell ----
  await clickAt(0, 3);
  p = await probe();
  assert.equal(p.selection, 'project', 'clicking the ghost selects its project item');
  await moveTo(2, 1);
  const ghostMoveChip = await chipInfo();
  assert.equal(ghostMoveChip.present, true, 'hovering an interior cell with a selected ghost shows the site-reason chip');
  assert.equal(ghostMoveChip.chip, EDGE_SLAB, 'the selected-ghost chip says the Stone Slab must be placed on the hull edge');
  assert.equal(ghostMoveChip.failure, EDGE_SLAB, 'the root data-failure carries the selected-ghost hull-edge refusal');
  await screenshot(evidence('refusal-project-ghost-move.png'));
  await clickAt(2, 1);
  const ghostMoveClick = await chipInfo();
  assert.equal(ghostMoveClick.chip, EDGE_SLAB, 'clicking an interior cell with a selected ghost keeps the hull-edge refusal');
  const ghostAfter = await sim("(() => { const g = window.__wanderhaus; return g.project.items.map((i) => i.site); })()");
  assert.deepEqual([...at(ghostAfter[0])], [0, 3], 'a refused ghost move leaves the ghost at its planned (0,3) site');
  log('C3 selected-ghost chip: ' + ghostMoveClick.chip);
  await page.press('Escape');
  await page.pause(260);
  assert.equal((await probe()).selection, 'none', 'Escape clears the ghost selection');

  // ---- C4. selected fitted edge part hovered over an interior cell ----
  await clickAt(5, 2);
  p = await probe();
  assert.equal(p.selection, 'part', 'clicking the starter Claw Arm selects the fitted part');
  await moveTo(2, 1);
  const partMoveChip = await chipInfo();
  assert.equal(partMoveChip.present, true, 'hovering an interior cell with a selected edge part shows the site-reason chip');
  assert.equal(partMoveChip.chip, EDGE_CLAW, 'the fitted-part chip says the Claw Arm must be placed on the hull edge');
  assert.equal(partMoveChip.failure, EDGE_CLAW, 'the root data-failure carries the fitted-part hull-edge refusal');
  await screenshot(evidence('refusal-fitted-part-move.png'));
  await clickAt(2, 1);
  const partMoveClick = await chipInfo();
  assert.equal(partMoveClick.chip, EDGE_CLAW, 'clicking an interior cell with a selected edge part keeps the hull-edge refusal');
  const fittedAfter = await sim("(() => { const g = window.__wanderhaus; return { claw: g.grid[g.cellIndex(5, 2)], interior: g.grid[g.cellIndex(2, 1)] }; })()");
  assert.equal(fittedAfter.claw, 'claw', 'a refused move leaves the Claw Arm on its front-edge cell');
  assert.equal(fittedAfter.interior, null, 'a refused move leaves the interior cell empty');
  log('C4 fitted-part chip: ' + partMoveClick.chip);

  await screenshot(evidence('edge-parts-final.png'));
  log('M3 edge-parts scenario verified: art overhang by footprint contact, wall-following growth (parts + ghosts + alcove), hull-edge refusals');
}
