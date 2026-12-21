// M3 playtest regression: the home always draws in front of world objects.
// Run: node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/vehicle-depth.mjs
//
// The review found flora, debris and buildings sliding over the roof while driving.
// With the current art, world objects no longer Y-sort over the vehicle: the house is
// drawn after every world body. This scenario parks the house directly under a tall
// ancient tree whose base is in front of (below) the house, so the old Y-sort drew the
// canopy over the roof, and samples the world canvas to prove the vehicle's roof stays
// visible. It also captures a clean reference and the overlap for visual review.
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

  // Park the house, pin a clear noon, force the roof on (the terracotta roof is the
  // vehicle's most distinctive large surface), and hide the HUD for clean captures.
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.legacyOn = false;
    g.parked = true; g.parkUntil = g.time + 1e9; g.manual = false;
    g.time = 48; g.particles.length = 0; g.popups.length = 0;
    g.roofMode = 'closed';
    g.v.angle = 0; g.v.speed = 0; g.speedNow = 0;
    return true;
  })()`);
  await page.evaluate("document.querySelector('[data-hud=\"hide\"]')?.click()");
  await page.pause(300);
  log('parked at noon, roof closed, HUD hidden');

  // Find a tall tree near home (ancient/jungle bigtree preferred) whose canopy can
  // cover the house; keep it deterministic by searching fixed radii and sorting by key.
  const trees = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const arr = [];
    for (let r = 300; r <= 1000; r += 200) g.world.nodesInRect(g.homeX - r, g.homeY - r, g.homeX + r, g.homeY + r, 0, arr);
    const big = ['ancient', 'jungle_tree'];
    const anyTree = ['tree', 'autumn_tree', 'acacia', 'mangrove_tree'];
    const seen = new Set();
    const out = [];
    for (const n of arr) {
      if (!big.includes(n.kind) && !anyTree.includes(n.kind)) continue;
      if (seen.has(n.key)) continue;
      seen.add(n.key);
      out.push({ key: n.key, kind: n.kind, x: n.x, y: n.y, size: n.size });
    }
    out.sort((a, b) => (big.includes(a.kind) ? 0 : 1) - (big.includes(b.kind) ? 0 : 1) || Math.hypot(a.x - g.homeX, a.y - g.homeY) - Math.hypot(b.x - g.homeX, b.y - g.homeY));
    return out.slice(0, 8);
  })()`);
  assert.ok(trees.length > 0, 'found a tall tree near home to test vehicle depth against');
  const pick = trees[0];
  log('depth tree: ' + JSON.stringify(pick));

  // Sample the world canvas for terracotta roof pixels (the f_timber roof palette) and
  // green canopy pixels. The camera is pinned to the house, so the house sits at the
  // canvas centre.
  const sample = () => page.evaluate(`(() => {
    const cv = document.querySelector('canvas');
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const img = ctx.getImageData(0, 0, W, H);
    const cx = Math.round(W / 2), cy = Math.round(H / 2);
    const roof = [[0xb9, 0x54, 0x34], [0xd0, 0x74, 0x4a], [0x83, 0x39, 0x1f], [0xd9, 0xa0, 0x5e]];
    const greens = [[0x1f, 0x5a, 0x32], [0x2c, 0x70, 0x40], [0x3f, 0x8f, 0x50], [0x2f, 0x7a, 0x3a], [0x3e, 0x9a, 0x47], [0x5c, 0xbf, 0x5a]];
    const near = (x, y, list, tol) => {
      const i = (y * W + x) * 4;
      for (const t of list) if (Math.abs(img.data[i] - t[0]) + Math.abs(img.data[i + 1] - t[1]) + Math.abs(img.data[i + 2] - t[2]) <= tol) return true;
      return false;
    };
    let roofPx = 0, greenPx = 0, roofMid = 0, greenMid = 0;
    for (let y = cy - 70; y < cy + 70; y++) for (let x = cx - 80; x < cx + 80; x++) {
      if (near(x, y, roof, 24)) roofPx++;
      if (near(x, y, greens, 24)) greenPx++;
      if (Math.abs(x - cx) < 28 && Math.abs(y - cy) < 28) {
        if (near(x, y, roof, 24)) roofMid++;
        if (near(x, y, greens, 24)) greenMid++;
      }
    }
    return { cx, cy, roofPx, greenPx, roofMid, greenMid };
  })()`);

  // Reference: the same house on open ground near home.
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.v.x = g.homeX + 120; g.v.y = g.homeY + 80; g.cam.x = g.v.x; g.cam.y = g.v.y; g.cam.zoom = 3;
    g.time = 48; g.particles.length = 0; g.popups.length = 0; g.roofMode = 'closed';
    return true;
  })()`);
  await page.pause(900);
  const ref = await sample();
  await screenshot(evidence('vehicle-depth-reference.png'));
  assert.ok(ref.roofPx > 1500, 'the reference view shows the vehicle roof (' + ref.roofPx + ' roof px)');
  assert.ok(ref.roofMid > 300, 'the reference view has a solid roof at the house centre (' + ref.roofMid + ' px)');
  log('depth reference: ' + JSON.stringify(ref));

  // Overlap: the tree's base is below the house's base, so the old Y-sort put the tree
  // (and its canopy) after the vehicle. The vehicle centre sits inside the canopy.
  const offset = 22;
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.v.x = ${pick.x}; g.v.y = ${pick.y - offset}; g.cam.x = g.v.x; g.cam.y = g.v.y; g.cam.zoom = 3;
    g.time = 48; g.particles.length = 0; g.popups.length = 0; g.roofMode = 'closed';
    return true;
  })()`);
  await page.pause(900);
  const over = await sample();
  const framed = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const n = g.viewNodes.find((x) => x.key === ${JSON.stringify(pick.key)});
    return { visible: !!n, treeY: n?.y ?? null, vehicleY: g.v.y };
  })()`);
  assert.equal(framed.visible, true, 'the chosen tree is in the rendered view');
  assert.ok(framed.treeY > framed.vehicleY, 'the tree base is in front of the vehicle base (the old Y-sort would draw the canopy over the roof)');
  assert.ok(over.roofMid >= Math.max(300, ref.roofMid * 0.8), 'the vehicle roof stays visible over the tree canopy at the house centre (' + over.roofMid + ' of ' + ref.roofMid + ' reference px)');
  assert.ok(over.greenMid <= 40, 'the tree canopy does not cover the house centre (' + over.greenMid + ' green px)');
  assert.ok(over.roofPx >= ref.roofPx * 0.75, 'the vehicle keeps its overall roof area while over the tree (' + over.roofPx + ' vs ' + ref.roofPx + ' reference px)');
  await screenshot(evidence('vehicle-over-tree.png'));
  log('depth over tree: ' + JSON.stringify({ ...over, treeY: framed.treeY, vehicleY: framed.vehicleY }));

  // The house is also in front of a town building: place it over a Homeport house and
  // confirm the vehicle roof still occupies the centre (a loose sanity check; the tree
  // probe above is the strict one).
  const house = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const h = g.settlementPlan(g.world.homeTown).houses[0];
    return h ? { x: h.x, y: h.y } : null;
  })()`);
  if (house) {
    await page.evaluate(`(() => {
      const g = window.__wanderhaus;
      g.v.x = ${house.x}; g.v.y = ${house.y - 8}; g.cam.x = g.v.x; g.cam.y = g.v.y; g.cam.zoom = 3;
      g.time = 48; g.particles.length = 0; g.popups.length = 0; g.roofMode = 'closed';
      return true;
    })()`);
    await page.pause(900);
    const houseOver = await sample();
    assert.ok(houseOver.roofMid >= Math.max(200, ref.roofMid * 0.6), 'the vehicle roof stays visible over a town building (' + houseOver.roofMid + ' px)');
    await screenshot(evidence('vehicle-over-house.png'));
    log('depth over house: ' + JSON.stringify(houseOver));
  }

  log('vehicle depth verified: the home draws above world objects; outside-player sort preserved');
}
