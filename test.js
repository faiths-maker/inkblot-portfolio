// node test.js  (needs Playwright). SITE=https://... tests a live copy instead. Checks layout at five sizes, the ink buttons, links, and the no-WebGL fallback.
const { chromium } = require('playwright');
const assert = require('assert');
const fs = require('fs');
const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml', woff2: 'font/woff2' };
const server = require('http').createServer((q, r) => {
  const file = q.url === '/site/' ? 'index.html' : q.url.replace(/^\/site\//, '');
  const known = types[file.split('.').pop()];
  if (!known || !fs.existsSync(`${__dirname}/${file}`)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': known }).end(fs.readFileSync(`${__dirname}/${file}`));
});
(async () => {
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  const url = process.env.SITE || `http://127.0.0.1:${server.address().port}/site/`; // a subfolder, as on GitHub Pages
  const sizes = [[320, 640], [390, 844], [768, 1024], [1440, 900], [1920, 1080]];
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--ignore-gpu-blocklist'] });
  const open = async (w, h, opts = {}) => {
    const page = await browser.newPage({ viewport: { width: w, height: h }, ...opts });
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    page.on('console', (m) => /error|warning/.test(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && page.errors.push(m.text()));
    await page.goto(url);
    return page;
  };
  await Promise.all(sizes.map(async ([w, h]) => {
    const p = await open(w, h, { reducedMotion: 'reduce' });
    await p.waitForSelector('html.gl');
    const wide = await p.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => !e.closest('.sr') && e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.tagName + '.' + e.className));
    assert.deepEqual(wide, [], `overflow at ${w}`);
    const ink = () => p.evaluate(() => document.querySelector('#hero-ink').toDataURL());
    const before = await ink();
    await p.click('text=Two faces');
    assert.match(await p.textContent('#answer'), /^People first/);
    assert.equal(await p.locator('[aria-pressed=true]').count(), 1);
    assert.notEqual(await ink(), before, 'the ink changes');
    const dead = await p.evaluate(() => [...document.querySelectorAll('a[href^="#"]')].filter((a) => !document.querySelector(a.getAttribute('href'))).length);
    assert.equal(dead, 0);
    assert.deepEqual(p.errors, []);
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${w}.png`, fullPage: true });
    await p.close();
  }));
  const p = await browser.newPage();
  await p.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return k === 'webgl' ? null : g.call(this, k, ...a); }; });
  await p.goto(url);
  await p.waitForTimeout(300);
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('h1')).opacity), '1', 'name is visible without WebGL');
  await browser.close();
  server.close();
  console.log('ok');
})().catch((e) => { console.error(e); process.exit(1); });
