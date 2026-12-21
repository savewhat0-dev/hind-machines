# Hind Machines | Northeast store

## Before opening checkout

1. Back up the existing data disk. Deploy the contents of website-ui-upgrade to the existing Render Node 24 service. Keep DATA_DIR and its persistent mount unchanged. Build with npm ci && npm run build and start with npm start. Keep COD_ENABLED=false during review. The included Render blueprint sets it to true for launch. Check existing environment settings separately.
2. Keep ADMIN_USER, ADMIN_PASSWORD_HASH, OWNER_ACCESS_KEY_HASH and STAFF_PORTAL_SLUG. Sign in using the private URL, username and original password. Follow LOGIN-SETUP.md for Google, Gmail and MSG91. Customer email codes remain available as a fallback. Test the actual accounts in a private window.
3. Review PRICE-REVIEW.csv. The original eight prices were retained. The other 238 items have no exact manufacturer SKU. They use proposed retail prices from 51 generic product types. Category links are comparison sources and do not establish exact equipment specifications or seller costs. Each proposed price uses a category base multiplied by the grade factor in the sheet, rounded to the nearest ₹10 then reduced by ₹1. Confirm with the supplier before accepting orders. The one-time import fills blank prices on matching original SKUs and names. Existing prices, hidden flags and inventory remain intact.
4. In Products choose Edit. Set the selling price, purchase cost per unit and backorder checkbox. Add real quantities in Inventory → Main. A new database starts at zero. All original machines allow backorders by default. When no units remain, the storefront labels the item Backorder. Disabling backorders blocks orders for that item at zero stock. Never use sample stock in production.
5. Check the delivery network in Admin → Serviceable PIN codes. The 907 distinct codes and state checks cover Assam, Arunachal Pradesh, Manipur, Meghalaya, Mizoram, Nagaland, Sikkim and Tripura using [this postal directory](https://github.com/bilal-webdev/india-postal-pincode-dataset). See POSTAL-LICENSE.txt. Postal coverage does not guarantee a courier can carry every machine. Verify freight and COD service, especially for bulky equipment. Production ignores the old SERVICE_PINS list.
6. Set COD_ENABLED=true when ready. The service requires persistent storage and at least one configured customer login method. COD_FEE defaults to ₹0. Delivery is ₹99 below ₹5,000 and free from ₹5,000. The COD ceiling is ₹50,000. Orders above it go to support. No online payment is taken. Shipping and alert providers need your own working SHIPPING_URL, SHIPPING_TOKEN, NOTIFY_URL and NOTIFY_TOKEN. Until connected, update tracking manually.
7. Check one order end to end on staging. Dispatch a backorder manually after receiving missing stock. The system deducts its units then. In-stock lines are reserved at checkout. In All orders enter the tracking reference, Dispatch, then Deliver. In COD management record collection with the receipt reference, then settlement with the courier remittance reference. My Hub displays the tracking stages. Support requests from signed-in users appear in the owner inbox. Guests can prepare an email.

## Financial settings

Enter default logistics per order in Preferences. Actual freight and other order-specific charges can be recorded in Orders → Save costs. A product purchase cost is copied into the order total cost when reserved. A later catalogue change does not rewrite old orders. Fill missing costs in that order. Record general expenses once under Expenses. Do not repeat order-specific charges there.

Profit and loss shows collected revenue less refunds, goods used, recorded freight, additional order charges and expenses. COD pending collection is separate. Courier settlement does not count as a second sale. Returned goods received back are excluded from cost of goods. Enter zero for confirmed free freight. Missing costs make the result provisional. This is a before-tax management report, not statutory accounting.

## Operations update

Production with DATA_DIR creates a verified SQLite snapshot in DATA_DIR/backups when due, with hourly checks and a 24-hour interval. The default folder retains seven timestamped snapshots. A custom BACKUP_DIR has unlimited retention unless BACKUP_KEEP is set to an integer of at least two. Use a dedicated directory. Allow enough disk space for the database, temporary copy and retained snapshots. Arrange separate off-site storage for recovery after disk loss.

In Administration → Integrations, check the last verified snapshot and outstanding messages. Owner retry requeues failed messages with their original idempotency keys. Configure a notification adapter that deduplicates those keys. Retry delays restart with the process.

Inventory shortfall compares open backorders against Main stock. Inventory staff see aggregate demand per SKU. Review costs in Profit and loss. Dashboard order value includes pending COD. Collections and courier settlement are separate.

After deployment submit /sitemap.xml on the final storefront domain. Before launch verify the owner and restricted roles, concurrent orders, cart edits across devices, provider delivery, backups and restoration, mobile layout and traffic capacity.

## New customer COD orders

Open Sales → All orders → Pending. Open the order and choose Accept order to release it for fulfilment. For Deny order, enter a customer-facing reason and confirm. The customer can view the decision in My Hub. Denial releases reserved stock and removes backorder demand. Only the owner, Administrator, Store Manager and Order Manager can decide. Orders placed before this update follow the earlier workflow.

## Delivery coverage and checkout

Sign in as owner and open Logistics → Serviceable PIN codes, also linked from Shipments. The panel lists any settings blocking checkout. Check the existing Render service environment, especially COD_ENABLED=true and DATA_DIR matching the actual persistent disk mount. Preserve the existing database when configuring storage. Set up one working sign-in provider. An explicit COD_ENABLED=false locks checkout until changed in Render. If the variable is absent, the owner can enable COD in the panel. A saved owner pause remains in effect until the owner enables COD again.

Search or filter by state. Add or edit a six-digit PIN, select one or more of the eight Northeast states and save. Removing the last PIN pauses checkout. Changes are stored in the database and apply to new address checks and order submissions. Confirm coverage with the courier before adding new PINs.
