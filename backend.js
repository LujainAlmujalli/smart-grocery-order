/* backend.js: where orders and visits are saved.

   DEMO MODE (FIREBASE_CONFIG = null): everything is kept inside this browser only.
   Good for trying the pages. The store will NOT see orders made on a customer's phone.

   REAL MODE: paste your Firebase web config below (Firebase console > Project settings > Your apps > Web app).
   Then orders are saved in Cloud Firestore and the store reads them in admin.html.
   Also paste firestore.rules into Firestore > Rules and put the store's login email in it. */

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyA4SWqpMvzEQlNeKN_IsE3PsTTiNK-gLyI",
  authDomain: "smartgrocery-b4bd2.firebaseapp.com",
  projectId: "smartgrocery-b4bd2",
  storageBucket: "smartgrocery-b4bd2.firebasestorage.app",
  messagingSenderId: "758764773284",
  appId: "1:758764773284:web:83a1bd2325ee5ecca52b31"
};

// Protection against fake orders from scripts (reCAPTCHA through Firebase App Check). OPTIONAL, free:
//  1) Register the site at https://www.google.com/recaptcha/admin (type v3, domain lujainalmujalli.github.io)
//  2) Firebase console > Build > App Check > Apps > register the web app with reCAPTCHA v3 and the SECRET key
//  3) paste the SITE key between the quotes below, upload this file, test an order
//  4) only then, in App Check > Firestore, press Enforce. (Enforce before step 3 and every order is refused.)
const APPCHECK_SITE_KEY = '';
/* Example:
const FIREBASE_CONFIG = {
  apiKey: '...', authDomain: 'your-project.firebaseapp.com', projectId: 'your-project', appId: '...'
};
*/

