# Production website refinement — authentication, carousel, black MIS navigation, Live View and premium motion

## Objective

Work directly inside the existing e-commerce website and MIS repository. Inspect the current application, routes, styles, authentication, database, analytics, shared components and feature flags before editing. Implement the changes below in the actual project using its established framework and backend. Preserve its brand, genuine product data, customer accounts, orders, inventory, checkout, COD configuration, payment status, staff roles and permissions, and real activity history. Do not replace these with dummy records or create another static HTML preview. Use maintainable components and secure server-side integrations. Remove outdated prototype and unsafe innerHTML code where it is actually used.

The website should feel polished, calm, modern and responsive, with a distinct brand identity, a floating glass material system and carefully controlled animation. Use the two supplied videos as motion and interaction references. Their UI examples illustrate principles. Adapt the principles to the existing brand and workflow.

## 1. Customer authentication and account continuity

- Remove the customer-facing "Authenticator code" (TOTP app) screen, label, form field and any dead links that lead to it.
- Restore the existing "Continue with Google" button with the approved Google logo and recognizable Google sign-in styling. Wire it to the existing real Google OAuth service and its actual callback, session and account-recovery flow.
- A returning customer who uses the same verified Google identity must enter their existing customer account and see the same previous orders, addresses and account preferences. Use a server-verified identity and established account-linking mechanism. Keep account selection available for switching Google accounts. Do not create duplicate accounts or silently merge unverified emails.
- Preserve the existing email OTP fallback with a clear "Email verification code" label. Email OTP and an authenticator-app code are different things.
- If the mobile SMS OTP service has already been configured, preserve it. If it is unconfigured, disable that option gracefully and explain the configuration in the implementation report.
- Only actual successful authentication may create a session. Use the existing identity provider, return-path validation, session expiration and appropriate rate limiting.
- Public customer pages must contain no visible Staff Sign In, Admin Sign In, Staff ID, staff password, internal menu or administrative navigation. Public loading, slow network, refresh and error states must also remain clean.
- Separate staff access into the protected MIS route or authorized staff account flow. Verify permissions before rendering administrative content and at each protected backend endpoint. Keep staff credentials out of client bundles and public responses. An invisible link is not an access control.
- Remove any redundant application-specific authenticator-code screen from staff entry if it is replaced by an existing authorized identity provider login. Preserve administrator account protection and provider-enforced MFA when required. Do not bypass a currently enforced security factor or grant MIS access to every Google user.
- Keep the storefront and admin route layouts separated, including their loading and error boundaries. No admin flashes during hydration.

## 2. Homepage hero banner — corrected interaction

Remove all hover-triggered effects that open, enlarge, lift, tilt or pop out the first homepage banner or other rotating hero slides. The entire banner surface should stay still when the pointer enters or leaves it. Keep the premium glass appearance as a static visual treatment, with a translucent information layer, subtle inner highlight, rounded corners and soft shadow. Preserve the existing images and their aspect ratios.

### Default controls

- Remove visible large left and right navigation arrows from the banner edges.
- Keep a minimal bottom-centre set of small circular dots, one per banner. The active dot is clearly distinguished. Dots are directly clickable.
- Place a single small pause button beside the dots. The pause icon becomes a play icon after pause.
- Arrows must be completely hidden by default. Reveal the two small previous/next buttons only when the cursor enters the pause control area, or keyboard focus enters the control. The reveal is a compact glass group beside the pause button. When the pointer leaves the control group and focus moves elsewhere, retract it smoothly.
- Hovering the banner image, title, product, CTA or background must never reveal arrows or popups.
- No left/right controls floating over the banner itself.
- No layout shift when controls appear. No duplicate icon. No unnecessary tooltip. No automatic opening of a promotion modal.
- Mobile uses dot taps, pause/play and horizontal swipes. Keyboard users can use all controls without hovering.

### Banner motion

- Automatic slide timing should remain consistent, initially around 5.5 seconds. Respect the user's chosen pause state and reduced-motion setting.
- Pause transitions while the carousel controls have focus or are being interacted with. Stop unnecessary autoplay when the browser tab is hidden.
- Animate only the content transition between slides, using a smooth 400–550 ms crossfade. Do not zoom, shake, bounce or rotate the whole banner.
- Keep the banner and surrounding homepage geometry stable during image loading. Preload the first banner and optimize other assets.
- Preserve existing shopping CTA links, offers and destinations. A customer's banner click should navigate only if it is a deliberate click on an intended link.

