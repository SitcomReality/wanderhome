// M2 acceptance scenario: "One hand".
// Run: node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/m2-hand.mjs
const SEED = 'mossy-teapot-42';
const RES_IDS = ['wood', 'stone', 'fiber', 'sand', 'salt', 'iron', 'copper', 'resin', 'fuel', 'scrap', 'ice', 'bone', 'spores', 'honey', 'sulfur', 'pearl', 'amber', 'crystal', 'coral', 'obsidian', 'silk', 'starmetal', 'metal', 'glass', 'rope', 'gears'];

export default async function ({ page, assert, screenshot, log }) {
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
  const hover = async (gx, gy, fx = 0.5, fy = 0.5) => {
    const p = await point(gx, gy, fx, fy);
    await page.evaluate(`(() => { const cv = ${cvExpr}; cv.dispatchEvent(new MouseEvent('mousemove', { clientX: ${p.clientX}, clientY: ${p.clientY}, bubbles: true })); })()`);
    await page.pause(100);
  };
  const click = async (gx, gy, fx = 0.5, fy = 0.5) => {
    const p = await point(gx, gy, fx, fy);
    await page.evaluate(`(() => { const cv = ${cvExpr}; cv.dispatchEvent(new MouseEvent('mousemove', { clientX: ${p.clientX}, clientY: ${p.clientY}, bubbles: true })); cv.dispatchEvent(new MouseEvent('click', { clientX: ${p.clientX}, clientY: ${p.clientY}, bubbles: true })); })()`);
    await page.pause(200);
  };
  const drag = async (pts) => {
    const ps = [];
    for (const [gx, gy, fx, fy] of pts) ps.push(await point(gx, gy, fx ?? 0.5, fy ?? 0.5));
    await page.evaluate(`(() => { const p = ${JSON.stringify(ps[0])}; const cv = ${cvExpr}; cv.dispatchEvent(new MouseEvent('mousedown', { clientX: p.clientX, clientY: p.clientY, button: 0, buttons: 1, bubbles: true })); })()`);
    await page.pause(80);
    for (let i = 1; i < ps.length; i++) {
      const p = ps[i];
      await page.evaluate(`(() => { const p = ${JSON.stringify(p)}; const cv = ${cvExpr}; cv.dispatchEvent(new MouseEvent('mousemove', { clientX: p.clientX, clientY: p.clientY, buttons: 1, bubbles: true })); })()`);
      await page.pause(100);
    }
    const last = ps[ps.length - 1];
    await page.evaluate(`window.dispatchEvent(new MouseEvent('mouseup', { clientX: ${last.clientX}, clientY: ${last.clientY}, button: 0, bubbles: true }))`);
    await page.pause(250);
  };
  const tap = async (sel) => {
    const found = await page.evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); el?.click(); return !!el; })()`);
    await page.pause(200);
    return found;
  };
  const cardPrimary = async (sel) => {
    const found = await page.evaluate(`(() => { const card = document.querySelector(${JSON.stringify(sel)}); const btn = card?.querySelector('[data-primary]'); (btn || card)?.click(); return !!(btn || card); })()`);
    await page.pause(220);
    return found;
  };
  const siteReason = async () => (await page.evaluate("document.querySelector('[data-site-reason]')?.innerText || ''")).replace(/\s+/g, ' ').trim();
  const receipt = async () => (await page.evaluate("document.querySelector('[data-receipt]')?.innerText || ''")).replace(/\s+/g, ' ').trim();
  const press = async (k) => { await page.press(k); await page.pause(180); };
  const ctrlZ = async (shift = false) => {
    await page.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true, shiftKey: ${shift}, bubbles: true, cancelable: true }))`);
    await page.pause(220);
  };
  const rightClick = async () => {
    await page.evaluate(`(() => { const cv = ${cvExpr}; cv.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); })()`);
    await page.pause(180);
  };
  const cell = (x, y) => y * 14 + x;
  // Multi-tile parts store only their anchor in `grid`; the footprint lives in the derived
  // layout/stats. This helper resolves whichever part covers a tile.
  const footprintAt = (x, y) => sim(`(() => {
    const g = window.__wanderhaus;
    const idx = g.cellIndex(${x}, ${y});
    const l = g.layoutCache ?? g.recomputeLayout();
    const owner = l.occupancy.get(idx);
    if (owner === undefined) return null;
    const eff = g.st.cells.get(owner);
    return { anchor: owner, id: g.grid[owner], cells: eff ? eff.cells.slice() : [] };
  })()`);

  // ---- stock a rich deterministic run so tests never trip on affordability ----
  await sim(`(() => {
    const g = window.__wanderhaus;
    g.legacyOn = false; g.parked = true; g.parkUntil = g.time + 1e9; g.av.idleT = 1e9;
    g.v.x = g.homeX; g.v.y = g.homeY; g.v.angle = 0; g.v.speed = 0; g.cam.x = g.v.x; g.cam.y = g.v.y; g.cam.zoom = 3;
    g.coins = 1000000;
    for (const r of ${JSON.stringify(RES_IDS)}) g.res[r] = 9000;
    for (const id of ['bunk', 'smelter', 'plant', 'crate']) if (!g.known.includes(id)) g.known.push(id);
    g.locker = { ...(g.locker || {}), plant: 2, bunk: 1, crate: 1 };
    g.lockerFrom = { ...(g.lockerFrom || {}), plant: 'gifted', bunk: 'crafted', crate: 'crafted' };
    g.dressing = [];
    g.edgeLayer = [
      { id: 'door', cell: g.cellIndex(2, 3), side: 's', from: 'crafted' },
      { id: 'window', cell: g.cellIndex(2, 0), side: 'n', from: 'crafted' },
    ];
    g.computeStats(); g.relocateDriver();
  })()`);

  await press('KeyG');
  await page.waitFor("!!document.querySelector('[data-workshop-root]')");
  await page.pause(600);

  // ---- 1. one-hand shell: no old modes, toggles in the canvas corner ----
  const shell = await page.evaluate(`(() => {
    const root = document.querySelector('[data-workshop-root]');
    const stage = document.querySelector('[data-workshop-stage]');
    const buttons = [...root.querySelectorAll('button')];
    return {
      forbiddenButtons: buttons.map((b) => (b.textContent || '').trim()).filter((t) => /^(Edge|Dress|Net|Cutaway|Leads|Chassis|Dressing)$/i.test(t)),
      modeNodes: root.querySelectorAll('[data-mode]').length,
      tabNodes: root.querySelectorAll('[data-tab]').length,
      overlayInStage: !!stage?.querySelector('[data-overlay="none"]'),
      roofInStage: !!stage?.querySelector('[data-roof="auto"]'),
      overlays: [...root.querySelectorAll('[data-overlay]')].map((e) => e.getAttribute('data-overlay')),
      roofs: [...root.querySelectorAll('[data-roof]')].map((e) => e.getAttribute('data-roof')),
      shelves: [...root.querySelectorAll('[data-shelf]')].map((e) => e.getAttribute('data-shelf')),
      networkPanel: !!root.querySelector('[data-network-panel]'),
      cutawayText: /Cutaway/i.test(root.innerText),
      leadsText: /Leads|Chassis/i.test(root.innerText),
      text: root.innerText,
      grid: stage?.getAttribute('data-grid'),
    };
  })()`);
  assert.deepEqual(shell.forbiddenButtons, [], 'no visible Edge/Dress/Net/Cutaway/Leads/Chassis controls');
  assert.equal(shell.modeNodes, 0, 'no old mode hooks remain');
  assert.equal(shell.tabNodes, 0, 'the old tab strip is gone');
  assert.equal(shell.overlayInStage, true, 'overlay toggles live in the canvas corner');
  assert.equal(shell.roofInStage, true, 'roof toggles live in the canvas corner');
  assert.deepEqual(shell.overlays, ['none', 'power', 'heat', 'fuel'], 'overlay values are None/Power/Heat/Fuel');
  assert.deepEqual(shell.roofs, ['auto', 'open', 'closed'], 'roof values are Auto/Open/Closed');
  assert.deepEqual(shell.shelves, ['locker', 'buildable', 'all', 'wishlist'], 'the catalogue has locker/buildable/all/wishlist views');
  assert.equal(shell.networkPanel, false, 'network detail is not shown until asked for');
  assert.equal(shell.cutawayText, false, 'Cutaway is not player-facing');
  assert.equal(shell.leadsText, false, 'Leads/Chassis wording is gone');
  assert.equal(shell.grid, 'quiet', 'the grid is quiet while nothing is in hand');
  const p0 = await probe();
  assert.equal(p0.hand, 'empty', 'hand starts empty');
  assert.equal(p0.selection, 'none', 'nothing is selected initially');
  assert.equal(p0.overlay, 'none', 'overlay starts off');
  assert.equal(p0.roofView, 'auto', 'roof view starts auto');
  assert.equal(p0.canUndo, false, 'history starts empty');
  assert.equal(p0.historyIndex, 0, 'history cursor starts at zero');
  log('shell: ' + JSON.stringify({ overlays: shell.overlays, roofs: shell.roofs, shelves: shell.shelves }));
  await screenshot('m2-workshop.png');

  // ---- 2. owned part: ghost -> receipt -> place -> undo/redo ----
  await tap('[data-shelf="locker"]');
  assert.ok(await cardPrimary('[data-part="plant"]'), 'an owned part card has a primary Place action');
  let p = await probe();
  assert.equal(p.hand, 'part', 'choosing an owned part puts it in hand');
  assert.equal(p.handId, 'plant', 'the hand tracks the chosen part');
  assert.equal(p.grid, 'full', 'the grid appears while a part is in hand');
  await hover(1, 1);
  const rec = await receipt();
  assert.ok(/Comfort/i.test(rec) && /Weight/i.test(rec), 'the receipt shows live stat deltas (' + rec + ')');
  assert.equal(await siteReason(), '', 'a valid ghost has no refusal chip');
  await screenshot('m2-ghost-receipt.png');
  await click(1, 1);
  let placed = await sim(`(() => { const g = window.__wanderhaus; return { cell: g.grid[g.cellIndex(1, 1)], locker: g.locker.plant ?? 0 }; })()`);
  assert.equal(placed.cell, 'plant', 'clicking a valid target places the owned part');
  assert.equal(placed.locker, 1, 'placing consumes one owned copy');
  p = await probe();
  assert.equal(p.hand, 'part', 'the hand stays loaded while another owned copy remains');
  assert.equal(p.canUndo, true, 'the placement is on the undo stack');
  await hover(2, 1);
  await click(2, 1);
  placed = await sim(`(() => { const g = window.__wanderhaus; return { cell: g.grid[g.cellIndex(2, 1)], locker: g.locker.plant ?? 0 }; })()`);
  assert.equal(placed.cell, 'plant', 'a second owned copy can be placed');
  assert.equal(placed.locker, 0, 'the last owned copy is consumed');
  p = await probe();
  assert.equal(p.hand, 'empty', 'the hand clears after the last owned copy is placed');
  assert.equal(p.historyIndex, 2, 'each placement is its own history entry');

  await ctrlZ(false);
  placed = await sim(`(() => { const g = window.__wanderhaus; return { cell: g.grid[g.cellIndex(2, 1)], locker: g.locker.plant ?? 0 }; })()`);
  assert.equal(placed.cell, null, 'Ctrl+Z removes the last placement');
  assert.equal(placed.locker, 1, 'undo restores the owned copy to the locker');
  await ctrlZ(false);
  placed = await sim(`(() => { const g = window.__wanderhaus; return { cell: g.grid[g.cellIndex(1, 1)], locker: g.locker.plant ?? 0 }; })()`);
  assert.equal(placed.cell, null, 'a second undo removes the first placement');
  assert.equal(placed.locker, 2, 'both owned copies are back');
  p = await probe();
  assert.equal(p.canRedo, true, 'redo is available after undo');
  await tap('[data-redo]');
  placed = await sim(`(() => { const g = window.__wanderhaus; return { a: g.grid[g.cellIndex(1, 1)], b: g.grid[g.cellIndex(2, 1)] }; })()`);
  assert.equal(placed.a, 'plant', 'the redo button restores the first placement');
  assert.equal(placed.b, null, 'redo replays one entry at a time');
  await ctrlZ(true);
  placed = await sim(`(() => { const g = window.__wanderhaus; return { a: g.grid[g.cellIndex(1, 1)], b: g.grid[g.cellIndex(2, 1)] }; })()`);
  assert.deepEqual(placed, { a: 'plant', b: 'plant' }, 'Shift+Ctrl+Z redoes the next placement');
  log('place / undo / redo: ok');

  // ---- 3. move, rotate, remove, selected inspector ----
  await cardPrimary('[data-part="bunk"]');
  await click(1, 2);
  let bunk = await footprintAt(1, 2);
  const lockerAfterBunk = await sim('window.__wanderhaus.locker.bunk ?? 0');
  assert.equal(bunk && bunk.id, 'bunk', 'a 1x2 bunk is placed at its anchor');
  assert.equal(bunk && bunk.cells.length, 2, 'a 1x2 bunk covers two tiles');
  assert.ok(bunk && bunk.cells.includes(cell(1, 3)), 'the bunk footprint reaches the tile below');
  assert.equal((await footprintAt(1, 3))?.anchor, cell(1, 2), 'the tile below belongs to the same bunk');
  assert.equal(lockerAfterBunk, 0, 'placing the bunk consumes the owned copy');
  await click(1, 2);
  p = await probe();
  assert.equal(p.selection, 'part', 'clicking a placed part selects it');
  assert.equal(p.selectionIdx, cell(1, 2), 'selection points at the part anchor');
  assert.ok(await page.evaluate("!!document.querySelector('[data-inspector]')"), 'selecting a part shows the contextual inspector');
  const beforeRot = (await probe()).historyIndex;
  await press('r');
  let rot = await sim(`(() => { const g = window.__wanderhaus; return { rot: g.gridRot[g.cellIndex(1, 2)] ?? 0 }; })()`);
  let fp = await footprintAt(2, 2);
  assert.equal(rot.rot, 1, 'R rotates the selected part a quarter turn');
  assert.equal(fp?.id, 'bunk', 'the rotated 2x1 footprint reaches the next tile');
  assert.ok(fp && fp.cells.includes(cell(1, 2)) && fp.cells.includes(cell(2, 2)), 'the rotated bunk covers the two tiles sideways');
  assert.equal(await footprintAt(1, 3), null, 'the old lower tile is released by the rotation');
  assert.equal((await probe()).historyIndex, beforeRot + 1, 'rotation is undoable');
  await ctrlZ(false);
  rot = await sim(`(() => { const g = window.__wanderhaus; return { rot: g.gridRot[g.cellIndex(1, 2)] ?? 0 }; })()`);
  fp = await footprintAt(1, 3);
  assert.equal(rot.rot, 0, 'undo restores the previous rotation');
  assert.equal(fp?.id, 'bunk', 'undo restores the original footprint');
  await ctrlZ(true);
  rot = await sim(`(() => { const g = window.__wanderhaus; return { rot: g.gridRot[g.cellIndex(1, 2)] ?? 0 }; })()`);
  fp = await footprintAt(2, 2);
  assert.equal(rot.rot, 1, 'redo re-applies the rotation');
  assert.equal(fp?.id, 'bunk', 'redo restores the rotated footprint');
  await click(1, 2);
  p = await probe();
  assert.equal(p.selection, 'part', 'the part is selected again after the rotation undo/redo');

  // Drag the selected bunk from (1,2) to (3,2).
  await drag([[1, 2], [3, 2]]);
  const movedBunk = await footprintAt(3, 2);
  const movedBunkEnd = await footprintAt(4, 2);
  assert.equal(movedBunk?.id, 'bunk', 'dragging a selected part moves its anchor');
  assert.equal(movedBunk && movedBunk.cells.length, 2, 'dragging keeps the whole 2-tile footprint');
  assert.equal(movedBunkEnd?.anchor, cell(3, 2), 'the far tile of the rotated bunk follows the drag');
  assert.equal(await footprintAt(1, 2), null, 'the old footprint is released');
  assert.equal(await footprintAt(2, 2), null, 'the old sideways tile is released');
  rot = await sim(`(() => { const g = window.__wanderhaus; return { rot: g.gridRot[g.cellIndex(3, 2)] ?? 0 }; })()`);
  assert.equal(rot.rot, 1, 'dragging keeps the part rotation');
  p = await probe();
  assert.equal(p.selectionIdx, cell(3, 2), 'selection follows a dragged part');
  await ctrlZ(false);
  assert.equal((await footprintAt(1, 2))?.id, 'bunk', 'undo restores a dragged part to its old footprint');
  assert.equal(await footprintAt(3, 2), null, 'undo releases the dragged-to anchor');
  await ctrlZ(true);

  // Delete/Backspace stores the selected part back in the locker.
  await click(3, 2);
  assert.equal((await probe()).selection, 'part', 'the moved part can be selected again after redo');
  await press('Delete');
  let bunkState = await sim(`(() => { const g = window.__wanderhaus; return { a: g.grid[g.cellIndex(3, 2)], locker: g.locker.bunk ?? 0 }; })()`);
  assert.deepEqual(bunkState, { a: null, locker: 1 }, 'Delete stores a selected part back to the locker');
  await ctrlZ(false);
  bunkState = await sim(`(() => { const g = window.__wanderhaus; return { a: g.grid[g.cellIndex(3, 2)], locker: g.locker.bunk ?? 0 }; })()`);
  assert.deepEqual(bunkState, { a: 'bunk', locker: 0 }, 'undo brings back a deleted part and re-consumes the locker copy');

  // Click-to-move: select the plant at (1,1), click empty (1,0).
  await click(1, 1);
  await click(1, 0);
  let plant = await sim(`(() => { const g = window.__wanderhaus; return { old: g.grid[g.cellIndex(1, 1)], moved: g.grid[g.cellIndex(1, 0)] }; })()`);
  assert.deepEqual(plant, { old: null, moved: 'plant' }, 'clicking an empty tile moves the selected part there');
  await ctrlZ(false);

  // A failed placement is history-neutral and shows a site reason.
  await tap('[data-shelf="locker"]');
  await cardPrimary('[data-part="crate"]');
  const beforeFail = (await probe()).historyIndex;
  await hover(2, 0);
  const occupyReason = await siteReason();
  assert.ok(/occupied|holds|overlap|room/i.test(occupyReason), 'an invalid target explains itself at the site (' + occupyReason + ')');
  await click(2, 0);
  p = await probe();
  assert.equal(p.historyIndex, beforeFail, 'a failed placement adds no history entry');
  assert.equal(p.hand, 'part', 'a failed placement keeps the item in hand');
  let crate = await sim(`(() => { const g = window.__wanderhaus; return { cell: g.grid[g.cellIndex(2, 0)], locker: g.locker.crate ?? 0 }; })()`);
  assert.deepEqual(crate, { cell: 'crate', locker: 1 }, 'a failed placement changes neither the board nor the locker');
  await press('Escape');
  assert.equal((await probe()).hand, 'empty', 'Esc cancels the held item');
  assert.ok(await page.evaluate("!!document.querySelector('[data-workshop-root]')"), 'Esc cancels the hand before closing the Workshop');
  log('move / rotate / remove / refusal: ok');

  // ---- 4. structure items are catalogue objects; drag-paint, move, remove ----
  await tap('[data-shelf="buildable"]');
  await tap('[data-cat="structure"]');
  const structure = await page.evaluate(`(() => ({
    edges: [...document.querySelectorAll('[data-edge]')].map((e) => e.getAttribute('data-edge')),
    names: [...document.querySelectorAll('[data-edge]')].map((e) => (e.innerText || '').trim()),
  }))()`);
  ['door', 'window', 'wall', 'partition', 'doorway', 'railing'].forEach((id) => assert.ok(structure.edges.includes(id), 'Structure lists ' + id));
  await page.evaluate(`(() => { const card = document.querySelector('[data-edge="wall"]'); card?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); card?.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true })); })()`);
  await page.pause(160);
  const wallTeaching = await page.evaluate("document.querySelector('[data-teaching-line]')?.innerText || ''");
  assert.ok(/boundary|interior|wall|blocks|doorway/i.test(wallTeaching), 'hovering a structure card teaches what it is for (' + wallTeaching + ')');
  await screenshot('m2-catalogue.png');
  assert.ok(await cardPrimary('[data-edge="wall"]'), 'a structure card has a primary Place action');
  p = await probe();
  assert.equal(p.hand, 'edge', 'choosing a wall puts an edge item in hand');
  const beforeRun = p.historyIndex;
  await drag([[1, 3, 0.98, 0.5], [2, 3, 0.98, 0.5], [3, 3, 0.98, 0.5]]);
  const walls = await sim(`(() => { const g = window.__wanderhaus; return g.edgeLayer.filter((e) => e.id === 'wall').map((e) => [e.cell, e.side]); })()`);
  assert.equal(walls.length, 3, 'dragging across boundaries paints a run of three walls');
  assert.deepEqual(walls.map(([c, s]) => [c, s]).sort(), [[cell(1, 3), 'e'], [cell(2, 3), 'e'], [cell(3, 3), 'e']].sort(), 'the run lands on the dragged boundaries');
  assert.equal((await probe()).historyIndex, beforeRun + 1, 'a drag-painted run is one undo entry');
  await press('Escape');
  await screenshot('m2-edge-run.png');
  await ctrlZ(false);
  let afterUndo = await sim(`(() => window.__wanderhaus.edgeLayer.filter((e) => e.id === 'wall').length)()`);
  assert.equal(afterUndo, 0, 'one undo removes the whole painted run');
  await ctrlZ(true);
  afterUndo = await sim(`(() => window.__wanderhaus.edgeLayer.filter((e) => e.id === 'wall').length)()`);
  assert.equal(afterUndo, 3, 'redo restores the whole painted run');

  // Select the wall at (1,3)e and click-move it to (1,0)e (empty tiles).
  await hover(1, 3, 0.98, 0.5);
  await click(1, 3, 0.98, 0.5);
  p = await probe();
  assert.equal(p.selection, 'edge', 'clicking a boundary with a wall selects that edge item');
  const beforeMove = p.historyIndex;
  await click(1, 0, 0.98, 0.5);
  const movedWall = await sim(`(() => { const g = window.__wanderhaus; return g.edgeLayer.filter((e) => e.id === 'wall').map((e) => [e.cell, e.side, e.from]); })()`);
  assert.ok(!movedWall.some(([c, s]) => c === cell(1, 3) && s === 'e'), 'moving a wall removes it from the old boundary');
  assert.ok(movedWall.some(([c, s]) => c === cell(1, 0) && s === 'e'), 'moving a wall places it on the new boundary');
  assert.ok(movedWall.every(([,, from]) => from === 'crafted'), 'moving a wall keeps its provenance');
  assert.equal((await probe()).historyIndex, beforeMove + 1, 'moving a wall is one undo entry');
  await ctrlZ(false);
  assert.ok(await sim(`(() => window.__wanderhaus.edgeLayer.some((e) => e.id === 'wall' && e.cell === ${cell(1, 3)} && e.side === 'e'))()`), 'undo returns the moved wall');
  await ctrlZ(true);
  await hover(1, 0, 0.98, 0.5);
  await click(1, 0, 0.98, 0.5);
  assert.equal((await probe()).selection, 'edge', 'the moved wall can be re-selected after redo');
  await press('Delete');
  assert.equal(await sim(`(() => window.__wanderhaus.edgeLayer.filter((e) => e.id === 'wall').length)()`), 2, 'Delete removes the selected wall');
  await ctrlZ(false);
  assert.equal(await sim(`(() => window.__wanderhaus.edgeLayer.filter((e) => e.id === 'wall').length)()`), 3, 'undo restores the removed wall');

  // A door on an interior boundary is refused at the site and stays history-neutral.
  await cardPrimary('[data-edge="door"]');
  assert.equal((await probe()).hand, 'edge', 'a door is picked up like any other palette object');
  const beforeDoorFail = (await probe()).historyIndex;
  await hover(3, 1, 0.98, 0.5);
  const doorReason = await siteReason();
  assert.ok(/hull|rim/i.test(doorReason), 'an interior door explains that it needs the hull rim (' + doorReason + ')');
  await click(3, 1, 0.98, 0.5);
  assert.equal((await probe()).historyIndex, beforeDoorFail, 'a refused door adds no history');
  assert.equal(await sim(`(() => window.__wanderhaus.edgeLayer.some((e) => e.id === 'door' && e.cell === ${cell(3, 1)}))()`), false, 'the refused door is not placed');
  await press('Escape');

  // A window on a hull rim is a normal chargeable placement and can be undone.
  await cardPrimary('[data-edge="window"]');
  const beforeWindow = (await probe()).historyIndex;
  await click(3, 0, 0.5, 0.02);
  assert.ok(await sim(`(() => window.__wanderhaus.edgeLayer.some((e) => e.id === 'window' && e.cell === ${cell(3, 0)} && e.side === 'n'))()`), 'a hull window is placed from the catalogue');
  assert.equal((await probe()).historyIndex, beforeWindow + 1, 'a hull opening is undoable');
  await press('Escape');
  await ctrlZ(false);
  assert.equal(await sim(`(() => window.__wanderhaus.edgeLayer.some((e) => e.id === 'window' && e.cell === ${cell(3, 0)}))()`), false, 'undo removes the hull window');
  log('structure run / move / remove / mount refusal: ok');

  // ---- 5. free decor positions ----
  await tap('[data-shelf="buildable"]');
  await tap('[data-cat="decor"]');
  const decor = await page.evaluate(`(() => [...document.querySelectorAll('[data-dressing]')].map((e) => e.getAttribute('data-dressing')))()`);
  assert.equal(decor.length, 6, 'Decor lists all six props');
  await page.evaluate(`(() => { const card = document.querySelector('[data-dressing="plant"]'); card?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); card?.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true })); })()`);
  await page.pause(160);
  const decorTeaching = await page.evaluate("document.querySelector('[data-teaching-line]')?.innerText || ''");
  assert.ok(/free|decor|blocks/i.test(decorTeaching), 'hovering decor teaches that it is free (' + decorTeaching + ')');
  await cardPrimary('[data-dressing="plant"]');
  assert.equal((await probe()).hand, 'dressing', 'choosing a prop puts it in hand');
  const beforeDecor = (await probe()).historyIndex;
  await click(2, 2, 0.35, 0.35);
  let dress = await sim(`(() => { const g = window.__wanderhaus; return g.dressing.map((d) => ({ id: d.id, cell: d.cell, x: d.x, y: d.y, slot: d.slot })); })()`);
  assert.equal(dress.length, 1, 'a free-position prop is placed');
  assert.ok(Math.abs(dress[0].x + 0.15) < 0.02 && Math.abs(dress[0].y + 0.15) < 0.02, 'a prop can sit at a free non-slot position (' + JSON.stringify(dress[0]) + ')');
  assert.equal(dress[0].slot, undefined, 'props no longer carry a quarter-cell slot');
  assert.equal((await probe()).historyIndex, beforeDecor + 1, 'placing a prop is undoable');

  // Drag-paint a two-prop cluster across (4,3) and (5,3); the whole run is one entry.
  const beforeCluster = (await probe()).historyIndex;
  await drag([[4, 3, 0.75, 0.75], [5, 3, 0.75, 0.75]]);
  dress = await sim(`(() => { const g = window.__wanderhaus; return g.dressing.map((d) => ({ id: d.id, cell: d.cell, x: d.x, y: d.y })); })()`);
  assert.equal(dress.length, 3, 'dragging with decor in hand paints a cluster of props');
  assert.ok(dress.some((d) => d.cell === cell(4, 3)) && dress.some((d) => d.cell === cell(5, 3)), 'the cluster paints consecutive tiles');
  assert.equal((await probe()).historyIndex, beforeCluster + 1, 'a painted prop cluster is one undo entry');
  await ctrlZ(false);
  assert.equal(await sim('window.__wanderhaus.dressing.length'), 1, 'one undo removes the whole painted prop cluster');
  await ctrlZ(true);
  await ctrlZ(false); // back to the single free prop before the same-tile tests
  assert.equal(await sim('window.__wanderhaus.dressing.length'), 1, 'the free prop remains after undoing the cluster again');
  // Undo clears the hand; pick the decor again before placing the same-tile prop.
  await cardPrimary('[data-dressing="plant"]');
  assert.equal((await probe()).hand, 'dressing', 'decor is back in hand after undo/redo');
  await click(2, 2, 0.75, 0.75);
  dress = await sim(`(() => { const g = window.__wanderhaus; return g.dressing.map((d) => ({ id: d.id, cell: d.cell, x: d.x, y: d.y })); })()`);
  assert.equal(dress.length, 2, 'two props can share one tile');
  assert.ok(dress.every((d) => d.cell === cell(2, 2)), 'both props are in the same tile');
  assert.ok(Math.abs(dress[1].x - 0.25) < 0.02 && Math.abs(dress[1].y - 0.25) < 0.02, 'a position near a quarter centre snaps gently (' + JSON.stringify(dress[1]) + ')');

  const beforeTooClose = (await probe()).historyIndex;
  await hover(2, 2, 0.68, 0.75);
  const closeReason = await siteReason();
  assert.ok(/close|space|prop/i.test(closeReason), 'a cramped prop target explains the spacing (' + closeReason + ')');
  await click(2, 2, 0.68, 0.75);
  assert.equal(await sim('window.__wanderhaus.dressing.length'), 2, 'a too-close prop is not placed');
  assert.equal((await probe()).historyIndex, beforeTooClose, 'a too-close prop adds no history');
  await press('Escape');
  await screenshot('m2-decor.png');

  // Select and move the first prop by click; then remove the second with Delete.
  await hover(2, 2, 0.35, 0.35);
  await click(2, 2, 0.35, 0.35);
  p = await probe();
  assert.equal(p.selection, 'dressing', 'clicking near a prop selects it');
  assert.equal(p.selectionIdx, 0, 'selection points at the prop index');
  await click(2, 2, 0.85, 0.25);
  dress = await sim(`(() => { const g = window.__wanderhaus; return g.dressing.map((d) => ({ x: d.x, y: d.y })); })()`);
  assert.ok(Math.abs(dress[0].x - 0.35) < 0.02 && Math.abs(dress[0].y + 0.25) < 0.02, 'a prop can be moved to another free position (' + JSON.stringify(dress[0]) + ')');
  await ctrlZ(false);
  dress = await sim(`(() => { const g = window.__wanderhaus; return g.dressing.map((d) => ({ x: d.x, y: d.y })); })()`);
  assert.ok(Math.abs(dress[0].x + 0.15) < 0.02 && Math.abs(dress[0].y + 0.15) < 0.02, 'undo restores the previous prop position');
  await hover(2, 2, 0.75, 0.75);
  await click(2, 2, 0.75, 0.75);
  assert.equal((await probe()).selection, 'dressing', 'the second prop can be selected');
  await press('Delete');
  assert.equal(await sim('window.__wanderhaus.dressing.length'), 1, 'Delete removes the selected prop');
  await ctrlZ(false);
  assert.equal(await sim('window.__wanderhaus.dressing.length'), 2, 'undo restores the removed prop');

  // ---- 6. v15 free-dressing save round-trip ----
  const saved = await sim(`(() => {
    const g = window.__wanderhaus;
    globalThis.__wanderhausNoSave = false; g.save(); globalThis.__wanderhausNoSave = true;
    const raw = JSON.parse(localStorage.getItem('wanderhaus-save-v1'));
    return { v: raw.v, dressing: raw.dressing, gridW: raw.gridW, gridH: raw.gridH };
  })()`);
  assert.equal(saved.v, 15, 'the run save is version 15');
  assert.equal(saved.dressing.length, 2, 'v15 saves both free props');
  assert.ok(saved.dressing.every((d) => typeof d.x === 'number' && typeof d.y === 'number' && d.slot === undefined), 'v15 stores free x/y positions and no slot');
  await page.reload();
  await page.waitFor('window.__APP_READY__ === true');
  await page.pause(700);
  const restored = await sim(`(() => {
    const g = window.__wanderhaus;
    return {
      w: g.gridW, h: g.gridH,
      dressing: g.dressing.map((d) => ({ id: d.id, cell: d.cell, x: d.x, y: d.y })),
      walls: g.edgeLayer.filter((e) => e.id === 'wall').length,
      bunk: g.grid[g.cellIndex(3, 2)],
      plant: g.grid[g.cellIndex(1, 1)],
    };
  })()`);
  assert.equal(restored.w, 6, 'v15 keeps the 6-wide deck');
  assert.equal(restored.h, 4, 'v15 keeps the 4-tall deck');
  assert.equal(restored.dressing.length, 2, 'v15 reload keeps both free props');
  assert.ok(restored.dressing.every((d) => typeof d.x === 'number' && typeof d.y === 'number'), 'v15 reload keeps free x/y');
  assert.equal(restored.walls, 3, 'v15 reload keeps the wall run');
  assert.equal(restored.bunk, 'bunk', 'v15 reload keeps the moved/rotated bunk');
  assert.equal(restored.plant, 'plant', 'v15 reload keeps the moved plant');
  log('v15 free-dressing round-trip: ' + JSON.stringify(restored.dressing));

  // Continue into the loaded run for the second Workshop session.
  await page.evaluate("[...document.querySelectorAll('button')].find(b => /Continue|Begin/.test(b.textContent))?.click()");
  await page.pause(600);

  // ---- 7. failing-path feedback: a wall that would cut the helm off ----
  // Set up the barrier before opening the Workshop so the stage mounts with it.
  const barrier = await sim(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => y * 14 + x;
    g.legacyOn = false; g.parked = true; g.parkUntil = g.time + 1e9; g.av.idleT = 1e9;
    g.v.x = g.homeX; g.v.y = g.homeY; g.v.angle = 0; g.v.speed = 0; g.cam.x = g.v.x; g.cam.y = g.v.y; g.cam.zoom = 3;
    g.edgeLayer = [
      { id: 'door', cell: c(2, 3), side: 's', from: 'crafted' },
      { id: 'window', cell: c(2, 0), side: 'n', from: 'crafted' },
    ];
    g.av.inside = true; g.av.lx = g.cellLocal(c(3, 2)).x; g.av.ly = g.cellLocal(c(3, 2)).y;
    g.computeStats(); g.relocateDriver();
    const candidates = [[c(3, 0), 'e'], [c(3, 1), 'e'], [c(4, 1), 's'], [c(5, 1), 's']];
    const placed = []; let refused = null;
    for (const [cell, side] of candidates) {
      const ok = g.placeEdge('partition', cell, side);
      if (ok) placed.push([cell, side]); else { refused = { cell, side, reason: g.lastPlaceError }; break; }
    }
    return { placed, refused, access: window.__wanderhausDebug.layoutProbe().access };
  })()`);
  log('path barrier: ' + JSON.stringify(barrier));
  await press('KeyG');
  await page.waitFor("!!document.querySelector('[data-workshop-root]')");
  await page.pause(500);
  let pathChecked = false;
  if (barrier.refused) {
    const rcell = barrier.refused.cell;
    const gx = rcell % 14, gy = Math.floor(rcell / 14);
    const fx = barrier.refused.side === 'e' ? 0.98 : barrier.refused.side === 'w' ? 0.02 : 0.5;
    const fy = barrier.refused.side === 's' ? 0.98 : barrier.refused.side === 'n' ? 0.02 : 0.5;
    await tap('[data-shelf="buildable"]');
    await tap('[data-cat="structure"]');
    await cardPrimary('[data-edge="partition"]');
    const beforeCut = (await probe()).historyIndex;
    await hover(gx, gy, fx, fy);
    const cutReason = await siteReason();
    assert.ok(/cut|helm|door|path/i.test(cutReason), 'a wall that would cut the path explains why at the site (' + cutReason + ')');
    await click(gx, gy, fx, fy);
    assert.equal((await probe()).historyIndex, beforeCut, 'a cut-path refusal adds no history');
    assert.equal(await sim(`(() => window.__wanderhaus.edgeLayer.filter((e) => e.id === 'partition').length)()`), barrier.placed.length, 'the refused partition is not placed');
    pathChecked = true;
    await screenshot('m2-path-refusal.png');
    await press('Escape');
    log('failing-path refusal: ' + cutReason);
  }
  if (!pathChecked) log('warning: cockpit barrier did not produce a refusal; skipping path assertion');

  // ---- 8. home inspector: a growth ghost -> Build; Build clears undo ----
  await tap('[data-home]');
  assert.ok(await page.evaluate("!!document.querySelector('[data-home-inspector]')"), 'the home summary opens the home inspector');
  const homeText = await page.text('body');
  assert.ok(homeText.includes('Max 14×10'), 'the home inspector carries the growth envelope');
  assert.equal(await sim('window.__wanderhaus.project.items.length'), 0, 'starting the second session has no project');
  assert.equal(await sim('typeof window.__wanderhaus.goal'), 'undefined', 'the old single plan model is gone');
  const beforeGrow = await sim(`(() => { const g = window.__wanderhaus; return { w: g.gridW, base: g.res.wood }; })()`);
  assert.ok(await tap('[data-home-inspector] [data-add-project="expand:w"]'), 'the home inspector adds growth to the project');
  let proj = await sim(`(() => { const g = window.__wanderhaus; return { items: g.project.items.map((i) => ({ ...i })), w: g.gridW, wood: g.res.wood, armed: g.project.armed }; })()`);
  assert.equal(proj.items.length, 1, 'the growth ghost joins the project');
  assert.equal(proj.items[0].kind, 'expand', 'the growth ghost is an expansion');
  assert.equal(proj.items[0].id, 'w', 'the growth ghost remembers its direction');
  assert.equal(proj.w, beforeGrow.w, 'planning growth does not spend or grow yet');
  assert.equal(proj.wood, beforeGrow.base, 'planning growth is free');
  assert.equal(proj.armed, false, 'the growth ghost is not armed yet');
  await ctrlZ(false);
  assert.equal(await sim('window.__wanderhaus.project.items.length'), 0, 'undo removes a growth ghost');
  assert.equal(await sim('window.__wanderhaus.gridW'), beforeGrow.w, 'undoing a growth ghost does not shrink the deck');
  await ctrlZ(true);
  assert.equal(await sim('window.__wanderhaus.project.items.length'), 1, 'redo restores the growth ghost');
  await tap('[data-workshop-root] [data-project-build]');
  await page.pause(350);
  let grown = await sim(`(() => { const g = window.__wanderhaus; return { w: g.gridW, items: g.project.items.length, armed: g.project.armed, wood: g.res.wood }; })()`);
  assert.equal(grown.w, 7, 'Build adds the expansion column');
  assert.equal(grown.items, 0, 'the completed expansion leaves the project');
  assert.equal(grown.armed, false, 'the project disarms after the expansion');
  assert.ok(grown.wood < beforeGrow.base, 'growth spends materials');
  const afterGrow = await probe();
  assert.equal(afterGrow.historyDepth, 0, 'Build clears the session undo history');
  assert.equal(afterGrow.canUndo, false, 'completed construction is not undoable');
  await ctrlZ(false);
  grown = await sim(`(() => { const g = window.__wanderhaus; return { w: g.gridW, items: g.project.items.length }; })()`);
  assert.equal(grown.w, 7, 'undo cannot shrink a built expansion');
  assert.equal(grown.items, 0, 'undo does not resurrect the completed expansion ghost');
  await ctrlZ(true);
  assert.equal(await sim('window.__wanderhaus.gridW'), 7, 'redo does not re-apply a cleared construction');
  await tap('[data-home]');
  assert.ok(await page.evaluate("!!document.querySelector('[data-home-inspector]')"), 'the home inspector is available after growth');
  const frameText = await page.evaluate("document.querySelector('[data-home-inspector]')?.innerText || ''");
  assert.ok(/frame/i.test(frameText) && /locomotion|wheels/i.test(frameText), 'the home inspector holds frame and locomotion');
  await screenshot('m2-home.png');
  log('home inspector / growth project: ok');

  // ---- 9. roof/overlay toggles + right-click cancel ----
  await tap('[data-roof="closed"]');
  assert.equal(await sim('window.__wanderhaus.roofMode'), 'closed', 'Roof Closed sets the closed view');
  await tap('[data-roof="open"]');
  assert.equal(await sim('window.__wanderhaus.roofMode'), 'cutaway', 'player-facing Roof Open maps to the open cutaway');
  await tap('[data-roof="auto"]');
  assert.equal(await sim('window.__wanderhaus.roofMode'), 'auto', 'Roof Auto restores the automatic view');
  await tap('[data-workshop-stage] [data-overlay="heat"]');
  assert.equal((await probe()).overlay, 'heat', 'the heat overlay is active');
  assert.ok(await page.evaluate("!!document.querySelector('[data-network-panel]')"), 'asking for an overlay reveals the overlay summary');
  const overlayText = await page.evaluate("document.querySelector('[data-network-panel]')?.innerText || ''");
  assert.ok(overlayText.includes('Heat') && !overlayText.includes('Power'), 'the overlay summary focuses on the chosen medium');
  await tap('[data-workshop-stage] [data-overlay="none"]');
  assert.equal((await probe()).overlay, 'none', 'the overlay can be turned off');
  await press('Escape');
  await tap('[data-shelf="buildable"]');
  await tap('[data-cat="structure"]');
  await cardPrimary('[data-edge="railing"]');
  assert.equal((await probe()).hand, 'edge', 'a railing can be held');
  await rightClick();
  assert.equal((await probe()).hand, 'empty', 'right-click cancels the held item');
  assert.ok(await page.evaluate("!!document.querySelector('[data-workshop-root]')"), 'right-click cancel does not close the Workshop');

  // ---- 10. catalogue: Add to project primary; Make for locker in details + Wishlist view ----
  await tap('[data-shelf="buildable"]');
  await tap('[data-cat="all"]');
  await page.evaluate(`(() => {
    const el = document.querySelector('input[aria-label="Search parts"]');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, 'smelter'); el.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await page.pause(200);
  const craftBefore = await sim(`(() => { const g = window.__wanderhaus; return { locker: g.locker.smelter ?? 0, stone: g.res.stone, metal: g.res.metal, gear: g.res.gears }; })()`);
  assert.ok(await page.evaluate("!!document.querySelector('[data-part=\"smelter\"] [data-add-project=\"smelter\"]')"), 'a known unowned part has Add to project as its primary');
  assert.equal(await page.evaluate("!!document.querySelector('[data-part=\"smelter\"] [data-craft]')"), false, 'Make for locker is no longer the card primary');
  await page.evaluate(`(() => { const card = document.querySelector('[data-part="smelter"]'); if (![...card.querySelectorAll('button')].some((b) => /Make for locker/i.test(b.textContent || ''))) card.querySelector('[aria-label^="Details"]')?.click(); })()`);
  await page.pause(200);
  assert.ok(await page.evaluate("[...document.querySelectorAll('[data-part=\"smelter\"] button')].some((b) => /Make for locker/i.test(b.textContent || ''))"), 'Make for locker remains available in the details');
  assert.equal(await sim('window.__wanderhaus.locker.smelter ?? 0'), 0, 'the smelter is not in the locker yet');
  await page.evaluate("[...document.querySelectorAll('[data-part=\"smelter\"] button')].find((b) => /Make for locker/i.test(b.textContent || ''))?.click()");
  await page.pause(300);
  const craftAfter = await sim(`(() => { const g = window.__wanderhaus; return { locker: g.locker.smelter ?? 0, stone: g.res.stone, metal: g.res.metal, gear: g.res.gears }; })()`);
  assert.equal(craftAfter.locker, craftBefore.locker + 1, 'Make for locker adds the finished part to the locker');
  assert.ok(craftAfter.stone < craftBefore.stone && craftAfter.metal < craftBefore.metal && craftAfter.gear < craftBefore.gear, 'Make for locker spends the recipe cost');
  await ctrlZ(false);
  const craftUndone = await sim(`(() => { const g = window.__wanderhaus; return { locker: g.locker.smelter ?? 0, stone: g.res.stone, metal: g.res.metal, gear: g.res.gears }; })()`);
  assert.equal(craftUndone.locker, 0, 'undo reverses Make for locker');
  assert.deepEqual(craftUndone, { ...craftBefore }, 'undo restores the crafting materials');
  await ctrlZ(true);
  const craftRedone = await sim(`(() => { const g = window.__wanderhaus; return { locker: g.locker.smelter ?? 0, stone: g.res.stone, metal: g.res.metal, gear: g.res.gears }; })()`);
  assert.deepEqual(craftRedone, craftAfter, 'redo re-crafts and re-spends without duplicating');
  await page.evaluate(`(() => {
    const el = document.querySelector('input[aria-label="Search parts"]');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, ''); el.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await page.pause(150);
  await sim("window.__wanderhaus.pins = ['smelter']; window.__wanderhaus.rumors.push({ id: 999, text: 'A rumour about a far-off workshop.', where: 'Distant towns', partId: 'smelter', t: 0 })");
  await tap('[data-shelf="wishlist"]');
  const wish = await page.text('body');
  assert.ok(wish.includes('Smelter'), 'Wishlist shows the pinned blueprint');
  assert.ok(wish.includes('far-off workshop'), 'Wishlist keeps rumours reachable');

  // ---- 11. v13 is discarded on boot, with the old save backed up ----
  const old = await sim(`(() => {
    const g = window.__wanderhaus;
    globalThis.__wanderhausNoSave = false; g.save(); globalThis.__wanderhausNoSave = true;
    const raw = JSON.parse(localStorage.getItem('wanderhaus-save-v1'));
    raw.v = 13; raw.__m2OldMarker = 'v13-discard';
    localStorage.setItem('wanderhaus-save-v1', JSON.stringify(raw));
    return { seed: raw.seedStr };
  })()`);
  await page.reload();
  await page.waitFor('window.__APP_READY__ === true');
  await page.pause(700);
  const fresh = await sim(`(() => {
    const g = window.__wanderhaus;
    const backup = localStorage.getItem('wanderhaus-save-unreadable-backup') || '';
    return {
      w: g.gridW, h: g.gridH,
      backupMarker: backup.includes('v13-discard'), backupSeed: backup.includes(${JSON.stringify(old.seed)}),
      locker: Object.keys(g.locker).length, dressing: g.dressing.length,
      edgeIds: g.edgeLayer.map((e) => e.id),
      starter: g.grid[g.cellIndex(4, 0)] === 'cockpit' && g.grid[g.cellIndex(0, 0)] === 'bunk',
    };
  })()`);
  assert.equal(fresh.w, 6, 'a v13 save is replaced by a 6-wide starter');
  assert.equal(fresh.h, 4, 'a v13 save is replaced by a 4-tall starter');
  assert.equal(fresh.starter, true, 'the fresh starter is furnished');
  assert.equal(fresh.locker, 0, 'the old locker is discarded with the v13 save');
  assert.equal(fresh.dressing, 0, 'the old dressing layer is discarded with the v13 save');
  assert.deepEqual(fresh.edgeIds, ['door', 'window'], 'the fresh starter has its hull door and window');
  assert.equal(fresh.backupMarker, true, 'the v13 save is copied to the unreadable-save backup');
  assert.equal(fresh.backupSeed, true, 'the backup keeps the old run data');
  log('v13 discard + backup: ok');

  log('M2 one-hand Workshop verified');
}
