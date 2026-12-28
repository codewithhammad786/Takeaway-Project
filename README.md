# Bun 'n Dough — Takeaway Website

A full takeaway ordering website for **Bun 'n Dough** (Pizza, Burger and Grill — branches in Birmingham and Stoke-on-Trent): customers order as a guest with just a name, phone number, and email — no account or password — browse the real menu with photos, pick sizes/toppings/flavours, add items to a cart, and pay by card. Staff track live orders and send deal emails from a separate admin dashboard. Built with a plain HTML/CSS/JS frontend and a Node.js/Express + MongoDB backend.

## Features

- Professional multi-column footer and navbar (with a "Track Order" link, no login required) on every page
- Home page with a full-bleed hero, "Today's Deals"/"Popular Picks" carousels with a quick-add-to-cart button, a "Why Choose Us" grid, and an "Our Locations" section for both branches
- Full menu page (95 items across 15 categories) with category filtering and real food photos (with an automatic emoji fallback if a photo fails to load)
- Per-item **size/price variants** (e.g. Single/Meal, Small/Large skewers, pizza sizes 8"–20") and **multiple option groups per item**, each with its own choice list, max-selection limit, and optional per-choice price add-on — e.g. every burger gets a free Salad group and free Sauce group, the Cheeseburger additionally offers an Extra Patty for +£1.50, every Grilled item offers a Flavour + Side + Drink choice (with premium drinks like Red Bull at +£1), and meal deals (Solo/Duo/Ultimate Feast) offer drink and side choices sized to match the deal
- **Per-pizza customization** — click "Customize" on any of the 13 fixed pizzas to open a modal: remove any of its default toppings for free, or add extra toppings for £1.00 each, with the price updating live as you change size/toppings
- **Guest checkout, no account needed** — just name, phone, and email at checkout. "Track My Orders" (`orders.html`) looks up your order history by re-entering that same phone + email, with the option to remove your own unpaid/abandoned orders
- Cart (persisted in the browser via `localStorage`, synced live across tabs) with quantity controls — each distinct variant/option combination is its own line
- Automatic **15% online-order discount**, applied to every order, plus a **distance-based delivery fee and minimum order** — the further the customer's postcode is from the branch, the higher the tier (free delivery and a £10 minimum under 1 mile, rising in steps to a £5.50 fee and £20 minimum at 6 miles; beyond that, delivery isn't offered and pickup is suggested instead)
- Checkout with delivery/pickup toggle, a live postcode-based delivery-fee lookup, form validation, and a live order summary
- **Reorder your last order** — a returning guest with an empty cart (identified by the phone + email saved from a past order) is offered a one-click "Add to Cart" button that re-adds every item from their most recent paid order
- **Real card payment via Stripe Checkout** — customer is redirected to Stripe's hosted payment page, then back to a confirmation page once payment is verified server-side
- **Dedicated Contact page** (`contact.html`) with both branches' address/phone/opening hours and a **customer review system** — anyone can leave a star rating + comment, which is held for staff approval before it appears publicly
- **Staff admin page** (`/admin.html`) — separate password-protected login, with a sidebar menu (a slide-out drawer on phones):
  - **New Orders / Completed Orders / All Orders** — live orders (auto-refreshes every 15s) split across three pages: New Orders shows everything not yet Completed (with a count badge in the menu), and setting an order's status to Completed moves it to Completed Orders. Filterable by payment status and branch
  - **Menu Images** — upload/replace the real photo for any menu item directly from the dashboard (stored on the server and served from `/uploads`, no code changes needed)
  - **Reviews** — approve or delete customer-submitted reviews before they go live
  - **Deals** — write a subject + message and email every customer who's ordered before about a deal, with a live recipient count, a confirmation prompt, and a one-click unsubscribe link built into every email
  - **Settings** — change the manager password, anytime (no need to touch `.env` or restart the server)
