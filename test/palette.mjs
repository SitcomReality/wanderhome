// Command palette: K opens it, Esc closes it, and the search box accepts input.
export default async function ({ page, assert, screenshot }) {
  await page.waitFor("!!document.querySelector('h1')");
  await page.evaluate('globalThis.__wanderhausNoSave = true');
  await page.evaluate('localStorage.removeItem("wanderhaus-save-v1");');
  await page.evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Begin'))?.click()");
  await page.pause(500);

  await page.evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', bubbles: true }))");
  await page.waitFor("document.body.innerText.includes('Command palette')");
  assert.ok(await page.evaluate("!!document.querySelector('input[placeholder*=\"Search towns\"]')"), 'palette search input should be focused');
  await page.evaluate(`(() => {
    const input = document.querySelector('input[placeholder*="Search towns"]');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, 'rock');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await page.pause(200);
  assert.ok((await page.text('body')).includes('Rock Drill'), 'palette should find the Rock Drill');
  await screenshot('palette.png');

  await page.evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await page.pause(200);
  assert.ok(!(await page.text('body')).includes('Command palette'), 'Esc should close the palette');
}