## 3. MIS main menu — black left sidebar only

Change the left-hand admin navigation panel to premium black. Keep the content area on the right in its existing light or branded theme. Do not apply a full-dashboard dark mode.

Use the following starting values and adapt them to the current design tokens.

- Sidebar background #101112.
- Primary text #F4F4F5. Secondary text approximately #A1A1AA.
- Active item #292B30 with white label, subtle depth and a 10–12 px radius.
- Hover item white at approximately 5–7% opacity.
- Sidebar expanded width around 248–252 px, collapsed width around 72 px on desktop. Make the mobile menu accessible via the existing navigation and drawer.
- Use consistent existing SVG icons or a single approved icon set, around 18–20 px and a consistent stroke.
- Use 40–44 px interactive item heights and aligned icon/label spacing.
- Organize sales, products, customers, analytics, logistics, marketing, staff and settings using restrained group labels and whitespace.
- Remove horizontal separator lines, ornamental border lines and unnecessary outlines from this panel. Use gaps to separate groups.
- Keep the sidebar scrollable when required and the active page obvious. Retain keyboard navigation and visible keyboard focus.
- Provide a smooth collapse and expansion, with clean icon alignment and no label clipping or page flashes.
- Keep the current page title, main content, graphs, product tables and order tables on the right intact. Apply glass styling selectively to meaningful panels. Tables must remain clear and dense enough for daily business work.
- Let menus and grouped selections animate from their trigger positions with controlled transitions. Do not blanket-animate every navigation row on hover.

## 4. Live View Earth — clean globe with invisible geographical boundaries

Upgrade the globe to a fluid, calm, high-quality interactive visual. Preserve the existing real analytics connections.

- Remove every visible country border, state border, latitude/longitude line, geographical grid, wireframe, connecting arc, decorative route, thick region outline and unnecessary ring. Do not merely turn the lines into a faint colour. Disable the corresponding rendering layers.
- Draw the Earth with a softly lit ocean, unified land surface, subtle atmospheric depth and smooth shading. A coastline may remain as the natural edge of the land colour. No borders between neighbouring countries.
- Use a dissolved land geometry or suitable texture for the visible surface. Keep separate country and Indian state polygons in a hidden hit-testing layer. Data for these polygons must be accurate, approved for the target market, and appropriately licensed.
- On hover, identify the geographic point under the pointer on the visible hemisphere. Display a compact, floating glass label with just the geographic name. No map outline, filled region highlight, sales card or additional overlay on simple hover.
- Outside India, show only the country name. Example: Japan, Australia, France, Russia.
- Inside India, prioritize the Indian state or Union Territory name followed by India. Example: Haryana, India; Maharashtra, India; Delhi, India.
- Antarctica displays Antarctica. Open ocean shows no country label.
- Use the existing complete country dataset and complete Indian state/UT dataset. Handle island regions, borders, wraparound and polygons with holes. Do not invent labels or draw inaccurate approximate boundaries.
- Tooltip must follow the cursor smoothly with viewport clamping. Avoid flickering, repeating animation or large popup cards. Hide it when the cursor leaves the globe or moves over water. Detect only the front-facing surface. Mobile can tap to reveal the label. Provide an accessible region lookup for keyboard users.
- Rotate slowly by default, around 2–3 degrees per second where appropriate. Pause rotation during hover to allow stable identification. Drag with natural inertia and smooth deceleration. Allow zoom and provide a reset view. Keep the current view when analytics refresh.
- Target a smooth 60 FPS on suitable devices, with reduced resolution and a lightweight fallback on slower devices. Cap pixel ratio and avoid recreating geometry every frame. Stop work that is unnecessary in hidden or offscreen views. Respect reduced-motion preferences.
- If visitor markers are retained, make them subtle, small, aggregated and driven by genuine active-session data. Disable connecting lines. Never expose exact personal coordinates, individual IP addresses or private customer locations.
- Show accurate empty states when no active visitors or map data is available. Never simulate visitor activity.

