# Hind Machines UI upgrade

This release contains the storefront and staff MIS with the existing Node 24 server, SQLite schema, checkout and catalog. The component layout requested in the brief lives in src. MASTER_PROMPT.md contains the supplied design brief.

## Verification

- Build and six automated test groups passed. Coverage includes Google identity signature verification using local test keys, returning Google account continuity, email and SMS verification doubles, unauthorized MIS access, price and stock validation, COD states, backups and geographic lookup.
- Headless Edge at 1440 and 390 pixels passed carousel hover and keyboard controls, simulated swipe, reduced-motion startup, desktop autoplay, account and COD checkout, and tracking. Visual checks covered the homepage, MIS sidebar and Live View. The map reported Madhya Pradesh and Telangana at the sampled screen positions. Existing coordinate tests cover Delhi, Ladakh, Japan, the US, Antarctica and ocean.
- The project has no dedicated lint or typecheck scripts. The build checks JavaScript parseability. Physical touch devices, sustained 60 FPS, slow network, exhaustive staff workflows and live providers remain unverified.
- The UI applies easing, small press states, staggered card entry, trigger-origin menus, search focus feedback and reduced-motion handling. Optional magnetic buttons, velocity tilt, hold-to-confirm and some progress and skeleton treatments remain outside this implementation.
- The existing Live View uses polling. The data refresh preserves the map view. The visible globe uses a solid mask prepared from the existing geographic data, while geographic lookups use the original rings. Boundary publication approval for India remains outstanding.
- Live Google requires GOOGLE_CLIENT_ID and a matching approved HTTPS origin. Live OTP requires the relevant Twilio Verify service and account credentials. The security notes are delivered separately. No production deployment was performed.

See CHANGED-FILES.txt for changes relative to the previous refined package.

## Render security update

Use ADMIN_USER, ADMIN_PASSWORD_HASH, ADMIN_EMAIL, STAFF_EMAIL_VERIFY_SID, TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN. Use a distinct email-enabled Verify service for staff, separate from customer verification. Set production environment values in Render. Use a new owner password because earlier credentials were shared. The existing customer auth keys are independent.

Production rejects password-only staff sessions. Work-email challenges expire after three minutes, have limited attempts and can be used once. Only the owner receives customer directory records, contact and delivery fields, invoices and private support records in the MIS. Customers retain access to their own authenticated profile and orders. Other staff see redacted order details when their role permits.

Local provider tests cover pending-session denial, an incorrect code, a successful code, replay rejection, customer account separation and restricted staff visibility. Live email delivery and production backup restoration remain unverified.
