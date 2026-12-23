const ROOT = require('path').resolve(__dirname, '..'); // the project folder (where index.html is)
// Fixes from the independent review
const { chromium } = require('playwright');
let pass = 0, fail = 0;
const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  ' + (x || ''))); };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 800 } });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto('file://' + ROOT + '/tests/site/index.html');
  // money in exact cents
  const r = await page.evaluate(() => {
    PRODUCTS.slice(0, 3).forEach((p, i) => { p.price = [3.4, 11.1, 3.3][i]; delete p.was; delete p.offer; });
    state.cart = {}; const q = [2, 3, 3];
    PRODUCTS.slice(0, 3).forEach((p, i) => { state.cart[p.id] = { ...newItem(p), qty: q[i] }; });
    const t = cartTotals(); return { total: t.total, grand: t.grand };
  });
  check('3.4x2 + 11.1x3 + 3.3x3 = exactly 50', r.total === 50, JSON.stringify(r));
  // cart survives a reload
  await page.evaluate(() => { state.cart = {}; const p = PRODUCTS[5]; state.cart[p.id] = { ...newItem(p), qty: 2 }; renderCart(); });
  await page.waitForTimeout(100);
  const saved = await page.evaluate(() => sessionStorage.getItem('cart'));
  await page.reload();
  check('cart restored after reload', (await page.evaluate(() => Object.keys(state.cart).length)) === 1, saved);
  // visit record keeps the same startedAt after a reload
  const a = await page.evaluate(() => { track({ stage: 'cart' }, true); return sessionStorage.getItem('sidAt'); });
  await page.reload(); await page.evaluate(() => track({ stage: 'cart' }, true));
  check('startedAt kept after reload', a && a === await page.evaluate(() => sessionStorage.getItem('sidAt')), a);
  // maxlength
  check('name/address have maxlength', await page.getAttribute('#cName', 'maxlength') === '80' && await page.getAttribute('#cAddr', 'maxlength') === '300');
  // admin survives broken orders
  const ad = await ctx.newPage(); const aerr = []; ad.on('pageerror', e => aerr.push(e.message));
  await ad.goto('file://' + ROOT + '/tests/site/admin.html');
  await ad.evaluate(() => { localStorage.orders_v1 = JSON.stringify([
    { id: 'a', number: '1111', status: 'new', branch: 'shifa', name: 'ok', phone: '966500000001', items: [{ name: 'x', qty: 1, price: 2 }], total: 2, createdAt: Date.now() },
    { id: 'b', number: '2222', status: 'new', branch: 'shifa', name: 'bad', items: [null], total: 1, createdAt: Date.now() },
    { id: 'c', number: '3333', status: 'new', branch: 'shifa', name: 'bad2', items: [{ qty: 'z', alts: 'x' }, { alts: [null] }], total: 1, createdAt: Date.now() }]); });
  await ad.reload(); await ad.waitForTimeout(600);
  const txt = await ad.evaluate(() => document.body.innerText);
  check('dashboard still lists the good order next to broken ones', txt.includes('1111') && !aerr.length, aerr.join('|'));
  check('no page errors on customer page', errs.length === 0, errs.join('|'));
  console.log(`\n${pass}/${pass + fail} checks passed`); await b.close();
})();
