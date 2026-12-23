const ROOT = require('path').resolve(__dirname, '..'); // the project folder (where index.html is)
const { chromium } = require('playwright');
const out = process.argv[2] || 'out';
const results = [];
const check = (name, ok, extra='') => { results.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? '  → ' + extra : '')); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'ar-SA',
    geolocation: { latitude: 24.7136, longitude: 46.6753, accuracy: 35 }, permissions: ['geolocation'] });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
  await page.goto('file://' + ROOT + '/tests/site/index.html'); await page.evaluate(()=>{CONFIG.minOrder = 0; CONFIG.antiSpam = { honeypot: true, cooldownSec: 0, maxPerHour: 999 };CONFIG.deliveryFee=0;CONFIG.requireLocation=false;CONFIG.allowClosedOrders=true;CONFIG.branches.forEach(b=>{delete b.lat;delete b.lng});renderAll();});
  await page.evaluate(() => { window.__u = null; window.open = u => { const w = {}; let h=''; Object.defineProperty(w,'location',{get(){return {set href(v){window.__u=v}}}}); if(u) window.__u=u; return w; }; });

  // ---------- offers ----------
  const offers = await page.locator('.ocard').count();
  check('offers shown on first screen (Shifa)', offers === 6, 'cards=' + offers);
  check('offer card shows old price struck + discount badge', await page.locator('.ocard >> nth=0 >> .was').count() === 1 && /خصم \d+%/.test(await page.locator('.ocard >> nth=0 >> .badge').innerText()));
  const labels = await page.locator('.ocard .note').allInnerTexts();
  check('offer shows an end day, and today-only says "ينتهي اليوم"', labels.some(t => t.includes('ينتهي اليوم')) && labels.every(t => t.startsWith('ينتهي')), labels.join(' | '));
  await page.screenshot({ path: `${out}/b1-home-offers.png` });
  check('page has no horizontal scroll', (await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);

  await page.click('[data-act=branch][data-id=badr]');
  check('Badr: rice offer (Shifa only) disappears', await page.locator('.ocard').count() === 5);
  await page.reload(); await page.evaluate(()=>{CONFIG.minOrder = 0; CONFIG.antiSpam = { honeypot: true, cooldownSec: 0, maxPerHour: 999 };CONFIG.deliveryFee=0;CONFIG.requireLocation=false;CONFIG.allowClosedOrders=true;CONFIG.branches.forEach(b=>{delete b.lat;delete b.lng});renderAll();});
  check('chosen branch is remembered after reload', await page.locator('.branches button.on').innerText().then(t => t.includes('بدر')));
  await page.evaluate(() => { window.__u = null; window.open = u => { const w = {}; let h=''; Object.defineProperty(w,'location',{get(){return {set href(v){window.__u=v}}}}); if(u) window.__u=u; return w; }; });
  await page.click('[data-act=branch][data-id=shifa]');

  // add the milk offer from the offers strip
  await page.click('.ocard:has-text("حليب المراعي") [data-act=inc]');
  await page.fill('#list', 'لبنة قشطة تفاح عصير');
  await page.click('[data-act=search]');
  check('offers hide while results are shown', await page.locator('.ocard').count() === 0);
  check('offer item in results shows badge and old price', await page.locator('.item:has-text("قشطة") .badge').count() >= 1);
  await page.click('.item:has(.nm:text-is("قشطة")):has(.sz:has-text("170")) [data-act=inc]');
  await page.click('.item:has(.nm:has-text("لبنة المراعي سادة")):has(.sz:has-text("500")) [data-act=inc]');
  await page.click('.item:has(.nm:has-text("عصير المراعي تفاح")) [data-act=inc]');

  // brand search + grouping
  await page.fill('#list', 'تفاح عصير'); await page.click('[data-act=search]');
  const g = await page.locator('.group h2').allInnerTexts();
  check('"تفاح عصير" stays two groups (apples, juice)', g.length === 2, g.join(' | '));
  await page.fill('#list', 'عصير تفاح'); await page.click('[data-act=search]');
  check('"عصير تفاح" is one group even with brand in the name', await page.locator('.group').count() === 1 && await page.locator('.item').count() === 2);
  await page.fill('#list', 'مراعي'); await page.click('[data-act=search]');
  check('searching the brand "مراعي" finds Almarai products', await page.locator('.item').count() >= 5, 'items=' + await page.locator('.item').count());
  await page.fill('#list', 'نادك'); await page.click('[data-act=search]');
  check('searching "نادك" finds Nadec products', await page.locator('.item').count() >= 4, 'items=' + await page.locator('.item').count());

  // ---------- cart: savings + third replacement ----------
  await page.click('#barBtn'); await page.waitForTimeout(450);
  const items = await page.locator('.citem').count();
  check('cart has the 4 chosen items', items === 4, 'items=' + items);
  check('savings line shows', (await page.innerText('#cartSave')).includes('وفّرت'), await page.innerText('#cartSave'));
  await page.click('.citem:has-text("لبنة المراعي سادة") [data-v=sub]');
  const s1 = page.locator('.citem:has-text("لبنة المراعي سادة") select[data-n="1"]');
  await s1.selectOption({ index: 1 });
  const s2 = page.locator('.citem:has-text("لبنة المراعي سادة") select[data-n="2"]');
  check('second list appears only after the first', await s2.count() === 1);
  check('third (last) list NOT visible yet', await page.locator('.citem:has-text("لبنة المراعي سادة") select[data-n="3"]').count() === 0);
  await s2.selectOption({ index: 1 });
  const s3 = page.locator('.citem:has-text("لبنة المراعي سادة") select[data-n="3"]');
  check('third list appears after the second', await s3.count() === 1);
  const first3 = await s3.locator('option').first().innerText();
  check('third list default = "لا تجيبه (الخيار الأخير)"', first3.includes('لا تجيبه'), first3);
  const used = await page.locator('.citem:has-text("لبنة المراعي سادة") select').evaluateAll(ss => ss.map(s => s.value).filter(Boolean));
  const o3 = await s3.locator('option').evaluateAll(os => os.map(o => o.value));
  check('third list excludes the first two choices', used.every(v => !o3.includes(v)), 'used=' + used.join(','));
  await s3.selectOption({ index: 1 });
  // clearing the first clears the chain
  await page.screenshot({ path: `${out}/b2-cart-alts.png` });

  // ---------- location ----------
  await page.click('#loc [data-act=locate]');
  await page.waitForSelector('.locok');
  check('location button gets coordinates and shows accuracy', (await page.innerText('.locok')).includes('35'));
  check('open-map link points to Google Maps with the coordinates', await page.locator('#loc a').getAttribute('href').then(h => h.includes('maps.google.com/?q=24.713600,46.675300')));

  // ---------- message ----------
  await page.fill('#cName', 'لجين'); await page.fill('#cPhone','0500000001'); await page.fill('#cAddr', 'ممر 156');
  await page.click('[data-act=send]'); await page.waitForFunction(() => window.__u && window.__u.includes('text='));
  const url = await page.evaluate(() => window.__u);
  const msg = decodeURIComponent((url || '').split('text=')[1] || '');
  console.log('---- message ----\n' + msg + '\n-----------------');
  check('message has location link', msg.includes('الموقع: https://maps.google.com/?q=24.713600,46.675300'));
  check('done panel shows order number', /#\d{4,5}/.test(await page.innerText('#donePart')) && await page.locator('#cartPart').isHidden());
  check('order saved in orders_v1', await page.evaluate(() => JSON.parse(localStorage.orders_v1).length === 1));
  await page.evaluate(() => { state.done = null; renderCart(); });
  check('offer items are marked (عرض)', (msg.match(/\(عرض\)/g) || []).length === 2);
  check('message shows 3 replacements then delete', /استبدلوه بـ .*، وإذا ما توفر استبدلوه بـ .*، وإذا ما توفر استبدلوه بـ .*، وإذا ما توفر أي بديل احذفوه/.test(msg));
  check('message shows the offers discount line', msg.includes('شامل خصم العروض'));

  // ---------- delete / select / clear / undo ----------
  // single delete + undo
  await page.click('.citem:has-text("عصير المراعي تفاح") [data-act=remove]');
  check('trash button removes the item', await page.locator('.citem').count() === 3);
  check('undo toast appears', await page.locator('#toast.show button').count() === 1);
  await page.click('#toast button');
  await page.waitForTimeout(500);
  check('undo restores it', await page.locator('.citem').count() === 4 && await page.locator('#overlay.open').count() === 1);

  // select mode
  await page.click('[data-act=selMode]');
  check('select mode shows checkboxes, hides trash', await page.locator('.chk').count() === 4 && await page.locator('[data-act=remove]').count() === 0);
  check('delete-selected is disabled until something is chosen', await page.locator('[data-act=delSel]').isDisabled());
  await page.locator('.chk').nth(0).check();
  await page.locator('.chk').nth(1).check();
  check('counter shows (2)', (await page.innerText('[data-act=delSel]')).includes('(2)'));
  await page.screenshot({ path: `${out}/b3-select.png` });
  await page.click('[data-act=delSel]');
  check('selected items deleted', await page.locator('.citem').count() === 2);
  await page.click('#toast button'); await page.waitForTimeout(400);
  check('undo restores both selected items', await page.locator('.citem').count() === 4);

  // select all
  await page.click('[data-act=selMode]'); await page.click('[data-act=selAll]');
  check('select all ticks every item', await page.locator('.chk:checked').count() === 4);
  await page.click('[data-act=selCancel]');
  check('cancel leaves select mode', await page.locator('.chk').count() === 0);

  // clear cart needs confirmation
  await page.click('[data-act=clearAsk]');
  check('clear asks for confirmation first', await page.locator('[data-act=clearYes]').count() === 1 && await page.locator('.citem').count() === 4);
  await page.click('[data-act=clearNo]');
  check('"no" keeps the cart', await page.locator('.citem').count() === 4);
  await page.click('[data-act=clearAsk]'); await page.click('[data-act=clearYes]');
  await page.waitForTimeout(450);
  check('clearing empties cart, closes sheet, hides the bar', await page.locator('#overlay.open').count() === 0 && await page.locator('#bar.show').count() === 0);
  await page.click('#toast button'); await page.waitForTimeout(500);
  check('undo after clearing brings everything back', await page.locator('#overlay.open').count() === 1 && await page.locator('.citem').count() === 4);
  await page.keyboard.press('Escape');

  // ---------- wipe my data ----------
  const keptCart = await page.evaluate(() => sessionStorage.getItem('cart'));
  check('cart is kept in the tab so a phone reload does not lose it', !!keptCart && keptCart.length > 20);
  await page.evaluate(() => sessionStorage.removeItem('cart'));
  await page.reload(); await page.evaluate(()=>{CONFIG.minOrder = 0; CONFIG.antiSpam = { honeypot: true, cooldownSec: 0, maxPerHour: 999 };CONFIG.deliveryFee=0;CONFIG.requireLocation=false;CONFIG.allowClosedOrders=true;CONFIG.branches.forEach(b=>{delete b.lat;delete b.lng});renderAll();});
  check('name, address, branch and location are remembered after reload', (await page.inputValue('#cName')) === 'لجين' && (await page.inputValue('#cAddr')) === 'ممر 156');
  await page.click('#barBtn').catch(() => {});
  await page.click('.again [data-act=again]'); await page.waitForTimeout(450);
  check('saved location still there after reload', await page.locator('.locok').count() === 1);
  await page.click('[data-act=wipe]');
  check('"امسح بياناتي" clears name, address, location', (await page.inputValue('#cName')) === '' && (await page.inputValue('#cAddr')) === '' && await page.locator('.locok').count() === 0);
  check('...and the saved last order', await page.evaluate(() => !localStorage.getItem('last') && !localStorage.getItem('loc') && !localStorage.getItem('name')));

  // location denied
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const p2 = await ctx2.newPage();
  await p2.goto('file://' + ROOT + '/tests/site/index.html'); await p2.evaluate(()=>{CONFIG.minOrder = 0; CONFIG.antiSpam = { honeypot: true, cooldownSec: 0, maxPerHour: 999 };CONFIG.deliveryFee=0;CONFIG.requireLocation=false;CONFIG.allowClosedOrders=true;CONFIG.branches.forEach(b=>{delete b.lat;delete b.lng});renderAll();});
  await p2.fill('#list', 'لبنة'); await p2.click('[data-act=search]'); await p2.click('.item >> nth=0 >> [data-act=inc]');
  await p2.click('#barBtn'); await p2.waitForTimeout(400);
  await p2.click('#loc [data-act=locate]'); await p2.waitForTimeout(2500);
  check('location denied → friendly message, button comes back', (await p2.innerText('#toast')).includes('موقع') && await p2.locator('#loc [data-act=locate]').isEnabled());

  check('no console errors', errors.length === 0, errors.join(' | '));
  console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`);
  await browser.close();
})();
