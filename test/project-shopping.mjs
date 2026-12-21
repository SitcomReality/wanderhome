// M3 playtest: buy the missing materials for growth / frame / locomotion from the shared
// project card, atomically and in the right order, plus the ProjectCard icon tooltips in
// Workshop and HUD.
// Run: node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/project-shopping.mjs
//
// Covers:
//   - a non-first growth row keeps a disabled "Buy missing here" whose tooltip explains
//     that earlier project items come first (and the sim refuses it too);
//   - a first-position expansion with missing materials buys only the shortfall at this
//     town's prices and expands the deck atomically (coins spent = shortfall + item coins,
//     no bought materials left in the hold, ghost satisfied, project unarmed);
//   - frame and locomotion buy-and-build work the same way through the real primitives;
//   - an already-affordable growth item offers "Build here" and buys nothing;
//   - insufficient coins refuses atomically (nothing spent, item stays) and the refusal
//     shows in the Workshop, HUD and Supplies project cards;
//   - growth blocked by the envelope or frame support is refused/tooltipped up front;
//   - ProjectCard progress icons/rows carry native tooltips with resource name + have/need
//     in both the Workshop and HUD cards (and the item cost chip icons).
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
  const clickWorkshopBuy = async (index = 0) => {
    const clicked = await page.evaluate(`(() => {
      const b = document.querySelector('[data-workshop-root] [data-project-buy="${index}"]');
      b?.click();
      return !!b;
    })()`);
    await page.pause(320);
    return clicked;
  };

  // ---- dock at Homeport on a clean, deterministic purse/project ----
  const setup = await sim(`(() => {
    const g = window.__wanderhaus;
    const home = g.world.homeTown;
    g.legacyOn = false;
    g.parked = true; g.parkUntil = g.time + 1e9; g.av.idleT = 1e9;
    g.v.x = home.x; g.v.y = home.y; g.v.angle = 0; g.v.speed = 0;
    g.lastDockKey = ''; g.townT = 0;
    g.docked = home;
    if (!g.towns[home.key]) g.recordKnown(home);
    g.settings.autoSell = false;
    g.settings.returnWhenFull = false;
    for (const r of Object.keys(g.keep)) g.keep[r] = 0;
    g.townSat = {};
    g.coins = 800;
    for (const r of Object.keys(g.res)) g.res[r] = 0;
    g.project = { items: [], armed: false, paused: false };
    g.projectBlocked = null; g.lastPlaceError = null;
    for (const id of ['f_bone', 'f_wicker', 'f_living', 'sled', 'tracks']) if (!g.known.includes(id)) g.known.push(id);
    g.computeStats(); g.relocateDriver();
    return { key: home.key, w: g.gridW, h: g.gridH, frame: g.frame, loco: g.loco };
  })()`);
  await page.waitFor("window.__wanderhaus.nearTowns.some(t => t.key === 'home') && window.__wanderhaus.docked?.key === 'home'");
  assert.equal(setup.w, 6, 'the slice starts on the 6×4 home');
  assert.equal(setup.h, 4, 'the slice starts on the 6×4 home');
  assert.equal(setup.frame, 'f_timber', 'the slice starts on the timber frame');
  assert.equal(setup.loco, 'wheels', 'the slice starts on wheels');
  log('docked at Homeport: ' + JSON.stringify(setup));

  /** Reset purse, project and town saturation; add the given project ghosts in order. */
  const resetState = (items, { coins = 800, res = {} } = {}) => sim(`(() => {
    const g = window.__wanderhaus;
    g.coins = ${coins};
    for (const r of Object.keys(g.res)) g.res[r] = 0;
    for (const [r, n] of Object.entries(${JSON.stringify(res)})) g.res[r] = n;
    g.townSat = {};
    g.lastPlaceError = null;
    g.project = { items: [], armed: false, paused: false };
    g.projectBlocked = null;
    const added = [];
    for (const it of ${JSON.stringify(items)}) added.push(g.addProjectItem(it));
    return { added, items: g.project.items.map((i) => i.kind + ':' + i.id), w: g.gridW, h: g.gridH };
  })()`);

  /** Rebuild the 6×4 starter deck after a growth test so later prices start from 6×4. */
  const resetStarterDeck = () => sim(`(() => {
    const g = window.__wanderhaus;
    g.grid = new Array(g.grid.length).fill(null);
    g.gridRot = {}; g.gridFrom = {};
    g.gridW = 6; g.gridH = 4;
    g.setCell(4, 0, 'cockpit'); g.setCell(0, 0, 'bunk'); g.setCell(2, 0, 'crate'); g.setCell(5, 2, 'claw');
    g.gridFrom = { [g.cellIndex(4, 0)]: 'crafted', [g.cellIndex(0, 0)]: 'crafted', [g.cellIndex(2, 0)]: 'crafted', [g.cellIndex(5, 2)]: 'crafted' };
    g.edgeLayer = [
      { id: 'door', cell: g.cellIndex(2, 3), side: 's', from: 'crafted' },
      { id: 'window', cell: g.cellIndex(2, 0), side: 'n', from: 'crafted' },
    ];
    g.frame = 'f_timber'; g.loco = 'wheels';
    g.computeStats(); g.relocateDriver();
    g.harvs.length = 0; g.weapons.length = 0;
    return { w: g.gridW, h: g.gridH, frame: g.frame, loco: g.loco };
  })()`);

  /** Per-resource needs of the item at index 0, read from its cost chips (coins included). */
  const readCost = () => page.evaluate(`(() => {
    const row = document.querySelector('[data-workshop-root] [data-project-item="0"]');
    const cost = {};
    for (const el of row?.querySelectorAll('[data-cost-entry]') ?? []) {
      const key = el.getAttribute('data-cost-entry');
      const title = el.getAttribute('title') || '';
      const m = title.match(/^[^:]+:\\s*[^/]+?\\s*\\/\\s*([^/]+?)\\s*$/);
      if (!m) continue;
      const raw = m[1].replace(/,/g, '');
      const num = raw.endsWith('K') ? Number(raw.slice(0, -1)) * 1000 : Number(raw);
      if (Number.isFinite(num)) cost[key] = num;
    }
    return cost;
  })()`);

  /** Snapshot before a buy + the exact expected shortfall/total at this town's prices. */
  const planBuy = (cost) => page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const cost = ${JSON.stringify(cost)};
    const before = {
      coins: g.coins, res: { ...g.res }, w: g.gridW, h: g.gridH, frame: g.frame, loco: g.loco,
      items: g.project.items.map((i) => i.kind + ':' + i.id),
      armed: g.project.armed, paused: g.project.paused,
      trades: g.townMemory.home?.trades ?? 0,
      rep: g.townRep.home ?? 0,
      sat: g.townSat.home ? { ...g.townSat.home } : null,
      logLen: g.log.length,
    };
    const shortfall = {}; let buyCost = 0, qty = 0, itemCoins = 0;
    for (const [k, need] of Object.entries(cost)) {
      if (k === 'coins') { itemCoins = need; continue; }
      const short = Math.max(0, need - Math.floor(g.res[k] ?? 0));
      if (short > 0) { const unit = Math.ceil(g.buyPrice(g.docked, k)); shortfall[k] = { short, unit }; buyCost += short * unit; qty += short; }
    }
    return { before, shortfall, buyCost, qty, itemCoins, total: buyCost + itemCoins };
  })()`);

  const snapshot = () => page.evaluate(`(() => {
    const g = window.__wanderhaus;
    return {
      coins: g.coins, res: { ...g.res }, w: g.gridW, h: g.gridH, frame: g.frame, loco: g.loco,
      items: g.project.items.map((i) => i.kind + ':' + i.id),
      armed: g.project.armed, paused: g.project.paused,
      ownedFrames: g.ownedFrames.slice(), ownedLocos: g.ownedLocos.slice(),
      trades: g.townMemory.home?.trades ?? 0,
      rep: g.townRep.home ?? 0,
      sat: g.townSat.home ? { ...g.townSat.home } : null,
      lastPlaceError: g.lastPlaceError ?? null, blocked: g.projectBlocked ?? null,
      logTex: g.log.map((l) => l.msg).join('\\n'),
    };
  })()`);

  /**
   * Assertions shared by every atomic buy-and-build: the ghost is gone, the project is
   * unarmed, the coins spent are exactly the shortfall + the item's own coin cost, the
   * hold ends with exactly what it had minus the cost (bought units never linger), and the
   * town was charged once for the shortfall (or not at all when nothing was missing).
   */
  const assertAtomic = async (label, { plan, cost, after }) => {
    const { before, shortfall, qty, itemCoins, total } = plan;
    assert.equal(after.items.length, 0, label + ': the bought ghost leaves the project');
    assert.equal(after.armed, false, label + ': buying does not arm the project');
    assert.equal(after.paused, false, label + ': buying does not pause the project');
    assert.equal(after.lastPlaceError, null, label + ': success clears lastPlaceError');
    assert.equal(after.coins, before.coins - total, label + `: coins spent exactly the shortfall + item coins (${before.coins} -> ${after.coins}, expected -${total} = ${itemCoins} build + ${plan.buyCost} materials)`);
    for (const r of Object.keys(before.res)) {
      const need = cost[r] ?? 0;
      const short = shortfall[r]?.short ?? 0;
      const exp = need > 0 ? before.res[r] - need + short : before.res[r];
      assert.ok(Math.abs((after.res[r] ?? 0) - exp) < 1e-9, label + `: ${r} hold ends at ${exp} (began ${before.res[r]}, need ${need}, bought ${short}), got ${after.res[r]}`);
    }
    if (qty > 0) {
      assert.equal(after.trades - before.trades, qty, label + `: the town records one purchase of ${qty} missing units`);
      assert.equal(after.rep - before.rep, 1, label + ': one purchase adds one town reputation');
      assert.ok(after.sat, label + ': town saturation exists after buying');
      for (const r of Object.keys(shortfall)) assert.ok(after.sat[r] > 1, label + `: buying ${r} raises its town saturation`);
    } else {
      assert.equal(after.trades, before.trades, label + ': nothing was bought, so town trades are unchanged');
      assert.equal(after.rep, before.rep, label + ': nothing was bought, so town reputation is unchanged');
      assert.equal(after.sat, null, label + ': nothing was bought, so town saturation is untouched');
    }
  };

  await openWorkshop();
  await page.pause(400);
  assert.equal(await page.evaluate("!!document.querySelector('[data-workshop-root] [data-project-card]')"), true, 'the Workshop shows the shared project card');

  // ================================================================ 1. later rows come first
  {
    const reset = await resetState([{ kind: 'expand', id: 'w' }, { kind: 'alcove', id: 'alcove' }]);
    assert.deepEqual(reset.items, ['expand:w', 'alcove:alcove'], 'the project holds a growth row followed by an alcove row');
    await page.pause(300);
    const rows = await page.evaluate(`(() => {
      const card = document.querySelector('[data-workshop-root] [data-project-card]');
      const btn = (i) => {
        const b = card.querySelector('[data-project-buy="' + i + '"]');
        return b ? { text: (b.textContent || '').trim(), disabled: b.disabled, title: b.getAttribute('title'), wrapTitle: b.parentElement?.getAttribute('title') ?? null } : null;
      };
      return { zero: btn(0), one: btn(1), count: card.querySelectorAll('[data-project-item]').length, text: card.innerText };
    })()`);
    assert.equal(rows.count, 2, 'both growth rows are listed in the project card');
    assert.equal(rows.zero.disabled, false, 'the next row (index 0) offers an enabled Buy missing here');
    assert.equal(rows.zero.text, 'Buy missing here', 'the next growth row reads Buy missing here when it is not yet affordable');
    assert.ok(/Buy-and-build/.test(rows.zero.title || ''), 'the next-row tooltip explains buy-and-build (' + rows.zero.title + ')');
    assert.equal(rows.one.disabled, true, 'the later alcove row keeps a disabled Buy missing here (capability not hidden)');
    assert.equal(rows.one.text, 'Buy missing here', 'the later row still shows the button label');
    assert.ok(/Earlier project items come first/.test(rows.one.title || ''), 'the disabled row tooltip says earlier project items come first (' + rows.one.title + ')');
    assert.ok(/↑/.test(rows.one.title || ''), 'the disabled row tooltip mentions reordering with ↑');
    assert.ok(/Earlier project items come first/.test(rows.one.wrapTitle || ''), 'the disabled button wrapper repeats the tooltip for browsers without disabled-control titles');
    await screenshot(evidence('project-shopping-nonfirst-row.png'));

    // The sim agrees with the card: buying the later row directly is refused atomically.
    const refused = await sim(`(() => {
      const g = window.__wanderhaus;
      const before = { w: g.gridW, h: g.gridH, coins: g.coins, items: g.project.items.map((i) => i.kind + ':' + i.id), armed: g.project.armed };
      const r = g.buyMissingHere(1);
      return { r, before, after: { w: g.gridW, h: g.gridH, coins: g.coins, items: g.project.items.map((i) => i.kind + ':' + i.id), armed: g.project.armed }, lastPlaceError: g.lastPlaceError };
    })()`);
    assert.equal(refused.r.ok, false, 'buying a later growth row directly is refused');
    assert.ok(/Earlier project items come first/.test(refused.r.reason || ''), 'the refusal reads earlier-items-first (' + refused.r.reason + ')');
    assert.deepEqual(refused.after, refused.before, 'the refused later-row buy changes no deck, coins or project item');
    assert.equal(refused.lastPlaceError, refused.r.reason, 'the refusal is written to lastPlaceError for the card');
    log('1. later growth row: disabled + refused — ' + refused.r.reason);
  }

  // ================================================================ 2. growth buy-and-build
  {
    await resetState([{ kind: 'expand', id: 'w' }]);
    await page.pause(300);
    const cost = await readCost();
    assert.deepEqual(Object.keys(cost).sort(), ['coins', 'stone', 'wood'], 'the 6×4 width-expansion row prices coins, wood and stone (' + JSON.stringify(cost) + ')');
    assert.equal(cost.coins, 40, 'the first expansion costs 40 coins');
    const btn = await page.evaluate(`(() => { const b = document.querySelector('[data-workshop-root] [data-project-buy="0"]'); return { text: b?.textContent.trim(), title: b?.getAttribute('title'), disabled: b?.disabled }; })()`);
    assert.equal(btn.disabled, false, 'the growth row buy button is enabled while docked');
    assert.equal(btn.text, 'Buy missing here', 'a growth row with missing materials reads Buy missing here');
    assert.ok(/Buy-and-build/.test(btn.title || ''), 'the growth buy tooltip names buy-and-build (' + btn.title + ')');
    const plan = await planBuy(cost);
    assert.ok(plan.qty > 0, 'the hold is short of materials, so the shortfall is non-empty');
    await screenshot(evidence('project-shopping-growth-row.png'));
    const clicked = await clickWorkshopBuy(0);
    assert.equal(clicked, true, 'the Workshop growth Buy missing here button is clickable');
    const after = await snapshot();
    await assertAtomic('growth', { plan, cost, after });
    assert.equal(after.w, plan.before.w + 1, 'the width expansion builds immediately (+1 column)');
    assert.equal(after.h, plan.before.h, 'the height is unchanged by a width expansion');
    assert.ok(/Chassis expanded to 7×4/.test(after.logTex), 'the real Workshop expansion primitive ran and logged (' + after.logTex.split('\n').slice(-2).join(' | ') + ')');
    log(`2. growth atomic: w ${plan.before.w}->${after.w}, coins ${plan.before.coins}->${after.coins} (spent ${plan.total} = ${plan.itemCoins} build + ${plan.buyCost} materials), bought ${plan.qty} units`);
    await screenshot(evidence('project-shopping-growth-built.png'));
    // D7: a completed buy-and-build is construction, not an undoable design edit. Undo/Ctrl+Z
    // must not shrink the deck, refund the purchase or resurrect the ghost; buying + undoing
    // must also not leave the town's rep/trade side effects behind (a free prosperity pump).
    const undoAfterBuy = await sim(`(() => {
      const g = window.__wanderhaus;
      const root = document.querySelector('[data-workshop-root]');
      const before = { w: g.gridW, coins: g.coins, items: g.project.items.length, canUndo: root?.getAttribute('data-can-undo'), depth: root?.getAttribute('data-history-depth'), rep: g.townRep.home ?? 0, trades: g.townMemory.home?.trades ?? 0 };
      root?.querySelector('[data-undo]')?.click();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
      return { before, after: { w: g.gridW, coins: g.coins, items: g.project.items.length, rep: g.townRep.home ?? 0, trades: g.townMemory.home?.trades ?? 0 } };
    })()`);
    assert.equal(undoAfterBuy.before.canUndo, 'false', 'a completed buy-and-build is not undoable (data-can-undo false)');
    assert.equal(undoAfterBuy.before.depth, '0', 'a completed buy-and-build leaves no undo history entry');
    assert.equal(undoAfterBuy.after.w, undoAfterBuy.before.w, 'Undo/Ctrl+Z cannot shrink a bought-and-built expansion');
    assert.equal(undoAfterBuy.after.coins, undoAfterBuy.before.coins, 'Undo/Ctrl+Z cannot refund a completed purchase');
    assert.equal(undoAfterBuy.after.items, 0, 'Undo/Ctrl+Z cannot resurrect the bought ghost');
    assert.equal(undoAfterBuy.after.rep, undoAfterBuy.before.rep, 'Undo/Ctrl+Z leaves the town reputation as it was');
    assert.equal(undoAfterBuy.after.trades, undoAfterBuy.before.trades, 'Undo/Ctrl+Z leaves the town trade count as it was');
    // The expansion grew the deck to 7×4; rebuild the 6×4 starter so the later rows start
    // from the same prices (the chosen costs are deck-dependent by design).
    const starter = await resetStarterDeck();
    assert.equal(starter.w, 6, 'the starter deck is restored to 6×4 for the frame/loco/affordable checks');
    await page.pause(300);
  }

  // ================================================================ 2b. alcove buy-and-build (the other growth primitive)
  {
    await resetState([{ kind: 'alcove', id: 'alcove' }]);
    await page.pause(300);
    const cost = await readCost();
    assert.deepEqual(Object.keys(cost).sort(), ['coins', 'stone', 'wood'], 'the 6×4 alcove row prices coins, wood and stone (' + JSON.stringify(cost) + ')');
    assert.equal(cost.coins, 30, 'the first alcove costs 30 coins');
    const btn = await page.evaluate(`(() => { const b = document.querySelector('[data-workshop-root] [data-project-buy="0"]'); return { text: b?.textContent.trim(), title: b?.getAttribute('title'), disabled: b?.disabled }; })()`);
    assert.equal(btn.disabled, false, 'the alcove row buy button is enabled while docked');
    assert.equal(btn.text, 'Buy missing here', 'the alcove row with missing materials reads Buy missing here');
    assert.ok(/Buy-and-build/.test(btn.title || ''), 'the alcove buy tooltip names buy-and-build (' + btn.title + ')');
    const plan = await planBuy(cost);
    const clicked = await clickWorkshopBuy(0);
    assert.equal(clicked, true, 'the Workshop alcove Buy missing here button is clickable');
    const after = await snapshot();
    await assertAtomic('alcove', { plan, cost, after });
    assert.equal(after.w, plan.before.w + 1, 'the rear alcove builds immediately (+1 column)');
    assert.equal(after.h, plan.before.h, 'the alcove leaves the height unchanged');
    assert.ok(/rear wall moves back/.test(after.logTex), 'the real expandAlcove primitive ran and logged');
    log(`2b. alcove atomic: w ${plan.before.w}->${after.w}, coins ${plan.before.coins}->${after.coins} (spent ${plan.total} = ${plan.itemCoins} build + ${plan.buyCost} materials)`);
    const starter = await resetStarterDeck();
    assert.equal(starter.w, 6, 'the starter deck is restored after the alcove check');
    await page.pause(300);
  }

  // ================================================================ 3. frame buy-and-build
  {
    await resetState([{ kind: 'frame', id: 'f_bone' }]);
    await page.pause(300);
    const cost = await readCost();
    assert.deepEqual(Object.keys(cost).sort(), ['bone', 'rope'], 'the Bone Frame row prices bone and rope with no coins (' + JSON.stringify(cost) + ')');
    const plan = await planBuy(cost);
    const after = await (async () => {
      const clicked = await clickWorkshopBuy(0);
      assert.equal(clicked, true, 'the frame Buy missing here button is clickable');
      return snapshot();
    })();
    await assertAtomic('frame', { plan, cost, after });
    assert.equal(after.frame, 'f_bone', 'the frame is rebuilt as the Bone Frame immediately');
    assert.ok(after.ownedFrames.includes('f_bone'), 'the Bone Frame becomes owned');
    assert.ok(/Rebuilt the chassis as a Bone Frame/.test(after.logTex), 'the real buildFrame primitive ran and logged');
    log(`3. frame atomic: frame ${plan.before.frame}->${after.frame}, coins ${plan.before.coins}->${after.coins} (spent ${plan.total})`);
  }

  // ================================================================ 3b. an owned frame is a free build (no purchase)
  {
    await resetState([{ kind: 'frame', id: 'f_bone' }], { coins: 0 });
    await page.pause(300);
    const cost = await readCost();
    assert.deepEqual(cost, {}, 'an owned frame ghost has no cost chips (it is free)');
    const btn = await page.evaluate(`(() => { const b = document.querySelector('[data-workshop-root] [data-project-buy="0"]'); return { text: b?.textContent.trim(), title: b?.getAttribute('title'), disabled: b?.disabled }; })()`);
    assert.equal(btn.disabled, false, 'a free owned-frame ghost keeps a clickable button');
    assert.equal(btn.text, 'Build here', 'a free owned-frame ghost reads Build here');
    assert.ok(/already affordable/i.test(btn.title || ''), 'the free-build tooltip says it is already affordable');
    const before = await snapshot();
    assert.equal(before.coins, 0, 'the free-swap check starts with an empty purse');
    const clicked = await clickWorkshopBuy(0);
    assert.equal(clicked, true, 'the free Build here button is clickable');
    const after = await snapshot();
    assert.equal(after.frame, 'f_bone', 'the owned frame is fitted');
    assert.deepEqual(after.items, [], 'the free owned-frame ghost is satisfied');
    assert.equal(after.coins, before.coins, 'a free build spends no coins (0 -> 0)');
    assert.equal(after.trades, before.trades, 'a free build makes no town purchase');
    assert.equal(after.rep, before.rep, 'a free build adds no town reputation');
    assert.equal(after.sat, null, 'a free build leaves town saturation untouched');
    assert.equal(after.lastPlaceError, null, 'a free build clears lastPlaceError');
    assert.equal(after.armed, false, 'a free build does not arm the project');
    log('3b. owned frame free swap: frame=' + after.frame + ', coins=' + after.coins + ', no town purchase');
  }

  // ================================================================ 4. locomotion buy-and-build
  {
    await resetState([{ kind: 'loco', id: 'sled' }]);
    await page.pause(300);
    const cost = await readCost();
    assert.deepEqual(Object.keys(cost).sort(), ['resin', 'wood'], 'the Snow Runners row prices resin and wood with no coins (' + JSON.stringify(cost) + ')');
    const plan = await planBuy(cost);
    const clicked = await clickWorkshopBuy(0);
    assert.equal(clicked, true, 'the locomotion Buy missing here button is clickable');
    const after = await snapshot();
    await assertAtomic('loco', { plan, cost, after });
    assert.equal(after.loco, 'sled', 'the locomotion is fitted immediately');
    assert.ok(after.ownedLocos.includes('sled'), 'Snow Runners become owned');
    assert.ok(/New locomotion: Snow Runners/.test(after.logTex), 'the real buildLoco primitive ran and logged');
    log(`4. loco atomic: loco ${plan.before.loco}->${after.loco}, coins ${plan.before.coins}->${after.coins} (spent ${plan.total})`);
  }

  // ================================================================ 5. already affordable = "Build here"
  {
    await resetState([{ kind: 'expand', id: 'w' }], { coins: 500, res: { wood: 28, stone: 34 } });
    await page.pause(300);
    const cost = await readCost();
    assert.deepEqual(cost, { coins: 40, wood: 28, stone: 34 }, 'the affordable row prices exactly 40 coins, 28 wood and 34 stone');
    const btn = await page.evaluate(`(() => { const b = document.querySelector('[data-workshop-root] [data-project-buy="0"]'); return { text: b?.textContent.trim(), title: b?.getAttribute('title'), disabled: b?.disabled }; })()`);
    assert.equal(btn.disabled, false, 'an affordable next growth item keeps a clickable button');
    assert.equal(btn.text, 'Build here', 'an already-affordable growth item is labelled Build here');
    assert.ok(/already affordable/i.test(btn.title || ''), 'the Build here tooltip says it is already affordable (' + btn.title + ')');
    const plan = await planBuy(cost);
    assert.equal(plan.qty, 0, 'nothing is missing from the hold');
    assert.equal(plan.total, 40, 'only the item coin cost remains to pay');
    await screenshot(evidence('project-shopping-affordable-row.png'));
    const clicked = await clickWorkshopBuy(0);
    assert.equal(clicked, true, 'the Build here button is clickable');
    const after = await snapshot();
    await assertAtomic('affordable', { plan, cost, after });
    assert.equal(after.w, plan.before.w + 1, 'the affordable expansion builds immediately without buying anything');
    assert.equal(after.coins, 460, 'only the 40-coin build cost is paid (500 -> 460)');
    assert.equal(after.res.wood, 0, 'the 28 wood aboard is consumed by the build');
    assert.equal(after.res.stone, 0, 'the 34 stone aboard is consumed by the build');
    log(`5. affordable: Build here produced w=${after.w}, coins 500->${after.coins}, no town purchase (sat=${after.sat})`);
    const starter = await resetStarterDeck();
    assert.equal(starter.w, 6, 'the starter deck is restored after the affordable expansion');
    await page.pause(300);
  }

  // ================================================================ 6. insufficient coins refuses atomically
  {
    await resetState([{ kind: 'expand', id: 'w' }], { coins: 10 });
    await page.pause(300);
    const cost = await readCost();
    const plan = await planBuy(cost);
    assert.ok(plan.total > 10, 'the full build + materials cost exceeds the 10 coins on hand (' + plan.total + ')');
    const btn = await page.evaluate(`(() => { const b = document.querySelector('[data-workshop-root] [data-project-buy="0"]'); return { text: b?.textContent.trim(), title: b?.getAttribute('title'), disabled: b?.disabled }; })()`);
    assert.equal(btn.disabled, false, 'an unaffordable buy stays clickable so it can explain the refusal');
    assert.equal(btn.text, 'Buy missing here', 'an unaffordable growth row still reads Buy missing here');
    const clicked = await clickWorkshopBuy(0);
    assert.equal(clicked, true, 'the refused Workshop buy button is clickable');
    const after = await snapshot();
    assert.deepEqual(after.items, plan.before.items, 'an insufficient-coins buy leaves the ghost in the project');
    assert.equal(after.w, plan.before.w, 'an insufficient-coins buy does not expand the deck');
    assert.equal(after.coins, plan.before.coins, 'an insufficient-coins buy spends no coins');
    assert.equal(after.armed, false, 'an insufficient-coins buy does not arm the project');
    assert.equal(after.trades, plan.before.trades, 'an insufficient-coins buy records no town trade');
    assert.equal(after.rep, plan.before.rep, 'an insufficient-coins buy adds no town reputation');
    for (const r of Object.keys(plan.before.res)) assert.equal(after.res[r], plan.before.res[r], 'an insufficient-coins buy leaves ' + r + ' untouched');
    assert.equal(after.blocked, null, 'an insufficient-coins buy leaves no project-blocked reason');
    assert.ok(/Not enough coins/.test(after.lastPlaceError || ''), 'the refusal is readable and mentions coins (' + after.lastPlaceError + ')');
    assert.ok(new RegExp('\\b' + plan.itemCoins + '\\b').test(after.lastPlaceError || ''), 'the refusal names the item coin cost (' + plan.itemCoins + ')');
    assert.ok(new RegExp('\\b' + plan.buyCost + '\\b').test(after.lastPlaceError || ''), 'the refusal names the materials cost (' + plan.buyCost + ')');
    assert.ok(/have 10/.test(after.lastPlaceError || ''), 'the refusal says what the player has (' + after.lastPlaceError + ')');
    const workshopErr = await page.evaluate(`(() => {
      const card = document.querySelector('[data-workshop-root] [data-project-card]');
      const e = card?.querySelector('[data-project-buy-error]');
      return { text: (e?.textContent || '').trim(), role: e?.getAttribute('role') ?? null, status: document.querySelector('[data-status-line]')?.textContent?.trim() ?? '' };
    })()`);
    assert.equal(workshopErr.text, after.lastPlaceError, 'the Workshop card shows the exact refusal under the item row');
    assert.equal(workshopErr.role, 'alert', 'the refusal is announced as an alert');
    await screenshot(evidence('project-shopping-insufficient-workshop.png'));

    // The same refusal must surface in the shared HUD card (actions return void there).
    await closeWorkshop();
    const hudBefore = await page.evaluate(`(() => { const c = document.querySelector('[data-surface="ink"] [data-project-card]'); return { card: !!c, btn: !!c?.querySelector('[data-project-buy="0"]'), error: c?.querySelector('[data-project-buy-error]')?.textContent?.trim() ?? null }; })()`);
    assert.equal(hudBefore.card, true, 'the HUD shows the shared project card');
    assert.equal(hudBefore.btn, true, 'the HUD card shows the growth row buy button while docked');
    assert.equal(hudBefore.error, null, 'the HUD card has no stale error before the click');
    await page.evaluate("document.querySelector('[data-surface=\"ink\"] [data-project-buy=\"0\"]')?.click()");
    await page.pause(320);
    const hudAfter = await page.evaluate(`(() => {
      const g = window.__wanderhaus;
      const c = document.querySelector('[data-surface="ink"] [data-project-card]');
      return { error: c?.querySelector('[data-project-buy-error]')?.textContent?.trim() ?? null, coins: g.coins, w: g.gridW, items: g.project.items.length, lastPlaceError: g.lastPlaceError };
    })()`);
    assert.equal(hudAfter.error, after.lastPlaceError, 'the HUD card surfaces the same failed-buy reason');
    assert.equal(hudAfter.coins, plan.before.coins, 'the HUD buy attempt also spent nothing');
    assert.equal(hudAfter.w, plan.before.w, 'the HUD buy attempt also left the deck alone');
    assert.equal(hudAfter.items, 1, 'the HUD buy attempt also left the ghost in the project');
    await screenshot(evidence('project-shopping-insufficient-hud.png'));

    // ...and in the Supplies modal card (Stores actions also refresh via void callbacks).
    await page.press('KeyI');
    await page.pause(400);
    const suppliesCard = await page.evaluate(`(() => { const c = [...document.querySelectorAll('[data-project-card]')].find((el) => el.closest('.fixed.inset-0')); return { found: !!c, btn: !!c?.querySelector('[data-project-buy="0"]') }; })()`);
    assert.equal(suppliesCard.found, true, 'Supplies renders the shared project card');
    assert.equal(suppliesCard.btn, true, 'Supplies offers the growth row buy button while docked');
    await page.evaluate(`(() => { const c = [...document.querySelectorAll('[data-project-card]')].find((el) => el.closest('.fixed.inset-0')); c?.querySelector('[data-project-buy="0"]')?.click(); })()`);
    await page.pause(320);
    const suppliesAfter = await page.evaluate(`(() => {
      const g = window.__wanderhaus;
      const c = [...document.querySelectorAll('[data-project-card]')].find((el) => el.closest('.fixed.inset-0'));
      return { error: c?.querySelector('[data-project-buy-error]')?.textContent?.trim() ?? null, coins: g.coins, w: g.gridW, items: g.project.items.length };
    })()`);
    assert.equal(suppliesAfter.error, after.lastPlaceError, 'the Supplies card surfaces the same failed-buy reason');
    assert.equal(suppliesAfter.coins, plan.before.coins, 'the Supplies buy attempt also spent nothing');
    assert.equal(suppliesAfter.w, plan.before.w, 'the Supplies buy attempt also left the deck alone');
    assert.equal(suppliesAfter.items, 1, 'the Supplies buy attempt also left the ghost in the project');
    await page.press('Escape');
    await page.pause(300);
    await openWorkshop();
    await page.pause(400);
    log('6. insufficient coins: atomic refusal in Workshop + HUD + Supplies — ' + after.lastPlaceError);
  }

  // ================================================================ 7. growth blocked is refused/tooltipped
  {
    // Envelope: a 14-wide home cannot grow a column.
    await resetStarterDeck();
    await resetState([{ kind: 'expand', id: 'w' }], { coins: 800 });
    await sim(`(() => { const g = window.__wanderhaus; g.gridW = 14; g.computeStats(); g.relocateDriver(); return g.gridW; })()`);
    await page.pause(300);
    const envBtn = await page.evaluate(`(() => { const b = document.querySelector('[data-workshop-root] [data-project-buy="0"]'); return { disabled: b?.disabled, title: b?.getAttribute('title'), wrapTitle: b?.parentElement?.getAttribute('title') ?? null }; })()`);
    assert.equal(envBtn.disabled, true, 'a growth row past the envelope shows a disabled buy button');
    assert.ok(/14×10 envelope/.test(envBtn.title || ''), 'the disabled tooltip explains the envelope (' + envBtn.title + ')');
    assert.ok(/14×10 envelope/.test(envBtn.wrapTitle || ''), 'the disabled wrapper repeats the envelope tooltip');
    const envRefused = await sim(`(() => {
      const g = window.__wanderhaus;
      const before = { w: g.gridW, coins: g.coins, items: g.project.items.length };
      const r = g.buyMissingHere(0);
      return { r, before, after: { w: g.gridW, coins: g.coins, items: g.project.items.length }, lastPlaceError: g.lastPlaceError, armed: g.project.armed };
    })()`);
    assert.equal(envRefused.r.ok, false, 'buying growth past the envelope is refused');
    assert.ok(/14×10 envelope/.test(envRefused.r.reason || ''), 'the envelope refusal is readable (' + envRefused.r.reason + ')');
    assert.deepEqual(envRefused.after, envRefused.before, 'the envelope refusal spends and changes nothing');
    assert.equal(envRefused.lastPlaceError, envRefused.r.reason, 'the envelope refusal rides on lastPlaceError');
    assert.equal(envRefused.armed, false, 'the envelope refusal does not arm the project');
    await resetStarterDeck();
    await page.pause(200);

    // Frame support: a wicker frame cannot carry growth past 96 tiles.
    await resetState([{ kind: 'expand', id: 'w' }], { coins: 800 });
    await sim(`(() => {
      const g = window.__wanderhaus;
      if (!g.ownedFrames.includes('f_wicker')) g.ownedFrames.push('f_wicker');
      g.frame = 'f_wicker'; g.gridW = 12; g.gridH = 8; g.computeStats(); g.relocateDriver();
      return { frame: g.frame, w: g.gridW, h: g.gridH };
    })()`);
    await page.pause(300);
    const supBtn = await page.evaluate(`(() => { const b = document.querySelector('[data-workshop-root] [data-project-buy="0"]'); return { disabled: b?.disabled, title: b?.getAttribute('title'), wrapTitle: b?.parentElement?.getAttribute('title') ?? null }; })()`);
    assert.equal(supBtn.disabled, true, 'a growth row past frame support shows a disabled buy button');
    assert.ok(/Wicker Frame can only carry 96 tiles/.test(supBtn.title || ''), 'the disabled tooltip explains frame support (' + supBtn.title + ')');
    assert.ok(/this home would need 104/.test(supBtn.title || ''), 'the support tooltip names the tiles the growth would need (' + supBtn.title + ')');
    assert.ok(/Wicker Frame can only carry 96 tiles/.test(supBtn.wrapTitle || ''), 'the disabled wrapper repeats the support tooltip');
    const supRefused = await sim(`(() => {
      const g = window.__wanderhaus;
      const before = { w: g.gridW, h: g.gridH, coins: g.coins, items: g.project.items.length, frame: g.frame };
      const r = g.buyMissingHere(0);
      return { r, before, after: { w: g.gridW, h: g.gridH, coins: g.coins, items: g.project.items.length, frame: g.frame }, lastPlaceError: g.lastPlaceError };
    })()`);
    assert.equal(supRefused.r.ok, false, 'buying growth past frame support is refused');
    assert.ok(/Wicker Frame can only carry 96 tiles/.test(supRefused.r.reason || ''), 'the support refusal is readable (' + supRefused.r.reason + ')');
    assert.deepEqual(supRefused.after, supRefused.before, 'the support refusal spends and changes nothing');
    assert.equal(supRefused.lastPlaceError, supRefused.r.reason, 'the support refusal rides on lastPlaceError');
    await resetStarterDeck();
    await page.pause(200);

    // Unknown blueprint: a known-but-unowned frame ghost whose blueprint is no longer known.
    await resetState([{ kind: 'frame', id: 'f_living' }], { coins: 800 });
    await sim(`(() => { const g = window.__wanderhaus; g.known = g.known.filter((id) => id !== 'f_living'); return g.known.includes('f_living'); })()`);
    await page.pause(300);
    const knownBtn = await page.evaluate(`(() => { const b = document.querySelector('[data-workshop-root] [data-project-buy="0"]'); return { disabled: b?.disabled, title: b?.getAttribute('title') }; })()`);
    assert.equal(knownBtn.disabled, true, 'a frame ghost whose blueprint is unknown shows a disabled buy button');
    assert.ok(/blueprint has not been found yet/.test(knownBtn.title || ''), 'the disabled tooltip explains the unknown blueprint (' + knownBtn.title + ')');
    const knownRefused = await sim(`(() => {
      const g = window.__wanderhaus;
      const before = { coins: g.coins, frame: g.frame, items: g.project.items.length };
      const r = g.buyMissingHere(0);
      return { r, before, after: { coins: g.coins, frame: g.frame, items: g.project.items.length }, lastPlaceError: g.lastPlaceError };
    })()`);
    assert.equal(knownRefused.r.ok, false, 'buying an unknown-blueprint frame is refused');
    assert.ok(/blueprint has not been found yet/.test(knownRefused.r.reason || ''), 'the unknown-blueprint refusal is readable (' + knownRefused.r.reason + ')');
    assert.deepEqual(knownRefused.after, knownRefused.before, 'the unknown-blueprint refusal spends and changes nothing');
    await sim(`(() => { const g = window.__wanderhaus; if (!g.known.includes('f_living')) g.known.push('f_living'); return true; })()`);
    log('7. growth blocked: envelope, support and unknown-blueprint refusals are readable and atomic');
  }

  // ================================================================ 7b. unexpected primitive failure rolls the purchase back
  {
    await resetState([{ kind: 'expand', id: 'w' }], { coins: 800 });
    await page.pause(300);
    const cost = await readCost();
    const plan = await planBuy(cost);
    // Simulate the primitive refusing after every precheck passed by shadowing g.expand
    // for one call; the purchase must be refunded and the town effects put back.
    const rb = await sim(`(() => {
      const g = window.__wanderhaus;
      g.expand = () => false;
      const before = {
        coins: g.coins, res: { ...g.res }, w: g.gridW, items: g.project.items.map((i) => i.kind + ':' + i.id),
        trades: g.townMemory.home?.trades ?? 0, rep: g.townRep.home ?? 0,
        sat: g.townSat.home ? { ...g.townSat.home } : null,
        journey: g.journey.length, townsVisited: g.stats.townsVisited,
      };
      let r;
      try { r = g.buyMissingHere(0); } finally { delete g.expand; }
      const after = {
        coins: g.coins, res: { ...g.res }, w: g.gridW, items: g.project.items.map((i) => i.kind + ':' + i.id),
        trades: g.townMemory.home?.trades ?? 0, rep: g.townRep.home ?? 0,
        sat: g.townSat.home ? { ...g.townSat.home } : null,
        journey: g.journey.length, townsVisited: g.stats.townsVisited,
        lastPlaceError: g.lastPlaceError,
      };
      return { r, before, after };
    })()`);
    assert.equal(rb.r.ok, false, 'an unexpected primitive refusal reports failure');
    assert.ok(/cannot (be built|grow)/i.test(rb.r.reason || ''), 'the unexpected primitive refusal reads clearly (' + rb.r.reason + ')');
    assert.equal(rb.after.coins, rb.before.coins, 'rollback refunds the full purchase (coins restored)');
    assert.deepEqual(rb.after.items, rb.before.items, 'rollback leaves the ghost in the project');
    assert.equal(rb.after.w, rb.before.w, 'rollback leaves the deck unchanged');
    for (const r of Object.keys(rb.before.res)) {
      assert.equal(rb.after.res[r], rb.before.res[r], 'rollback leaves ' + r + ' exactly as it was');
    }
    assert.equal(rb.after.trades, rb.before.trades, 'rollback restores the town trade count');
    assert.equal(rb.after.rep, rb.before.rep, 'rollback restores town reputation');
    assert.deepEqual(rb.after.sat, rb.before.sat, 'rollback restores town saturation');
    assert.equal(rb.after.journey, rb.before.journey, 'rollback restores the journey list');
    assert.equal(rb.after.townsVisited, rb.before.townsVisited, 'rollback restores the towns-visited stat');
    assert.equal(rb.after.lastPlaceError, rb.r.reason, 'the rollback refusal rides on lastPlaceError');
    log('7b. unexpected primitive failure rolled back: ' + rb.r.reason + ' (coins ' + plan.before.coins + ' -> ' + rb.after.coins + ')');
  }

  // ================================================================ 8. ProjectCard icon tooltips in Workshop + HUD (+ Supplies)
  {
    await resetState([{ kind: 'expand', id: 'w' }], { coins: 120, res: { wood: 10, stone: 5 } });
    await page.pause(350);
    const readTips = (scope) => page.evaluate(`(() => {
      const card = document.querySelector(${JSON.stringify(scope)});
      if (!card) return null;
      const row = (key) => {
        const el = card.querySelector('[data-project-row="' + key + '"]');
        const icon = el?.querySelector('svg');
        return {
          title: el?.getAttribute('title') ?? null,
          iconTitle: icon?.querySelector('title')?.textContent ?? null,
          iconAria: icon?.getAttribute('aria-label') ?? null,
          iconKind: icon?.getAttribute('data-resource') ?? icon?.getAttribute('data-icon') ?? null,
          progressTitle: el?.querySelector('[data-project-progress]')?.getAttribute('title') ?? null,
        };
      };
      const cost = (key) => {
        const el = card.querySelector('[data-project-item="0"] [data-cost-entry="' + key + '"]');
        const icon = el?.querySelector('svg');
        return { title: el?.getAttribute('title') ?? null, iconTitle: icon?.querySelector('title')?.textContent ?? null, iconKind: icon?.getAttribute('data-resource') ?? icon?.getAttribute('data-icon') ?? null };
      };
      return { wood: row('wood'), stone: row('stone'), coins: row('coins'), costWood: cost('wood'), costStone: cost('stone'), costCoins: cost('coins') };
    })()`);
    const checkTips = (label, t) => {
      assert.ok(t, label + ': the project card is present');
      assert.ok(/Wood: 10 aboard \/ 28 needed for the project \(18 still to gather\)/.test(t.wood.title || ''), label + ': the wood row title names Wood and have/need (' + t.wood.title + ')');
      assert.equal(t.wood.iconTitle, t.wood.title, label + ': the wood icon <title> repeats the row tooltip');
      assert.equal(t.wood.progressTitle, t.wood.title, label + ': the wood progress bar/tooltip repeats the row tooltip');
      assert.equal(t.wood.iconAria, 'Wood', label + ': the wood icon keeps Wood as its accessible name');
      assert.equal(t.wood.iconKind, 'wood', label + ': the wood icon still renders');
      assert.ok(/Stone: 5 aboard \/ 34 needed for the project \(29 still to gather\)/.test(t.stone.title || ''), label + ': the stone row title names Stone and have/need (' + t.stone.title + ')');
      assert.equal(t.stone.iconTitle, t.stone.title, label + ': the stone icon <title> repeats the row tooltip');
      assert.ok(/Coins: 120 in the purse \/ 40 needed for the project \(enough coins\)/.test(t.coins.title || ''), label + ': the coins row title names Coins and have/need (' + t.coins.title + ')');
      assert.equal(t.coins.iconTitle, t.coins.title, label + ': the coin icon <title> repeats the row tooltip');
      assert.equal(t.coins.iconAria, 'Coins', label + ': the coin icon keeps Coins as its accessible name');
      assert.equal(t.coins.iconKind, 'coin', label + ': the coin icon still renders');
      assert.ok(/Wood: 10 \/ 28/.test(t.costWood.title || ''), label + ': the item cost chip names Wood have/need (' + t.costWood.title + ')');
      assert.equal(t.costWood.iconTitle, t.costWood.title, label + ': the cost chip wood icon carries the same tooltip');
      assert.ok(/Stone: 5 \/ 34/.test(t.costStone.title || ''), label + ': the item cost chip names Stone have/need (' + t.costStone.title + ')');
      assert.equal(t.costStone.iconTitle, t.costStone.title, label + ': the cost chip stone icon carries the same tooltip');
      assert.ok(/Coins: 120 \/ 40/.test(t.costCoins.title || ''), label + ': the item cost chip names Coins have/need (' + t.costCoins.title + ')');
      assert.equal(t.costCoins.iconTitle, t.costCoins.title, label + ': the cost chip coin icon carries the same tooltip');
    };
    const workshopTips = await readTips('[data-workshop-root] [data-project-card]');
    checkTips('workshop', workshopTips);
    const headerTip = await page.evaluate(`(() => { const svg = document.querySelector('[data-workshop-root] [data-project-card] svg[data-icon="target"]'); return { title: svg?.querySelector('title')?.textContent ?? null, aria: svg?.getAttribute('aria-label') ?? null }; })()`);
    assert.equal(headerTip.title, 'Current build project', 'the Project header icon has a tooltip');
    assert.equal(headerTip.aria, 'Current build project', 'the Project header icon keeps an accessible name');
    await screenshot(evidence('project-shopping-tooltips-workshop.png'));

    await closeWorkshop();
    await page.pause(300);
    const hudTips = await readTips('[data-surface="ink"] [data-project-card]');
    checkTips('hud', hudTips);
    await screenshot(evidence('project-shopping-tooltips-hud.png'));

    await page.press('KeyI');
    await page.pause(400);
    const suppliesTips = await page.evaluate(`(() => {
      const card = [...document.querySelectorAll('[data-project-card]')].find((el) => el.closest('.fixed.inset-0'));
      if (!card) return null;
      const row = (key) => { const el = card.querySelector('[data-project-row="' + key + '"]'); return { title: el?.getAttribute('title') ?? null, iconTitle: el?.querySelector('svg title')?.textContent ?? null }; };
      return { wood: row('wood'), coins: row('coins') };
    })()`);
    assert.ok(suppliesTips, 'Supplies shows the shared project card');
    assert.equal(suppliesTips.wood.title, workshopTips.wood.title, 'the Supplies wood progress row tooltip matches the Workshop card');
    assert.equal(suppliesTips.wood.iconTitle, workshopTips.wood.iconTitle, 'the Supplies wood icon <title> matches the Workshop card');
    assert.equal(suppliesTips.coins.title, workshopTips.coins.title, 'the Supplies coins progress row tooltip matches the Workshop card');
    await page.press('Escape');
    await page.pause(300);
    log('8. ProjectCard tooltips verified in Workshop, HUD and Supplies');
  }

  await screenshot(evidence('project-shopping-final.png'));
  log('Project shopping scenario verified: order refusal, atomic growth/frame/loco buys, affordable build, coin refusal (Workshop/HUD/Supplies), blocked growth, icon tooltips');
}
