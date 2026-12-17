# Hind Machines | Storefront and MIS release

The UI source is organised under src. Node serves these modules through the established storefront and protected MIS asset routes. Run npm ci, npm run build, npm test and npm start with Node 24. See UI-UPGRADE.md for verification and deployment details.

**Local candidate only. Keep COD_ENABLED=false until launch checks pass.**

## 1. Implemented
- Storefront search, cart and Buy Now, address editing, PIN validation, checkout summary, COD confirmation, receipt, tracking and reviews with photos for delivered purchases.
- MIS order drafts, stock receipts and transfers, product visibility, customers, fulfilment, returns, COD collection and settlement, expenses, reporting and CSV. Product and homepage media, ticker, pages and settings remain editable.
- Live View uses recorded events and orders. Usage analytics are opt-in, so visitor totals can undercount. The globe and flat map support navigation and geographic lookup. Staff presence and live metrics refresh by polling.

## 2. Fixes
Removed customer preview paths and staff entry from shopper screens. Incomplete configuration leaves checkout unavailable. The build reconstructs media from catalog-media.pack. Staff setup is separate from incorrect login attempts. Refreshing checkout retains the draft. Duplicate submissions, ineligible PINs, changed prices and insufficient inventory are checked on the server.

## 3. Interface
Red and white storefront, glass navigation and banner accents, reduced-motion support, consolidated dashboard, date controls, status cards and geographic tooltips. Reserved category space to reduce layout shifts. Neither private Shopify store was available for inspection. Public references included [Admin](https://help.shopify.com/en/manual/shopify-admin) and [Live View](https://help.shopify.com/en/manual/reports-and-analytics/shopify-reports/live-view).

## 4. Backend
Node 24, single service, SQLite store.db with WAL, transactional order and inventory updates, history and notification queue. No existing production database was accessed. Previous preview databases were neither imported nor deleted. Inspect and selectively migrate genuine records after taking a backup. New stores require real inventory. Run `npm run backup` with the same DATA_DIR. Configure BACKUP_DIR and off-site retention, monitor scheduled backups and practise restoration offline before launch. Same-disk copies alone do not protect against disk loss.

## 5. Access
Keep ADMIN_USER, ADMIN_PASSWORD_HASH, OWNER_ACCESS_KEY_HASH and STAFF_PORTAL_SLUG in Render. Keep their existing values if they are private. ADMIN_PASSWORD is ignored. Do not put any credentials in GitHub.

Open https://hind-machines.onrender.com/workspace-<STAFF_PORTAL_SLUG>/login using the 48-character slug already in Render. Bookmark it privately. Public /admin and /admin/login return 404. The two fields take your admin username and the original password associated with ADMIN_PASSWORD_HASH. Never type a hash into the login form.

Changing the owner key hash or slug invalidates existing staff sessions. The key hash is a session setting, not a second authentication factor. No access key or OTP is requested. Three failed attempts lock new sign-ins for that account for 24 hours. Customer Google, email and SMS settings remain separate.

Only for initial setup or rotation, run npm.cmd run setup-owner privately. It generates a fresh password, its hash, an owner key hash and a private slug. It does not change Render. To change only a compromised password, update just ADMIN_PASSWORD_HASH and store the matching password in your password manager. Rotate any exposed credentials and URLs before deployment.

Staff use separate server sessions, fixed roles, session revocation, device and activity history. Share single-use invitation links privately within 24 hours. Customer sign-in uses separately configured Google or Verify services.

## 6. Verification
- Run `npm ci`, `npm run build`, `npm test` with Node 24 in a clean environment. Six local test groups passed. Coverage included provider doubles and signed test tokens, OTP replay, staff invites, session revocation, pricing and stock checks, duplicate checkout, COD delivery, collection, settlement, cancellation, returns, reviews, stock operations, map lookup and snapshot integrity.
- Optional `node browser.cjs` requires playwright-core via PLAYWRIGHT_CORE or local installation and Edge or BROWSER_PATH. Use only an isolated machine with no production secrets. Local Edge at 1440 and 390 pixels passed staff sign-in, admin navigation smoke checks, globe hover, typo search, cart, Buy Now, mocked email verification, address changes, refresh, COD and tracking. All test orders used disposable databases. No customer messages or shipments were sent.
- Local reduced-motion sample, desktop then phone viewport, LCP 528 and 572 ms, CLS 0.001 and 0.035. No live performance guarantee. Physical phones, INP, sustained animation frame rate, load, provider delivery and every role/action combination remain unverified.

## 7. External configuration
Use private environment settings. See .env.example for names. For Google customer sign-in, configure GOOGLE_CLIENT_ID for the storefront origin. For customer email codes, configure GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN and GMAIL_SENDER. See GMAIL-RENDER.md. For optional mobile codes set MSG91_AUTH_KEY and MSG91_TEMPLATE_ID. See LOGIN-SETUP.md. Checkout still collects a delivery contact number.
- Optional HTTPS endpoints NOTIFY_URL and SHIPPING_URL with NOTIFY_TOKEN and SHIPPING_TOKEN respectively. Provide compatible adapters, test failure and retry behaviour and reconcile deliveries manually until validated. Only trust TRUSTED_CITY_HEADER if a controlled proxy overwrites client input.
- No online tender for new orders. Only if reconciling historic Razorpay orders configure RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET.

## 8. Outstanding work
Validate the 246 catalogue entries, rights to photographs and illustrations, prices, stock, business contacts, service areas, fees, returns and privacy policy. Set SERVICE_PINS to approved comma-separated six-digit PINs. Confirm COD_FEE, COD_LIMIT, shipping thresholds and TRANSIT_DAYS. Keep GST_INVOICES off until seller identity, address, state, GSTIN, HSN and rates are verified. Tax and profit views are operational estimates.

Partial or outstanding scope includes granular role editing, staff photos and automatic invitation emails, abandoned checkout recovery, rearrangeable dashboard widgets, advanced alerts, accounting reconciliation, automated replacements, cross-device cart synchronisation and deeper returning-visitor analytics. Validate access controls, consent, data retention and location accuracy before public use.

Map sources include [Natural Earth](https://www.naturalearthdata.com/) and [DataMeet via geoBoundaries and GeoDataViewer](https://geodataviewer.com/datasets/boundaries/india-states-boundaries/) under [CC BY 2.5 India](https://creativecommons.org/licenses/by/2.5/in/). Boundaries simplified, coordinates rounded and labels normalised. The 36 Indian regions are for approximate lookup. Verify disputed boundaries and suitability for publication in India.

## 9. Deployment
No push, deployment or paid provisioning performed. render.yaml proposes a paid single instance and [persistent disk](https://render.com/docs/disks). Back up existing data before changing mounts. Use Node 24, MODE=production, PUBLIC_ORIGIN=https://hind-machines.onrender.com or the actual HTTPS origin, DATA_DIR=/var/data on a writable persistent mount and REPORT_TIMEZONE=Asia/Kolkata. Build with `npm ci && npm run build`, start with `npm start`, check /health. Confirm restart persistence, owner login and backup restoration on staging.

## 10. COD decision
**No live orders yet.** First complete setup, verify at least one real customer login method, approve stock and delivery rules, and test the full order through delivery, receipt, collection and settlement with isolated staging data. Enable COD_ENABLED=true on production only after sign-off.
