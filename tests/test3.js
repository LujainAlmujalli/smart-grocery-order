const ROOT = require('path').resolve(__dirname, '..'); // the project folder (where index.html is)
// Orders, store rules, tracking, invoice, dashboard. Local mode + mocked Firebase.
const { chromium } = require('playwright');
const fs = require('fs');
let pass = 0, fail = 0;
const check = (n, ok, extra) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  ' + (extra || ''))); };
const T = ROOT + '/tests';
const FAKEWIN = () => {
  window.__wa = []; window.__opens = 0;
  window.open = u => { window.__opens++; window.__wa.push(u || ''); const w = {}; Object.defineProperty(w, 'location', { get() { return { set href(v) { window.__u = v; window.__wa.push(v); } }; } }); if (u) window.__u = u; return w; };
  window.print = () => { window.__printed = (window.__printed || 0) + 1; setTimeout(() => window.dispatchEvent(new Event('afterprint')), 30); };
  window.confirm = () => true;
};
// switch the store rules off (for tests about something else)
const NEUTRAL = () => { CONFIG.minOrder = 0; CONFIG.antiSpam = { honeypot: true, cooldownSec: 0, maxPerHour: 999 }; CONFIG.deliveryFee = 0; CONFIG.requireLocation = false; CONFIG.allowClosedOrders = true; CONFIG.branches.forEach(b => { delete b.lat; delete b.lng; }); renderAll(); };
async function addFirst(page, word) {
  await page.fill('#list', word); await page.click('[data-act=search]'); await page.waitForTimeout(400);
  await page.locator('.item [data-act=inc]').first().click();
}
async function fill(page, word = 'لبنة') {
  await addFirst(page, word);
  await page.click('#barBtn'); await page.waitForSelector('#overlay.open'); await page.waitForTimeout(450);
  await page.fill('#cName', 'لجين'); await page.fill('#cPhone', '0500000001'); await page.fill('#cAddr', 'حي الشفا');
}
const msgOf = async page => decodeURIComponent(((await page.evaluate(() => window.__u)) || '').split('text=')[1] || '');

