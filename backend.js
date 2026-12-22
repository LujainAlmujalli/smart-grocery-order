/* backend.js: where orders are saved.

   DEMO MODE (FIREBASE_CONFIG = null): orders are kept inside this browser only.
   Good for trying the pages. The store will NOT see orders made on a customer's phone.

   REAL MODE: paste your Firebase web config below (Firebase console > Project settings > Your apps > Web app).
   Then orders are saved in Cloud Firestore and the store reads them in admin.html.
   Also paste firestore.rules into Firestore > Rules and put the store's login email in it. */

// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyA4SWqpMvzEQlNeKN_IsE3PsTTiNK-gLyI",
  authDomain: "smartgrocery-b4bd2.firebaseapp.com",
  projectId: "smartgrocery-b4bd2",
  storageBucket: "smartgrocery-b4bd2.firebasestorage.app",
  messagingSenderId: "758764773284",
  appId: "1:758764773284:web:83a1bd2325ee5ecca52b31",
  measurementId: "G-11FMLZ9HL3"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);
*/

const Backend = (() => {
  const FB_VERSION = '10.14.1';
  const real = !!FIREBASE_CONFIG;
  // letters and digits that cannot be confused (no 0/O, 1/I), easy to read out loud
  const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  function newNumber() {
    const a = new Uint32Array(5);
    crypto.getRandomValues(a);
    return [...a].map(n => ALPHABET[n % ALPHABET.length]).join('');
  }

  /* ---------------- demo mode: this browser only ---------------- */
  const KEY = 'orders_v1';
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } };
  const write = list => { try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch (e) { return false; } };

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
    async setStatus(id, status) {
      const list = read(); const o = list.find(x => x.id === id);
      if (o) { o.status = status; write(list); }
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
      return { fs, auth, db: fs.getFirestore(a), au: auth.getAuth(a) };
    })();
    return modules.p;
  }

  const toOrder = (id, d) => ({ ...d, id, createdAt: d.createdAt && d.createdAt.toMillis ? d.createdAt.toMillis() : Date.now() });

  const firebase = {
    async saveOrder(order) {
      const { fs, db } = await modules();
      const ref = await fs.addDoc(fs.collection(db, 'orders'), { ...order, createdAt: fs.serverTimestamp() });
      return { id: ref.id, number: order.number };
    },
    subscribe(cb, onError) {
      let off = () => {}, dead = false;
      modules().then(({ fs, db }) => {
        if (dead) return;
        const q = fs.query(fs.collection(db, 'orders'), fs.orderBy('createdAt', 'desc'), fs.limit(200));
        off = fs.onSnapshot(q, snap => cb(snap.docs.map(d => toOrder(d.id, d.data()))), err => onError && onError(err));
      }).catch(err => onError && onError(err));
      return () => { dead = true; off(); };
    },
    async setStatus(id, status) {
      const { fs, db } = await modules();
      await fs.updateDoc(fs.doc(db, 'orders', id), { status });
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