- REST API backed by MongoDB, with server-side price recalculation so totals (including variant price and every selected option's price) can't be tampered with from the browser, and server-side payment verification so an order can't be marked paid without a real completed Stripe session

## Tech Stack

- **Frontend:** HTML, CSS, vanilla JavaScript (no build step)
- **Backend:** Node.js, Express
- **Database:** MongoDB (via Mongoose)
- **Auth:** No customer login — guest checkout identified by phone + email. Staff login uses a bcrypt-hashed password with account lockout after repeated failures, its own JWT-based session
- **Email:** Nodemailer over SMTP, for deal broadcasts and guest unsubscribe links
- **Payments:** Stripe Checkout (test mode by default)
- **Currency:** GBP (£)

## Project Structure

```
Final-Year-Project/
├── public/              # Frontend (served statically by Express)
│   ├── css/style.css
│   ├── js/               # api.js, auth.js, cart.js, nav.js, menu.js, menu-card.js, checkout.js, admin.js, contact.js, ...
│   ├── index.html, menu.html, cart.html, checkout.html, order-confirmation.html
│   ├── orders.html                                # guest "Track My Orders" lookup by phone + email
│   ├── contact.html                               # both branches' contact info + customer reviews
│   └── admin.html                                 # staff-only dashboard (orders / menu images / reviews / deals)
└── server/              # Backend
    ├── config/            # db.js, stripe.js
    ├── middleware/         # requireAdmin.js (staff JWT auth), upload.js (multer, menu image uploads)
    ├── models/             # MenuItem (variants + optionGroups + image), Order, User (guest customer record), Review
    ├── routes/             # /api/menu, /api/orders, /api/admin, /api/customers, /api/reviews, /api/marketing
    ├── utils/             # pricing.js (variant/option validation + totals), mailer.js (SMTP deal emails)
    ├── seed/               # Full Bun 'n Dough menu + seed script
    ├── uploads/menu-images/ # staff-uploaded menu photos (served at /uploads/menu-images/...)
    └── server.js
```

## Getting Started

### 1. Prerequisites

- [Node.js](https://nodejs.org/) v18+
- A MongoDB instance — either:
  - Install [MongoDB Community Server](https://www.mongodb.com/try/download/community) and run it locally (default: `mongodb://127.0.0.1:27017`), or
  - Create a free cluster on [MongoDB Atlas](https://www.mongodb.com/atlas) and use its connection string
- A free [Stripe](https://dashboard.stripe.com/register) account (test mode — no real card processing setup needed to develop/demo)
- An SMTP-capable email account for the admin Deals tab (any Gmail App Password, or your own domain email)

### 2. Install dependencies

```bash
cd server
npm install
```

### 3. Configure environment variables

```bash
cp .env.example .env
```

Edit `server/.env`:

```
MONGODB_URI=mongodb://127.0.0.1:27017/bunndough
PORT=5000

# From dashboard.stripe.com/test/apikeys (starts with sk_test_)
STRIPE_SECRET_KEY=sk_test_your_stripe_secret_key

# Manager login for /admin.html — pick your own values. ADMIN_PASSWORD only matters the very
# first time the server starts (it creates the manager account with this password); after that,
# change the password anytime from the Settings tab in /admin.html and this value is ignored.
ADMIN_PASSWORD=choose-a-strong-password
ADMIN_SESSION_SECRET=choose-a-long-random-string

# Sends deal emails from the admin Deals tab — configured here to send from info@bunndough.com via
# IONOS (SMTP_PASS is that mailbox's own password, not your IONOS account password).
SMTP_HOST=smtp.ionos.co.uk
SMTP_PORT=587
SMTP_USER=info@bunndough.com
SMTP_PASS=that-mailbox's-own-password
SMTP_FROM=info@bunndough.com
```

### 4. Seed the menu

This populates the database with the full Bun 'n Dough menu (Grilled, Persian, Parmesan, Meal Deals, Munch Boxes, Pizza, Build Your Own Pizza, Calzone, Burgers, Kebabs, Wraps, Sides, Sweet Treats, Milkshakes), each with a photo, sourced from free-to-use stock photography:

```bash
npm run seed
```

### 5. Run the server

```bash
npm start
```

Then open **http://localhost:5000** in your browser. The Express server serves both the API and the static frontend, so there's nothing else to run.

For development with auto-restart on file changes:

```bash
npm run dev
```

### 6. Test a guest order and payment

There's no account to create — browse the menu freely, add items to your cart, and go to checkout. Fill in your name, phone, and email (no password), and when redirected to Stripe's hosted payment page use one of [Stripe's test cards](https://docs.stripe.com/testing) — e.g. card number `4242 4242 4242 4242`, any future expiry date, any 3-digit CVC, any postcode. No real money moves in test mode. Your order will then show up on `orders.html` ("Track My Orders") when you look it up with the same phone number and email.

### 7. Manager dashboard

Go to **http://localhost:5000/admin.html** and log in with the `ADMIN_PASSWORD` you set in `.env` — this creates the manager account the first time the server starts. It's a completely separate login from customer accounts: `admin.html` is never linked from anywhere on the public site, so only someone who already knows that URL can even reach it.

Login is password-only, protected by:

- **Lockout after repeated failed passwords** — 5 wrong passwords in a row locks the account for 15 minutes, and there's a separate network-level rate limit on the login endpoint to slow down any automated guessing.

The dashboard sidebar has these pages:

- **Dashboard** — today/this week/this month earnings, a 7-day earnings chart, and your top 5 selling items, all computed from real paid orders.
- **New Orders** — paid orders still to be made, with status updates; once marked **Completed** an order leaves this page.
- **Completed Orders** — every order marked Completed.
- **All Orders** — everything, including unpaid/abandoned orders.
- **Menu Images** — upload a real photo for any item, just pick the item's card and choose a file.
- **Reviews** — approve or delete customer-submitted reviews before they appear on `contact.html`.
- **Deals** — write a subject + message, see how many customers it'll reach, and email everyone who's ordered before about a deal, with a confirmation prompt before sending.
- **Settings** — change the manager password anytime (no need to touch `.env` or restart the server).

### 8. Automatic receipt printing (Epson TM-m30II, optional)

Paid orders can print on the shop's Epson receipt printer by themselves, with no phone, tablet or computer left open. The printer, connected to the router by Ethernet, asks the website every few seconds whether a new paid order is waiting (Epson's **Server Direct Print**); if so, the site replies with the receipt and the printer prints it, then confirms. The code is in `server/routes/printer.js` (the endpoint) and `server/utils/receiptEpos.js` (the receipt layout).

1. Log in to the admin page, open **Settings → Receipt Printer**, and click **Create printer key**. The page shows the printer's web address (`https://YOUR-DOMAIN/api/printer/sdp?key=...`). The key is stored in the database; creating a new one stops the old address working. (A `PRINTER_KEY` hosting variable is still accepted too, if you prefer that.) Until a key exists, the endpoint stays switched off.
2. Check it works by clicking **Test address** (or opening the address in a browser) — it should show `{"ok":true,"receiptsWaiting":0}`. A wrong key shows "Forbidden".
3. Open the printer's settings page (`http://PRINTER-IP`), find **Server Direct Print**, enable it, and enter that same address as the server URL, with an interval of about 5 seconds.
4. Place a test order. The admin order card shows **Printed** once the printer confirms. **Send to Receipt Printer** on any paid order prints it again.

**If your printer has no Server Direct Print page** (the plain TM-m30II web page doesn't show one), use the small "bridge" program instead: `public/print-bridge.js` (also downloadable from the site at `/print-bridge.js`). It runs on any always-on Windows PC, Raspberry Pi, or Android tablet (with the free Termux app and Node.js), fetches each waiting receipt from this same endpoint, sends it to the printer over the local network (Epson's ePOS-Print HTTP interface), and reports back so the order is marked **Printed**. Admin → Settings → Receipt Printer shows the exact one-line command to paste. Start it with `node print-bridge.js "<printer web address>" <printer IP>`, or with a `bridge-settings.json` next to it; `--test` prints a test receipt. Keep the address private — it contains the key.

Only orders paid after the feature goes live are queued, and only for 3 hours, so enabling the printer never reprints old orders. If the printer doesn't confirm a receipt within 2 minutes it is sent one more time, then left alone. Layout width and the £ sign can be tuned with the optional `RECEIPT_COLUMNS` (default 42; use 32 for 58mm paper) and `RECEIPT_CURRENCY` (set to `GBP` if £ prints wrongly) variables.

### 9. Google Ads tag and cookie banner

Every customer page (not `admin.html`) carries the Google tag `AW-18641817032` in its `<head>`, so Google Ads can count visits to the cart, checkout and order-confirmation pages as conversions (set up by page URL in Google Ads). It follows Google Consent Mode: everything starts **denied**, and `public/js/consent.js` shows a small Accept/Decline banner on a visitor's first visit, remembers the answer in their browser, tells Google, and adds a "Cookie settings" link to the footer so they can change it. To change the tag ID, edit the snippet in each page's `<head>`. Consider adding a privacy/cookie policy page for the banner to point to.

### 10. Sales reports and website photos (admin)

- **Sales Reports** (`admin.html` → Sales Reports): pick Today, Yesterday, Last 7/30 days, This/Last month, Last 2/3/6 months, Last 12 months (1 year), This/Last year, All time, or custom dates. It shows revenue, orders, average order, % change against the period just before, a bar chart (per day, week or month depending on the length), delivery vs pickup, per-branch totals, top items, and a **Download CSV** of the paid orders (no customer details). Figures are paid orders only, in UK time. The maths is in `server/utils/salesReport.js`; the routes are in `server/routes/adminReports.js`.
- **Website Photos** (`admin.html` → Website Photos): upload your own photos for the two pictures at the top of the home page (a large one and a small corner one), or switch back to the default stock photos. Photos are resized in the browser, checked on the server, and stored in the database (`SiteImage` model), so they survive redeploys. The public side is `server/routes/site.js` and `applyCustomHeroPhotos()` in `public/js/home.js`.

## How Ordering Works

1. **Menu** (`menu.html`) — open to everyone, no login. Items are fetched from `GET /api/menu` and shown with a real photo (falls back to the item's emoji automatically if the photo fails to load). Items with more than one size show a dropdown; items with a flavour/topping choice show chips (radio for single-choice, checkboxes capped at the item's max for toppings). "Add to Cart" stores the selected variant + options in `localStorage` — the home page's deal carousels also have a quick-add button that opens the same customization modal.
2. **Cart** (`cart.html`) — lets you adjust quantities or remove lines before checking out; shows the automatic 15% discount. Cart state stays in sync live across browser tabs.
3. **Checkout** (`checkout.html`) — collects name, phone, and email (all required, no password) plus delivery/pickup details. For delivery, typing a postcode calls `POST /api/orders/delivery-quote` (geocoded via the free [postcodes.io](https://postcodes.io) API, distance measured as a straight-line Haversine calculation from the branch) to show the real fee and minimum order for that distance before submitting, via `POST /api/orders`. The server re-looks-up each item's variant price and validates selected options from the database, re-resolves the delivery fee/minimum server-side from the postcode (never trusting the client-shown quote), finds-or-creates a guest customer record keyed by phone number, creates a **pending** order linked to it, opens a Stripe Checkout Session for the total, and redirects you to Stripe's hosted payment page. The cart is *not* cleared yet at this point. Your details are also saved to `localStorage` so they prefill next time.
4. **Payment** — happens entirely on Stripe's page; card details never touch this server. On success, Stripe redirects back to the confirmation page with a session ID; on cancel, it returns to checkout with the cart still intact.
5. **Confirmation** (`order-confirmation.html`) — if a Stripe session ID is present, calls `POST /api/orders/:id/confirm-payment`, which verifies with Stripe that the session was actually paid and that the session ID matches the order before marking it paid — only then is the cart cleared and the order shown.
6. **Track My Orders** (`orders.html`) — no account needed: enter the phone number and email used when ordering (`POST /api/customers/lookup-orders`) to see that guest's full order history, most recent first, with the option to remove your own unpaid orders. The same phone + email pair also powers the "reorder your last order" prompt shown on an empty cart (`POST /api/customers/last-order`).
7. **Admin** (`admin.html`) — staff log in with a separate password (`POST /api/admin/login`), then see all orders (polled every 15s), with a payment-status badge and a dropdown to update each order's kitchen status.

## Customizing

- **Menu photos:** the easiest way is the admin dashboard's **Menu Images** tab — log in to `/admin.html`, pick any item, and upload a photo straight from your computer; it's saved on the server and shown immediately, no code changes or re-seeding needed. Alternatively, edit the `ITEM_IMAGE_OVERRIDE`/`CATEGORY_IMAGE` maps in `server/seed/seedData.js` and re-run `npm run seed`.
- **Menu items:** edit `server/seed/seedData.js` and re-run `npm run seed`. Each item has a `variants` array (at least one `{label, price}`), an optional `optionGroups` array — each group is `{label, choices, max, required}` where `choices` is a list of `{label, price}` (set `price: 0` for a free choice) — for one or more independent option pickers per item (e.g. a burger can have a Salad group and a Sauce group at once), an optional `customization` (`{defaultToppings, extraToppingPrice, availableToppings}`) for the pizza remove/add-topping modal, and an `image` URL (overridden automatically once you upload a real photo via the admin dashboard).
- **Extra topping price:** the `EXTRA_TOPPING_PRICE` constant near the top of `server/seed/seedData.js` (currently £1.00), re-seed after changing it.
- **Branding/colors:** CSS variables are defined at the top of `public/css/style.css` (`:root`).
- **Online discount:** the `ONLINE_DISCOUNT_RATE` constant in `server/utils/pricing.js` (used by order creation) and the matching one in `public/js/checkout.js` / `public/js/cart-page.js` (used for the live on-page preview before the server recomputes the real total).
- **Delivery fee / minimum order tiers:** the `DELIVERY_TIERS` table and branch postcodes in `server/utils/distance.js` — each tier is `{ maxMiles, fee, minOrder }`.

## Notes / Scope

The menu photos start out as free-to-use stock photography (Pexels) chosen to match each dish as closely as possible, rather than actual photos of your specific dishes. Use the admin dashboard's **Menu Images** tab to upload your own real photos whenever you have them — uploaded photos are stored in `server/uploads/menu-images/` and immediately replace the stock photo everywhere the item appears, no code changes needed.

The cart lives in the browser's `localStorage`, not on the server, so it isn't synced between devices — and since it's cleared on logout (so the next person to log in on a shared device never sees a previous customer's cart), a customer who wants to keep shopping across devices would need to add items again after switching. A fuller fix (a server-side cart tied to the account) is a reasonable next step if that matters for how customers actually use the site.

Payment confirmation happens when the customer's browser returns from Stripe rather than via a Stripe webhook, which is simpler to run locally but means a payment that succeeds right as the customer closes the tab before redirecting back could leave an order stuck as "Unpaid" in the admin page even though Stripe charged the card — a production deployment would add a webhook (`checkout.session.completed`) as a backstop. The admin page uses a single shared staff password rather than per-staff accounts (no rate-limiting on login attempts either). Pizza base upgrades (garlic/BBQ base) and stuffed crust are mentioned on the real leaflet but aren't sold as priced add-ons here, since their price depends on the pizza size — these would be natural next features to add if extending the project.

Reviews are open to anyone (no login required) so genuine walk-in/phone customers can leave feedback too, which also means they aren't tied to a verified order — that's why every review is held for staff approval on the **Reviews** tab before it appears on `contact.html`, as a basic spam/abuse safeguard.

## Only Birmingham for now

The shop is currently trading from Birmingham only, so customers are never asked to pick a branch. To bring a second branch (e.g. Stoke-on-Trent) back:

1. Add it to `ENABLED_BRANCHES` in **both** `public/js/auth.js` and `server/utils/branches.js`.
2. Restore the Stoke location card, footer note and structured-data entry on the public pages (they are in the git history before the "Birmingham only for now" commit).

Old Stoke orders stay visible in the admin panel, and the Stoke opening hours (`CLOSING_HOUR` in `server/utils/businessHours.js`) are kept ready.

## Search engine optimisation (SEO)

- Every public page has a title, description and canonical link (`https://www.bunndough.com/...`). Pages that should not appear in Google (cart, checkout, login, register, branch picker, order confirmation, admin) are marked `noindex`.
- `public/robots.txt` and `public/sitemap.xml` are served from the site root. If you add a new public page, add it to `sitemap.xml`.
- Favicons: `favicon.ico`, `favicon.svg`, `icon-*.png`, `apple-touch-icon.png` (generated from the header logo). Share image for social links: `og-image.jpg` (1200x630).
- Restaurant structured data (JSON-LD) is in the `<head>` of the home, menu and contact pages. Keep the address, phone number and opening hours there in sync with the footer.

## Munch Box choices

The Munch Boxes (Combo and Grill categories) have choice groups (pizza, burger, salad, sauces, donner, drink) defined in `server/seed/seedData.js`. Because `npm run seed` wipes the whole menu (including uploaded photos), the server instead runs `server/utils/menuOptionsSync.js` on every start-up: it updates only the `optionGroups` of those boxes on the live database, matched by name and category, and never creates, deletes or re-prices anything. To change a box's choices, edit `seedData.js` and redeploy.

## Menu photo tiles

The quick-pick cards at the top of the Menu page (Popular, Todays Offers, All Items, Pizza, Munch Box Deals) and the All Items category tiles show a real photo of one of the dishes in that group, plus an item count. The photos are read from the live menu, so replacing a dish photo in Admin > Menu Images updates the tile automatically. To change which dish is used as a tiles cover, edit COVER_PICKS at the top of public/js/menu.js.

## Today's Offers (Buy One Get One Free)

The offers are defined in server/seed/seedData.js. Because npm run seed wipes the whole menu (including uploaded photos), the live database is updated instead by server/utils/offersSync.js, which runs once on the first start after a deploy: it updates the existing offers, adds the new ones (using the photo of the matching normal menu item) and then records that it has run in a migrations collection, so prices you later edit in the admin panel are never overwritten. To roll out another change like it, change MIGRATION_KEY in that file.

Offers can be upgraded for both items at once: kebabs to Large and burgers to a Meal (+£6), calzones to Large (+£8) and pizzas to a bigger size. These upgrade choices use the optional onlyForVariants setting on an option group, which shows the group (for example the two drink choices) only for that variant. The cart sends each choice together with the name of its group (selectedGroups) so groups that offer the same choices, such as Burger 1 and Burger 2, are told apart.

Wrap offers were added as a second batch in server/utils/offersSync.js (BATCHES), so they are added once without re-touching offers that were already updated.

On the Menu page the Today's Offers category is shown to customers as "Buy One Get One Free" (label, heading, emoji and stickers are set in MENU_BOXES in public/js/menu.js and renderMenuCard in public/js/menu-card.js). The category name in the database is unchanged.

## Home page

The home page (public/index.html) has its own stylesheet, public/css/home.css (every class starts with hp-), and its own script, public/js/home.js. One request to /api/menu feeds the hero photos, the Buy One Get One Free carousel, the category tiles, Popular Picks and Deals you'll love; the photos are always the dishes' current photos. The hero still honours photos uploaded in Admin > Website Photos. The customer-reviews section only appears once approved reviews exist.
