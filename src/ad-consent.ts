// Google's User Messaging Platform step (EU, UK and other regions that need consent). Ads are only requested once
// the SDK says canRequestAds. Test mode: EXPO_PUBLIC_KET_ADS_CONSENT_DEBUG=eea forces the EEA form on test devices.
import mobileAds, { AdsConsent, AdsConsentDebugGeography, AdsConsentPrivacyOptionsRequirementStatus } from 'react-native-google-mobile-ads';

let ready: Promise<boolean> | undefined;

export function adsReady() {
  ready ??= (async () => {
    const forceEurope = process.env.EXPO_PUBLIC_KET_ADS_CONSENT_DEBUG === 'eea';
    const info = await AdsConsent.gatherConsent(forceEurope ? { debugGeography: AdsConsentDebugGeography.EEA } : undefined);
    if (!info.canRequestAds) return false;
    await mobileAds().initialize();
    return true;
  })().catch(() => {
    ready = undefined;
    return false;
  });
  return ready;
}

export async function privacyOptionsRequired() {
  try {
    const info = await AdsConsent.requestInfoUpdate();
    return info.privacyOptionsRequirementStatus === AdsConsentPrivacyOptionsRequirementStatus.REQUIRED;
  } catch {
    return false;
  }
}

export async function showPrivacyOptions() {
  await AdsConsent.showPrivacyOptionsForm();
}