const Backend = (() => {
  const FB_VERSION = '10.14.1';
  const real = !!FIREBASE_CONFIG;

  // Order numbers are short and easy to say on the phone: 4 digits (5 if the 4-digit ones are used up)
  function newNumber(len = 4) {
    const a = new Uint32Array(1);
    crypto.getRandomValues(a);
    const lo = Math.pow(10, len - 1), span = 9 * lo;
    return String(lo + (a[0] % span));
  }

  /* ---------------- demo mode: this browser only ---------------- */
  const KEY = 'orders_v1', SKEY = 'sessions_v1';
  const readKey = k => { try { return JSON.parse(localStorage.getItem(k) || (k === SKEY ? '{}' : '[]')); } catch (e) { return k === SKEY ? {} : []; } };
  const writeKey = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const read = () => readKey(KEY), write = l => writeKey(KEY, l);

  const local = {
    async saveOrder(order) {
      const rec = { ...order, id: 'L' + Date.now() + Math.random().toString(36).slice(2, 6), createdAt: Date.now() };
      let list = [rec, ...read()].slice(0, 30);
      if (!write(list)) {
        // storage is full (photos are big): keep the photo only on the newest order
        list = list.map((o, i) => i === 0 ? o : { ...o, photo: null });
        if (!write(list)) throw new Error('storage-full');
      }
      return { id: rec.id, number: rec.number };
    },
    subscribe(cb) {
      let last = null;
      const tick = () => { const s = localStorage.getItem(KEY) || '[]'; if (s !== last) { last = s; cb(read()); } };
      tick();
      const t = setInterval(tick, 1200);
      return () => clearInterval(t);
    },
    async updateOrder(id, patch) {
      const list = read(); const o = list.find(x => x.id === id);
      if (o) { Object.assign(o, patch); write(list); }
    },
    async saveSession(sid, data) {
      const all = readKey(SKEY);
      all[sid] = { ...(all[sid] || {}), ...data, sid, updatedAt: Date.now() };
      const keep = Object.entries(all).sort((a, b) => b[1].updatedAt - a[1].updatedAt).slice(0, 100);
      writeKey(SKEY, Object.fromEntries(keep));
    },
    subscribeSessions(cb) {
      let last = null;
      const tick = () => { const s = localStorage.getItem(SKEY) || '{}'; if (s !== last) { last = s; cb(Object.values(readKey(SKEY)).map(x => ({ ...x, id: x.sid }))); } };
      tick();
      const t = setInterval(tick, 1500);
      return () => clearInterval(t);
    },
    // Delete orders older than `days` days and old visits. Returns how many were removed.
    async purge(days) {
      const cut = Date.now() - days * 86400000;
      const list = read(), keep = list.filter(o => o.createdAt >= cut);
      write(keep);
      const all = readKey(SKEY), sc = Date.now() - 3 * 86400000; let s = 0;
      Object.keys(all).forEach(k => { if (all[k].updatedAt < sc) { delete all[k]; s++; } });
      writeKey(SKEY, all);
      return { orders: list.length - keep.length, sessions: s };
    },
    onAuth(cb) { setTimeout(() => cb({ email: 'demo' }), 0); return () => {}; },
    async login() {},
    async logout() {}
  };

  /* ---------------- real mode: Firebase ---------------- */
  // window.__FIREBASE_MODULES__ is only used by automated tests (to avoid calling the real service)
  async function modules() {
    if (modules.p) return modules.p;
    modules.p = (async () => {
      let app, fs, auth;
      if (window.__FIREBASE_MODULES__) ({ app, fs, auth } = window.__FIREBASE_MODULES__);
      else {
        const base = `https://www.gstatic.com/firebasejs/${FB_VERSION}/`;
        [app, fs, auth] = await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-firestore.js'), import(base + 'firebase-auth.js')]);
      }
      const a = app.initializeApp(FIREBASE_CONFIG);
      if (APPCHECK_SITE_KEY && !window.__FIREBASE_MODULES__) {
        try {
          const ac = await import(`https://www.gstatic.com/firebasejs/${FB_VERSION}/firebase-app-check.js`);
          ac.initializeAppCheck(a, { provider: new ac.ReCaptchaV3Provider(APPCHECK_SITE_KEY), isTokenAutoRefreshEnabled: true });
        } catch (e) { console.error('App Check', e); }
      }
      return { fs, auth, db: fs.getFirestore(a), au: auth.getAuth(a) };
    })();
    modules.p.catch(() => { modules.p = null; }); // a failed download must not be remembered: the next try starts again
    return modules.p;
  }

  const ms = v => v && v.toMillis ? v.toMillis() : (typeof v === 'number' ? v : Date.now());
  const toOrder = (id, d) => ({ ...d, id, createdAt: ms(d.createdAt) });
  const toSession = (id, d) => ({ ...d, id, updatedAt: ms(d.updatedAt) });

  const firebase = {
    // The order number is also the document name, so two orders can never share a number:
    // if a number is taken, the database refuses and we simply try another one.
    async saveOrder(order) {
      const { fs, db } = await modules();
      let lastErr;
      for (let attempt = 0; attempt < 8; attempt++) {
        const number = attempt === 0 && order.number ? order.number : newNumber(attempt < 6 ? 4 : 5);
        try {
          await fs.setDoc(fs.doc(db, 'orders', number), { ...order, number, createdAt: fs.serverTimestamp() });
          return { id: number, number };
        } catch (e) {
          lastErr = e;
          if (!/permission-denied|already-exists/.test((e && (e.code || e.message)) || '')) throw e;
        }
      }
      throw lastErr;
    },
    subscribe(cb, onError) {
      let off = () => {}, dead = false;
      modules().then(({ fs, db }) => {
        if (dead) return;
        const q = fs.query(fs.collection(db, 'orders'), fs.orderBy('createdAt', 'desc'), fs.limit(100));
        off = fs.onSnapshot(q, snap => cb(snap.docs.map(d => toOrder(d.id, d.data()))), err => onError && onError(err));
      }).catch(err => onError && onError(err));
      return () => { dead = true; off(); };
    },
    async updateOrder(id, patch) {
      const { fs, db } = await modules();
      await fs.updateDoc(fs.doc(db, 'orders', id), patch);
    },
    async saveSession(sid, data) {
      const { fs, db } = await modules();
      await fs.setDoc(fs.doc(db, 'sessions', sid), { ...data, sid, updatedAt: fs.serverTimestamp() }, { merge: true });
    },
    subscribeSessions(cb, onError) {
      let off = () => {}, dead = false;
      modules().then(({ fs, db }) => {
        if (dead) return;
        const q = fs.query(fs.collection(db, 'sessions'), fs.orderBy('updatedAt', 'desc'), fs.limit(300));
        off = fs.onSnapshot(q, snap => cb(snap.docs.map(d => toSession(d.id, d.data()))), err => onError && onError(err));
      }).catch(err => onError && onError(err));
      return () => { dead = true; off(); };
    },
    async purge(days) {
      const { fs, db } = await modules();
      // a 1-day safety margin: the rules compare with the server clock, this phone's clock may be a little ahead
      const oldDocs = async (coll, field, d) => {
        const cut = fs.Timestamp.fromMillis(Date.now() - (d + 1) * 86400000);
        let total = 0;
        for (let round = 0; round < 10; round++) { // up to 4000 per click
          const snap = await fs.getDocs(fs.query(fs.collection(db, coll), fs.where(field, '<', cut), fs.limit(400)));
          if (snap.empty) break;
          const batch = fs.writeBatch(db);
          snap.docs.forEach(x => batch.delete(x.ref));
          await batch.commit();
          total += snap.size;
          if (snap.size < 400) break;
        }
        return total;
      };
      return { orders: await oldDocs('orders', 'createdAt', days), sessions: await oldDocs('sessions', 'updatedAt', 3) };
    },
    onAuth(cb) {
      let off = () => {}, dead = false;
      modules().then(({ auth, au }) => { if (!dead) off = auth.onAuthStateChanged(au, cb); });
      return () => { dead = true; off(); };
    },
    async login(email, password) { const { auth, au } = await modules(); await auth.signInWithEmailAndPassword(au, email, password); },
    async logout() { const { auth, au } = await modules(); await auth.signOut(au); }
  };

  // Human-readable reason for a failure
  function explain(err) {
    const c = (err && (err.code || err.message)) || '';
    if (/permission-denied|insufficient/.test(c)) return 'ما عندك صلاحية. تأكد إن بريدك مكتوب في قواعد Firestore.';
    if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(c)) return 'البريد أو كلمة المرور غير صحيحة.';
    if (/too-many-requests/.test(c)) return 'محاولات كثيرة، انتظر شوي وجرب مرة ثانية.';
    if (/network|unavailable/.test(c)) return 'ما فيه اتصال بالإنترنت.';
    return 'صار خطأ غير متوقع.';
  }

  return { mode: real ? 'firebase' : 'local', newNumber, explain, ...(real ? firebase : local) };
})();
