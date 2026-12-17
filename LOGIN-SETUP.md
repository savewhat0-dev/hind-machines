# Hind Machines sign-in on Render

## Deploy

1. Back up the existing database. Use the contents of website-ui-upgrade as your existing Node service root. Keep the mounted data disk and existing DATA_DIR. Use Node 24, build with `npm ci && npm run build`, start with `npm start`, health path /health.
2. In the existing Render service open Environment. Set PUBLIC_ORIGIN to https://hind-machines.onrender.com. Enter secret values only in Render. Never commit a filled-in .env file. Preserve the other business settings. Save and deploy.
3. After deployment open https://hind-machines.onrender.com/login in a private window. The account window opens over the store. The address returns to / so closing and refreshing keeps the store open.

## Admin sign-in

The admin has three locks, all checked on the server:

1. **Private link.** Open https://hind-machines.onrender.com/workspace-<STAFF_PORTAL_SLUG>/login using the 48-character slug in Render. Bookmark it privately. Public /admin, /admin/login and any wrong /workspace-… address return 404, and search engines are told not to index it. The link only hides the door; it is not the lock.
2. **Password.** Your admin user and the original password behind ADMIN_PASSWORD_HASH. Never type a hash into the form.
3. **Google account.** After the password, press Continue with Google and pick the account set in ADMIN_EMAIL. Any other Google account is refused and counts as a failed attempt. Turn on 2-Step Verification for that Google account.

Render settings: ADMIN_USER, ADMIN_EMAIL, ADMIN_PASSWORD_HASH, OWNER_ACCESS_KEY_HASH, STAFF_PORTAL_SLUG and GOOGLE_CLIENT_ID. Staff sign-in stays switched off until all six are set. Keep their existing values if they are private. ADMIN_PASSWORD is ignored. Do not put any credentials in GitHub.

Invited staff use their staff ID, their password, then Google with the work email on their staff profile (it must be a Google account). The owner can change that email under Staff → Update profile.

Changing the owner key hash or the slug signs everyone out. Changing ADMIN_EMAIL or the password hash signs the owner out. Three failed attempts (wrong password or wrong Google account) lock new sign-ins for that ID for 24 hours. Every sign-in, failure and lock is in History.

Only for initial setup or rotation, run npm.cmd run setup-owner privately. It generates a fresh password, its hash, an owner key hash and a private slug. It does not change Render. To change only a compromised password, update just ADMIN_PASSWORD_HASH and store the matching password in your password manager. Rotate any exposed credentials and URLs before deployment.

## Customer email codes

Enable Gmail API. Use a Web OAuth client with authorized redirect URI https://developers.google.com/oauthplayground and no trailing slash. In https://developers.google.com/oauthplayground select the gear, your own OAuth credentials, Offline and Consent Screen. Authorize only https://www.googleapis.com/auth/gmail.send with the sending mailbox. Exchange a fresh authorization code in Step 2. Skip Step 3. The server requests short-lived access tokens itself.

Set GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN and GMAIL_SENDER (the authorizing mailbox). Confirm production consent and verification requirements before relying on delivery. External testing refresh tokens for Gmail can expire in seven days. Test customer code delivery.

## Customer Google sign-in

Use a separate Google Web application client. Under Authorized JavaScript origins enter https://hind-machines.onrender.com without a path (add any custom domain too). Set GOOGLE_CLIENT_ID to that client ID. The same client serves the admin Google step, because the private admin link is on the same origin. The Google button uses a browser callback. No Playground redirect is needed on this client. For an existing email account, sign in by email first and link Google from Profile.

## Optional mobile OTP

Configure MSG91 SendOTP with an approved Indian template containing ##OTP## for a six-digit code valid three minutes. Set MSG91_AUTH_KEY and MSG91_TEMPLATE_ID manually in Render. Leave both absent to hide SMS. No Twilio credentials are used. Provider documentation https://docs.msg91.com/en/otp/sendotp

First sign in by email or Google, open Profile and select Verify mobile. Verify your Indian number via SMS, sign out, then choose Use mobile OTP. Only a linked number can sign in. Delivery contact numbers remain separate. Test real SMS and Google, code expiry, resending and checkout after deploying.

## Files

- Staff UI and authorization use login.html, login.js, staff-config.cjs, access.cjs, mis.cjs, admin.html and admin.js.
- Customer sign-in uses src/auth/CustomerSignIn.js, store.js, server.cjs, identity.cjs and phone-login.cjs.
- Both Google sign-ins verify tokens with google-id.cjs.
- Both use email-codes.cjs. Deploy the entire folder together.

## Product visibility

In Products choose Needs price, then Edit. Enter the approved selling price in whole rupees. Save with Hidden unchecked to list it. Stock is managed separately under Inventory. An out-of-stock item retains its price but cannot be purchased. Clear the selling price or check Hidden to remove the listing without deleting the record.
