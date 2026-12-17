# Gmail and Google setup for Hind Machines

## 1. Choose the sender

Use a dedicated Gmail or Google Workspace mailbox that you control. Set GMAIL_SENDER to that mailbox address. ADMIN_EMAIL can be a separate mailbox that receives the staff code. Keep both mailboxes protected with Google's two-step verification.

## 2. Authorize Gmail API sending

In Google Cloud, enable the Gmail API and configure OAuth for the sender. Authorize that mailbox using the scope https://www.googleapis.com/auth/gmail.send and offline access. Save the OAuth client ID, client secret and refresh token from that authorization. The OAuth refresh grant lets Render send codes with the approved scope. The website never needs the mailbox password. Follow the provider steps for [web server OAuth](https://developers.google.com/identity/protocols/oauth2/web-server) and [Gmail API sending](https://developers.google.com/workspace/gmail/api/guides/sending). Confirm that the consent screen configuration supports ongoing use. Google testing-mode tokens can expire.

## 3. Set the Render variables

Add GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN and GMAIL_SENDER to the service Environment. Remove the unused TWILIO variables, EMAIL_VERIFY_SID and STAFF_EMAIL_VERIFY_SID. Keep the existing owner hash, owner key hash, private portal slug and ADMIN_EMAIL. Keep GOOGLE_CLIENT_ID for storefront Google sign-in. That public client ID is for customer identity. It cannot authorize Gmail API sending on its own.

Deploy the source to the connected Render service and preserve the existing database disk. Keep COD disabled for staging. Test sending and verifying codes from a separate browser. Credentials and refresh tokens belong in Render's environment settings.

## Behavior and verification

- Staff email codes supplement the password, owner key and existing login lockout. Customer email and staff email codes use separate server scopes. A successful code is consumed. The code verifier is kept on the server.
- The signed-in My Hub address contains a random per-session value. The customer cookie and server-side ownership checks still control access. Product pages remain public.
- For optional mobile codes set MSG91_AUTH_KEY and MSG91_TEMPLATE_ID. See LOGIN-SETUP.md. The delivery form still collects a courier contact number.
- The banner rotates automatically during normal viewing. It stops for reduced-motion preferences, hidden tabs and keyboard focus. Visible slide-change, pause and arrow buttons are removed.
- The MIS globe renders dotted land and keeps the geographic lookup and real activity data. Dashboard identity labels have fallbacks for a missing display value.
- The build and local provider tests verify against mocked Gmail and Google responses. Live email delivery, Google sign-in, provider limits and backup restoration on Render still need verification. Older customer accounts with a mobile-only verification history may need owner-assisted recovery.
