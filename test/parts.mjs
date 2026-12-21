// Workstream 4 workshop catalogue: search, category chips, recently built/used,
// remembered view/filter, and contextual fitting selection on the workbench.
export default async function ({ page, assert, screenshot, log }) {
  await page.waitFor("!!document.querySelector('h1')");
  await page.evaluate('globalThis.__wanderhausNoSave = true');
  await page.evaluate('localStorage.removeItem("wanderhaus-save-v1");');
  const href = await page.evaluate('location.href');
  await page.goto(href.split('?')[0] + '?debug=1');
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Begin'))?.click()");
  await page.pause(400);

  // The 6×4 starter already has an interior bay; keep a known process part and a locker part.
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    if (!g.known.includes('smelter')) g.known.push('smelter');
    g.locker.plant = 1; g.lockerFrom.plant = 'gifted';
    g.recentParts = ['plant', 'smelter'];
    g.coins = 5000;
    // Put one smelter ghost in the project: the catalogue marks it "in project".
    for (let i = g.grid.length - 1; i >= 0; i--) {
      if (g.validSiteFor(i, 'smelter') && g.addProjectItem({ kind: 'module', id: 'smelter', site: i }).ok) break;
    }
  })()`);

  await page.press('KeyG');
  await page.waitFor("document.body.innerText.includes('Workshop')");
  await page.waitFor("!!document.querySelector('input[aria-label=\"Search parts\"]')");
  assert.equal(await page.evaluate("document.body.innerText.includes('My locker') && document.body.innerText.includes('Buildable') && document.body.innerText.includes('All designs')"), true, 'catalogue views are present');

  const setInput = async (value) => page.evaluate(`(() => {
    const el = document.querySelector('input[aria-label="Search parts"]');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  const clickText = async (text) => page.evaluate(`(() => {
    const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(text)});
    b?.click();
  })()`);
  const rowText = async (id) => page.evaluate(`document.querySelector('[data-part="${id}"]')?.innerText ?? ''`);

  // planned marker in the list
  assert.ok((await rowText('smelter')).includes('in project'), 'a project ghost is marked in the catalogue');

  // search
  await setInput('smelter');
  await page.pause(150);
  assert.ok(await page.evaluate("!!document.querySelector('[data-part=\"smelter\"]')"), 'search keeps the matching part');
  assert.equal(await page.evaluate("!!document.querySelector('[data-part=\"bunk\"]')"), false, 'search removes non-matching parts');
  await setInput('');
  await page.pause(150);

  // category chips
  await clickText('Comfort');
  await page.pause(150);
  assert.ok(await page.evaluate("!!document.querySelector('[data-part=\"bunk\"]')"), 'Comfort category shows comfort parts');
  assert.equal(await page.evaluate("!!document.querySelector('[data-part=\"smelter\"]')"), false, 'Comfort category hides process parts');
  await clickText('All categories');
  await page.pause(150);

  // recently built/used strip
  assert.equal(await page.evaluate("document.body.innerText.toLowerCase().includes('recently built / used')"), true, 'recent strip is shown');
  assert.ok(await page.evaluate("!!document.querySelector('[data-recent=\"plant\"]')"), 'recent part has a quick action');

  // Locker view + held part: the inspector replaces the catalogue until the hand is cleared.
  await page.evaluate("document.querySelector('[data-shelf=\"locker\"]')?.click()");
  await page.pause(150);
  assert.ok(await page.evaluate("!!document.querySelector('[data-part=\"plant\"]')"), 'My locker lists the owned part');
  await page.evaluate("document.querySelector('[data-part=\"plant\"]')?.click()");
  await page.pause(200);
  assert.ok((await page.text('body')).includes('Placing'), 'placing a locker part shows the workbench hint');
  assert.ok(await page.evaluate("!!document.querySelector('[data-inspector]')"), 'the inspector replaces the catalogue while a part is held');
  await page.evaluate("document.querySelector('canvas.cursor-pointer')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))");
  await page.pause(150);
  assert.equal((await page.text('body')).includes('Placing'), false, 'right-click cancels the persistent pick');
  await page.evaluate("document.querySelector('[data-shelf=\"buildable\"]')?.click()");
  await page.pause(150);

  // Contextual fitting: click the interior bay (1,1) on the 6×4 workbench.
  await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    const cv = document.querySelector('canvas.cursor-pointer');
    const p = window.__wanderhausDebug.workbenchPoint(1, 1);
    cv.dispatchEvent(new MouseEvent('click', { clientX: p.clientX, clientY: p.clientY, bubbles: true }));
  })()`);
  await page.pause(250);
  const focused = await page.text('body');
  assert.ok(focused.includes('Fitting at'), 'clicking an empty bay selects it as a fitting');
  assert.ok(focused.includes('bay'), 'the fitting banner names the cell');
  assert.ok((await rowText('claw')).includes('needs a rail'), 'an exterior part is labelled as not fitting an interior bay');
  assert.ok((await rowText('bunk')).includes('fits here'), 'a floor part is labelled as fitting an interior bay');
  const firstRow = await page.evaluate("document.querySelector('[data-part]')?.getAttribute('data-part')");
  assert.notEqual(firstRow, 'claw', 'parts that fit the bay are listed first');
  await screenshot('parts-fitting.png');
  await clickText('Clear fitting');
  await page.pause(150);
  assert.equal((await page.text('body')).includes('Fitting at'), false, 'the fitting selection can be cleared');

  // Remember view/search prefs across close/reopen.
  await setInput('smelter');
  await page.evaluate("document.querySelector('[data-shelf=\"locker\"]')?.click()");
  await page.pause(150);
  await page.evaluate('document.activeElement?.blur()');
  await page.press('Escape');
  await page.pause(200);
  await page.press('KeyG');
  await page.waitFor("document.body.innerText.includes('Workshop')");
  await page.waitFor("!!document.querySelector('input[aria-label=\"Search parts\"]')");
  assert.equal(await page.evaluate("document.querySelector('input[aria-label=\"Search parts\"]').value"), 'smelter', 'workshop search is remembered');
  assert.equal(await page.evaluate("(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.includes('My locker')); return b?.getAttribute('aria-pressed'); })()"), 'true', 'workshop view is remembered');
  log('parts catalogue verified');
}
