const ROOT = require('path').resolve(__dirname, '..'); // the project folder (where index.html is)
const { chromium } = require('playwright');
let pass=0,fail=0; const check=(n,ok,x)=>{ok?pass++:fail++;console.log((ok?'PASS ':'FAIL ')+n+(ok?'':'  '+(x||'')));};
(async()=>{
  const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:390,height:800}});
  await ctx.route(/cdnjs|openstreetmap/, r=>r.abort());
  const page=await ctx.newPage(); const errs=[]; page.on('pageerror',e=>errs.push(e.message));
  await page.goto('file://' + ROOT + '/tests/site/index.html');
  const pl=await page.evaluate(()=>[parseLatLng('24.7136, 46.6753'),parseLatLng('https://www.google.com/maps/place/x/@24.5001,46.7002,17z/data'),parseLatLng('https://maps.google.com/?q=24.55,46.71'),parseLatLng('https://www.google.com/maps/place/x/data=!3d24.6!4d46.8'),parseLatLng('hello'),parseLatLng('99.1,46.7')]);
  check('link/coordinate parsing', pl[0].lat===24.7136&&pl[1].lng===46.7002&&pl[2].lat===24.55&&pl[3].lng===46.8&&pl[4]===null&&pl[5]===null, JSON.stringify(pl));
  await page.evaluate(()=>{state.cart={}; const p=PRODUCTS[5]; state.cart[p.id]={...newItem(p),qty:2}; renderCart(); openCart();});
  check('"another place" button shown before any location', await page.locator('#loc [data-act=pickLoc]').count()===1);
  await page.click('#loc [data-act=pickLoc]');
  check('picker opens', await page.locator('#picker').count()===1);
  await page.waitForSelector('#pkMap:has-text("تعذر")',{timeout:12000});
  check('map failure shows the paste-link fallback', true);
  await page.fill('#pkLink','https://www.google.com/maps/@24.5405,46.6301,17z');
  await page.click('#pkOk');
  const r=await page.evaluate(()=>({loc:state.loc,branch:state.branch,picker:!!document.getElementById('picker')}));
  check('chosen place saved as location (manual)', r.loc&&r.loc.lat===24.5405&&r.loc.manual===true&&!r.picker, JSON.stringify(r));
  check('location box now offers current/other/remove', await page.locator('#loc [data-act=locate]').count()===1&&await page.locator('#loc [data-act=pickLoc]').count()===1);
  check('branch follows the chosen place (Badr)', await page.evaluate(()=>branchObj().id)===await page.evaluate(()=>coverage(state.loc).best.b.id));
  const o=await page.evaluate(()=>buildOrder().loc);
  check('order carries the chosen coordinates', o&&o.lat===24.5405&&o.lng===46.6301, JSON.stringify(o));
  check('no page errors', errs.length===0, errs.join('|'));
  console.log(`\n${pass}/${pass+fail} checks passed`); await b.close();
})();
