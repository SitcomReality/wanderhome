// World-health regression scenario.
// Covers the fixes from the last reviewed commits:
// 1) rawTerrain/fieldSample/biomeFromFields must agree on every tile point.
// 2) Towns sit on land with a biome that matches the terrain under them.
// 3) Errand loop anchors sit near their plan anchors (axis bug, courier gate/door special case).
// 4) roadBetween is symmetric under argument swap.
// 5) Hitchhiker mover/moveOffer toGoal survive a save/load round trip.
export default async function ({ page, assert, screenshot, log }) {
  await page.waitFor("!!document.querySelector('h1')");
  const href = await page.evaluate('location.href');
  await page.goto(href.split('?')[0] + '?debug=1');
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Begin'))?.click()");
  await page.pause(1200);

  const health = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const w = g.world;
    const home = w.homeTown;
    const plan = g.settlementPlan(home);
    const spotAnchor = { field: 'field', well: 'well', green: 'green', workshop: 'workshop', gate: 'gate', watch: 'watch' };
    const homeState = {
      biomeMatches: w.rawTerrain(home.tx, home.ty) === home.biome,
      walkable: g.terrMult(home.x, home.y) > 0,
      spawnWalkable: g.terrMult(w.spawnTX * 16 + 8, w.spawnTY * 16 + 8) > 0,
      houses: plan.houses.length,
      pop: home.pop,
    };

    // 1. Terrain pipeline agreement at tile points.
    let terrainChecks = 0, terrainBad = 0, terrainSample = '';
    for (let ty = -160; ty <= 160; ty += 9) {
      for (let tx = -160; tx <= 160; tx += 9) {
        const f = w.fieldSample(tx, ty);
        const pipeline = w.biomeFromFields(f.e, f.temp, f.moist, tx, ty).id;
        const direct = w.rawTerrain(tx, ty);
        terrainChecks++;
        if (direct !== pipeline) {
          terrainBad++;
          if (terrainBad <= 5) { terrainSample = terrainSample + (tx + ',' + ty + ' direct=' + direct + ' pipeline=' + pipeline + '; '); }
        }
      }
    }

    // 2. Towns: biome matches the terrain under the settlement; tile is walkable.
    let towns = 0, townBadBiome = 0, townNotWalkable = 0, townSample = '';
    for (let ry = -16; ry <= 16; ry++) {
      for (let rx = -16; rx <= 16; rx++) {
        const t = w.townInRegion(rx, ry);
        if (!t) continue;
        towns++;
        if (w.rawTerrain(t.tx, t.ty) !== t.biome) {
          townBadBiome++;
          if (townBadBiome <= 5) { townSample = townSample + t.key + ' biome=' + t.biome + ' terrain=' + w.rawTerrain(t.tx, t.ty) + '; '; }
        }
        if (!(g.terrMult(t.x, t.y) > 0)) {
          townNotWalkable++;
          if (townNotWalkable <= 5) { townSample = townSample + t.key + '!walk; '; }
        }
      }
    }

    // 3. roadBetween symmetry under argument swap.
    let roadPairs = 0, roadSame = 0, roadDiff = 0, roadSample = '';
    const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
    for (let ry = -3; ry <= 3; ry++) {
      for (let rx = -3; rx <= 3; rx++) {
        for (let d = 0; d < dirs.length; d++) {
          const dx = dirs[d][0];
          const dy = dirs[d][1];
          const a = w.roadBetween(rx, ry, rx + dx, ry + dy);
          const b = w.roadBetween(rx + dx, ry + dy, rx, ry);
          roadPairs++;
          const bothNull = a === null && b === null;
          const samePoints = a !== null && b !== null && a.points.length === b.points.length &&
            a.points.every((p, i) => p.x === b.points[i].x && p.y === b.points[i].y);
          if (bothNull || samePoints) {
            roadSame++;
          } else {
            roadDiff++;
            if (roadDiff <= 5) { roadSample = roadSample + (rx + ',' + ry + '->' + (rx + dx) + ',' + (ry + dy) + '; '); }
          }
        }
      }
    }

    // 4. Errand anchors within 25 px of the matching plan anchor.
    let errandsChecked = 0, errandViolations = 0, errandSample = '';
    for (let i = 0; i < g.residents.length; i++) {
      const r = g.residents[i];
      if (r.townKey !== home.key) continue;
      if (!r.errands || r.errands.length <= 1) continue;
      const isCourier = r.def.role === 'courier';
      for (let e = 0; e < r.errands.length; e++) {
        const er = r.errands[e];
        const anchorKey = spotAnchor[er.spot];
        if (!anchorKey) continue; // 'home' and 'wild' have no plan anchor in the street loop
        const pa = plan[anchorKey];
        if (!pa) continue;
        errandsChecked++;
        let ok = Math.hypot(er.x - pa.x, er.y - pa.y) <= 25;
        if (!ok && isCourier && er.spot === 'gate') {
          // door-to-door courier errand: accept any house door within 25 px
          for (let h = 0; h < plan.houses.length; h++) {
            const door = plan.houses[h].door;
            if (door && Math.hypot(er.x - door.x, er.y - door.y) <= 25) { ok = true; break; }
          }
        }
        if (!ok) {
          errandViolations++;
          if (errandViolations <= 5) { errandSample = errandSample + r.def.name + ':' + er.spot + '(' + Math.round(er.x) + ',' + Math.round(er.y) + '); '; }
        }
      }
    }

    return {
      terrainChecks: terrainChecks, terrainBad: terrainBad, terrainSample: terrainSample,
      homeState: homeState,
      towns: towns, townBadBiome: townBadBiome, townNotWalkable: townNotWalkable, townSample: townSample,
      roadPairs: roadPairs, roadSame: roadSame, roadDiff: roadDiff, roadSample: roadSample,
      errandsChecked: errandsChecked, errandViolations: errandViolations, errandSample: errandSample,
    };
  })()`);

  log('terrain: ' + health.terrainChecks + ' tile checks, ' + health.terrainBad + ' mismatches ' + health.terrainSample);
  log('towns: ' + health.towns + ' found, ' + health.townBadBiome + ' bad biome, ' + health.townNotWalkable + ' not walkable ' + health.townSample);
  log('home: ' + JSON.stringify(health.homeState));
  log('roads: ' + health.roadSame + ' symmetric, ' + health.roadDiff + ' differ of ' + health.roadPairs + ' pairs ' + health.roadSample);
  log('errands: ' + health.errandsChecked + ' checked, ' + health.errandViolations + ' violations ' + health.errandSample);

  assert.equal(health.terrainBad, 0, 'rawTerrain must agree with fieldSample/biomeFromFields at every tile point');
  assert.ok(health.homeState.biomeMatches, 'Homeport biome must match the terrain under it');
  assert.ok(health.homeState.walkable, 'Homeport must sit on walkable land');
  assert.ok(health.homeState.spawnWalkable, 'the spawn tile must be walkable land');
  assert.equal(health.homeState.houses, health.homeState.pop, 'Homeport must have one house per resident');
  assert.equal(health.townBadBiome, 0, 'every town biome must match the terrain under the settlement');
  assert.equal(health.townNotWalkable, 0, 'every town tile must be walkable');
  assert.ok(health.towns > 20, 'expected more than 20 generated towns');
  assert.equal(health.roadDiff, 0, 'roadBetween must be symmetric under argument swap');
  assert.ok(health.errandsChecked > 0, 'expected multi-errand residents to check');
  assert.equal(health.errandViolations, 0, 'every errand anchor must sit within 25 px of its plan anchor');

  // 5. Save/load: hitchhiker directional goals must survive a round trip.
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const def = g.residents[0].def;
    g.movers = [{ def: def, fromKey: 'home', fromName: 'Homeport', toKey: 'coastal', toName: 'a coastal town', toGoal: 'coastal', acceptedAt: g.time, gift: {} }];
    g.moveOffer = { def: def, fromKey: 'home', fromName: 'Homeport', toKey: 'warmer', toName: 'somewhere warmer', toGoal: 'warmer', since: g.time };
    // Park in Homeport so the waiting offer is still in its offering town after the reload.
    g.v.x = g.world.homeTown.x; g.v.y = g.world.homeTown.y; g.parked = true; g.parkUntil = g.time + 999;
    g.save();
    globalThis.__wanderhausNoSave = true;
  })()`);
  await page.reload();
  await page.waitFor('window.__APP_READY__ === true');
  await page.pause(400);
  const goals = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    return { moverGoal: g.movers[0] ? g.movers[0].toGoal : null, offerGoal: g.moveOffer ? g.moveOffer.toGoal : null };
  })()`);
  log('goals after reload: ' + JSON.stringify(goals));
  assert.equal(goals.moverGoal, 'coastal', "hitchhiker mover's toGoal should survive save/load");
  assert.equal(goals.offerGoal, 'warmer', 'moveOffer toGoal should survive save/load');

  await screenshot('world-health.png');
}