## 5. Video 1 — apply all 19 UX and animation principles

The first reference is the short clip titled "19 Principles of UX & Animation." The following mapping is based on the on-screen list and demonstrations. Implement each principle where it improves a real interaction.

| Principle | Application in this website |
|---|---|
| Exaggeration | A brief, measured shake or clear visual response for an invalid field, accompanied by actual validation text. |
| Origin awareness | Menus, drawers and popovers appear from their triggering button and close back towards it. |
| Staggering | Newly loaded card groups or notifications enter 25–40 ms apart. Never delay required information. |
| Squash and stretch | Very slight scale changes for toggle knobs and pressed buttons. Never distort product photography or tables. |
| Rubber banding | Mild elastic resistance at the ends of bounded gestures where appropriate. Avoid overriding native scrolling. |
| Doherty threshold | Acknowledge input promptly, ideally within 100 ms. Search suggestions should appear within about 400 ms when feasible, with truthful loading feedback. |
| Anticipation | A small press state before a real action or opening transition. |
| Fitts's law | Comfortable touch targets, adequate hit areas and commonly used controls close to their context. |
| Slow in, slow out | Natural acceleration/deceleration for the sidebar, tabs, menus and globe movement. |
| Hick's law | Simplify checkout and group admin actions by purpose. Hide irrelevant options. |
| Follow-through | Secondary indicators settle briefly after the main transition, especially when a tab changes. |
| Arcs | Use a gentle curved path only in suitable small animations such as a product-to-cart indicator. |
| Von Restorff effect | One visually dominant primary action per task using the existing brand accent. |
| Timing | Keep hover/press transitions around 120–180 ms, menu openings around 160–240 ms and major panel transitions around 220–300 ms. |
| Interruptible motion | Opening, closing and repeated interactions respond from the current visual state instead of waiting for an animation to finish. |
| Secondary action | Lightweight icon or status feedback after real wishlist, cart or order events. |
| Solid drawing | Consistent depth, orientation, lighting and icon proportions. |
| Frequency of use | Keep frequently used MIS actions such as search, orders and inventory immediately accessible. |
| Peak-end rule | Finish real order placement, uploads or settings saves with a clear success state and next action. |

## 6. Video 2 — ten refined UI transitions

The second reference is the clip titled "10 High Craft Transitions AI Won't Do Unless You Ask." Use these interactions in appropriate areas of the website. Keep their duration and intensity restrained.

1. **Toggle squash.** A settings switch gently compresses and stretches its knob during movement. The actual state comes from the saved configuration.
2. **Hold to confirm.** For destructive admin actions, use visible hold progress followed by explicit confirmation and an accessible keyboard alternative. Validate permissions and complete the mutation on the backend. Never require holding for normal shopping.
3. **Magnetic button.** An optional small pointer-following response for selected standalone CTA buttons only. Exclude every hero banner, its controls, frequent data-table actions and touch devices. Keep the focus ring and hit area fixed.
4. **Tap pill glide.** The active pill slides smoothly between Day, Week, Month and Year, or between real filters. Keep labels stable.
5. **Skeleton handoff.** Match the loading skeleton closely to the final layout, then fade to real content without layout jumps or forced delays.
6. **Button to progress.** For operations such as uploading images, importing products or saving settings, smoothly transition the button into a loading/progress state. Display a percentage only from measurable progress. Use an indeterminate state otherwise. Disable duplicate submissions and show real success or failure.
7. **Origin-aware menu.** Open action menus at their button, with the transition origin at the correct anchor. Add Escape, outside-click dismissal and proper focus restoration.
8. **Search expand.** Expand the search field smoothly on focus, reveal nearest-match suggestions, debounce requests and cancel obsolete results. Maintain keyboard and mobile usability.
9. **Velocity tilt.** Give optional slider value labels a small velocity-dependent tilt, returning to level when motion stops. Do not apply to navigation cards, hero banners or the globe.
10. **Liquid heart.** Wishlist buttons use a subtle spring-like shape/scale response when the actual saved state changes. Revert the UI and show an error if the update fails.

