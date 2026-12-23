# Smart Order Page | نظام طلبات توصيل ذكي بالعربي

An Arabic, mobile-first ordering system for groceries, restaurants and cafés.

The customer types a whole shopping list in one line, for example `لبنة قشطة تفاح`, and picks from the matching products. The order reaches the store organized, on a staff dashboard and on WhatsApp.

> Working prototype. The products, prices and branch phone numbers are examples.

## Why I built it

Many local stores receive orders as messy WhatsApp messages, and staff lose time asking "which brand? how many? what address?". This page makes the order complete before it reaches the branch.

## For the customer

- Arabic list search that handles synonyms, letter variants (`لبنه` / `لبنة`) and single typos
- Ordered substitutes for each product: first, second, third, or "don't bring it"
- Current location or another place on the map, with the nearest branch chosen automatically
- Delivery area check, minimum order, delivery fee and opening hours for each branch
- Cash or card (mada) on delivery
- Right-to-left layout with dark mode
- One button that clears the customer's saved details from their device

## For the store

- Staff dashboard with login: new, preparing, delivering, delivered
- Invoice that records each item as available, substituted or unavailable, ready to print
- Ready-to-send WhatsApp messages for each stage
- Insights: searches with no results, abandoned carts and the reason they stopped

## Tech

- HTML, CSS and vanilla JavaScript, with no build step
- Firebase: Cloud Firestore and Authentication
- Leaflet for the map
- GitHub Pages for hosting

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Customer ordering page |
| `admin.html` | Staff dashboard |
| `store.config.js` | Store settings: name, branches, rules, products |
| `backend.js` | Saves and reads orders (Firebase, or browser-only demo mode) |
| `firestore.rules` | Database access rules |
| `privacy.html` | Privacy policy and terms |
| `tests/` | Automated browser tests |

## Security

- Database rules: customers can create an order but cannot read, change or delete any. Only the staff account can.
- Text entered by customers is escaped before it is shown.
- Fake-order protection: a hidden field, a 45-second wait between orders and a limit of 5 orders an hour per device. This stops accidental repeats and simple bots only.
- reCAPTCHA through Firebase App Check is prepared in `backend.js` but not active. It needs a site key.

## Tests

205 automated checks run in a real browser with Playwright. They cover search, cart, store rules, ordering, the staff dashboard, invoices and input safety. See [tests/README.md](tests/README.md).

## Try it locally

1. In `backend.js`, set `FIREBASE_CONFIG = null`. Orders then stay in your browser only.
2. Run `python3 -m http.server` in the project folder.
3. Open `http://localhost:8000` for the customer page and `http://localhost:8000/admin.html` for the dashboard.

## Set it up for a store

1. Edit `store.config.js`: store name, branches, delivery rules, products and legal details. Set `demo` to `false`.
2. Create a Firebase project and paste its web config into `backend.js`.
3. Create the staff account in Firebase Authentication.
4. Put the staff email in `firestore.rules` and publish the rules in the Firebase console.
5. Send a test order and move it through every stage before going live.

## License

© 2026 Lujain Almujalli. All rights reserved. See [LICENSE.md](LICENSE.md).

## Author

Lujain Almujalli, Information Systems graduate
