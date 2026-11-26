# Smart Grocery Order Page

A simple, mobile-first ordering page for supermarkets that still take orders by WhatsApp.

The customer types a whole shopping list in one line, for example `لبنة قشطة تفاح عصير`.
The page splits the list, shows every related product for each word, sorts by price, and sends a clean, ready-to-send order to the branch on WhatsApp.

> This is a demo. The catalog and prices are fake.

## Why I built it

Many local supermarkets receive orders as messy WhatsApp messages. Staff lose time asking
"which brand? how many? what address?". This page makes the order complete before it reaches the branch.

## Features

- Smart list search in Arabic (handles typos, "ال", and the "و" conjunction)
- Results grouped by each item in the list
- Sort by best match, lowest price, or highest price
- Different stock per branch (an item can be out of stock in one branch only)
- Cart with quantities and an approximate total
- One tap to open WhatsApp with the full order already written
- Free-text "special request" when a product is not found
- Works on any phone, no login, no app to install

## How it works

1. `parseList()` splits the customer's text into items.
2. `search()` normalizes Arabic letters and finds matching products.
3. If nothing matches exactly, it tries again and forgives one typo.
4. The cart builds a WhatsApp link: `https://wa.me/<phone>?text=<order>`.

## Tech

HTML, CSS and vanilla JavaScript in one file. No backend and no database for the demo.

## Run it

Open `index.html` in a browser.

## Publish it for free (GitHub Pages)

1. Upload `index.html` and `README.md` to a new GitHub repository.
2. Go to **Settings → Pages**.
3. Under **Branch**, choose `main` and `/ (root)`, then save.
4. After a minute your site is live at `https://<your-username>.github.io/<repository-name>/`.

## Use it for a real store

Edit the `CONFIG` block at the top of the script:

- `storeName`: the store name
- `branches`: each branch name and WhatsApp number (country code + number, no `+` and no leading `0`)

Then replace the demo products in the catalog with the store's real products and prices.

## Roadmap

- Read products and prices from a Google Sheet so the store can update them
- Use an AI model to understand longer and messier requests
- Order history and repeat last order
- Send the order automatically with WhatsApp Business API

## Author

Lujain Almujalli, Information Systems graduate
