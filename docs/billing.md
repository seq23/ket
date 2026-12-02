# Ending purchases

The viewer selects one of three endings and sees the store price before checkout. An ending is a distinct non-consumable product. The app-wide checkout limit is three verified ending purchases for the same customer. The Library lists the endings that customer owns.

A device stores a random installation credential in SecureStore. The Worker derives a separate RevenueCat App User ID from it. A RevenueCat App User ID alone does not authorize KET requests. The Worker uses RevenueCat's server response to admit checkout and issue a short-lived, ending-specific playback URL. The Worker streams the clip from a private R2 binding with byte-range support. A local D1 reservation prevents two different ending checkouts from opening while a receipt is pending. A retry checks RevenueCat first and can reopen only the same non-consumable product until the store confirms it or the store sheet reports cancellation.

## Review builds

- `npm run preview:review` exports a web review build with the mock checkout and copies only the ending placeholders to `dist/media`. `npm run preview:serve` serves the files locally. The PR's App preview workflow records the three-card choice, confirmation and playback. The mock uses browser-local state, so the web recording shows UI behavior. The Worker tests cover provider verification separately.
- `npm run preview:web` exports the default web app with checkout disabled. App config rejects the preview switch for native exports and EAS builds.
- `npm run billing:local` applies the migration and seeds the ending clips in local R2, then starts Wrangler on loopback. Without credentials the Worker returns HTTP 503. No Worker has been deployed.
- `node --import tsx --test --test-reporter=dot tests/ending-purchases.test.ts` checks the Worker against emulated D1 and R2 and a fixed RevenueCat response.

## Not built

- **NAMED STOP [STORE_ACCOUNTS]** The RevenueCat project, public Test Store SDK key, server API key and configured products are required for a provider-backed purchase. Use the non-consumable identifiers derived in `src/billing/products.ts` at the approved $0.99 US price. Once provisioned, inject `REVENUECAT_API_KEY`, a stable random `KET_ACCESS_SECRET` of at least 32 characters, `EXPO_PUBLIC_KET_REVENUECAT_TEST_KEY`, and the review device's `EXPO_PUBLIC_KET_BILLING_URL` via Boss OS vault. Run the app as a native development build with the RevenueCat Test Store key. Actual Apple and Google sandbox purchase and cancellation behavior are unverified. The adapter refuses to open a native store checkout in a release build.
- Restoring an installation's purchases, plan checkout, renewal reminders, and cancel controls are in Step 4. A fresh installation has a new credential. The three-purchase limit applies to the verified purchase history associated with the restored customer once restore is wired.
