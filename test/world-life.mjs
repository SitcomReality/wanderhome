// Workstream 5: natural town variety, a first-visit celebration with a small travelling
// reputation, and the journey strip in the journal.
export default async function ({ page, assert, screenshot, log }) {
  await page.waitFor("!!document.querySelector('h1')");
  await page.evaluate('globalThis.__wanderhausNoSave = true');
  await page.evaluate('localStorage.removeItem("wanderhaus-save-v1");');
  const href = await page.evaluate('location.href');
  await page.goto(href.split('?')[0] + '?debug=1');
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Begin'))?.click()");
  await page.pause(400);

  // Find a fresh town with at least one road to a neighbour.
  const target = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    for (let ry = -4; ry <= 4; ry++) for (let rx = -4; rx <= 4; rx++) {
      const t = g.world.townInRegion(rx, ry);
      if (!t || t.key === 'home' || g.towns[t.key]) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = rx + dx, ny = ry + dy;
        if (!g.world.roadBetween(rx, ry, nx, ny)) continue;
        const u = g.world.townInRegion(nx, ny);
        if (!u) continue;
        return { key: t.key, name: t.name, x: t.x, y: t.y, tier: t.tier, neighborKey: u.key, neighborName: u.name };
      }
    }
    return null;
  })()`);
  assert.ok(target, 'found a fresh town with a road-connected neighbour');

  // Dock there with a full trade run so the first trade also fires.
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const t = g.world.townInRegion(...${JSON.stringify(target.key)}.split(':').map(Number));
    g.parked = true; g.parkUntil = g.time + 999;
    g.v.x = t.x; g.v.y = t.y; g.lastDockKey = ''; g.townT = 0; g.docked = null;
    g.settings.autoSell = true;
    g.res.wood = 80;
    g.tradeRun = t;
  })()`);
  await page.waitFor(`window.__wanderhaus.docked?.key === ${JSON.stringify(target.key)}`);
  await page.pause(300);
  const arrival = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    return {
      celebration: g.celebration[${JSON.stringify(target.key)}] ?? 0,
      now: g.time,
      rep: g.townRep[${JSON.stringify(target.key)}] ?? 0,
      neighborRep: g.townRep[${JSON.stringify(target.neighborKey)}] ?? 0,
      journey: g.journey.some(j => j.key === ${JSON.stringify(target.key)}),
      log: g.log.some(m => m.msg.includes('lanterns') && m.msg.includes('first visit')),
      wealth: g.townWealth[${JSON.stringify(target.key)}] ?? 0,
    };
  })()`);
  log('arrival: ' + JSON.stringify(arrival));
  assert.ok(arrival.celebration > arrival.now, 'first arrival schedules the lantern/bunting celebration');
  assert.ok(arrival.rep >= 12, 'the first trade grows travelling reputation');
  assert.ok(arrival.neighborRep > 0, 'reputation spreads one road-hop to a neighbour');
  assert.ok(arrival.journey, 'the arrival is on the journey strip');
  assert.ok(arrival.log, 'the first-visit celebration is announced in the log');
  await screenshot('town-celebration.png');

  // Deterministic natural variety: re-recording the same town gives the same starting wealth.
  const deterministic = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    let t = null;
    for (let ry = 20; ry <= 30 && !t; ry++) for (let rx = 20; rx <= 30 && !t; rx++) {
      const c = g.world.townInRegion(rx, ry);
      if (c && !g.towns[c.key]) t = c;
    }
    if (!t) return null;
    g.recordKnown(t);
    const first = g.townWealth[t.key] ?? 0;
    delete g.towns[t.key]; delete g.townWealth[t.key];
    g.journey = g.journey.filter(j => j.key !== t.key);
    g.recordKnown(t);
    return { first, second: g.townWealth[t.key] ?? 0, key: t.key };
  })()`);
  assert.ok(deterministic, 'found a far town for the determinism check');
  assert.equal(deterministic.second, deterministic.first, 'starting wealth is deterministic for the same town');

  // Seed many more towns and check variety / journey order.
  const seeded = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    g.recordKnown(g.world.homeTown);
    for (let ry = -6; ry <= 6; ry++) for (let rx = -6; rx <= 6; rx++) {
      const t = g.world.townInRegion(rx, ry);
      if (t) g.recordKnown(t);
    }
    const wealths = Object.keys(g.towns).map(k => g.townWealth[k] ?? 0);
    return {
      count: Object.keys(g.towns).length,
      journey: g.journey.length,
      min: Math.min(...wealths), max: Math.max(...wealths),
      positive: wealths.filter(w => w > 0).length,
      hasTarget: g.journey.some(j => j.key === ${JSON.stringify(target.key)}),
      last: g.journey[g.journey.length - 1]?.name ?? '',
    };
  })()`);
  log('seeded: ' + JSON.stringify(seeded));
  assert.ok(seeded.max - seeded.min > 10, 'towns begin with visibly varied prosperity');
  assert.ok(seeded.positive > 5, 'some towns start prosperous before the player trades');
  assert.ok(seeded.journey >= 30, 'the journey strip remembers many places');
  assert.equal(seeded.journey, seeded.count, 'one journey entry per first-discovered town');
  assert.ok(seeded.hasTarget, 'the journey keeps the first celebration town');

  // Journey strip in the journal, with a companion and the road behind you.
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const home = g.world.homeTown;
    g.v.x = home.x + 2000; g.v.y = home.y + 2000; g.docked = null; g.lastDockKey = '';
    g.crew = { name: 'Tobin', role: 'fiddler', line: 'A tune for the road.', stat: 'luck', mult: 1.2, until: g.time + 600 };
  })()`);
  await page.pause(300);
  await page.press('KeyB');
  await page.waitFor("!!document.querySelector('.fixed.inset-0')");
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.trim() === '📒 Journal')?.click()");
  await page.waitFor("document.body.innerText.toLowerCase().includes('the road behind you')");
  const journal = await page.text('body');
  assert.ok(journal.includes(seeded.last), 'the journey strip names the most recent place passed');
  assert.ok(journal.includes('Tobin'), 'the journey strip shows a companion carried');
  await screenshot('journey-strip.png');
  await page.evaluate('document.activeElement?.blur()');
  await page.press('Escape');
  await page.pause(200);

  // Save/reload keeps reputation and the journey (celebration itself is transient).
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    globalThis.__wanderhausNoSave = false;
    g.save();
    globalThis.__wanderhausNoSave = true;
  })()`);
  await page.reload();
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Continue journey'))?.click()");
  await page.waitFor('window.__wanderhaus?.legacyOn === true');
  await page.pause(300);
  const restored = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    return {
      rep: g.townRep[${JSON.stringify(target.key)}] ?? 0,
      neighborRep: g.townRep[${JSON.stringify(target.neighborKey)}] ?? 0,
      journey: g.journey.length,
      celebrating: Object.keys(g.celebration).length,
      saveV: JSON.parse(localStorage.getItem('wanderhaus-save-v1') || '{}').v,
    };
  })()`);
  log('restored: ' + JSON.stringify(restored));
  assert.ok(restored.rep >= 12, 'travelling reputation survives a reload');
  assert.ok(restored.neighborRep > 0, 'road-spread reputation survives a reload');
  assert.ok(restored.journey >= 30, 'the journey strip survives a reload');
  assert.equal(restored.celebrating, 0, 'the celebration is transient and not saved');
  assert.equal(restored.saveV, 12, 'run save version is 12');
  log('world-life scenarios complete');
}
