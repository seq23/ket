import { useEffect, useEffectEvent } from 'react';
import { AppState, Platform, StatusBar, StyleSheet, Text, View } from 'react-native';
import { unlockWithAd, type AdOutcome, type AdUnlock } from './ad-flow';
import { billing } from './billing/adapter';
import { useLanguage } from './language';
import type { Theme } from './theme';

// The phone build always uses Google's own test ads (TestIds). Real ad unit ids are an ad-account step, not code.
export const episodeAdsEnabled = true;

export type EpisodeAdProps = {
  episodeId: string;
  theme: Theme;
  /** A rewatch token: when the server accepts it, no ad is shown. */
  cleared?: string;
  onResult: (unlock: AdUnlock | null) => void;
};

/** Resolves 'shown' once the test interstitial opened and closed, and 'unavailable' when it cannot load or show. */
async function showInterstitial(setStatus: (hidden: boolean) => void): Promise<AdOutcome> {
  const { adsReady } = await import('./ad-consent');
  if (!await adsReady()) return 'unavailable';
  const { AdEventType, InterstitialAd, TestIds } = await import('react-native-google-mobile-ads');
  return new Promise<AdOutcome>((resolve) => {
    let opened = false;
    let done = false;
    const stops: (() => void)[] = [];
    const settle = (outcome: AdOutcome) => {
      if (done) return;
      done = true;
      clearTimeout(deadline);
      stops.forEach((stop) => stop());
      if (opened) setStatus(false);
      resolve(outcome);
    };
    // A load that takes too long never traps the viewer; the episode unlocks anyway.
    const deadline = setTimeout(() => settle('unavailable'), 12_000);
    const ad = InterstitialAd.createForAdRequest(TestIds.INTERSTITIAL, { requestNonPersonalizedAdsOnly: true });
    stops.push(ad.addAdEventListener(AdEventType.LOADED, () => {
      if (AppState.currentState !== 'active') {
        settle('unavailable');
        return;
      }
      ad.show().catch(() => settle('unavailable'));
    }));
    stops.push(ad.addAdEventListener(AdEventType.OPENED, () => {
      opened = true;
      clearTimeout(deadline);
      setStatus(true);
    }));
    stops.push(ad.addAdEventListener(AdEventType.CLOSED, () => settle(opened ? 'shown' : 'unavailable')));
    stops.push(ad.addAdEventListener(AdEventType.ERROR, () => settle('unavailable')));
    ad.load();
  });
}

export function EpisodeAd({ episodeId, theme, cleared, onResult }: EpisodeAdProps) {
  const { t } = useLanguage();
  const report = useEffectEvent(onResult);
  useEffect(() => {
    let active = true;
    let status: ReturnType<typeof StatusBar.pushStackEntry> | null = null;
    const setStatus = (hidden: boolean) => {
      if (Platform.OS !== 'ios') return;
      if (hidden && !status) status = StatusBar.pushStackEntry({ hidden: true });
      if (!hidden && status) {
        StatusBar.popStackEntry(status);
        status = null;
      }
    };
    void unlockWithAd({
      cleared,
      startAd: () => billing.startAd(episodeId),
      showAd: () => showInterstitial(setStatus),
      unlock: (proof) => billing.unlock(episodeId, proof),
    }).then((result) => { if (active) report(result); });
    return () => {
      active = false;
      setStatus(false);
    };
  }, [episodeId]);
  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, {
      justifyContent: 'center', alignItems: 'center',
      backgroundColor: theme.color.surface,
    }]}>
      <Text accessibilityRole="progressbar" style={{ color: theme.color.text }}>{t('loadingAd')}</Text>
    </View>
  );
}
