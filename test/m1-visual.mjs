// M1 acceptance scenario: visual language and stage.
//
// Covers: tokens and drawn-icon usage; fixed-seed UI-hidden day/night home captures with the
// roof closed and open (night home readability, calm headlights + warm home fill); the world
// HUD's warm-ink surface and data hooks; the full-window paper Workshop with the auto-fit
// camera (6×4 → 10×6 → 14×10), four persistent stats and on-demand details, the Project
// card, roof/net/edge/dress controls, and a short end-to-end interaction pass.
//
// Deterministic by construction: fixed seed (?debug=1&seed=…), parked vehicle, clouds and
// ambient particles off, shake 0, explicit clock times, fixed camera/zoom, UI hidden for
// the world captures. Uses the M1 debug probes: workbenchProbe/workbenchPoint/layerDebug.
//
// Run: node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/m1-visual.mjs
const SEED = 'mossy-teapot-42';
const TIME = { day: 48, night: 268 };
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

  // ---- 1. tokens (root CSS contract) ----
  const tokens = await page.evaluate(`(() => {
    const s = getComputedStyle(document.documentElement);
    const v = (k) => s.getPropertyValue(k).trim();
    return { paper: v('--paper'), paper2: v('--paper-2'), ink: v('--ink'), amber: v('--amber'), clay: v('--clay'), slate: v('--slate'), sage: v('--sage'), ink900: v('--ink-900'), typeSm: v('--type-sm'), typeXl: v('--type-xl'), space3: v('--space-3'), durUi: v('--dur-ui'), ease: v('--ease-out'), shadow: v('--shadow-1') };
  })()`);
  assert.equal(tokens.paper.toLowerCase(), '#f4ebdd', 'paper token');
  assert.equal(tokens.paper2.toLowerCase(), '#e9dfcb', 'paper-2 token');
  assert.equal(tokens.ink.toLowerCase(), '#2e2418', 'ink token');
  assert.equal(tokens.amber.toLowerCase(), '#e8a33d', 'amber token');
  assert.equal(tokens.clay.toLowerCase(), '#c75b3f', 'clay token');
  assert.equal(tokens.slate.toLowerCase(), '#5b7b8c', 'slate token');
  assert.equal(tokens.sage.toLowerCase(), '#7c9a62', 'sage token');
  assert.ok(tokens.ink900.length > 0, 'warm-dark ink surface token exists');
  assert.equal(tokens.typeSm, '14px', 'type scale token');
  assert.equal(tokens.typeXl, '30px', 'large type token');
  assert.equal(tokens.space3, '12px', 'spacing token');
  assert.ok(tokens.durUi === '180ms' || tokens.durUi === '0.18s' || tokens.durUi === '.18s', 'motion token (' + tokens.durUi + ')');
  assert.ok(tokens.ease.includes('cubic-bezier'), 'easing token');
  assert.ok(tokens.shadow.length > 0, 'shadow token');
  log('tokens: ' + JSON.stringify(tokens));

  // Hide the HUD for clean world captures.
  await page.press('h');
  await page.pause(250);
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.settings.clouds = false; g.clouds = [];
    g.settings.ambient = false; g.particles.length = 0;
    g.settings.shake = 0; g.shakeAmt = 0;
    g.legacyOn = false;
    g.mobs.length = 0; g.spawnT = 1e9;
    g.parked = true; g.parkUntil = g.time + 1e9;
    g.toasts = []; g.popups.length = 0; g.beams.length = 0; g.bolts.length = 0; g.projectiles.length = 0;
    g.waypoint = null; g.tradeRun = null;
    g.roofMode = 'closed';
    g.v.x = g.homeX; g.v.y = g.homeY; g.v.angle = 0; g.v.speed = 0; g.speedNow = 0;
    g.cam.x = g.v.x; g.cam.y = g.v.y; g.cam.zoom = 3;
  })()`);
  await page.pause(1100);

  // Canvas luminance helper: home hull/roof region vs a ring of ground around it.
  const measure = () => page.evaluate(`(() => {
    const cv = document.querySelector('canvas');
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height, cx = W / 2, cy = H / 2;
    const data = ctx.getImageData(0, 0, W, H).data;
    const reg = (x0, y0, x1, y1) => {
      let r = 0, g = 0, b = 0, n = 0;
      const cols = new Set();
      for (let y = Math.max(0, Math.floor(y0)); y < Math.min(H, Math.floor(y1)); y += 2) for (let x = Math.max(0, Math.floor(x0)); x < Math.min(W, Math.floor(x1)); x += 2) {
        const i = (y * W + x) * 4; const R = data[i], G = data[i + 1], B = data[i + 2];
        r += R; g += G; b += B; n++; cols.add(((R >> 3) << 10) | ((G >> 3) << 5) | (B >> 3));
      }
      return { luma: (0.2126 * r + 0.7152 * g + 0.0722 * b) / n, r: r / n, g: g / n, b: b / n, unique: cols.size };
    };
    return {
      W, H,
      home: reg(cx - 100, cy - 75, cx + 100, cy + 75),
      roof: reg(cx - 80, cy - 55, cx + 80, cy + 55),
      ring: reg(cx - 250, cy - 70, cx - 170, cy + 70),
    };
  })()`);

  const pin = async (t) => { await page.evaluate(`window.__wanderhaus.time = ${t}`); await page.pause(450); };

  // ---- 2. day, closed roof ----
  await pin(TIME.day);
  const dayClosed = await measure();
  const layerDay = await page.evaluate('window.__wanderhausDebug.layerDebug()');
  assert.ok(layerDay.roofClosed > 0.7, 'closed roof is actually shown (closed=' + layerDay.roofClosed.toFixed(2) + ')');
  assert.ok(dayClosed.roof.unique >= 80, 'closed roof has drawn detail, not a flat lid (' + dayClosed.roof.unique + ' colours)');
  log('day closed: ' + JSON.stringify({ home: dayClosed.home, roof: dayClosed.roof, ring: dayClosed.ring }));
  await screenshot('m1-day-home.png');

  // ---- 3. night, closed roof: warm home fill, calm headlights ----
  await pin(TIME.night);
  const nightClosed = await measure();
  assert.ok(nightClosed.home.luma > nightClosed.ring.luma * 1.4, 'night home reads brighter than its ground (' + nightClosed.home.luma.toFixed(1) + ' vs ' + nightClosed.ring.luma.toFixed(1) + ')');
  assert.ok(nightClosed.roof.luma > nightClosed.ring.luma * 1.5, 'night roof/lamps carry the home (' + nightClosed.roof.luma.toFixed(1) + ' vs ' + nightClosed.ring.luma.toFixed(1) + ')');
  assert.ok(nightClosed.home.r > nightClosed.home.b + 4, 'night home is warm (r ' + nightClosed.home.r.toFixed(1) + ' > b ' + nightClosed.home.b.toFixed(1) + ')');
  assert.ok(nightClosed.roof.unique >= 60, 'roof details/windows still read at night (' + nightClosed.roof.unique + ' colours)');
  const lights = await page.evaluate('window.__wanderhausDebug.lightingLightList()');
  const cabin = lights.find((l) => l.kind === 'cabin');
  const headlight = lights.find((l) => l.kind === 'headlight');
  assert.ok(lights.length <= 64, 'night light pool within the 64-light budget (' + lights.length + ')');
  assert.ok(cabin && cabin.intensity >= 0.35, 'a warm home halo is present at night (cabin ' + (cabin && cabin.intensity) + ')');
  assert.ok(headlight && headlight.intensity <= 0.2, 'parked headlight spill is calm (' + (headlight && headlight.intensity) + ')');
  assert.ok(headlight && headlight.r <= 18, 'parked headlight spill is local (' + (headlight && headlight.r) + ')');
  const nightDbg = await page.evaluate('window.__wanderhausDebug.lightingDebug()');
  assert.ok(nightDbg.lights > 0 && nightDbg.emissive > 0, 'night lighting is on (' + JSON.stringify(nightDbg) + ')');
  log('night closed: ' + JSON.stringify({ home: nightClosed.home, roof: nightClosed.roof, ring: nightClosed.ring, lights: lights.length, cabin: cabin && cabin.intensity, headlight: headlight && { r: headlight.r, i: headlight.intensity } }));
  await screenshot('m1-night-home.png');

  // Noon: the lamps are off (one visual clock; gameplay time untouched).
  await pin(TIME.day);
  const noonDbg = await page.evaluate('window.__wanderhausDebug.lightingDebug()');
  assert.equal(noonDbg.lights, 0, 'noon has no lighting pools');
  assert.equal(noonDbg.emissive, 0, 'noon has no emissive cores');

  // ---- 4. open roof (cutaway at night and day) ----
  await page.evaluate("window.__wanderhaus.roofMode = 'cutaway'");
  await pin(TIME.night);
  await page.pause(900);
  const layerOpen = await page.evaluate('window.__wanderhausDebug.layerDebug()');
  assert.ok(layerOpen.roofClosed < 0.2, 'cutaway actually lifts the roof (closed=' + layerOpen.roofClosed.toFixed(2) + ')');
  await screenshot('m1-night-home-open.png');
  await pin(TIME.day);
  await screenshot('m1-day-home-open.png');

  // ---- 5. world HUD: warm ink surface, drawn icons, hooks, help/log retained ----
  await page.evaluate("window.__wanderhaus.roofMode = 'closed'");
  await page.press('h');
  await page.pause(500);
  await pin(TIME.day);
  await page.evaluate("window.__wanderhaus.addLog('M1 event log check', '#ffd166')");
  await page.pause(300);
  const hud = await page.evaluate(`(() => {
    const root = document.querySelector('[data-surface="ink"]');
    const btn = (name) => !!document.querySelector('[data-hud="' + name + '"]');
    const wallet = document.querySelector('[data-hud="wallet"]');
    const bg = wallet ? getComputedStyle(wallet).backgroundColor : '';
    const svgs = root ? root.querySelectorAll('svg').length : 0;
    const emoji = /[\\u{1F000}-\\u{1FAFF}\\u{2600}-\\u{27BF}\\u{FE0F}]/u;
    const emojiButtons = [...document.querySelectorAll('button')].filter((b) => emoji.test(b.textContent || '')).map((b) => (b.textContent || '').trim());
    return {
      root: !!root,
      bg,
      svgs,
      emojiButtons,
      hooks: ['workshop', 'town', 'hide', 'help-close', 'park', 'drive', 'step', 'action', 'auto-sell', 'trade-runs', 'minimap', 'supplies', 'memories', 'legacy', 'settings'].filter(btn),
      help: document.body.innerText.includes('How to (not) play'),
      netWorth: document.body.innerText.includes('net worth'),
      log: document.body.innerText.includes('M1 event log check'),
    };
  })()`);
  assert.ok(hud.root, 'HUD root carries .surface-ink and data-surface="ink"');
  assert.equal(hud.hooks.length, 15, 'HUD controls expose data-hud hooks (' + hud.hooks.join(',') + ')');
  assert.deepEqual(hud.emojiButtons, [], 'HUD controls use drawn icons, not structural emoji (' + hud.emojiButtons.join('|') + ')');
  assert.ok(hud.svgs >= 12, 'HUD controls draw the icon family (' + hud.svgs + ' svgs)');
  const rgb = (hud.bg.match(/\d+/g) || []).map(Number);
  assert.ok(rgb.length >= 3 && rgb[0] >= rgb[1] && rgb[1] >= rgb[2] && rgb[0] > 15 && rgb[0] < 90, 'HUD panel is warm dark ink, not navy (' + hud.bg + ')');
  assert.ok(hud.help, 'help box copy is retained');
  assert.ok(hud.netWorth, 'wallet copy is retained');
  assert.ok(hud.log, 'event log copy is retained');
  log('hud: ' + JSON.stringify({ bg: hud.bg, svgs: hud.svgs, hooks: hud.hooks }));
  await screenshot('m1-hud-day.png');
  await pin(TIME.night);
  await screenshot('m1-hud-night.png');
  await pin(TIME.day);

  // ---- 6. Workshop: paper stage, auto-fit camera, four stats, project, controls ----
  // Stock the hold/locker so the interaction pass never trips on affordability.
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.locker.plant = 1; g.lockerFrom.plant = 'gifted';
    g.coins = 5000;
    for (const r of ${JSON.stringify(RES_IDS)}) g.res[r] = 9000;
  })()`);
  await page.evaluate("window.__wanderhaus.roofMode = 'auto'");
  await page.press('g');
  await page.waitFor("document.body.innerText.includes('Workshop')");
  await page.waitFor("!!document.querySelector('[data-workshop-root]')");
  await page.pause(900);

  const ws = await page.evaluate(`(() => {
    const root = document.querySelector('[data-workshop-root]');
    const r = root.getBoundingClientRect();
    const stats = [...document.querySelectorAll('[data-stat]')].map((e) => e.getAttribute('data-stat'));
    const bg = getComputedStyle(root).backgroundColor;
    const emoji = /[\\u{1F000}-\\u{1FAFF}\\u{2600}-\\u{27BF}\\u{FE0F}]/u;
    const emojiButtons = [...root.querySelectorAll('button')].filter((b) => emoji.test(b.textContent || '')).map((b) => (b.textContent || '').trim());
    const text = document.body.innerText;
    return {
      surface: root.getAttribute('data-surface'),
      paper: bg,
      full: r.width >= window.innerWidth - 1 && r.height >= window.innerHeight - 1,
      stats,
      project: !!document.querySelector('[data-project-card]'),
      grid: document.querySelector('[data-workshop-stage]')?.getAttribute('data-grid'),
      emojiButtons,
      svgs: root.querySelectorAll('svg').length,
      hasFirepower: text.includes('Firepower'),
      oldProse: ['Click a part to pick it up', 'Placement matters', 'Edge mode is active', 'Dressing mode is active'].filter((s) => text.includes(s)),
      hasWorkshop: text.includes('Workshop'),
    };
  })()`);
  assert.equal(ws.surface, 'paper', 'Workshop root is a paper surface');
  assert.equal(ws.paper, 'rgb(244, 235, 221)', 'Workshop background is the paper token (' + ws.paper + ')');
  assert.ok(ws.full, 'Workshop fills the window rather than sitting in a small modal');
  assert.deepEqual(ws.stats, ['speed', 'comfort', 'cargo', 'power'], 'persistent stats are exactly Speed / Comfort / Cargo / Power');
  assert.ok(ws.project, 'the Project card is present');
  assert.equal(ws.grid, 'quiet', 'the placement grid is hidden until a part is in hand');
  assert.deepEqual(ws.emojiButtons, [], 'Workshop controls use drawn icons, not structural emoji (' + ws.emojiButtons.join('|') + ')');
  assert.ok(ws.svgs >= 24, 'Workshop controls/catalogue draw the icon family (' + ws.svgs + ' svgs)');
  assert.equal(ws.hasFirepower, false, 'the six-bar spec sheet is not part of the default view');
  assert.deepEqual(ws.oldProse, [], 'old prose instructions are gone from the main view');
  assert.ok(ws.hasWorkshop, 'the Workshop title is present');
  log('workshop shell: ' + JSON.stringify({ paper: ws.paper, stats: ws.stats, svgs: ws.svgs }));

  // Details is on demand.
  await page.evaluate("document.querySelector('[data-stat-details]')?.click()");
  await page.pause(350);
  const detailsText = await page.text('body');
  assert.ok(detailsText.includes('Firepower') && detailsText.includes('Weight') && detailsText.includes('Hull') && detailsText.includes('Comfort'), 'Details reveals the full spec sheet');
  await screenshot('m1-workshop-details.png');
  await page.evaluate("document.querySelector('[data-stat-details]')?.click()");
  await page.pause(250);
  assert.equal((await page.text('body')).includes('Firepower'), false, 'closing Details hides the six-bar wall again');

  // Auto-fit: the home is the hero at 6×4, 10×6 and 14×10.
  const probe = () => page.evaluate('window.__wanderhausDebug.workbenchProbe()');
  const inside = (p) => p && p.frame.left >= p.stage.left - 2 && p.frame.top >= p.stage.top - 2 && p.frame.left + p.frame.width <= p.stage.left + p.stage.w + 2 && p.frame.top + p.frame.height <= p.stage.top + p.stage.h + 2;
  const p6 = await probe();
  assert.ok(p6 && p6.grid === 'quiet', 'workbench probe reports the quiet stage');
  assert.ok(p6.home.height / p6.stage.h >= 0.55, '6×4 home fills the stage vertically (' + (100 * p6.home.height / p6.stage.h).toFixed(0) + '%)');
  assert.ok(p6.home.width / p6.stage.w >= 0.5, '6×4 home fills the stage horizontally (' + (100 * p6.home.width / p6.stage.w).toFixed(0) + '%)');
  assert.ok(inside(p6), '6×4 home plus roof overhang stays inside the stage');
  log('fit 6x4: ' + JSON.stringify({ scale: p6.scale, stage: p6.stage, home: p6.home, frame: p6.frame }));
  await screenshot('m1-workshop-fit-6x4.png');

  // Interaction pass: pick from the locker, place it, inspect a placed part.
  await page.evaluate("document.querySelector('[data-shelf=\"locker\"]')?.click()");
  await page.pause(250);
  await page.evaluate("document.querySelector('[data-part=\"plant\"]')?.click()");
  await page.pause(350);
  let text = await page.text('body');
  assert.ok(text.includes('Placing'), 'picking a part shows the Placing status line');
  assert.equal(await page.evaluate("document.querySelector('[data-workshop-stage]')?.getAttribute('data-grid')"), 'full', 'the grid appears while a part is in hand');
  assert.ok(await page.evaluate("!!document.querySelector('[data-inspector]')"), 'the inspector replaces the resting catalogue while a part is held');
  await screenshot('m1-workshop-placing.png');
  const pt = await page.evaluate('window.__wanderhausDebug.workbenchPoint(1, 1)');
  assert.ok(pt && pt.inside, 'workbenchPoint resolves an empty interior cell');
  await page.evaluate(`(() => {
    const cv = document.querySelector('canvas.cursor-pointer');
    cv.dispatchEvent(new MouseEvent('click', { clientX: ${pt.clientX}, clientY: ${pt.clientY}, bubbles: true }));
  })()`);
  await page.pause(450);
  const placed = await page.evaluate(`(() => { const g = window.__wanderhaus; return { cell: g.grid[g.cellIndex(1, 1)], locker: g.locker.plant ?? 0 }; })()`);
  assert.equal(placed.cell, 'plant', 'a locker part can still be placed on the workbench');
  assert.equal(placed.locker, 0, 'placing from the locker consumes the owned copy');
  text = await page.text('body');
  assert.equal(text.includes('Placing'), false, 'Placing status clears after placement');
  await page.evaluate("document.querySelector('canvas.cursor-pointer')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))");
  await page.pause(200);

  // Click the crate cell with nothing held: it becomes the selection and shows the inspector.
  const cratePt = await page.evaluate('window.__wanderhausDebug.workbenchPoint(2, 0)');
  await page.evaluate(`(() => {
    const cv = document.querySelector('canvas.cursor-pointer');
    cv.dispatchEvent(new MouseEvent('click', { clientX: ${cratePt.clientX}, clientY: ${cratePt.clientY}, bubbles: true }));
  })()`);
  await page.pause(350);
  text = await page.text('body');
  assert.ok(await page.evaluate("!!document.querySelector('[data-inspector]')"), 'selecting a placed part shows the inspector');
  assert.ok(text.includes('Cargo Crate'), 'the inspector names the selected part');
  await screenshot('m1-workshop-selected.png');
  await page.evaluate("document.querySelector('canvas.cursor-pointer')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))");
  await page.pause(200);

  // Roof controls: Closed / Open / Auto.
  await page.evaluate("document.querySelector('[data-roof=\"closed\"]')?.click()");
  await page.pause(700);
  assert.equal(await page.evaluate('window.__wanderhaus.roofMode'), 'closed', 'Workshop Closed sets the roof mode');
  await screenshot('m1-workshop-closed.png');
  await page.evaluate("document.querySelector('[data-roof=\"open\"]')?.click()");
  await page.pause(500);
  assert.equal(await page.evaluate('window.__wanderhaus.roofMode'), 'cutaway', 'player-facing Roof Open sets the open cutaway mode');
  await page.evaluate("document.querySelector('[data-roof=\"auto\"]')?.click()");
  await page.pause(400);

  // Network overlay is opt-in; the panel focuses on the chosen medium.
  assert.equal(await page.evaluate("document.querySelector('[data-workshop-stage] [data-overlay=\"none\"]')?.classList.contains('is-active')"), true, 'the overlay starts off');
  await page.evaluate("document.querySelector('[data-workshop-stage] [data-overlay=\"heat\"]')?.click()");
  await page.pause(450);
  const netText = await page.evaluate("document.querySelector('[data-network-panel]')?.innerText || ''");
  assert.ok(netText.includes('Heat') && !netText.includes('Power'), 'the network panel focuses on the chosen medium (' + netText.replace(/\n/g, ' ').slice(0, 80) + ')');
  await page.evaluate("document.querySelector('[data-workshop-stage] [data-overlay=\"none\"]')?.click()");
  await page.pause(300);

  // Structure and Decor are catalogue categories now: no Edge/Dress modes, no quarter cells.
  await page.evaluate("document.querySelector('[data-shelf=\"buildable\"]')?.click()");
  await page.pause(250);
  await page.evaluate("document.querySelector('[data-cat=\"structure\"]')?.click()");
  await page.pause(300);
  const edgeNames = await page.evaluate("[...document.querySelectorAll('[data-edge]')].map((b) => (b.innerText || '').trim())");
  ['Front Door', 'Window', 'Interior Wall', 'Interior Partition', 'Interior Doorway', 'Railing'].forEach((n) => assert.ok(edgeNames.some((t) => t.includes(n)), 'Structure lists ' + n));
  await page.evaluate("document.querySelector('[data-cat=\"decor\"]')?.click()");
  await page.pause(300);
  text = await page.text('body');
  assert.ok(text.includes('Warm Mug') && text.includes('Little Clay Plant'), 'Decor lists the dressing props');
  assert.equal(/quarter/i.test(text), false, 'no quarter-cell wording remains');

  // ---- 7. auto-fit as the home grows ----
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.coins = 1000000;
    for (const r of ${JSON.stringify(RES_IDS)}) g.res[r] = 100000;
    while (g.gridW < 10) g.expand('w');
    while (g.gridH < 6) g.expand('h');
  })()`);
  // Refresh the React panel/top-bar through the home summary, then clear the selection.
  await page.evaluate("document.querySelector('[data-home]')?.click()");
  await page.pause(200);
  await page.evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await page.pause(1900); // let the expansion staging effect (1.6 s) finish before the capture
  const p10 = await probe();
  assert.ok(p10 && p10.gridW === 10 && p10.gridH === 6, 'grid grew to 10×6');
  assert.ok(p10.scale < p6.scale, 'camera pulls back as the home grows (' + p6.scale.toFixed(2) + ' → ' + p10.scale.toFixed(2) + ')');
  assert.ok(inside(p10), '10×6 home plus roof overhang still fits the stage');
  assert.ok(p10.home.height / p10.stage.h >= 0.55, '10×6 home still fills the stage (' + (100 * p10.home.height / p10.stage.h).toFixed(0) + '%)');
  log('fit 10x6: ' + JSON.stringify({ scale: p10.scale, home: p10.home, frame: p10.frame }));
  await screenshot('m1-workshop-fit-10x6.png');

  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    while (g.gridW < 14) g.expand('w');
    while (g.gridH < 10) g.expand('h');
  })()`);
  // Refresh the React panel/top-bar through the home summary, then clear the selection.
  await page.evaluate("document.querySelector('[data-home]')?.click()");
  await page.pause(200);
  await page.evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await page.pause(1900); // let the expansion staging effect (1.6 s) finish before the capture
  const p14 = await probe();
  assert.ok(p14 && p14.gridW === 14 && p14.gridH === 10, 'grid grew to the 14×10 envelope');
  assert.ok(p14.scale < p10.scale, 'camera pulls back again at 14×10 (' + p10.scale.toFixed(2) + ' → ' + p14.scale.toFixed(2) + ')');
  assert.ok(inside(p14), '14×10 home plus roof overhang stays inside the stage');
  assert.ok(p14.home.width / p14.stage.w >= 0.5, '14×10 home still fills the stage width (' + (100 * p14.home.width / p14.stage.w).toFixed(0) + '%)');
  assert.ok(p14.home.height / p14.stage.h >= 0.55, '14×10 home still fills the stage height (' + (100 * p14.home.height / p14.stage.h).toFixed(0) + '%)');
  log('fit 14x10: ' + JSON.stringify({ scale: p14.scale, home: p14.home, frame: p14.frame }));
  await screenshot('m1-workshop-fit-14x10.png');

  // ---- 8. close and confirm the world HUD is back ----
  await page.evaluate("document.querySelector('[data-workshop-close]')?.click()");
  await page.pause(450);
  assert.equal(await page.evaluate("!!document.querySelector('[data-workshop-root]')"), false, 'the Workshop closes back to the world');
  assert.ok(await page.evaluate("!!document.querySelector('[data-surface=\"ink\"]')"), 'the world HUD is back after closing the Workshop');
  await screenshot('m1-world-after-workshop.png');

  log('M1 visual language and stage verified');
}
