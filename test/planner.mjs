// Supplies project: add a growth ghost from the Workshop, see the same shared project
// card in the HUD and Supplies, and keep a per-resource collection limit through a
// close/reopen cycle.
export default async function ({ page, assert, screenshot, log }) {
  await page.waitFor("!!document.querySelector('h1')");
  await page.evaluate('globalThis.__wanderhausNoSave = true');
  await page.evaluate('localStorage.removeItem("wanderhaus-save-v1")');
  const href = await page.evaluate('location.href');
  await page.goto(href.split('?')[0] + '?debug=1&seed=mossy-teapot-42');
  await page.waitFor('window.__APP_READY__ === true');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Begin'))?.click()");
  await page.pause(400);

  // Open the Workshop and add one chassis-expansion ghost from the home inspector.
  await page.evaluate("document.querySelector('[data-hud=\"workshop\"]')?.click()");
  await page.waitFor("!!document.querySelector('[data-workshop-root]')");
  await page.pause(400);
  await page.evaluate("document.querySelector('[data-home]')?.click()");
  await page.waitFor("document.body.innerText.includes('Max 14×10')");
  const added = await page.evaluate("!!document.querySelector('[data-home-inspector] [data-add-project=\"expand:w\"]')");
  assert.equal(added, true, 'the home inspector offers Add to project for growth');
  await page.evaluate("document.querySelector('[data-home-inspector] [data-add-project=\"expand:w\"]')?.click()");
  await page.pause(200);
  const project = await page.evaluate(`(() => {
    const g = window.__wanderhaus;
    return { items: g.project.items.map((i) => ({ kind: i.kind, id: i.id })), armed: g.project.armed, gridW: g.gridW };
  })()`);
  assert.deepEqual(project.items, [{ kind: 'expand', id: 'w' }], 'the expansion ghost joins the project');
  assert.equal(project.armed, false, 'planning is free and does not arm Build');
  assert.equal(project.gridW, 6, 'the ghost does not grow the deck yet');
  const projectCard = await page.evaluate("document.querySelector('[data-workshop-root] [data-project-card]')?.innerText || ''");
  assert.ok(projectCard.includes('Chassis expansion'), 'the Workshop project card shows the expansion ghost');
  await screenshot('m3-planner-workshop.png');
  await page.evaluate("document.querySelector('[data-workshop-root] [data-workshop-close]')?.click()");
  await page.pause(200);

  // The same project card is on the world HUD without being docked.
  const hudCard = await page.evaluate("document.querySelector('[data-surface=\"ink\"] [data-project-card]')?.innerText || ''");
  assert.ok(hudCard.includes('Chassis expansion'), 'the HUD shows the same project card');
  assert.ok(!/\\bPlan\\b/.test(hudCard), 'the card never calls the project a Plan');

  // Open Supplies with the I hotkey; it works anywhere, not only in town.
  await page.press('KeyI');
  await page.waitFor("document.body.innerText.includes('Supplies')");
  await page.pause(200);
  const suppliesCards = await page.evaluate("[...document.querySelectorAll('[data-project-card]')].map((c) => c.innerText || '')");
  assert.ok(suppliesCards.some((t) => t.includes('Chassis expansion')), 'Supplies shows the same project card');
  const suppliesText = await page.text('body');
  assert.ok(suppliesText.includes('Project'), 'Supplies names the project');
  await screenshot('supplies-project.png');

  // Set a collection limit on the first resource row and verify it survives a reopen.
  await page.evaluate(`document.querySelector('input[placeholder="∞"]')?.focus()`);
  await page.type('5');
  await page.pause(100);
  const cap = await page.evaluate(`document.querySelector('input[placeholder="∞"]')?.value`);
  assert.equal(cap, '5', 'the collection limit should accept a number');

  await page.press('Escape');
  await page.pause(150);
  await page.press('KeyI');
  await page.waitFor("document.body.innerText.includes('Supplies')");
  await page.pause(150);
  const reopened = await page.evaluate(`document.querySelector('input[placeholder="∞"]')?.value`);
  assert.equal(reopened, '5', 'the collection limit should persist while the panel is closed');
  await screenshot('supplies-limit.png');

  // Removing the ghost puts the project card back to its empty state.
  assert.equal(await page.evaluate("!!document.querySelector('[data-project-remove=\"0\"]')"), true, 'Supplies offers Remove from project');
  await page.evaluate("document.querySelector('[data-project-remove=\"0\"]')?.click()");
  await page.pause(200);
  assert.equal(await page.evaluate('window.__wanderhaus.project.items.length'), 0, 'Remove from project clears the ghost');
  const empty = await page.evaluate("[...document.querySelectorAll('[data-project-card]')].map((c) => c.innerText || '').join('\\n')");
  assert.ok(/No project yet/i.test(empty), 'the project card returns to its empty state');
  log('expansion ghost, shared project card, and collection limit verified');
}
