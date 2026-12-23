const ROOT = require('path').resolve(__dirname, '..'); // the project folder (where index.html is)
// iPhone 14 Pro emulation (Chromium engine, WebKit unavailable here): anti-spam, privacy page, footer, presets
const { chromium, devices } = require('playwright');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  ' + (x || ''))); };
const NEUT = () => { CONFIG.minOrder = 0; CONFIG.deliveryFee = 0; CONFIG.requireLocation = false; CONFIG.allowClosedOrders = true; CONFIG.branches.forEach(b => { delete b.lat; delete b.lng; }); renderAll(); };
const FAKE = () => { window.__opens = 0; window.open = () => { window.__opens++; const w = {}; Object.defineProperty(w, 'location', { get() { return { set href(v) { window.__url = v; } }; } }); w.close = () => {}; return w; }; };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ ...devices['iPhone 14 Pro'], locale: 'ar-SA' });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  console.log('viewport', JSON.stringify(page.viewportSize()), (await page.evaluate(() => navigator.userAgent)).slice(0, 70));
  await page.goto('file://' + ROOT + '/tests/site/index.html'); await page.evaluate(FAKE); await page.evaluate(NEUT);
  check('page loads on the iPhone profile with store name', (await page.innerText('#storeName')) === 'سوبرماركت تجريبي');
  check('footer: privacy link + author credit', (await page.innerText('#foot')).includes('الخصوصية والشروط') && (await page.innerText('#foot')).includes('لجين المجلي'));
  check('no horizontal scroll at 393px', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await page.screenshot({ path: 'out/home.png' });
  await page.fill('#list', 'لبنة قشطة تفاح'); await page.press('#list', 'Enter'); await page.waitForTimeout(500);
  check('search finds products', (await page.innerText('#results')).includes('لبنة'));
  await page.evaluate(() => { state.cart = {}; const p = PRODUCTS[5]; state.cart[p.id] = { ...newItem(p), qty: 2 }; renderCart(); openCart(); });
  await page.fill('#cName', 'عميلة تجربة'); await page.fill('#cPhone', '0500000000'); await page.fill('#cAddr', 'حي تجريبي');
  const wide = () => page.evaluate(() => { const s = document.querySelector('.sheet'); return { sheet: s.scrollWidth - s.clientWidth, doc: document.documentElement.scrollWidth - window.innerWidth }; });
  const w1 = await wide();
  check('cart sheet does not scroll sideways', w1.sheet <= 1 && w1.doc <= 1, JSON.stringify(w1));
  await page.evaluate(() => { document.getElementById('cWeb').style.cssText = 'position:absolute;left:-9999px;width:1px;height:1px;opacity:0'; document.querySelector('.sheet').style.overflowX = 'auto'; });
  const w2 = await wide();
  console.log('(control: the old hidden field widens the sheet by', w2.sheet, 'px)');
  await page.evaluate(() => { document.getElementById('cWeb').style.cssText = 'position:absolute;width:0;height:0;padding:0;border:0;opacity:0;pointer-events:none'; document.querySelector('.sheet').style.overflowX = ''; });
  await page.screenshot({ path: 'out/cart.png' });
  // honeypot: a bot fills the hidden field
  await page.evaluate(() => { document.getElementById('cWeb').value = 'http://spam'; });
  await page.click('[data-act=send]'); await page.waitForTimeout(300);
  check('honeypot filled -> order refused', await page.evaluate(() => window.__opens) === 0 && await page.locator('#donePart').isHidden());
  await page.evaluate(() => { document.getElementById('cWeb').value = ''; });
  await page.click('[data-act=send]'); await page.waitForSelector('#donePart:not([hidden])');
  check('real customer: order goes through (1 WhatsApp window)', await page.evaluate(() => window.__opens) === 1);
  // second order right away -> cooldown
  await page.evaluate(() => { CONFIG.antiSpam.cooldownSec = 45; state.done = null; state.cart = {}; const p = PRODUCTS[6]; state.cart[p.id] = { ...newItem(p), qty: 1 }; renderCart(); });
  const wasDone = await page.evaluate(() => !!state.done);
  await page.click('[data-act=send]').catch(() => {}); await page.waitForTimeout(300);
  check('second order within 45 s -> cooldown message, nothing sent', await page.evaluate(() => window.__opens) === 1 && (await page.innerText('#toast')).includes('قبل شوي'), await page.innerText('#toast'));
  await page.evaluate(() => { CONFIG.antiSpam.cooldownSec = 0; CONFIG.antiSpam.maxPerHour = 1; });
  await page.click('[data-act=send]').catch(() => {}); await page.waitForTimeout(300);
  check('hourly limit -> refused', await page.evaluate(() => window.__opens) === 1 && (await page.innerText('#toast')).includes('الأقصى'), await page.innerText('#toast'));
  check('"wipe my data" does not reset the limit', await page.evaluate(() => { wipeMyData && wipeMyData(); return spamLog().length; }) === 1);
  // another place picker works on the iPhone profile (paste link fallback)
  await page.evaluate(() => { CONFIG.antiSpam.maxPerHour = 999; openCart(); renderLoc(); });
  await page.click('#loc [data-act=pickLoc]'); await page.fill('#pkLink', '24.5405,46.6301'); await page.click('#pkOk');
  check('"another place" works on the iPhone profile', await page.evaluate(() => state.loc && state.loc.manual && Math.abs(state.loc.lat - 24.5405) < 1e-6));
  // privacy page
  const pp = await ctx.newPage(); const perrs = []; pp.on('pageerror', e => perrs.push(e.message));
  await pp.goto('file://' + ROOT + '/tests/site/privacy.html'); const pt = await pp.innerText('body');
  check('privacy page: sections + store name', pt.includes('حقوقك') && pt.includes('شروط الطلب') && pt.includes('سوبرماركت تجريبي'));
  check('privacy page: reminds the store to fill its legal details', pt.includes('يكمل المتجر'));
  check('privacy page: retention + copyright', pt.includes('90') && pt.includes('لجين المجلي'));
  await pp.screenshot({ path: 'out/privacy.png', fullPage: false });
  check('privacy page no errors', perrs.length === 0, perrs.join('|'));
  // restaurant preset on the same engine (skipped when stores/restaurant.config.js is not in the project)
  if (require('fs').existsSync(ROOT + '/tests/rest/index.html')) {
    const rp = await ctx.newPage(); const rerrs = []; rp.on('pageerror', e => rerrs.push(e.message));
    await rp.goto('file://' + ROOT + '/tests/rest/index.html'); await rp.evaluate(NEUT);
    check('restaurant preset: name, tagline, placeholder from settings', (await rp.innerText('#storeName')) === 'مطعم تجريبي' && (await rp.innerText('#tagline')).includes('وجبتك') && (await rp.getAttribute('#list', 'placeholder')).includes('شاورما'));
    await rp.fill('#list', 'شاورما دجاج بطاطس بيبسي'); await rp.press('#list', 'Enter'); await rp.waitForTimeout(500);
    const found = await rp.evaluate(() => PRODUCTS.length);
    check('restaurant preset: menu loaded (49 items) and no errors', found === 49 && rerrs.length === 0, found + ' ' + rerrs.join('|'));
    await rp.screenshot({ path: 'out/restaurant.png' });
  } else console.log('SKIP restaurant preset: stores/restaurant.config.js is missing');
  check('no page errors (customer page)', errs.length === 0, errs.join('|'));
  console.log(`\n${pass}/${pass + fail} checks passed`); await b.close();
})();
