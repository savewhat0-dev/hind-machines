# Hind Machines sign-in on Render

## Deploy

1. Back up the existing database. Use the contents of website-ui-upgrade as your existing Node service root. Keep the mounted data disk and existing DATA_DIR. Use Node 24, build with `npm ci && npm run build`, start with `npm start`, health path /health.
2. In the existing Render service open Environment. Set PUBLIC_ORIGIN to https://hind-machines.onrender.com. Enter secret values only in Render. Never commit a filled-in .env file. Preserve the other business settings. Save and deploy.
3. After deployment open https://hind-machines.onrender.com/login in a private window. The account window opens over the store. The address returns to / so closing and refreshing keeps the store open.

## Admin sign-in

Keep ADMIN_USER, ADMIN_PASSWORD_HASH, OWNER_ACCESS_KEY_HASH and STAFF_PORTAL_SLUG in Render. Keep their existing values if they are private. ADMIN_PASSWORD is ignored. Do not put any credentials in GitHub.

Open https://hind-machines.onrender.com/workspace-<STAFF_PORTAL_SLUG>/login using the 48-character slug already in Render. Bookmark it privately. Public /admin and /admin/login return 404. The two fields take your admin username and the original password associated with ADMIN_PASSWORD_HASH. Never type a hash into the login form.

Changing the owner key hash or slug invalidates existing staff sessions. The key hash is a session setting, not a second authentication factor. No access key or OTP is requested. Three failed attempts lock new sign-ins for that account for 24 hours. Customer Google, email and SMS settings remain separate.

Only for initial setup or rotation, run npm.cmd run setup-owner privately. It generates a fresh password, its hash, an owner key hash and a private slug. It does not change Render. To change only a compromised password, update just ADMIN_PASSWORD_HASH and store the matching password in your password manager. Rotate any exposed credentials and URLs before deployment.

## Customer email codes

Enable Gmail API. Use a Web OAuth client with authorized redirect URI https://developers.google.com/oauthplayground and no trailing slash. In https://developers.google.com/oauthplayground select the gear, your own OAuth credentials, Offline and Consent Screen. Authorize only https://www.googleapis.com/auth/gmail.send with the sending mailbox. Exchange a fresh authorization code in Step 2. Skip Step 3. The server requests short-lived access tokens itself.

Set GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN and GMAIL_SENDER (the authorizing mailbox). Confirm production consent and verification requirements before relying on delivery. External testing refresh tokens for Gmail can expire in seven days. Test customer code delivery.

## Customer Google sign-in

Use a separate Google Web application client. Under Authorized JavaScript origins enter https://hind-machines.onrender.com without a path. Set GOOGLE_CLIENT_ID to that client ID. The Google button uses a browser callback. No Playground redirect is needed on this client. For an existing email account, sign in by email first and link Google from Profile.

## Optional mobile OTP

Configure MSG91 SendOTP with an approved Indian template containing ##OTP## for a six-digit code valid three minutes. Set MSG91_AUTH_KEY and MSG91_TEMPLATE_ID manually in Render. Leave both absent to hide SMS. No Twilio credentials are used. Provider documentation https://docs.msg91.com/en/otp/sendotp

With both SMS settings present, enter an Indian mobile number and verify the six-digit SMS. A first successful verification creates a mobile account. Existing email and Google users should sign in first and link their number in Profile to keep their order history. A delivery phone is never used as login proof. The official Google button requires GOOGLE_CLIENT_ID.

## Files

- Staff UI and authorization use login.html, login.js, staff-config.cjs, access.cjs, mis.cjs, admin.html and admin.js.
- Customer sign-in uses src/auth/CustomerSignIn.js, store.js, server.cjs, identity.cjs and phone-login.cjs.
- Customer email verification uses email-codes.cjs. Deploy the entire folder together.

## Product visibility

See STORE-SETUP.md for selling prices, backorders, COD and shipping.