No perpetual bouncing, noisy glowing backgrounds, heavy page-wide blur, scroll hijacking or artificial processing delays. Disable purely decorative movement for reduced-motion preferences.

## 7. Glass design, spacing, icons and hierarchy

- Keep glass as a visual accent for banners, selected status cards, top navigation overlays, menus and small floating tooltips. Use readable contrast and a solid fallback where blur is unsupported.
- Use the existing brand colour and typography. Keep the black MIS sidebar isolated from right-side screen styling.
- Establish reusable design tokens for spacing, border radii, icon sizes, shadow, opacity, motion timings and easing. Start with a 4 px spacing grid, 12–20 px card radii, 16–24 px panel spacing, and one consistent icon set.
- Do not add fake badges, decorative text or additional card borders without purpose. Use clear group spacing.
- Ensure the store homepage, product page, search, cart, checkout, account, staff management, activity feed and MIS tables remain visually consistent.
- Loading, empty, error, disabled, success, hover, focus and active states must be complete and visually coherent.

## 8. Genuine website operation and existing integrations

Keep the earlier production requirements intact. No preview mode, sample orders, fake analytics or hardcoded credentials. Maintain real checkout and Cash on Delivery as the active payment method for now. Payment status remains pending collection until authorized collection or reconciliation. Preserve the existing database, inventory transactions, order IDs, addresses, shipping information and customer histories.

Staff accounts must retain role-based access, genuine session presence and actual audit history. Real login and logout events should appear promptly through the existing authorized real-time subscription; show timestamps and status accurately. Do not generate fictitious sessions or events. If a connection drops, show its state truthfully. Avoid exposing sensitive authentication details in logs.

Use the existing authentication, products, order, COD, analytics and activity endpoints. If credentials, geographic datasets or integrations are missing, list those specific items and keep unavailable features safely disabled. Never claim an integration works without verification.

## 9. File organization and implementation requirements

Use the project's existing folder structure when it is already suitable. The accompanying React reference components demonstrate the requested behaviour and can be adapted into the existing framework.

Suggested separation:

- storefront / HeroCarousel, CustomerSignIn, account and checkout
- admin / protected layout, AdminSidebar, LiveGlobe, staff management and activity history
- motion / shared interaction components and hooks
- styles / shared tokens, component styles and reduced-motion support
- server / existing authentication, permissions, orders, database and analytics services
- tests / unit, integration and end-to-end scenarios

Remove obsolete duplicate files and old interaction handlers after the replacement has been integrated and tested. Do not delete data or functioning modules. Avoid direct innerHTML manipulation. Keep standard semantic DOM elements generated by the production framework.

## 10. Release acceptance criteria

Verify all of these in the existing project on desktop and mobile.

- Customer login contains no authenticator-app field and has a functional Google sign-in option when configured.
- Returning Google customers receive the correct existing account and orders. Email verification still works.
- No staff/admin UI appears in public storefront routes, loading states, slow refresh or errors. Unauthorized protected routes and APIs are rejected.
- The MIS left sidebar is black and free of decorative lines. Right-side content retains its current colours and layout.
- Banner hover does not move, enlarge or open anything. Dots and pause are visible; arrows are hidden until interacting with the pause area. All controls work with keyboard and mobile input.
- Banner autoplay, pause, resumption and swipe work without duplicate timers or layout shifts.
- All visible boundary lines, decorative grid lines and routes have been removed from Live View. Geographic hit-testing still identifies countries and Indian states/UTs accurately; Antarctica works and oceans remain unlabelled.
- Globe interaction is smooth on the target mobile and desktop devices. Existing live analytics and session activity remain genuine.
- All 29 reference-video principles have been considered and applied where they improve the interface. Verify timing, interruption, responsiveness, focus handling and accessibility.
- All existing checkout, order processing, staff and COD workflows still work with actual data.
- Run the project's lint, typecheck, build, automated tests and end-to-end tests. Test slow network, invalid login, expired session, failed save, reduced motion, touch interaction and empty data.
- Provide an exact changed-file list and report passed tests, failed tests, untested integrations, credentials still needed and deployment status.

Implement these changes directly. Deliver the complete updated source folder with the actual code files and a clear integration/change report. Do not present an additional preview-only website or claim a production deployment that has not happened.
