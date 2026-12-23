# Store compliance checklist (DRAFT)

Nothing here is submitted. Items marked OWNER need the owner's accounts, device or signature; items marked DONE are in this repo. No private content belongs in this file: the repo is public.

## Built in this repo

- DONE Free with ads from episode 7, no lock, one closable ad, a clean fallback when no ad loads ([billing.md](billing.md)).
- DONE Ad consent step (Google UMP) before the first ad request on every launch; "Ad privacy choices" in Profile when the consent state requires it; non-personalized ad requests only.
- DONE Privacy Policy and Terms of Use drafts in the app (Profile and plan screen) and in `store/`, marked DRAFT for counsel.
- DONE Price clear before paying: the store price on the plan screen, the amount due today, renewal price and cadence, and where to cancel on the confirmation screen. Restore is in Profile and on the plan screen.
- DONE Google's full SKAdNetwork list in the iOS config (`config/skadnetwork-items.js`), checked by `npm run validate`; the App Store Connect steps are in [store/app-store-connect-checklist.md](../store/app-store-connect-checklist.md).
- DONE No App Tracking Transparency prompt and no `NSUserTrackingUsageDescription`, matching non-personalized requests; `npm test` pins it.
- DONE Placeholder icon, adaptive icon and splash marked DRAFT (regenerate with `node scripts/make-draft-icons.mjs`).

## OWNER before any store submission

1. **AdMob account.** Create the app and an interstitial unit per platform. Replace the Google sample app IDs in `app.config.js` and `TestIds.INTERSTITIAL` in `src/episode-ad.tsx`. Keep sample IDs for every development build.
2. **UMP consent message.** In AdMob, Privacy and messaging, create a GDPR message and add it to the app. Google's sample app ID carries no message, so the real form cannot be seen before this. Test with `EXPO_PUBLIC_KET_ADS_CONSENT_DEBUG=eea` in a development build on a test device.
3. **Google Play Data safety.** Declare advertising ID use and the SDK's collected data from [Google's disclosure](https://developers.google.com/admob/android/privacy/play-data-disclosure). Declare the `AD_ID` permission in the Play Console ads declaration.
4. **Apple App Privacy.** Fill the nutrition label from [Google's iOS disclosure](https://developers.google.com/admob/ios/privacy/data-disclosure) and check the SDK privacy manifest in the built archive. Decide on App Tracking Transparency: requests are non-personalized and the app never prompts, but confirm with counsel before choosing not to. Follow the steps in [store/app-store-connect-checklist.md](../store/app-store-connect-checklist.md).
5. **Content rating and audience.** Answer the questionnaires for a micro-drama app with ads and in-app purchases. The Privacy Policy draft says not directed to children under 13; counsel confirms.
6. **RevenueCat and store products.** The project, store keys, the two plans, three endings per series at $0.99 and the `ending-credit` offers are in [billing.md](billing.md#not-built). Set `KET_RECEIPT_MODE=live` only at release, after a sandbox run.
7. **Counsel.** Review and replace both legal drafts, set a contact address, host them at public URLs, and enter the URLs in App Store Connect and Play Console.
8. **Real art.** Replace the placeholder icon set and add screenshots and series art. Filmed content replaces the placeholder clips.
9. **Subscription disclosure.** Apple 3.1.2 and Play subscription policy need the price, period and renewal terms near the buy button. Check the shipped build, not the preview, on a device.
