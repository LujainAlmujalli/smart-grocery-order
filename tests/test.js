const ROOT = require('path').resolve(__dirname, '..'); // the project folder (where index.html is)
const { chromium } = require('playwright');
const out = process.argv[2] || 'out';
const results = [];
const check = (name, ok, extra='') => { results.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? '  → ' + extra : '')); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'ar-SA' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
  await page.goto('file://' + ROOT + '/tests/site/index.html'); await page.evaluate(()=>{CONFIG.minOrder = 0; CONFIG.antiSpam = { honeypot: true, cooldownSec: 0, maxPerHour: 999 };CONFIG.deliveryFee=0;CONFIG.requireLocation=false;CONFIG.allowClosedOrders=true;CONFIG.branches.forEach(b=>{delete b.lat;delete b.lng});renderAll();});

  // ---------- layout ----------
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('no horizontal scroll on home', overflow <= 0, 'overflow=' + overflow);
  await page.screenshot({ path: `${out}/1-home.png` });

  // ---------- search triggers ----------
  await page.fill('#list', 'لبنة قشطة تفاح عصير');
  await page.press('#list', 'Enter');
  let groups = await page.locator('.group').count();
  check('Enter searches', groups === 4, 'groups=' + groups);
  check('Enter closes keyboard (textarea blurred)', await page.evaluate(() => document.activeElement.id !== 'list'));
  check('Enter does not insert a newline', !(await page.inputValue('#list')).includes('\n'));

  // blur auto-search: changed text searches, same text does not re-render
  await page.fill('#list', 'حليب بيض');
  await page.focus('#list');
  await page.evaluate(() => document.getElementById('list').blur());
  groups = await page.locator('.group').count();
  check('closing keyboard (blur) with new text searches', groups === 2, 'groups=' + groups);
  await page.evaluate(() => { document.getElementById('results').dataset.mark = 'x'; });
  await page.focus('#list');
  await page.evaluate(() => document.getElementById('list').blur());
  // results container is the same node; check its first group node was not rebuilt
  await page.evaluate(() => { window.__g = document.querySelector('.group'); });
  await page.focus('#list');
  await page.evaluate(() => document.getElementById('list').blur());
  check('blur with unchanged text does not search again', await page.evaluate(() => window.__g === document.querySelector('.group')));
  await page.fill('#list', '');
  await page.focus('#list');
  await page.evaluate(() => document.getElementById('list').blur());
  check('blur with empty text does not search', await page.locator('.group').count() === 2);

  // phone keyboards that send a line-break event
  await page.fill('#list', 'خبز');
  await page.evaluate(() => { const t = document.getElementById('list'); t.focus(); t.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertLineBreak', cancelable: true, bubbles: true })); });
  check('insertLineBreak event searches', await page.locator('.group h2').first().innerText().then(t => t.includes('خبز')));

  // search button still there and works
  await page.fill('#list', 'لبنة قشطة تفاح عصير');
  await page.click('[data-act=search]');
  check('search button works', await page.locator('.group').count() === 4);
  check('results appear after new search', await page.locator('#out.anim').count() === 1);
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/2-results.png` });

  // ---------- typo / duplicate ----------
  await page.fill('#list', 'معجون طماط');
  await page.click('[data-act=search]');
  check('typo "معجون طماط" → one product, no duplicate', await page.locator('.item').count() === 1);

  // ---------- cart ----------
  await page.fill('#list', 'لبنة قشطة تفاح عصير');
  await page.click('[data-act=search]');
  await page.click('.item >> nth=0 >> [data-act=inc]');
  await page.click('.item >> nth=3 >> [data-act=inc]');
  await page.click('.item >> nth=3 >> [data-act=inc]');
  check('animation class removed after quantity change (no re-flash)', await page.locator('#out.anim').count() === 0);
  check('bar shows with count', (await page.innerText('#barCount')).includes('(3)'));
  await page.screenshot({ path: `${out}/3-added.png` });

  await page.click('#barBtn');
  await page.waitForTimeout(450);
  check('cart opens', await page.locator('#overlay.open').count() === 1);
  check('body scroll locked while cart open', await page.evaluate(() => document.body.classList.contains('lock')));
  check('focus moved into the cart', await page.evaluate(() => document.activeElement.dataset.act === 'closeCart'));
  const sheetY = await page.evaluate(() => document.querySelector('.sheet').getBoundingClientRect().top);
  check('sheet fully slid up', sheetY < 844, 'top=' + Math.round(sheetY));

  // substitute flow
  await page.click('.citem >> nth=0 >> [data-v=sub]');
  const sel1 = page.locator('.citem >> nth=0 >> select[data-n="1"]');
  check('substitute shows first replacement list', await sel1.count() === 1);
  const opt1 = await sel1.locator('option').nth(1).getAttribute('value');
  await sel1.selectOption(opt1);
  const sel2 = page.locator('.citem >> nth=0 >> select[data-n="2"]');
  check('second replacement appears after first is chosen', await sel2.count() === 1);
  const opts2 = await sel2.locator('option').evaluateAll(os => os.map(o => o.value));
  check('second list excludes the first replacement', !opts2.includes(opt1));
  await sel2.selectOption({ index: 1 });
  await page.screenshot({ path: `${out}/4-cart.png` });

  // send → WhatsApp link
  await page.evaluate(() => { window.__opened = null; window.open = u => { const w = {}; let h=''; Object.defineProperty(w,'location',{get(){return {set href(v){window.__opened=v}}}}); if(u) window.__opened=u; return w; }; });
  await page.click('[data-act=send]');
  check('empty name/address blocks sending', await page.evaluate(() => window.__opened === null));
  await page.fill('#cName', 'لجين'); await page.fill('#cPhone','0500000001');
  await page.fill('#cAddr', 'الرياض، حي الشفا');
  await page.click('[data-act=send]');
  const url = await page.evaluate(() => window.__opened);
  check('opens wa.me link for the branch', !!url && url.startsWith('https://wa.me/966500000000?text='));
  const msg = decodeURIComponent((url || '').split('text=')[1] || '');
  console.log('---- WhatsApp message ----\n' + msg + '\n--------------------------');
  check('message has branch, name, address', msg.includes('فرع الشفا') && msg.includes('لجين') && msg.includes('حي الشفا'));
  check('message has per-item fallback lines', (msg.match(/↳ إذا ما توفر/g) || []).length === 2);
  check('first item shows two replacements', /استبدلوه بـ .*، وإذا ما توفر استبدلوه بـ /.test(msg));
  check('second item says do not bring', msg.includes('لا تجيبونه'));

  // escape closes
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  check('Escape closes cart and unlocks scroll', await page.locator('#overlay.open').count() === 0 && !(await page.evaluate(() => document.body.classList.contains('lock'))));

  // ---------- order again (survives reload) ----------
  await page.reload(); await page.evaluate(()=>{CONFIG.minOrder = 0; CONFIG.antiSpam = { honeypot: true, cooldownSec: 0, maxPerHour: 999 };CONFIG.deliveryFee=0;CONFIG.requireLocation=false;CONFIG.allowClosedOrders=true;CONFIG.branches.forEach(b=>{delete b.lat;delete b.lng});renderAll();});
  check('"order again" card shows after reload', await page.locator('.again').count() === 1);
  await page.click('[data-act=again]');
  await page.waitForTimeout(450);
  check('order again refills the cart and opens it', await page.locator('#overlay.open').count() === 1 && (await page.locator('.citem').count()) === 2);
  check('saved name remembered', (await page.inputValue('#cName')) === 'لجين');
  await page.keyboard.press('Escape');

  // ---------- branch stock ----------
  await page.click('[data-act=branch][data-id=badr]');
  await page.fill('#list', 'بيض');
  await page.click('[data-act=search]');
  const badrOut = await page.locator('.item.out').count();
  check('Badr branch: 30-egg tray shows as unavailable', badrOut === 1, 'out items=' + badrOut);

  // ---------- touch targets ----------
  await page.click('[data-act=branch][data-id=shifa]');
  await page.fill('#list', 'لبنة');
  await page.click('[data-act=search]');
  await page.click('.item >> nth=0 >> [data-act=inc]');
  const small = await page.evaluate(() => {
    const bad = [];
    document.querySelectorAll('.add,.stepper button,.chip,.btn,.sortbar button,.branches button').forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.width && r.height && (r.height < 38 || r.width < 38)) bad.push(el.className + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
    });
    return bad;
  });
  check('all main tap targets are at least 38px', small.length === 0, small.join(', '));
  check('stepper reads − n + (left to right)', await page.evaluate(() => { const s = document.querySelector('.stepper'); const [a, , c] = [...s.children]; return a.getBoundingClientRect().left < c.getBoundingClientRect().left && a.dataset.act === 'dec'; }));

  // ---------- motion ----------
  const motion = await page.evaluate(() => {
    const cs = e => getComputedStyle(document.querySelector(e));
    return { sheet: cs('.sheet').transitionDuration, bar: cs('.bar').transitionDuration, btn: cs('.btn').transitionDuration };
  });
  console.log('transition durations:', JSON.stringify(motion));
  check('all UI transitions are under 400ms', Object.values(motion).every(v => v.split(',').every(x => parseFloat(x) * (x.includes('ms') ? 1 : 1000) < 400)));

  check('no console errors', errors.length === 0, errors.join(' | '));

  // ---------- dark mode + reduced motion ----------
  const dark = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, colorScheme: 'dark', reducedMotion: 'reduce' });
  const dp = await dark.newPage();
  await dp.goto('file://' + ROOT + '/tests/site/index.html'); await dp.evaluate(()=>{CONFIG.minOrder = 0; CONFIG.antiSpam = { honeypot: true, cooldownSec: 0, maxPerHour: 999 };CONFIG.deliveryFee=0;CONFIG.requireLocation=false;CONFIG.allowClosedOrders=true;CONFIG.branches.forEach(b=>{delete b.lat;delete b.lng});renderAll();});
  await dp.fill('#list', 'لبنة قشطة');
  await dp.click('[data-act=search]');
  await dp.click('.item >> nth=0 >> [data-act=inc]');
  await dp.waitForTimeout(300);
  await dp.screenshot({ path: `${out}/5-dark.png` });
  check('reduced motion: animation shortened', await dp.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.item')).animationDuration) < 0.01));

  console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`);
  await browser.close();
})();
