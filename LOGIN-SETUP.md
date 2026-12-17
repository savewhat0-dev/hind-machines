# Hind Machines sign-in on Render

## Deploy

1. Back up the existing database. Use the contents of website-ui-upgrade as your existing Node service root. Keep the mounted data disk and existing DATA_DIR. Use Node 24, build with `npm ci && npm run build`, start with `npm start`, health path /health.
2. In the existing Render service open Environment. Set PUBLIC_ORIGIN to https://hind-machines.onrender.com. Enter secret values only in Render. Never commit a filled-in .env file. Preserve the other business settings. Save and deploy.
3. After deployment open https://hind-machines.onrender.com/login in a private window. The account window opens over the store. The address returns to / so closing and refreshing keeps the store open.

## Admin sign-in

Open [Hind Machines admin](https://hind-machines.onrender.com/admin) after deployment. Sign in with your admin user and password. No slug, access key or email code is required.

In Render → hind-machines → Environment, set ADMIN_USER and ADMIN_PASSWORD. Use a new unique password of 16–256 characters. Remove ADMIN_PASSWORD_HASH when choosing a new ADMIN_PASSWORD because the hash takes priority. If you already use a secure ADMIN_PASSWORD_HASH and know its password, you can keep the hash instead. Rotate any password shown in chat. Never put credentials in GitHub. The old STAFF_PORTAL_SLUG, OWNER_ACCESS_KEY_HASH and ADMIN_EMAIL are unused by staff login.

Save and deploy. The old private address retires and previous staff sessions expire. Three failed attempts lock new sign-ins for that account for 24 hours. Sign-in is password-only so protect the password with a password manager. Customer Google, email and SMS settings remain separate.

## Customer email codes

Enable Gmail API. Use a Web OAuth client with authorized redirect URI https://developers.google.com/oauthplayground and no trailing slash. In https://developers.google.com/oauthplayground select the gear, your own OAuth credentials, Offline and Consent Screen. Authorize only https://www.googleapis.com/auth/gmail.send with the sending mailbox. Exchange a fresh authorization code in Step 2. Skip Step 3. The server requests short-lived access tokens itself.

Set GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN and GMAIL_SENDER (the authorizing mailbox). Confirm production consent and verification requirements before relying on delivery. External testing refresh tokens for Gmail can expire in seven days. Test customer code delivery.

## Customer Google sign-in

Use a separate Google Web application client. Under Authorized JavaScript origins enter https://hind-machines.onrender.com without a path. Set GOOGLE_CLIENT_ID to that client ID. The Google button uses a browser callback. No Playground redirect is needed on this client. For an existing email account, sign in by email first and link Google from Profile.

## Optional mobile OTP

Configure MSG91 SendOTP with an approved Indian template containing ##OTP## for a six-digit code valid three minutes. Set MSG91_AUTH_KEY and MSG91_TEMPLATE_ID manually in Render. Leave both absent to hide SMS. No Twilio credentials are used. Provider documentation https://docs.msg91.com/en/otp/sendotp

First sign in by email or Google, open Profile and select Verify mobile. Verify your Indian number via SMS, sign out, then choose Use mobile OTP. Only a linked number can sign in. Delivery contact numbers remain separate. Test real SMS and Google, code expiry, resending and checkout after deploying.

## Files

- Staff UI and authorization use login.html, login.js, staff-config.cjs, access.cjs, mis.cjs, admin.html and admin.js.
- Customer sign-in uses src/auth/CustomerSignIn.js, store.js, server.cjs, identity.cjs and phone-login.cjs.
- Both use email-codes.cjs. Deploy the entire folder together.

## Product visibility

In Products choose Needs price, then Edit. Enter the approved selling price in whole rupees. Save with Hidden unchecked to list it. Stock is managed separately under Inventory. An out-of-stock item retains its price but cannot be purchased. Clear the selling price or check Hidden to remove the listing without deleting the record.
