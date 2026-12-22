// Physical-agents scenario (pre-rework residents workstream, revised in Home Rework M0):
// the driver and the cat are physical agents on a 6×4+ tile home.
// Covers: direct-control collision/sliding, walking around a solid 2×2 footprint to the
// helm, hull-edge door-only exit/enter, cat walking + jumping onto a perch without
// teleporting, cat `!` reaction when its perch is removed, state-derived narrative, and
// an occlusion/look screenshot.
export default async function ({ page, assert, screenshot, log }) {
  await page.waitFor("!!document.querySelector('h1')");
  await page.evaluate('globalThis.__wanderhausNoSave = true');
  await page.evaluate('localStorage.removeItem("wanderhaus-save-v1");');
  const href = await page.evaluate('location.href');
  await page.goto(href.split('?')[0] + '?debug=1');
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Begin'))?.click()");
  await page.pause(400);
  // Freeze family side effects: this scenario drives the simulation synchronously.
  await page.evaluate('window.__wanderhaus.legacyOn = false');

  // ---------------------------------------------------------------- (a) driver collision + helm
  const driver = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const S = 14;
    const c = (x, y) => y * S + x;
    g.grid = new Array(14 * 10).fill(null); g.gridRot = {}; g.gridFrom = {}; g.edgeLayer = [];
    g.gridW = 8; g.gridH = 4;
    // 2x2 cockpit at the far corner, 2x2 vault blocking the middle lanes, door on south hull.
    g.grid[c(6, 0)] = 'cockpit'; g.grid[c(2, 1)] = 'hold';
    g.edgeLayer = [{ id: 'door', cell: c(0, 3), side: 's', from: 'crafted' }];
    g.av.inside = true; g.av.lx = g.cellLocal(c(1, 1)).x; g.av.ly = g.cellLocal(c(1, 1)).y; g.av.idleT = 0;
    g.computeStats(); g.relocateDriver();
    g.v.angle = 0; g.v.speed = 0; g.speedNow = 0;
    g.park(600);
    const start = { cell: g.driverCell(), x: g.av.lx, y: g.av.ly };
    // Direct control east into the vault: should slide/stop, never enter a solid cell.
    g.keys.add('d');
    let enteredSolid = false, maxX = -999;
    for (let i = 0; i < 80; i++) {
      g.update(0.05);
      const cell = g.driverCell();
      if (cell !== null && g.layout.walkableAt(cell % S, Math.floor(cell / S)) === 'block') enteredSolid = true;
      if (g.av.lx > maxX) maxX = g.av.lx;
    }
    g.keys.clear();
    const afterDirect = { cell: g.driverCell(), x: g.av.lx, y: g.av.ly, maxX };
    // Autopilot steering: the driver walks around the vault to the 2x2 cockpit helm.
    g.parked = false; g.parkUntil = 0; g.av.idleT = 0;
    let enteredSolid2 = false, helm = null;
    const pathCells = [];
    for (let i = 0; i < 700; i++) {
      g.update(0.05);
      const cell = g.driverCell();
      if (cell !== null) {
        pathCells.push(cell);
        if (g.layout.walkableAt(cell % S, Math.floor(cell / S)) === 'block') enteredSolid2 = true;
      }
      if (g.driverGoal && g.driverGoal.pose === 'helm' && g.av.sitting && g.driverGoal.cell === c(6, 0)) {
        helm = { cell: g.driverCell(), x: g.av.lx, y: g.av.ly, i, goalCell: g.driverGoal.cell, pose: g.driverGoal.pose };
        break;
      }
    }
    return { start, afterDirect, enteredSolid, enteredSolid2, helm, pathCells, vaultLeft: g.cellLocal(c(2, 1)).x, access: window.__wanderhausDebug.layoutProbe().access };
  })()`);
  log('driver: ' + JSON.stringify({ ...driver, pathCells: driver.pathCells.length }));
  assert.equal(driver.access.ok, true, 'the 8×4 test deck has helm/door access');
  assert.equal(driver.enteredSolid, false, 'direct control never enters a solid footprint');
  assert.ok(driver.afterDirect.maxX < driver.vaultLeft - 0.5, 'the 2×2 vault stops the driver sliding east');
  assert.equal(driver.enteredSolid2, false, 'the helm route never crosses a solid cell');
  assert.ok(driver.helm, 'the driver walks around the vault to the helm');
  assert.equal(driver.helm.pose, 'helm', 'the helm goal is the helm station');
  assert.notEqual(driver.helm.cell, null, 'the driver is on the deck at the helm');

  // ---------------------------------------------------------------- (b) exit/enter only through the hull door
  const door = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const S = 14;
    const c = (x, y) => y * S + x;
    g.grid = new Array(14 * 10).fill(null); g.gridRot = {}; g.gridFrom = {}; g.edgeLayer = [];
    g.gridW = 6; g.gridH = 4;
    g.grid[c(4, 0)] = 'cockpit'; g.grid[c(0, 0)] = 'hold';
    g.edgeLayer = [{ id: 'door', cell: c(2, 3), side: 's', from: 'crafted' }];
    g.av.inside = true; g.av.lx = g.cellLocal(c(3, 2)).x; g.av.ly = g.cellLocal(c(3, 2)).y; g.av.idleT = 0;
    g.computeStats(); g.relocateDriver();
    g.v.angle = 0; g.v.speed = 0; g.speedNow = 0;
    g.park(600);
    g.exitVehicle();
    let steps = 0;
    for (let i = 0; i < 800 && g.av.inside; i++) { g.update(0.05); steps++; }
    const outside = { inside: g.av.inside, steps, local: g.toLocal(g.av.x, g.av.y), hw: g.hw, hh: g.hh, doorLocal: g.cellLocal(c(2, 3)) };
    g.enterVehicle();
    const back = { inside: g.av.inside, cell: g.driverCell() };
    return { outside, back, doorCell: c(2, 3) };
  })()`);
  log('door: ' + JSON.stringify(door));
  assert.equal(door.outside.inside, false, 'the driver steps outside');
  assert.ok(door.outside.local.y > door.outside.hh + 2, 'the exit point is beyond the hull at the south door');
  assert.ok(Math.abs(door.outside.local.x - door.outside.doorLocal.x) < 2, 'the exit is lined up with the 2×2 grid door cell');
  assert.equal(door.back.inside, true, 'the driver steps back in through the door');
  assert.equal(door.back.cell, door.doorCell, 'entering lands on the door’s interior cell');

  // ---------------------------------------------------------------- (c) blocked path feedback
  const blocked = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const S = 14;
    const c = (x, y) => y * S + x;
    g.grid = new Array(14 * 10).fill(null); g.gridRot = {}; g.gridFrom = {}; g.edgeLayer = [];
    g.gridW = 6; g.gridH = 4;
    g.grid[c(4, 0)] = 'cockpit';
    g.edgeLayer = [
      { id: 'door', cell: c(0, 3), side: 's', from: 'crafted' },
      { id: 'window', cell: c(2, 0), side: 'n', from: 'crafted' },
    ];
    g.av.inside = true; g.av.lx = g.cellLocal(c(3, 2)).x; g.av.ly = g.cellLocal(c(3, 2)).y; g.av.idleT = 0;
    g.computeStats(); g.relocateDriver();
    g.v.angle = 0; g.v.speed = 0; g.speedNow = 0;
    g.park(600);
    const orig = Math.random;
    let goalBefore = null;
    try {
      Math.random = () => 0; // window first
      g.update(0.05);
      goalBefore = g.driverGoal && { key: g.driverGoal.key, pose: g.driverGoal.pose, cell: g.driverGoal.cell };
      // Isolate the window's interior cell (2,0) with three interior walls; helm and door stay reachable.
      const walls = [
        g.placeEdge('wall', c(1, 0), 'e'),
        g.placeEdge('wall', c(2, 0), 'e'),
        g.placeEdge('wall', c(2, 0), 's'),
      ];
      g.update(0.05);
      return {
        goalBefore, walls,
        goalAfter: g.driverGoal,
        lastPlaceError: g.lastPlaceError,
        blockedLog: g.log.some((m) => m.msg.includes('blocked') && m.msg.includes('window')),
        inside: g.av.inside,
        cell: g.driverCell(),
        access: window.__wanderhausDebug.layoutProbe().access,
      };
    } finally { Math.random = orig; }
  })()`);
  log('blocked: ' + JSON.stringify(blocked));
  assert.equal(blocked.goalBefore && blocked.goalBefore.pose, 'sit', 'the parked driver picks the window seat first');
  assert.deepEqual(blocked.walls, [true, true, true], 'the walls around the window can be fitted');
  assert.equal(blocked.goalAfter, null, 'the unreachable station goal is dropped');
  assert.ok(String(blocked.lastPlaceError).includes('blocked'), 'the Workshop warning explains the blocked path');
  assert.equal(blocked.blockedLog, true, 'the journal gets a readable line about the blocked path');
  assert.equal(blocked.inside, true, 'the driver stays safely on the deck');
  assert.equal(blocked.access.ok, true, 'the helm and door remain reachable');

  // ---------------------------------------------------------------- (d) cat: walk + jump to a perch
  const cat = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const S = 14;
    const c = (x, y) => y * S + x;
    g.grid = new Array(14 * 10).fill(null); g.gridRot = {}; g.gridFrom = {}; g.edgeLayer = [];
    g.gridW = 6; g.gridH = 4;
    g.grid[c(4, 0)] = 'cockpit'; g.grid[c(0, 0)] = 'hold';
    g.edgeLayer = [{ id: 'door', cell: c(2, 3), side: 's', from: 'crafted' }];
    g.av.inside = true; g.av.lx = g.cellLocal(c(3, 2)).x; g.av.ly = g.cellLocal(c(3, 2)).y; g.av.idleT = 0;
    g.computeStats(); g.relocateDriver();
    g.park(600);
    window.__wanderhausDebug.adoptDebugCat();
    for (let i = 0; i < 30; i++) g.update(0.05);
    const before = window.__wanderhausDebug.catProbe();
    // Put the cat far from the coming perch so it has to walk before it jumps.
    const far = g.cellLocal(c(4, 3));
    g.cat.x = far.x; g.cat.y = far.y; g.cat.z = 0; g.cat.mode = 'idle'; g.cat.modeT = 0;
    g.cat.onPerch = false; g.cat.perchAnchor = null; g.cat.perchCell = null;
    g.cat.pendingPerch = null; g.cat.path = null; g.cat.pathI = 0; g.cat.jump = null; g.cat.planT = 0;
    // The 2×2 vault has perches on its two top cells; the cat must jump onto it.
    let maxStep = 0, sawWalk = false, sawJump = false, badGround = false;
    let prev = { x: g.cat.x, y: g.cat.y };
    let reached = null;
    for (let i = 0; i < 900; i++) {
      g.update(0.05);
      const s = g.cat;
      const step = Math.hypot(s.x - prev.x, s.y - prev.y);
      if (step > maxStep) maxStep = step;
      prev = { x: s.x, y: s.y };
      if (s.mode === 'walk') sawWalk = true;
      if (s.jump) sawJump = true;
      if (!s.jump && !s.onPerch) {
        const cell = Math.floor(s.y / 9 + g.gridH / 2) * S + Math.floor(s.x / 9 + g.gridW / 2);
        if (cell >= 0 && cell < S * 10 && g.layout.walkableAt(cell % S, Math.floor(cell / S)) === 'block') badGround = true;
      }
      if (s.onPerch && s.perchAnchor === c(0, 0)) {
        reached = { anchor: s.perchAnchor, cell: s.perchCell, mode: s.mode };
        break;
      }
    }
    const after = window.__wanderhausDebug.catProbe();
    // Remove the vault under the cat: it must hop off with a !, not teleport.
    const unfit = g.unfitModule(c(0, 0));
    let alertSeen = false, maxStep2 = 0;
    prev = { x: g.cat.x, y: g.cat.y };
    for (let i = 0; i < 180; i++) {
      g.update(0.05);
      const s = g.cat;
      const step = Math.hypot(s.x - prev.x, s.y - prev.y);
      if (step > maxStep2) maxStep2 = step;
      prev = { x: s.x, y: s.y };
      if (s.alertT > 0 || s.bubble === '!') alertSeen = true;
      if (!s.jump && !s.onPerch) {
        const cell = Math.floor(s.y / 9 + g.gridH / 2) * S + Math.floor(s.x / 9 + g.gridW / 2);
        if (cell >= 0 && cell < S * 10 && g.layout.walkableAt(cell % S, Math.floor(cell / S)) === 'block') badGround = true;
      }
    }
    const final = window.__wanderhausDebug.catProbe();
    const finalCell = final.cell;
    return {
      before, sawWalk, sawJump, maxStep, reached, after, badGround,
      unfit, alertSeen, maxStep2, final,
      finalWalkable: finalCell === null ? false : g.layout.walkableAt(finalCell % S, Math.floor(finalCell / S)) !== 'block',
    };
  })()`);
  log('cat: ' + JSON.stringify({ ...cat, before: cat.before && cat.before.mode, final: cat.final && { mode: cat.final.mode, onPerch: cat.final.onPerch, alertT: cat.final.alertT } }));
  assert.equal(cat.before.ready, true, 'the cat agent is alive');
  assert.equal(cat.sawWalk, true, 'the cat walks across the deck');
  assert.equal(cat.sawJump, true, 'the cat jumps in an arc onto the perch');
  assert.ok(cat.maxStep < 2.5, 'the cat never teleports while travelling');
  assert.ok(cat.reached, 'the cat settles on the vault perch');
  assert.equal(cat.badGround, false, 'the cat never rests inside a solid cell');
  assert.equal(cat.unfit, true, 'the vault can be removed from under the cat');
  assert.equal(cat.alertSeen, true, 'the cat shows a ! when its perch disappears');
  assert.ok(cat.maxStep2 < 4, 'the hop off is an arc, not a teleport');
  assert.equal(cat.final.onPerch, false, 'the cat leaves the removed perch');
  assert.equal(cat.finalWalkable, true, 'the cat lands on a safe walkable cell');

  // ---------------------------------------------------------------- (e) narrative comes from real state
  const narrative = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const d = window.__wanderhausDebug;
    const orig = Math.random;
    let driverLine = null, catLine = null;
    try {
      Math.random = () => 0;
      g.av.inside = true; g.av.sitting = true; g.av.vignette = '☕';
      g.driverGoal = { key: 'test-window', kind: 'station', x: 0, y: 0, cell: 0, sit: true, vignette: '☕', pose: 'sit', facing: 0 };
      g.cat.ready = false;
      driverLine = d.narrativeNow();
      g.driverGoal = null; g.av.sitting = false; g.av.vignette = '';
      g.cat.ready = true; g.cat.onPerch = false; g.cat.alertT = 0; g.cat.mode = 'groom';
      catLine = d.narrativeNow();
    } finally { Math.random = orig; }
    return { driverLine, catLine };
  })()`);
  log('narrative: ' + JSON.stringify(narrative));
  assert.ok(String(narrative.driverLine).includes('window') || String(narrative.driverLine).includes('tea'), 'the driver line reflects the window seat');
  assert.ok(String(narrative.catLine).includes('groom'), 'the cat line reflects the real cat mode');

  // ---------------------------------------------------------------- (f) look: cutaway, cat on a perch, driver at the window
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const S = 14;
    const c = (x, y) => y * S + x;
    g.legacyOn = false;
    g.grid = new Array(14 * 10).fill(null); g.gridRot = {}; g.gridFrom = {}; g.edgeLayer = [];
    g.gridW = 6; g.gridH = 4;
    g.grid[c(0, 0)] = 'steam'; g.grid[c(0, 2)] = 'hold'; g.grid[c(2, 0)] = 'bunk';
    g.grid[c(4, 0)] = 'cockpit';
    g.edgeLayer = [
      { id: 'door', cell: c(4, 3), side: 's', from: 'crafted' },
      { id: 'window', cell: c(3, 0), side: 'n', from: 'crafted' },
    ];
    g.av.inside = true; g.av.lx = g.cellLocal(c(3, 2)).x; g.av.ly = g.cellLocal(c(3, 2)).y; g.av.idleT = 0;
    g.computeStats(); g.relocateDriver();
    g.roofMode = 'cutaway';
    g.v.angle = 0; g.v.speed = 0; g.speedNow = 0;
    g.park(600);
    const orig = Math.random;
    try {
      Math.random = () => 0;
      for (let i = 0; i < 240; i++) g.update(0.05);
    } finally { Math.random = orig; }
    g.time = 48; // mid-morning (DAY = 480): sunny and bright
    g.cam.x = g.v.x; g.cam.y = g.v.y; g.cam.zoom = 7;
    g.particles.length = 0; g.popups.length = 0; g.toasts = [];
  })()`);
  await page.pause(500);
  await screenshot('inhabitants-cutaway.png');
  log('Physical-agents (inhabitants) scenario complete');
}
