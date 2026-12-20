// Save policy + settlement memory round-trip.
// 1) A current v14 save keeps town wealth, memory, bonds, docked passengers and offers.
// 2) A pre-rework v12 save is not reinterpreted (the tile stride changed): boot backs it
//    up to `wanderhaus-save-unreadable-backup` and starts a clean 6×4 home.
export default async function ({ page, assert, log }) {
  await page.waitFor("!!document.querySelector('h1')");
  const href = await page.evaluate('location.href');
  await page.goto(href.split('?')[0] + '?debug=1');
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Begin'))?.click()");
  await page.pause(500);
  await page.evaluate('window.__wanderhaus.save()');

  // ---- (a) current v14 save round-trips settlement memory ----
  const prepared = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const raw = JSON.parse(localStorage.getItem('wanderhaus-save-v1'));
    const def = g.residents.find((r) => r.townKey === 'home').def;
    raw.v = 14;
    raw.townWealth = { home: 42 };
    raw.townMemory = { ...(raw.townMemory || {}), home: { visits: 9, honks: 5, trades: 12, firstDay: 1, lastDay: 4, lastVisit: 3, lastHonk: 2 } };
    raw.residentBonds = { mira: { met: 3, honks: 2, rides: 1, lastDay: 4 } };
    raw.departedByTown = { home: ['mira'] };
    raw.movedIn = { '1:1': [{ ...def, id: '1:1:new', name: 'Newcomer' }] };
    raw.movers = [{ def: { ...def, id: '1:1:ride', name: 'Rider' }, fromKey: 'home', fromName: 'Homeport', toKey: '1:1', toName: 'Elsewhere', acceptedAt: 2, gift: { coins: 12 } }];
    raw.moveOffer = null;
    raw.lastSave = Date.now();
    globalThis.__wanderhausNoSave = true;
    localStorage.setItem('wanderhaus-save-v1', JSON.stringify(raw));
    return { v: raw.v };
  })()`);
  assert.equal(prepared.v, 14, 'prepared a current v14 save');
  await page.reload();
  await page.waitFor('window.__APP_READY__ === true');
  await page.pause(500);
  const restored = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    return {
      w: g.gridW, h: g.gridH,
      wealth: g.townWealth.home, visits: g.townMemory.home?.visits, trades: g.townMemory.home?.trades,
      bond: g.residentBonds.mira, departed: g.departedByTown.home, movedIn: g.movedIn['1:1']?.[0]?.name,
      mover: g.movers[0]?.def?.name, to: g.movers[0]?.toKey,
      access: window.__wanderhausDebug.layoutProbe().access,
    };
  })()`);
  log('restored: ' + JSON.stringify({ w: restored.w, h: restored.h, wealth: restored.wealth, visits: restored.visits, trades: restored.trades, mover: restored.mover }));
  assert.equal(restored.w, 6, 'v14 keeps the 6-wide starter');
  assert.equal(restored.h, 4, 'v14 keeps the 4-tall starter');
  assert.equal(restored.wealth, 42, 'town wealth should load');
  assert.equal(restored.visits, 9, 'town memory should load');
  assert.equal(restored.trades, 12, 'trade memory should load');
  assert.equal(restored.bond.met, 3, 'resident bond should load');
  assert.ok(restored.departed.includes('mira'), 'departed residents should stay departed');
  assert.equal(restored.movedIn, 'Newcomer', 'moved-in residents should load');
  assert.equal(restored.mover, 'Rider', 'passengers should survive a save');
  assert.equal(restored.to, '1:1', 'passenger destination should survive');
  assert.equal(restored.access.ok, true, 'the loaded home is accessible');

  // ---- (b) a pre-rework v12 save is backed up, never mis-mapped ----
  const old = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.save();
    const raw = JSON.parse(localStorage.getItem('wanderhaus-save-v1'));
    const seed = raw.seedStr;
    raw.v = 12;
    raw.gridW = 3; raw.gridH = 2;
    raw.grid = new Array(35).fill(null);
    raw.grid[10] = 'cockpit';
    raw.edgeLayer = [];
    raw.__oldMarker = 'pre-rework-v12';
    localStorage.setItem('wanderhaus-save-v1', JSON.stringify(raw));
    return { seed, marker: raw.__oldMarker };
  })()`);
  log('prepared old: ' + JSON.stringify(old));
  await page.reload();
  await page.waitFor('window.__APP_READY__ === true');
  await page.pause(500);
  const fresh = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const backup = localStorage.getItem('wanderhaus-save-unreadable-backup');
    return {
      w: g.gridW, h: g.gridH, seed: g.seedStr,
      backupHasMarker: !!backup && backup.includes('pre-rework-v12'),
      backupHasSeed: !!backup && backup.includes(${JSON.stringify(old.seed)}),
      access: window.__wanderhausDebug.layoutProbe().access,
      freshStarter: g.grid[g.cellIndex(4, 0)] === 'cockpit' && g.grid[g.cellIndex(0, 0)] === 'bunk',
      edgeCount: g.edgeLayer.length,
    };
  })()`);
  log('after old save: ' + JSON.stringify({ w: fresh.w, h: fresh.h, backupMarker: fresh.backupHasMarker, freshStarter: fresh.freshStarter, edgeCount: fresh.edgeCount }));
  assert.equal(fresh.w, 6, 'an old save falls back to a 6-wide starter, not the old 3-wide deck');
  assert.equal(fresh.h, 4, 'an old save falls back to a 4-tall starter');
  assert.equal(fresh.freshStarter, true, 'an old save gets the current furnished starter');
  assert.equal(fresh.edgeCount, 2, 'the fresh starter has its hull door and window');
  assert.equal(fresh.backupHasMarker, true, 'the pre-rework save is copied to the unreadable-save backup');
  assert.equal(fresh.backupHasSeed, true, 'the backup keeps the old run data');
  assert.equal(fresh.access.ok, true, 'the fresh starter is accessible');
  log('old-save backup + current v14 settlement round-trip verified');
}
