# Hind Machines · Store review

## Where to make changes

| Task | Admin path | What happens |
| --- | --- | --- |
| Edit a listing | Products → All products → Edit | Update the selling price, list price, features, dispatch estimate, name, brand, fuel, variant and publication status. Use Inventory for stock. |
| Add product photos | Product editor → Product images | Choose files, drag and drop, or select an existing upload. Set the primary image and save. Up to eight photos per product, including the original if retained. |
| Update banners | Online store → Homepage ticker | Edit an existing slide or add a slide. Set image, alternative text, copy, linked product, position and visibility. |
| Change contact details | Settings → Preferences | Set support email, sales email, WhatsApp including country code, and business address. Verify these before accepting enquiries. |
| Identify a workstation | Staff menu → Device nickname | A local nickname accompanies the browser and OS in subsequent actions. It is self-reported and is not proof of device identity. |
| Review changes | Settings → Activity history | See admin openings, uploads, changes, actor, device and the seven-day action chart. Older entries lack device information. |

Uploads accept JPEG, PNG or WebP up to 12 MB per source. The browser flattens transparency onto white, caps the longest edge at 2,800 pixels and converts to WebP. The server accepts up to 4 MB after compression. Keep original files separately. Uploading stores an image in the staff library immediately. Saving the editor publishes the selection on visible records. Removing a photo from a gallery does not delete the library asset. Uploaded bytes are included in the database, so monitor storage and back up the database.

## Before accepting real orders

1. **Merchandise.** The seed contains 246 listings. Only eight have prices. The other 238 also lack brand names. Verify SKUs, imagery, warranties, ratings and specifications against actual suppliers. Enter confirmed stock at Main. New production databases begin at zero stock.
2. **Merchant configuration.** Verify support and sales inboxes, phone, business address, tax handling, delivery zones, COD limits, refunds, privacy notices and customer terms. Confirm the shipping charge, free shipping threshold and welcome discount. Enquiries still use the visitor's email app.
3. **Identity and payments.** Complete Google consent and authorised origins, SMS registration and real delivery tests, Razorpay onboarding, signed webhook delivery, payment reconciliation and refund testing. Local provider doubles cannot confirm live service.
4. **Operations.** Test backups and restore, add monitoring and rate limits, use individual staff authentication and MFA, change the local password before deployment, and review data retention. The owner can create and suspend editor and viewer accounts. Admin opening events are not a complete sign-in or security log.
5. **Fulfilment.** Staff update tracking manually. Automatic booking requires a configured courier adapter. There is no automatic abandoned payment reservation release. Validate inventory and payment reconciliation before taking real orders.

## Further improvements

- Add cross-device review attachments and conflict resolution for simultaneous cart edits.
- Add multiple draft lines, independent variant SKUs, a dedicated media management screen for deletion and storage quotas.
- Add transactional email and SMS delivery updates, returns intake, tax filing, e-invoicing and carrier-specific testing.
- Set up trusted city data only if needed. Check privacy and consent requirements. Unknown visitors stay unmapped.
- Before scaling, paginate staff queries on the server and move heavy media storage off the SQLite volume.

