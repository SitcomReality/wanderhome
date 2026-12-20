// M5 acceptance: machine ports and networks. (M0 revision: stride 14 grids, explicit
// footprints — cockpit 2×2, recycler/steam/smelter/combust/distill/hearth 2×1 — one
// logical port per footprint side, hull-edge doors instead of door modules, save v13.)
// Covers auto-coupling and explicit conduits, the power priority ladder, heat throttling
// with a named bottleneck and a fix, a working liquid-fuel chain (refiner -> tank -> engine)
// with buffer persistence, offline sampled-rate credit (no double credit), the read-only
// title preview, and a v13 save round-trip of buffer contents and flourish guards.
export default async function ({ page, assert, screenshot, log }) {
  await page.waitFor("!!document.querySelector('h1')");
  await page.evaluate('globalThis.__wanderhausNoSave = true');
  await page.evaluate('localStorage.removeItem("wanderhaus-save-v1");');
  const href = await page.evaluate('location.href');
  await page.goto(href.split('?')[0] + '?debug=1');
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Begin'))?.click()");
  await page.pause(400);

  // ---------------------------------------------------------------- (a) the furnished 6×4 starter still moves
  const starter = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.parked = false; g.parkUntil = 0; g.v.speed = 0; g.v.angle = 0;
    g.update(0.1);
    return {
      supply: g.network.power.supply,
      traction: g.tractionPower,
      power: g.power,
      speed: g.speedNow,
      hasNetwork: !!g.network.power,
      gridW: g.gridW, gridH: g.gridH,
      cockpit: g.st.network.components.power.some((c) => c.anchors.includes(g.cellIndex(4, 0))),
    };
  })()`);
  log('starter: ' + JSON.stringify(starter));
  assert.equal(starter.gridW, 6, 'the starter deck is 6 tiles wide');
  assert.equal(starter.gridH, 4, 'the starter deck is 4 tiles tall');
  assert.ok(starter.supply >= 5, 'the starter cockpit still supplies power');
  assert.ok(starter.cockpit, 'the 2×2 starter cockpit anchors a power component');
  assert.ok(starter.traction > 0, 'the starter helm still gets traction power');
  assert.ok(starter.speed > 0, 'the starter house still moves');

  // ---------------------------------------------------------------- (b) power priority and throttle
  // Synthetic 5×4 deck: cockpit 2×2 at (3,1), hamster (3,0), shield (2,0), recycler 2×1
  // at (1,1). The hamster feeds the cockpit and the shield; the recycler couples straight
  // into the cockpit's west port. While driving, the helm reserve starves the lower tiers.
  const priority = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => g.cellIndex(x, y);
    g.grid = new Array(g.grid.length).fill(null); g.gridRot = {}; g.gridFrom = {}; g.edgeLayer = [];
    g.gridW = 5; g.gridH = 4;
    g.grid[c(3, 1)] = 'cockpit'; g.grid[c(3, 0)] = 'hamster'; g.grid[c(2, 0)] = 'shield';
    g.grid[c(1, 1)] = 'recycler';
    g.av.inside = true; g.av.lx = g.cellLocal(c(0, 3)).x; g.av.ly = g.cellLocal(c(0, 3)).y;
    g.res = Object.fromEntries(Object.keys(g.res).map((k) => [k, 0]));
    g.res.scrap = 12; // enough recycler input; keeps cargo mass low
    g.computeStats(); g.relocateDriver();
    g.v.angle = 0; g.v.speed = 0; g.speedNow = 0;
    g.parked = false; g.parkUntil = 0; // autopilot steering: the helm reserve is live
    g.update(0.1);
    const shieldIdx = c(2, 0), recyclerIdx = c(1, 1);
    const first = {
      supply: g.network.power.supply,
      demand: g.network.power.demand,
      throttle: g.network.power.throttle,
      bottleneck: g.network.power.bottleneck,
      traction: g.tractionPower,
      shield: g.network.parts[shieldIdx]?.power,
      recycler: g.network.parts[recyclerIdx]?.power,
    };
    // Fix the shortfall with a Starcore whose ports face both consumers:
    // east into the shield, south into the recycler's north port.
    g.grid[c(1, 0)] = 'starcore';
    g.computeStats(); g.relocateDriver();
    g.update(0.1);
    const second = {
      supply: g.network.power.supply,
      demand: g.network.power.demand,
      throttle: g.network.power.throttle,
      bottleneck: g.network.power.bottleneck,
      traction: g.tractionPower,
      shield: g.network.parts[shieldIdx]?.power,
      recycler: g.network.parts[recyclerIdx]?.power,
    };
    return { first, second };
  })()`);
  log('priority: ' + JSON.stringify(priority));
  assert.ok(priority.first.supply >= 7.9 && priority.first.supply <= 8.1, 'cockpit + hamster supply 8');
  assert.ok(priority.first.throttle < 1, 'the power network is throttled under demand');
  assert.ok(priority.first.shield && priority.first.shield.factor > 0.4 && priority.first.shield.factor < 1, 'the shield (higher tier) is throttled, not starved');
  assert.equal(priority.first.recycler && priority.first.recycler.factor, 0, 'the processor (lowest tier) gets no power while the shield is short');
  assert.ok(priority.first.bottleneck.length > 0, 'a power bottleneck is named');
  assert.ok(priority.second.throttle === 1, 'adding power clears the throttle');
  assert.equal(priority.second.shield && priority.second.shield.factor, 1, 'the shield runs at full power once supply is ample');
  assert.equal(priority.second.recycler && priority.second.recycler.factor, 1, 'the processor runs at full power once supply is ample');
  assert.ok(priority.second.traction > priority.first.traction, 'extra power also reaches the drivetrain when supply is ample');

  // ---------------------------------------------------------------- (c) conduits + standalone baselines
  // 6×2 deck: clock (0,0), shield (2,0), cockpit 2×2 at (4,0); a wire at (1,0) bridges them.
  const conduit = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => g.cellIndex(x, y);
    g.grid = new Array(g.grid.length).fill(null); g.gridRot = {}; g.gridFrom = {}; g.edgeLayer = [];
    g.gridW = 6; g.gridH = 2;
    g.grid[c(0, 0)] = 'clock'; g.grid[c(2, 0)] = 'shield'; g.grid[c(4, 0)] = 'cockpit';
    g.av.inside = true; g.av.lx = g.cellLocal(c(0, 1)).x; g.av.ly = g.cellLocal(c(0, 1)).y;
    g.res = Object.fromEntries(Object.keys(g.res).map((k) => [k, 0]));
    g.computeStats(); g.relocateDriver(); g.park(600);
    g.update(0.05);
    const shieldIdx = c(2, 0);
    const loose = {
      factor: g.network.parts[shieldIdx]?.power?.factor,
      status: g.network.parts[shieldIdx]?.power?.status,
      joints: g.st.network.joints.filter((j) => j.media === 'power').length,
    };
    g.grid[c(1, 0)] = 'wire'; // explicit conduit bridges clock -> wire -> shield
    g.computeStats(); g.relocateDriver();
    g.update(0.05);
    const bridged = {
      factor: g.network.parts[shieldIdx]?.power?.factor,
      status: g.network.parts[shieldIdx]?.power?.status,
      joints: g.st.network.joints.filter((j) => j.media === 'power').length,
      wireStatus: g.network.parts[c(1, 0)]?.power?.status,
    };
    return { loose, bridged };
  })()`);
  log('conduit: ' + JSON.stringify(conduit));
  assert.ok(Math.abs(conduit.loose.factor - 0.8) < 1e-6, 'an uncoupled network-aware part falls back to 80% standalone');
  assert.ok(String(conduit.loose.status).includes('standalone'), 'the standalone state is named');
  assert.equal(conduit.bridged.factor, 1, 'an explicit wire couples the clock to the shield');
  assert.equal(conduit.bridged.status, 'running', 'the bridged shield runs at full power');
  assert.ok(conduit.bridged.joints >= 2, 'the wire forms two joints');

  // Standalone processor still works at the 80% baseline (and keeps its inputs/outputs).
  const standalone = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => g.cellIndex(x, y);
    g.grid = new Array(g.grid.length).fill(null); g.gridRot = {}; g.gridFrom = {}; g.edgeLayer = [];
    g.gridW = 6; g.gridH = 2;
    g.grid[c(0, 0)] = 'recycler'; g.grid[c(4, 0)] = 'cockpit'; // recycler 2×1, cockpit 2×2
    g.av.inside = true; g.av.lx = g.cellLocal(c(2, 1)).x; g.av.ly = g.cellLocal(c(2, 1)).y;
    g.res = Object.fromEntries(Object.keys(g.res).map((k) => [k, 0]));
    g.res.scrap = 12;
    g.computeStats(); g.relocateDriver(); g.park(600);
    g.legacyOn = false; // keep milestone stat refreshes from resetting processor timers in this synthetic run
    for (let i = 0; i < 90; i++) g.update(0.05);
    const out = {
      factor: g.network.parts[c(0, 0)]?.power?.factor,
      status: g.network.parts[c(0, 0)]?.power?.status,
      iron: g.res.iron,
    };
    g.legacyOn = true;
    return out;
  })()`);
  log('standalone: ' + JSON.stringify(standalone));
  assert.ok(Math.abs(standalone.factor - 0.8) < 1e-6, 'uncoupled processor runs at the standalone baseline');
  assert.ok(standalone.iron >= 1, 'the standalone processor still produces its output');

  // ---------------------------------------------------------------- (d) heat network: two smelters throttled by one boiler
  // 7×3 deck: steam 2×1 (0,0)-(1,0) -> duct (2,0) -> smelter 2×1 (3,0)-(4,0); second branch
  // via duct (0,1) -> smelter 2×1 (1,1)-(2,1); cockpit 2×2 at (5,0) powers the first smelter.
  const heat = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => g.cellIndex(x, y);
    g.grid = new Array(g.grid.length).fill(null); g.gridRot = {}; g.gridFrom = {}; g.edgeLayer = [];
    g.gridW = 7; g.gridH = 3;
    g.grid[c(0, 0)] = 'steam'; g.grid[c(2, 0)] = 'duct'; g.grid[c(3, 0)] = 'smelter';
    g.grid[c(0, 1)] = 'duct'; g.grid[c(1, 1)] = 'smelter';
    g.grid[c(5, 0)] = 'cockpit';
    g.av.inside = true; g.av.lx = g.cellLocal(c(6, 2)).x; g.av.ly = g.cellLocal(c(6, 2)).y;
    g.res = Object.fromEntries(Object.keys(g.res).map((k) => [k, 0]));
    g.res.wood = 60; g.res.iron = 60;
    g.computeStats(); g.relocateDriver(); g.park(600);
    g.networkSeen = [];
    const beforeLogs = g.log.length;
    for (let i = 0; i < 8; i++) g.update(0.05);
    const steamIdx = c(0, 0), smelterA = c(3, 0), smelterB = c(1, 1);
    const throttled = {
      supply: g.network.heat.supply,
      demand: g.network.heat.demand,
      throttle: g.network.heat.throttle,
      bottleneck: g.network.heat.bottleneck,
      bottleneckIdx: g.network.heat.bottleneckIdx,
      a: g.network.parts[smelterA]?.heat,
      b: g.network.parts[smelterB]?.heat,
      seen: g.networkSeen.slice(),
      liveLogs: g.log.slice(beforeLogs).filter((m) => m.msg.includes('network is live')).length,
      flourish: g.flourishT > 0,
    };
    // Fix the deficit with a hearth (2×1, 5 heat) whose north port touches the first smelter.
    g.grid[c(3, 1)] = 'hearth';
    g.computeStats(); g.relocateDriver();
    for (let i = 0; i < 4; i++) g.update(0.05);
    const fixed = {
      supply: g.network.heat.supply,
      demand: g.network.heat.demand,
      throttle: g.network.heat.throttle,
      bottleneck: g.network.heat.bottleneck,
      a: g.network.parts[smelterA]?.heat,
      b: g.network.parts[smelterB]?.heat,
    };
    return { steamIdx, throttled, fixed, sawHeatSignature: g.networkSeen.some((s) => s.startsWith('heat:')) };
  })()`);
  log('heat: ' + JSON.stringify(heat));
  assert.ok(Math.abs(heat.throttled.supply - 8) < 1e-6, 'the boiler supplies 8 heat');
  assert.ok(Math.abs(heat.throttled.demand - 12) < 1e-6, 'two smelters demand 12 heat');
  assert.ok(Math.abs(heat.throttled.throttle - 8 / 12) < 1e-3, 'the heat network throttles to 8/12');
  assert.equal(heat.throttled.a?.factor, heat.throttled.b?.factor, 'both smelters are throttled equally');
  assert.ok(heat.throttled.a?.factor < 0.7, 'each smelter is visibly throttled');
  assert.ok(String(heat.throttled.bottleneck).includes('Steam Boiler'), 'the heat bottleneck names the boiler');
  assert.equal(heat.throttled.bottleneckIdx, heat.steamIdx, 'the bottleneck points at the boiler part');
  assert.ok(heat.throttled.seen.some((s) => s.startsWith('heat:')), 'the completed network is recorded once');
  assert.equal(heat.throttled.liveLogs, 1, 'the completion flourish logs once');
  assert.equal(heat.throttled.flourish, true, 'the completion flourish is visible');
  assert.ok(Math.abs(heat.fixed.throttle - 1) < 1e-6, 'adding the hearth clears the heat throttle');
  assert.equal(heat.fixed.a?.factor, 1, 'the first smelter is fully heated after the fix');
  assert.equal(heat.fixed.b?.factor, 1, 'the second smelter is fully heated after the fix');
  assert.equal(heat.fixed.bottleneck, '', 'no heat bottleneck remains after the fix');
  assert.equal(heat.sawHeatSignature, true, 'the heat network signature is remembered for the once-only flourish');

  // ---------------------------------------------------------------- (d2) Workshop legibility: heat overlay + bottleneck named
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => g.cellIndex(x, y);
    g.grid = new Array(g.grid.length).fill(null); g.gridRot = {}; g.gridFrom = {}; g.edgeLayer = [];
    g.gridW = 7; g.gridH = 3;
    g.grid[c(0, 0)] = 'steam'; g.grid[c(2, 0)] = 'duct'; g.grid[c(3, 0)] = 'smelter';
    g.grid[c(0, 1)] = 'duct'; g.grid[c(1, 1)] = 'smelter';
    g.grid[c(5, 0)] = 'cockpit';
    g.av.inside = true; g.av.lx = g.cellLocal(c(6, 2)).x; g.av.ly = g.cellLocal(c(6, 2)).y;
    g.res = Object.fromEntries(Object.keys(g.res).map((k) => [k, 0]));
    g.res.wood = 80; g.res.iron = 80;
    g.computeStats(); g.relocateDriver(); g.park(600);
    for (let i = 0; i < 8; i++) g.update(0.05);
  })()`);
  await page.press('KeyG');
  await page.waitFor("document.body.innerText.includes('Workshop')");
  await page.waitFor("!!document.querySelector('button[title^=\"heat network\"]')");
  await page.evaluate("document.querySelector('button[title^=\"heat network\"]')?.click()");
  await page.pause(450);
  const ui = await page.evaluate(`(() => {
    const text = document.body.innerText;
    return {
      hasNetPicker: !!document.querySelector('button[title^="heat network"]'),
      hasPanel: text.toLowerCase().includes('networks'),
      hasBottleneck: text.includes('bottleneck: Steam Boiler'),
      hasThrottle: text.includes('67%'),
      hasHeatLine: text.includes('Heat'),
      throttle: window.__wanderhaus.network.heat.throttle,
      bottleneck: window.__wanderhaus.network.heat.bottleneck,
    };
  })()`);
  log('ui: ' + JSON.stringify(ui));
  assert.equal(ui.hasNetPicker, true, 'the Workshop header offers a per-medium network overlay picker');
  assert.equal(ui.hasPanel, true, 'the Workshop side panel includes the network diagnostics');
  assert.equal(ui.hasBottleneck, true, 'the UI names the heat bottleneck part');
  assert.ok(ui.hasThrottle || Math.abs(ui.throttle - 8 / 12) < 0.02, 'the heat network reads as throttled in the UI');
  assert.ok(String(ui.bottleneck).includes('Steam Boiler'), 'the live heat summary names Steam Boiler');
  await screenshot('factory-network-overlay.png');
  await page.evaluate('document.activeElement?.blur()');
  await page.press('Escape');
  await page.pause(250);

  // ---------------------------------------------------------------- (e) fuel chain: refiner -> tank -> engine
  // 7×3 deck: distiller 2×1 (0,0)-(1,0) -> tank (2,0) -> combustion engine 2×1 (3,0)-(4,0)
  // -> cockpit 2×2 (5,0)-(6,1). The engine's east power port faces the cockpit's west port.
  const fuel = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const c = (x, y) => g.cellIndex(x, y);
    g.grid = new Array(g.grid.length).fill(null); g.gridRot = {}; g.gridFrom = {}; g.edgeLayer = [];
    g.gridW = 7; g.gridH = 3;
    g.grid[c(0, 0)] = 'distill'; g.grid[c(2, 0)] = 'tank'; g.grid[c(3, 0)] = 'combust'; g.grid[c(5, 0)] = 'cockpit';
    g.av.inside = true; g.av.lx = g.cellLocal(c(1, 1)).x; g.av.ly = g.cellLocal(c(1, 1)).y;
    g.res = Object.fromEntries(Object.keys(g.res).map((k) => [k, 0]));
    g.res.wood = 60; g.res.fuel = 0;
    g.computeStats(); g.relocateDriver(); g.park(600);
    g.update(0.05);
    const idx = { distill: c(0, 0), tank: c(2, 0), combust: c(3, 0), cockpit: c(5, 0) };
    const copyBuf = () => JSON.parse(JSON.stringify(g.mediaBuffers));
    const starved = {
      bottleneck: g.network.fuel.bottleneck,
      demand: g.network.fuel.demand,
      stored: g.network.fuel.stored,
      cap: g.network.fuel.capacity,
      engine: g.network.parts[idx.combust]?.fuel,
      supply: g.network.power.supply,
      starvedList: g.starved.slice(),
      buf: copyBuf(),
    };
    let running = null;
    for (let i = 0; i < 300; i++) {
      g.update(0.05);
      if (g.network.parts[idx.combust]?.fuel?.status === 'fuel flowing') {
        running = {
          i,
          power: g.network.power.supply,
          traction: g.tractionPower,
          fuel: g.network.fuel,
          engine: g.network.parts[idx.combust]?.fuel,
          distill: g.network.parts[idx.distill]?.fuel,
          tank: g.network.parts[idx.tank]?.fuel,
          buf: copyBuf(),
          starvedList: g.starved.slice(),
          bottleneck: g.network.fuel.bottleneck,
        };
        break;
      }
    }
    // More power must reach the helm while moving.
    let drove = null;
    if (running) {
      g.parked = false; g.parkUntil = 0; g.v.speed = 0;
      g.update(0.05);
      drove = { traction: g.tractionPower, speed: g.speedNow, supply: g.network.power.supply, power: g.power };
      g.park(600);
    }
    // Fill the storage: the refiner should report "output tank full" and the fuel bottleneck should name the tank.
    if (running) {
      g.mediaBuffers[idx.tank].fuel = 80;
      if (g.mediaBuffers[idx.combust]) g.mediaBuffers[idx.combust].fuel = 2;
      g.mediaBuffers[idx.tank].id = 'tank';
      g.update(0.05);
    }
    const full = {
      distill: g.network.parts[idx.distill]?.fuel,
      tank: g.network.parts[idx.tank]?.fuel,
      bottleneck: g.network.fuel.bottleneck,
      bottleIdx: g.network.fuel.bottleneckIdx,
      stored: g.network.fuel.stored,
      cap: g.network.fuel.capacity,
    };
    // Free room again and let the refiner resume.
    g.mediaBuffers[idx.tank].fuel = 20;
    if (g.mediaBuffers[idx.combust]) g.mediaBuffers[idx.combust].fuel = 0;
    for (let i = 0; i < 10; i++) g.update(0.05);
    const resumed = {
      distill: g.network.parts[idx.distill]?.fuel,
      tank: g.network.parts[idx.tank]?.fuel,
      bottleneck: g.network.fuel.bottleneck,
    };
    return { tankIdx: idx.tank, starved, running, drove, full, resumed };
  })()`);
  log('fuel: ' + JSON.stringify({ tankIdx: fuel.tankIdx, starved: fuel.starved, running: fuel.running && { i: fuel.running.i, power: fuel.running.power, fuel: fuel.running.fuel, engine: fuel.running.engine, distill: fuel.running.distill, tank: fuel.running.tank }, drove: fuel.drove, full: fuel.full, resumed: fuel.resumed }));
  assert.ok(String(fuel.starved.bottleneck).includes('Distiller'), 'the empty fuel chain names the distiller as the bottleneck');
  assert.equal(fuel.starved.engine?.status, 'engine starved of fuel', 'the engine reports that it is starved of fuel');
  assert.equal(fuel.starved.cap, 82, 'the tank and engine buffers give the fuel network 82 capacity');
  assert.ok(fuel.running, 'the distiller eventually fills the pipe and the engine runs');
  assert.ok(fuel.running.power >= 19.9, 'the fuelled engine raises power supply from 5 to 20');
  assert.ok(fuel.running.buf[fuel.tankIdx].fuel > 0, 'fuel is stored in the tank buffer');
  assert.ok(fuel.running.engine?.status === 'fuel flowing', 'the engine reports fuel flowing');
  assert.ok(fuel.drove && fuel.drove.traction > 5, 'the fuelled chain delivers more power to the drivetrain while moving');
  assert.equal(fuel.full.distill?.status, 'output tank full', 'a full tank stalls the refiner with a clear reason');
  assert.ok(fuel.full.bottleneck.length > 0, 'the full-tank bottleneck is reported');
  assert.ok(String(fuel.full.bottleneck).toLowerCase().includes('tank'), 'the full-tank bottleneck names the tank');
  assert.notEqual(fuel.resumed.distill?.status, 'output tank full', 'freeing tank room lets the refiner resume');

  // ---------------------------------------------------------------- (f) offline sampled-rate credit, no double credit
  const offline = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const tankIdx = g.grid.findIndex((id) => id === 'tank');
    g.parked = true; g.parkUntil = g.time + 9999;
    g.rates = {}; g.rateT = 0; g.rateSnap = g.snapshotTotals();
    for (let i = 0; i < 300; i++) g.update(0.05); // 15s at 20 Hz: a rate sample lands
    const rate = g.rates['__buffer_fuel'] ?? 0;
    const before = JSON.parse(JSON.stringify(g.mediaBuffers));
    const beforeFuel = before[tankIdx]?.fuel ?? 0;
    const realNow = Date.now;
    const from = realNow() - 1000;
    Date.now = () => realNow() + 600000;
    const rep = window.__wanderhausDebug.offlineApply(from, 60);
    Date.now = realNow;
    const after = JSON.parse(JSON.stringify(g.mediaBuffers));
    const afterFuel = after[tankIdx]?.fuel ?? 0;
    Date.now = () => realNow() + 600000;
    const rep2 = window.__wanderhausDebug.offlineApply(from, 60);
    Date.now = realNow;
    const after2 = JSON.parse(JSON.stringify(g.mediaBuffers));
    return { rate, beforeFuel, afterFuel, afterFuel2: after2[tankIdx]?.fuel ?? 0, repSeconds: rep && rep.seconds, rep2: !!rep2 };
  })()`);
  log('offline: ' + JSON.stringify(offline));
  assert.ok(offline.rate > 0, 'the buffer fuel rate is sampled from real play');
  assert.ok(offline.afterFuel > offline.beforeFuel, 'away time credits sampled buffer production');
  assert.equal(offline.afterFuel, offline.afterFuel2, 'a second offline call does not double-credit');
  assert.equal(offline.rep2, false, 'the one-shot offline clock blocks a repeated credit');

  // ---------------------------------------------------------------- (g) title preview is read-only for networks
  const preview = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const tankIdx = g.grid.findIndex((id) => id === 'tank');
    if (g.mediaBuffers[tankIdx]) g.mediaBuffers[tankIdx].fuel = 25;
    g.legacyOn = false;
    g.networkSeen = [];
    const beforeBuf = JSON.stringify(g.mediaBuffers);
    const beforeSeen = g.networkSeen.length;
    const beforeLogs = g.log.length;
    const beforeFlourish = g.flourishT;
    for (let i = 0; i < 20; i++) g.update(0.05);
    const afterBuf = JSON.stringify(g.mediaBuffers);
    const result = {
      bufEqual: beforeBuf === afterBuf,
      seenEmpty: g.networkSeen.length === beforeSeen,
      noFlourishLog: !g.log.slice(beforeLogs).some((m) => m.msg.includes('network is live')),
      noFlourish: g.flourishT <= beforeFlourish,
    };
    g.legacyOn = true;
    return result;
  })()`);
  log('preview: ' + JSON.stringify(preview));
  assert.equal(preview.bufEqual, true, 'title preview does not mutate network buffers');
  assert.equal(preview.seenEmpty, true, 'title preview does not record network completions');
  assert.equal(preview.noFlourishLog, true, 'title preview does not log a completion flourish');
  assert.equal(preview.noFlourish, true, 'title preview does not trigger the flourish lights');

  // ---------------------------------------------------------------- (h) v13 save round-trip of buffers and guards
  const saved = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const tankIdx = g.grid.findIndex((id) => id === 'tank');
    g.park(600);
    if (!g.mediaBuffers[tankIdx]) g.mediaBuffers[tankIdx] = { id: 'tank' };
    g.mediaBuffers[tankIdx].id = 'tank';
    g.mediaBuffers[tankIdx].fuel = 37.5;
    g.networkSeen = ['power:0-1-2', 'heat:0-2-3-7-8'];
    globalThis.__wanderhausNoSave = false;
    g.save();
    globalThis.__wanderhausNoSave = true;
    return { v: JSON.parse(localStorage.getItem('wanderhaus-save-v1')).v, fuel: g.mediaBuffers[tankIdx].fuel };
  })()`);
  assert.equal(saved.v, 13, 'the run save is version 13');
  await page.reload();
  await page.waitFor('window.__APP_READY__ === true');
  await page.pause(500);
  const round = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const tankIdx = g.grid.findIndex((id) => id === 'tank');
    return {
      gridW: g.gridW, gridH: g.gridH,
      tankIdx,
      buffer: g.mediaBuffers[tankIdx], hasBuffer: !!g.mediaBuffers[tankIdx],
      networkSeen: g.networkSeen.slice(),
      legacyOn: g.legacyOn,
      tankName: g.grid[tankIdx],
    };
  })()`);
  log('save round-trip: ' + JSON.stringify(round));
  assert.equal(round.gridW, 7, 'v13 keeps the synthetic 7-wide deck');
  assert.equal(round.gridH, 3, 'v13 keeps the synthetic 3-tall deck');
  assert.equal(round.tankName, 'tank', 'the saved fuel tank is restored');
  assert.ok(round.hasBuffer, 'the v13 save restores network buffer contents');
  assert.equal(round.buffer && round.buffer.id, 'tank', 'the buffer remembers its part id');
  assert.ok(round.buffer && Math.abs((round.buffer.fuel ?? 0) - 37.5) < 0.5, 'stored fuel survives save/load (read-only preview leaves it alone)');
  assert.ok(round.networkSeen.includes('power:0-1-2'), 'completion-flourish guards survive save/load');

  console.log(JSON.stringify({ priority, conduit, standalone, heat, fuel, offline, preview, round }));
}