(async () => {
  const br = await chromium.launch();

  /* ================= A. LOCAL MODE: order, admin, invoice ================= */
  {
    const ctx = await br.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage(); const errs = [];
    page.on('pageerror', e => errs.push(e.message)); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
    await page.goto('file://' + ROOT + '/tests/site/index.html'); await page.evaluate(FAKEWIN); await page.evaluate(NEUTRAL);
    await fill(page);
    check('consent hidden in local mode', await page.locator('#consentRow').isHidden());
    await page.fill('#cPhone', '12345'); await page.click('[data-act=send]'); await page.waitForTimeout(300);
    check('bad phone blocks sending', await page.locator('#donePart').isHidden() && await page.evaluate(() => !window.__u));
    await page.fill('#cPhone', '٠٥٠٠٠٠٠٠٠١');
    await page.setInputFiles('#photoFile', T + '/out/big.png'); await page.waitForSelector('.pthumb');
    const ph = await page.evaluate(() => state.photo);
    check('photo resized to jpeg under 600000 chars', /^data:image\/jpeg/.test(ph) && ph.length < 600000);
    await page.click('[data-act=send]'); await page.waitForSelector('#donePart:not([hidden])');
    check('one window opened', await page.evaluate(() => window.__opens) === 1);
    check('local: full message sent', (await msgOf(page)).includes('الطلبات:'));
    const o = await page.evaluate(() => JSON.parse(localStorage.orders_v1));
    check('order number is 4 digits', /^\d{4}$/.test(o[0].number), o[0].number);
    check('phone saved normalized', o[0].phone === '966500000001');
    check('order has subtotal, delivery fee, payment', o[0].subtotal > 0 && o[0].deliveryFee === 0 && o[0].payment === 'cash', JSON.stringify([o[0].subtotal, o[0].deliveryFee, o[0].payment]));
    check('one saved order with photo', o.length === 1 && !!o[0].photo && o[0].status === 'new');
    check('done link is a real wa.me link', (await page.getAttribute('#donePart a', 'href')).startsWith('https://wa.me/'));

    await page.waitForTimeout(800); // let the browser share its storage with the other page
    const ad = await ctx.newPage(); await ad.goto('file://' + ROOT + '/tests/site/admin.html'); await ad.evaluate(FAKEWIN);
    await ad.waitForSelector('.card');
    check('admin: demo note, order, phone and photo shown', await ad.locator('#demoNote').isVisible() && (await ad.innerText('.card')).includes('لجين') && (await ad.innerText('.card')).includes('0500000001') && await ad.locator('.thumb').count() === 1);
    check('admin: title count', (await ad.title()).startsWith('(1)'));
    await ad.click('[data-set=preparing]'); await ad.waitForTimeout(300);
    let w = await ad.evaluate(() => window.__wa); let wm = decodeURIComponent(w[0] || '');
    check('preparing opens WhatsApp to the customer with the message', w.length === 1 && wm.startsWith('https://wa.me/966500000001?text=') && wm.includes('جاري تجهيزه') && wm.includes('التوصيل قريباً'));
    // invoice: item 1 replaced by one of the customer's alternatives
    await ad.click('[data-tab=preparing]'); await ad.click('[data-set=invoice]');
    await ad.waitForSelector('#invModal');
    check('invoice window lists the item with 3 choices', await ad.locator('.ln .seg button').count() === 3);
    const before = await ad.innerText('#iTot');
    await ad.click('.ln [data-s=sub]');
    check('substitute shows pick list + name + price fields', await ad.locator('.ln select[data-f=pick]').count() === 1 && await ad.locator('.ln input[data-f=name]').count() === 1);
    await ad.click('#iSend'); await ad.waitForTimeout(200);
    check('empty substitute name is refused', (await ad.innerText('#iErr')).length > 0 && await ad.locator('#invModal').count() === 1);
    const optCount = await ad.locator('.ln select[data-f=pick] option').count();
    if (optCount > 2) await ad.selectOption('.ln select[data-f=pick]', { index: 1 }); else { await ad.fill('.ln input[data-f=name]', 'لبنة بديلة'); }
    await ad.fill('.ln input[data-f=price]', '7'); await ad.fill('.ln input[data-f=qty]', '2'); await ad.fill('#iFee', '5');
    check('invoice total recalculates (2 x 7 + 5 = 19)', (await ad.innerText('#iTot')).includes('19'), await ad.innerText('#iTot'));
    await ad.click('[data-iprint]'); await ad.waitForTimeout(150);
    check('print invoice: rows built, print called, page restored after', await ad.evaluate(() => window.__printed) === 1 && !(await ad.evaluate(() => document.body.classList.contains('pinv'))) && (await ad.evaluate(() => document.getElementById('invoicePrint').innerHTML)) === '');
    await ad.evaluate(() => { window.__wa = []; });
    await ad.click('#iSend'); await ad.waitForTimeout(300);
    w = await ad.evaluate(() => window.__wa); wm = decodeURIComponent(w[0] || '');
    check('invoice sent on WhatsApp with "جاري التوصيل", substitution and totals', wm.includes('فاتورة طلب #') && wm.includes('جاري التوصيل') && wm.includes('تم استبداله') && wm.includes('الإجمالي: 19 ريال') && wm.includes('التوصيل: 5 ريال'), wm);
    const so = await ad.evaluate(() => JSON.parse(localStorage.orders_v1)[0]);
    check('order moved to delivering with fulfil lines + final total', so.status === 'delivering' && so.fulfil.length === 1 && so.fulfil[0].s === 'sub' && so.finalTotal === 19, JSON.stringify([so.status, so.finalTotal]));
    await ad.click('[data-tab=delivering]');
    check('delivering tab shows the order and a "تم التسليم" button', await ad.locator('[data-set=done]').count() === 1);
    await ad.evaluate(() => { window.__wa = []; });
    await ad.click('[data-notify]');
    check('notify button resends the invoice text', decodeURIComponent((await ad.evaluate(() => window.__wa))[0] || '').includes('فاتورة طلب #'));
    await ad.click('[data-set=done]'); await ad.waitForTimeout(200);
    check('delivered order moves to done', (await ad.evaluate(() => JSON.parse(localStorage.orders_v1)[0].status)) === 'done');

    // live beep + XSS
    await page.click('[data-act=newOrder]'); await page.waitForTimeout(500);
    check('cart cleared after new order', await page.evaluate(() => Object.keys(state.cart).length) === 0);
    await page.evaluate(() => { const l = JSON.parse(localStorage.orders_v1); l.unshift({ ...l[0], id: 'Lx', number: '9999', status: 'new', createdAt: Date.now() }); localStorage.orders_v1 = JSON.stringify(l); });
    await ad.click('[data-view=orders]'); await ad.waitForTimeout(2500);
    check('admin: live order beeped', await ad.evaluate(() => window.__beeps) >= 1);
    await page.evaluate(() => {
      const l = JSON.parse(localStorage.orders_v1);
      l.unshift({ ...l[0], id: 'Lxss', number: '<img src=x onerror=window.__x=1>', name: '<b>x</b>', photo: 'javascript:alert(1)', status: 'new', createdAt: Date.now() });
      localStorage.orders_v1 = JSON.stringify(l);
      const s = JSON.parse(localStorage.sessions_v1 || '{}'); s.zz = { sid: 'zz', stage: 'cart', count: 1, total: 5, branch: '<svg onload=window.__x=2>', itemsText: '<img src=x onerror=window.__x=3>', searches: '<script>window.__x=4</script>', missing: '', blocker: null, updatedAt: Date.now() }; localStorage.sessions_v1 = JSON.stringify(s);
    });
    await ad.waitForTimeout(2500); await ad.click('[data-view=live]'); await ad.waitForTimeout(200);
    check('admin: no XSS from orders or visits, bad photo ignored', !(await ad.evaluate(() => window.__x)));
    check('no page errors (local)', errs.length === 0, errs.join('|'));
    await ctx.close();
  }

  /* ================= B. STORE RULES (real CONFIG) ================= */
  {
    const ctx = await br.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true, geolocation: { latitude: 24.7136, longitude: 46.6753 }, permissions: ['geolocation'] });
    const page = await ctx.newPage(); const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.goto('file://' + ROOT + '/tests/site/index.html'); await page.evaluate(FAKEWIN);
    // opening hours (pure function)
    const hrs = await page.evaluate(() => { const s = CONFIG.branches[0], b = CONFIG.branches[1]; return [hoursInfo(s, 12 * 60).open, hoursInfo(s, 30).open, hoursInfo(s, 7 * 60 + 59).open, hoursInfo(s, 8 * 60).open, hoursInfo(b, 30).open, hoursInfo(b, 2 * 60).open, hoursInfo(b, 9 * 60).open, hoursInfo(b, 23 * 60).open]; });
    check('hours: Shifa 8-24, Badr 9-01 (after midnight handled)', JSON.stringify(hrs) === JSON.stringify([true, false, false, true, true, false, true, true]), JSON.stringify(hrs));
    check('hours text in Arabic', await page.evaluate(() => hoursInfo(CONFIG.branches[0], 7 * 60).text) === 'مغلق الآن • يفتح 8 ص' && await page.evaluate(() => hoursInfo(CONFIG.branches[0], 12 * 60).text) === 'مفتوح الآن • حتى 12 ص');
    check('branch status line shows hours, fee and minimum', (await page.innerText('#bstatus')).includes('الحد الأدنى 50'));
    await page.evaluate(() => { window.riyadhMinutes = () => 12 * 60; renderBranchStatus(); });
    // small order -> minimum order
    await page.fill('#list', 'لبنة'); await page.click('[data-act=search]'); await page.waitForTimeout(400);
    await page.click('.item:has(.nm:has-text("لبنة المراعي سادة")):has(.sz:has-text("500")) [data-act=inc]');
    await page.click('#barBtn'); await page.waitForSelector('#overlay.open'); await page.waitForTimeout(450);
    await page.fill('#cName', 'لجين'); await page.fill('#cPhone', '0500000001'); await page.fill('#cAddr', 'حي الشفا');
    check('below minimum: notice with remaining amount', (await page.innerText('#gates')).includes('الحد الأدنى للطلب 50'));
    check('summary shows delivery fee line', (await page.innerText('#sums')).includes('التوصيل') && (await page.innerText('#sums')).includes('10'));
    check('free-delivery progress is shown', await page.locator('#gates .prog').count() === 1);
    await page.click('[data-act=send]'); await page.waitForTimeout(300);
    check('below minimum blocks sending', await page.evaluate(() => !window.__u && state.sending === false) && await page.locator('#donePart').isHidden());
    // location required
    await page.evaluate(() => { const i = Object.values(state.cart)[0]; i.qty = 12; renderCart(); });
    check('location required notice', (await page.innerText('#gates')).includes('حدد موقعك'));
    // outside the delivery area (central Riyadh is far from both branches)
    await page.click('#loc [data-act=locate]'); await page.waitForSelector('.locok');
    check('outside delivery area: notice with nearest branch and distance', (await page.innerText('#gates')).includes('خارج نطاق التوصيل'));
    await page.click('[data-act=send]'); await page.waitForTimeout(300);
    check('outside delivery area blocks sending', await page.evaluate(() => !window.__u));
    // inside Shifa while Badr is selected -> branch switches to Shifa
    await page.evaluate(() => changeBranch('badr'));
    await page.evaluate(() => { state.loc = { lat: 24.5710, lng: 46.7110, acc: 20 }; applyCoverage(true); renderLoc(); renderCart(); });
    check('location inside Shifa switches the branch to Shifa', await page.evaluate(() => state.branch) === 'shifa');
    check('inside area notice with distance', (await page.innerText('#gates')).includes('داخل نطاق توصيل فرع الشفا'));
    await page.evaluate(() => { state.loc = { lat: 24.5405, lng: 46.6305, acc: 20 }; applyCoverage(true); });
    check('location near Badr switches the branch to Badr', await page.evaluate(() => state.branch) === 'badr');
    await page.evaluate(() => { state.loc = { lat: 24.5710, lng: 46.7110, acc: 20 }; applyCoverage(true); renderCart(); });
    // closed branch
    await page.evaluate(() => { window.riyadhMinutes = () => 120; renderBranchStatus(); renderCart(); });
    check('closed branch: notice', (await page.innerText('#gates')).includes('مغلق الآن'));
    check('closed branch: hero pill shows closed', await page.locator('#bstatus .pill.shut').count() === 1);
    await page.click('[data-act=send]'); await page.waitForTimeout(300);
    check('closed branch blocks sending', await page.evaluate(() => !window.__u));
    // all good: open, big enough, inside area -> fee applies
    await page.evaluate(() => { window.riyadhMinutes = () => 12 * 60; renderCart(); });
    const gates = await page.innerText('#gates');
    check('no blocking notice when everything is fine', !gates.includes('⚠️'), gates);
    const tot = await page.evaluate(() => { const t = cartTotals(); return [t.total, t.fee, t.grand]; });
    check('fee added below free-delivery threshold', tot[1] === 10 && tot[2] === tot[0] + 10, JSON.stringify(tot));
    await page.evaluate(() => { Object.values(state.cart)[0].qty = 40; renderCart(); });
    check('free delivery above threshold', await page.evaluate(() => cartTotals().fee) === 0 && (await page.innerText('#sums')).includes('مجاني'));
    await page.evaluate(() => { Object.values(state.cart)[0].qty = 12; renderCart(); });
    // payment choice
    check('two payment methods shown, cash default', await page.locator('.payopt').count() === 2 && await page.locator('.payopt input:checked').getAttribute('value') === 'cash');
    await page.check('.payopt input[value=pos]');
    check('payment choice is remembered', await page.evaluate(() => state.pay === 'pos' && localStorage.pay === 'pos'));
    await page.click('[data-act=send]'); await page.waitForSelector('#donePart:not([hidden])');
    const m = await msgOf(page);
    check('message has payment, subtotal, fee and total', m.includes('الدفع: شبكة (مدى) عند الاستلام') && m.includes('المجموع:') && m.includes('التوصيل: 10 ريال') && m.includes('الإجمالي التقريبي:'), m);
    const o = await page.evaluate(() => JSON.parse(localStorage.orders_v1)[0]);
    check('saved order: payment, fee and total consistent', o.payment === 'pos' && o.deliveryFee === 10 && o.total === o.subtotal + 10 && o.branch === 'الشفا', JSON.stringify([o.payment, o.deliveryFee, o.total, o.subtotal]));
    check('saved order carries structured alternatives', Array.isArray(o.items[0].alts));
    // visit tracking (local store of visits)
    const s = await page.evaluate(() => Object.values(JSON.parse(localStorage.sessions_v1 || '{}')));
    check('one anonymous visit recorded, no name or phone', s.length === 1 && !JSON.stringify(s[0]).includes('لجين') && !JSON.stringify(s[0]).includes('500000001'));
    check('visit reached "ordered" with the order number', s[0].stage === 'ordered' && s[0].orderNumber === o.number, JSON.stringify(s[0]));
    check('visit has the search words and the blocked history', /لبنة/.test(s[0].searches));
    check('no page errors (rules)', errs.length === 0, errs.join('|'));
    await ctx.close();
  }

  /* ================= C. BLOCKER + MISSING WORDS TRACKED ================= */
  {
    const ctx = await br.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto('file://' + ROOT + '/tests/site/index.html'); await page.evaluate(FAKEWIN);
    await page.evaluate(() => { window.riyadhMinutes = () => 12 * 60; });
    await page.fill('#list', 'لبنة سوشي'); await page.click('[data-act=search]'); await page.waitForTimeout(300);
    await page.locator('.item [data-act=inc]').first().click();
    await page.click('#barBtn'); await page.waitForTimeout(450);
    await page.click('[data-act=send]'); await page.waitForTimeout(500);
    let s = await page.evaluate(() => Object.values(JSON.parse(localStorage.sessions_v1 || '{}'))[0]);
    check('visit records the blocker "min_order" and stage blocked', s && s.stage === 'blocked' && s.blocker === 'min_order', JSON.stringify(s));
    check('visit records words that had no result', s && s.missing.includes('سوشي'), JSON.stringify(s && s.missing));
    check('visit lists the cart items', s && s.itemsText.includes('×1') && s.count === 1);
    // admin shows it in abandoned after 30 minutes, and in insights
    await page.evaluate(() => { const a = JSON.parse(localStorage.sessions_v1); Object.values(a).forEach(x => x.updatedAt = Date.now() - 45 * 60000); localStorage.sessions_v1 = JSON.stringify(a);
      const l = [{ id: 'Lold', number: '1111', status: 'done', branch: 'الشفا', name: 'قديم', phone: '966500000001', address: 'x', items: [], subtotal: 10, deliveryFee: 0, total: 10, saved: 0, createdAt: Date.now() - 100 * 86400000 }, { id: 'Lnew', number: '2222', status: 'done', branch: 'الشفا', name: 'جديد', phone: '966500000001', address: 'x', items: [], subtotal: 30, deliveryFee: 10, total: 40, saved: 0, createdAt: Date.now() - 2 * 86400000 }];
      localStorage.orders_v1 = JSON.stringify(l); });
    const ad = await ctx.newPage(); await ad.goto('file://' + ROOT + '/tests/site/admin.html'); await ad.evaluate(FAKEWIN);
    await ad.waitForSelector('[data-view=aband]');
    check('abandoned count badge = 1', (await ad.innerText('[data-view=aband]')).includes('1'));
    await ad.click('[data-view=aband]');
    const txt = await ad.innerText('#view');
    check('abandoned card shows reason, items and search words', txt.includes('ما وصل الحد الأدنى') && txt.includes('لبنة') && txt.includes('سوشي'), txt.slice(0, 300));
    await ad.click('[data-view=live]');
    check('not in the live list after 45 minutes', (await ad.innerText('#view')).includes('ما فيه أحد الحين'));
    await ad.click('[data-view=insights]');
    const ins = await ad.innerText('#view');
    check('insights: funnel, reasons, missing words, average order', ins.includes('الرحلة') && ins.includes('ما وصل الحد الأدنى') && ins.includes('سوشي') && ins.includes('متوسط الطلب'));
    await ad.selectOption('#purgeDays', '90'); await ad.click('#purgeBtn'); await ad.waitForTimeout(300);
    const left = await ad.evaluate(() => JSON.parse(localStorage.orders_v1).map(o => o.number));
    check('cleanup deletes the 100-day-old order only', JSON.stringify(left) === '["2222"]', JSON.stringify(left));
    check('cleanup message shows counts', (await ad.innerText('#purgeMsg')).includes('تم حذف 1 طلب'));
    await ctx.close();
  }

  /* ================= D. FIREBASE MODE (mocked service) ================= */
  {
    const ctx = await br.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
    await ctx.addInitScript(() => {
      const load = () => { try { return JSON.parse(localStorage.__mock || '{"orders":{},"sessions":{}}'); } catch (e) { return { orders: {}, sessions: {} }; } };
      let db = load(); const save = () => localStorage.__mock = JSON.stringify(db);
      const listeners = []; let user = null; const authL = [];
      window.__fail = false; window.__writes = []; window.__deleted = [];
      window.__setdb = s => { localStorage.__mock = s; db = load(); };
      window.__seed = (c, id, d) => { db = load(); db[c][id] = d; save(); };
      window.addEventListener('storage', () => { db = load(); listeners.forEach(f => f()); });
      const ts = () => ({ __ts: 1, toMillis: () => Date.now() });
      const docsOf = (c, wh) => Object.entries(db[c]).map(([id, d]) => ({ id, data: () => ({ ...d, createdAt: d.createdAt && d.createdAt.__ts ? ts() : d.createdAt, updatedAt: d.updatedAt && d.updatedAt.__ts ? ts() : d.updatedAt }), ref: { c, id }, raw: d }));
      const fsm = {
        getFirestore: () => ({}), collection: (d, c) => ({ c }), serverTimestamp: () => ({ __ts: 1 }),
        doc: (d, c, id) => ({ c, id }), query: (coll, ...q) => ({ c: coll.c, q }), orderBy: (f) => ({ o: f }), limit: n => ({ l: n }), where: (f, op, v) => ({ w: [f, op, v] }),
        Timestamp: { fromMillis: v => ({ ms: v }) },
        setDoc: async (ref, data, opts) => {
          if (window.__fail) throw Object.assign(new Error('x'), { code: 'unavailable' });
          window.__writes.push({ c: ref.c, id: ref.id, data: JSON.parse(JSON.stringify(data)), merge: !!(opts && opts.merge) });
          if (ref.c === 'orders' && db.orders[ref.id]) throw Object.assign(new Error('denied'), { code: 'permission-denied' }); // exists = update = not allowed for customers
          db[ref.c][ref.id] = opts && opts.merge ? { ...(db[ref.c][ref.id] || {}), ...JSON.parse(JSON.stringify(data)) } : JSON.parse(JSON.stringify(data));
          save(); listeners.forEach(f => f());
        },
        updateDoc: async (ref, patch) => { db[ref.c][ref.id] = { ...db[ref.c][ref.id], ...JSON.parse(JSON.stringify(patch)) }; window.__lastUpdate = patch; save(); listeners.forEach(f => f()); },
        onSnapshot: (q, cb) => { const f = () => cb({ docs: docsOf(q.c) }); listeners.push(f); f(); return () => {}; },
        getDocs: async q => { const w = q.q.find(x => x.w); const cut = w.w[2].ms; const field = w.w[0]; const ds = docsOf(q.c).filter(d => { const v = d.raw[field]; const m = v && v.__ts ? Date.now() : v; return m < cut; }); return { empty: !ds.length, size: ds.length, docs: ds }; },
        writeBatch: () => { const dels = []; return { delete: r => dels.push(r), commit: async () => { dels.forEach(r => { delete db[r.ref ? r.ref.c : r.c][r.ref ? r.ref.id : r.id]; window.__deleted.push(r.ref ? r.ref.id : r.id); }); save(); } }; }
      };
      const auth = {
        getAuth: () => ({}), onAuthStateChanged: (a, cb) => { authL.push(cb); cb(user); return () => {}; },
        signInWithEmailAndPassword: async (a, e, p) => { if (p !== 'right') throw Object.assign(new Error('x'), { code: 'auth/invalid-credential' }); user = { email: e }; authL.forEach(f => f(user)); },
        signOut: async () => { user = null; authL.forEach(f => f(null)); }
      };
      window.__FIREBASE_MODULES__ = { app: { initializeApp: () => ({}) }, fs: fsm, auth };
    });
    const page = await ctx.newPage(); const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.goto('file://' + T + '/fb/index.html'); await page.evaluate(FAKEWIN); await page.evaluate(NEUTRAL);
    await fill(page);
    check('firebase: consent row visible', await page.locator('#consentRow').isVisible());
    await page.setInputFiles('#photoFile', T + '/out/big.png'); await page.waitForSelector('.pthumb');
    await page.click('[data-act=send]');
    check('send blocked without consent', await page.locator('#donePart').isHidden() && await page.evaluate(() => window.__writes.filter(w => w.c === 'orders').length) === 0);
    await page.check('#consent');
    // make the first two numbers collide with an order that already exists (written from another tab, like real traffic)
    await page.evaluate(() => window.__seed('orders', '4242', { number: '4242' }));
    await page.evaluate(() => { window.__rnd = [3242, 3242, 3242, 6777]; const orig = crypto.getRandomValues.bind(crypto); crypto.getRandomValues = a => { if (a instanceof Uint32Array && a.length === 1 && window.__rnd.length) { a[0] = window.__rnd.shift(); return a; } return orig(a); }; });
    await page.click('[data-act=send]'); await page.click('[data-act=send]', { timeout: 300 }).catch(() => {});
    await page.waitForSelector('#donePart:not([hidden])');
    await page.waitForFunction(() => window.__writes.filter(w => w.c === 'orders').length >= 3, null, { timeout: 5000 }).catch(() => {});
    const writes = await page.evaluate(() => window.__writes.filter(w => w.c === 'orders'));
    const lastW = writes[writes.length - 1] || { id: '', data: {} };
    check('number taken -> database refuses -> retried until free', writes.length >= 2 && writes.slice(0, -1).every(w => w.id === '4242') && lastW.id === '7777', JSON.stringify(writes.map(w => w.id)));
    check('final order saved once, number = document name', lastW.data.number === '7777' && (await page.evaluate(() => Object.keys(JSON.parse(localStorage.__mock).orders).sort().join())) === '4242,7777');
    check('done panel shows the number the database accepted', (await page.innerText('#donePart')).includes('#7777'));
    const d = lastW.data;
    const rules = fs.readFileSync(ROOT + '/firestore.rules', 'utf8');
    const listOf = re => rules.match(re)[1].match(/'(\w+)'/g).map(s => s.slice(1, -1));
    const allowed = listOf(/orders[\s\S]*?keys\(\)\.hasOnly\(\[([^\]]*)\]/);
    const extra = Object.keys(d).filter(k => !allowed.includes(k));
    check('order keys all allowed by the rules (' + extra + ')', extra.length === 0);
    check('every key the rules allow is really sent (no accidental gaps)', allowed.filter(k => !(k in d)).length === 0, allowed.filter(k => !(k in d)).join());
    check('no undefined values', Object.values(d).every(v => v !== undefined) && d.items.every(i => Object.values(i).every(v => v !== undefined)));
    check('rule-like constraints on the order', d.status === 'new' && d.consent === true && d.name.length > 0 && d.address.length < 300 && d.items.length >= 1 && d.subtotal >= 0 && d.deliveryFee >= 0 && d.total >= 0 && d.payment.length <= 20 && d.photo.length < 700000 && /^9665[0-9]{8}$/.test(d.phone) && /^[0-9]{4,5}$/.test(d.number));
    check('createdAt is the server timestamp', !!d.createdAt.__ts);
    const msg = await msgOf(page);
    check('short message has the number, no item list', msg.includes('#7777') && !msg.includes('الطلبات:'));
    // visit records
    const sw = await page.evaluate(() => window.__writes.filter(w => w.c === 'sessions'));
    const sAllowed = listOf(/sessions[\s\S]*?keys\(\)\.hasOnly\(\[([^\]]*)\]/);
    check('visit writes happen (debounced) and stay few', sw.length >= 1 && sw.length <= 8, 'writes=' + sw.length);
    check('visit keys all allowed by the rules', sw.every(w => Object.keys(w.data).every(k => sAllowed.includes(k))), JSON.stringify(sw.map(w => Object.keys(w.data).filter(k => !sAllowed.includes(k)))));
    const last = sw[sw.length - 1].data;
    check('final visit write has every field, ordered and number', sAllowed.filter(k => k !== 'updatedAt' && !(k in last)).length === 0 && last.stage === 'ordered' && last.orderNumber === '7777', JSON.stringify(Object.keys(last)));
    check('visit id format valid for the rules', /^[a-z0-9]{12,24}$/.test(sw[0].id) && sw.every(w => w.data.sid === w.id) && sw.every(w => w.data.itemsText.length <= 600 && w.data.searches.length <= 300));
    check('visit has no personal data', !JSON.stringify(sw).includes('500000001') && !JSON.stringify(sw).includes('لجين'));
    // fallback when saving fails
    await page.click('[data-act=newOrder]'); await page.waitForTimeout(400);
    await page.evaluate(() => { window.__fail = true; }); await fill(page); await page.check('#consent');
    await page.click('[data-act=send]'); await page.waitForSelector('#donePart:not([hidden])');
    const m2 = await msgOf(page);
    check('save failure falls back to the full message (no number)', m2.includes('الطلبات:') && !/#\d{4}/.test(m2));
    check('no errors firebase page', errs.length === 0, errs.join('|'));
    await page.evaluate(() => { window.__fail = false; });
    // admin
    const ad = await ctx.newPage(); await ad.goto('file://' + T + '/fb/admin.html'); await ad.evaluate(FAKEWIN); await ad.evaluate(window_s => window.__setdb(window_s), await page.evaluate(() => localStorage.__mock));
    check('admin: login form shown, no panel', await ad.locator('#loginForm').isVisible() && await ad.locator('#panel').isHidden());
    await ad.fill('#em', 's@x.com'); await ad.fill('#pw', 'bad'); await ad.click('#loginForm button'); await ad.waitForTimeout(300);
    check('admin: bad password shows Arabic error', (await ad.innerText('#loginErr')).includes('غير صحيحة'));
        await ad.fill('#pw', 'right'); await ad.click('#loginForm button'); await ad.waitForSelector('.card');
    check('admin: sees the order #7777 after login', (await ad.innerText('#view')).includes('7777'));
    await ad.click('[data-set=preparing]'); await ad.waitForTimeout(200);
    check('admin: status update sends only {status}', JSON.stringify(await ad.evaluate(() => window.__lastUpdate)) === '{"status":"preparing"}');
    await ad.click('[data-tab=preparing]'); await ad.click('[data-set=invoice]'); await ad.waitForSelector('#invModal');
    await ad.click('[data-s=none]'); await ad.click('#iSend'); await ad.waitForTimeout(300);
    const up = await ad.evaluate(() => window.__lastUpdate);
    const uAllowed = listOf(/affectedKeys\(\)\.hasOnly\(\[([^\]]*)\]/);
    check('admin: invoice update only touches status, fulfil, finalTotal (rules)', Object.keys(up).every(k => uAllowed.includes(k)) && up.status === 'delivering' && up.fulfil.length >= 1 && typeof up.finalTotal === 'number', JSON.stringify(Object.keys(up)));
    check('admin: unavailable item is a ❌ line in the invoice text', decodeURIComponent((await ad.evaluate(() => window.__wa)).slice(-1)[0] || '').includes('غير متوفر'));
    await ad.click('[data-view=live]'); await ad.waitForTimeout(200);
    // seed an old visit + old order, then clean up
    await ad.evaluate(() => { const db = JSON.parse(localStorage.__mock); db.orders['5555'] = { number: '5555', status: 'done', createdAt: 1000, name: 'x', items: [], total: 1 }; db.sessions['oldsess000000'] = { sid: 'oldsess000000', updatedAt: 1000, stage: 'cart', count: 1, total: 5, branch: 'x', itemsText: '', searches: '', missing: '' }; localStorage.__mock = JSON.stringify(db); window.dispatchEvent(new Event('storage')); });
    await ad.click('[data-view=insights]'); await ad.click('#purgeBtn'); await ad.waitForTimeout(400);
    const del = await ad.evaluate(() => window.__deleted);
    check('cleanup deletes the old order and old visit through the database', del.includes('5555') && del.includes('oldsess000000') && !del.includes('7777'), JSON.stringify(del));
    await ad.click('#logout'); await ad.waitForTimeout(200);
    check('admin: logout hides panel', await ad.locator('#panel').isHidden());
    await ctx.close();
  }

  await br.close();
  console.log(`\n${pass}/${pass + fail} checks passed`); process.exit(fail ? 1 : 0);
})();
