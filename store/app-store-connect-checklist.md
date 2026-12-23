# App Store Connect checklist: ads, SKAdNetwork, tracking, privacy labels (DRAFT)

DRAFT for the owner and counsel. Nothing here is submitted. Items marked OWNER need her App Store Connect or AdMob sign-in. This repo is public: no account details belong here.

Sources read 22 Dec 2026: [SKAdNetwork and ATT guide](https://developers.google.com/admob/ios/ios14), [Google's SKAdNetwork identifier list](https://developers.google.com/admob/ios/3p-skadnetworks), [Google's iOS data disclosure](https://developers.google.com/admob/ios/privacy/data-disclosure), [react-native-google-mobile-ads config plugin](https://github.com/invertase/react-native-google-mobile-ads) (options `skAdNetworkItems`, `userTrackingUsageDescription`).

## 1. SKAdNetwork (install attribution)

Built: `config/skadnetwork-items.js` holds Google's full published list (source URL in its header) and `app.config.js` passes it to the ads plugin, which writes `SKAdNetworkItems` into the iOS `Info.plist`. `npm run validate` fails when the list is missing, empty, malformed or without Google's own id `cstr6suwn9.skadnetwork`.

Verify before each submission:

- Re-copy the list from Google's page when its "Last updated" date is newer than 30 January 2026, then run `npm run validate`.
- OWNER, in the built archive: open the Info.plist of the release `.ipa` (or the EAS build's prebuild output) and confirm `SKAdNetworkItems` is there and starts with `cstr6suwn9.skadnetwork`. The check in CI reads the config Expo resolves, not the signed archive.
- No mediation is used, so Google's list is the whole list. Add a partner's identifiers only if a mediation adapter is ever added.

## 2. App Tracking Transparency (ATT) and the consent flow

What the app does today, from the code: a Google UMP consent step runs before the first ad request on every launch (`src/ad-consent.ts`), every ad request sets `requestNonPersonalizedAdsOnly` (`src/episode-ad.tsx`), and nothing calls the ATT prompt. So `NSUserTrackingUsageDescription` is deliberately not set, and `npm test` fails if it appears, so prompting for ATT later is a deliberate edit of that test, `app.config.js` and this checklist together. `npm run validate` fails if the code starts asking for ATT while the string is missing, or if the string is blank.

Verify:

- OWNER, AdMob: Privacy and messaging. Create the EU/UK consent (GDPR) message and attach it to the iOS app. Do not turn on the IDFA explainer message unless the owner and counsel decide to prompt for ATT; if they do, set `userTrackingUsageDescription` in `app.config.js` in the same change and keep the privacy label below in step.
- OWNER, counsel: confirm that non-personalized ads with no ATT prompt is the position. The existing line in [store-compliance.md](../docs/store-compliance.md) already says to confirm this before choosing not to prompt.
- On a test iPhone with the real AdMob app id, `EXPO_PUBLIC_KET_ADS_CONSENT_DEBUG=eea`: the consent form shows, and no tracking prompt appears on any path.

## 3. App Privacy ("nutrition label") in App Store Connect

Google lists what its SDK may collect: crash logs, performance data, a device identifier, advertising data (ads seen), coarse location derived from IP address, and product interaction. Declare each, as Google's page and Apple's current App Privacy form define them, then add KET's own data:

| Data | Why it is there | Check |
|---|---|---|
| Device ID | AdMob, third-party advertising and analytics | Declared as collected; purpose Third-Party Advertising |
| Advertising data, product interaction | AdMob, ad performance | Declared as collected |
| Coarse location (from IP address) | AdMob | Declared as collected |
| Crash data, performance data | AdMob SDK diagnostics | Declared as collected |
| Purchases, the anonymous customer code | RevenueCat; no name or email is collected | Declared as collected for app functionality |
| Push token | `expo-notifications`, only if notifications ship | Declared if the shipped build requests it |

- "Data Used to Track You": answer in step with section 2. With no ATT prompt and non-personalized requests, the draft position is that KET does not track; counsel confirms. If the answer becomes yes, the app must prompt for ATT.
- Check the SDK privacy manifest in the built archive against the label (Google's SDK 11.2.0 and later ship one) and re-answer when the SDK version changes.
- The label, the [Privacy Policy draft](privacy-policy.md) "Ads" section and the in-app Profile text must tell the same story; read them side by side before submission.
- If App Store Connect asks about the Advertising Identifier at submission, answer from the section 2 position and record the answer in the release notes.
