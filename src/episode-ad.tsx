import { useEffect, useEffectEvent } from 'react';
import { AppState, Platform, StatusBar, StyleSheet, Text, View } from 'react-native';
import { billing } from './billing/adapter';
import { hasPlan } from './billing/products';
import { useLanguage } from './language';
import type { Theme } from './theme';

export const episodeAdsEnabled = __DEV__ && process.env.EXPO_PUBLIC_KET_ADS === '1';

export type EpisodeAdProps = {
  episodeId: string;
  theme: Theme;
  onResult: (source: string | null) => void;
};

export function EpisodeAd({ episodeId, theme, onResult }: EpisodeAdProps) {
  const { t } = useLanguage();
  const report = useEffectEvent(onResult);
  useEffect(() => {
    if (!episodeAdsEnabled) return;
    let active = true;
    let shown = false;
    let settled = false;
    let status: ReturnType<typeof StatusBar.pushStackEntry> | null = null;
    const unsubscribe: (() => void)[] = [];
    const deadline = setTimeout(() => finish(false), 12_000);

    function cleanup() {
      clearTimeout(deadline);
      unsubscribe.forEach((stop) => stop());
      unsubscribe.length = 0;
      if (status) {
        StatusBar.popStackEntry(status);
        status = null;
      }
    }

    async function finish(completed: boolean) {
      if (!active || settled) return;
      settled = true;
      cleanup();
      // A local SDK dismissal never grants access. Only the media Worker can do that.
      const source = completed ? await billing.media(episodeId).catch(() => null) : null;
      if (active) report(source);
    }

    async function present() {
      if (hasPlan(await billing.access())) {
        await finish(true);
        return;
      }
      if (!active || settled) return;
      const { AdEventType, InterstitialAd, TestIds } = await import('react-native-google-mobile-ads');
      if (!active || settled) return;
      const ad = InterstitialAd.createForAdRequest(TestIds.INTERSTITIAL, { requestNonPersonalizedAdsOnly: true });
      unsubscribe.push(ad.addAdEventListener(AdEventType.LOADED, () => {
        if (!active || settled || AppState.currentState !== 'active') {
          void finish(false);
          return;
        }
        void ad.show().catch(() => finish(false));
      }));
      unsubscribe.push(ad.addAdEventListener(AdEventType.OPENED, () => {
        shown = true;
        if (Platform.OS === 'ios') status = StatusBar.pushStackEntry({ hidden: true });
        clearTimeout(deadline);
      }));
      unsubscribe.push(ad.addAdEventListener(AdEventType.CLOSED, () => void finish(shown)));
      unsubscribe.push(ad.addAdEventListener(AdEventType.ERROR, () => void finish(false)));
      ad.load();
    }

    void present().catch(() => finish(false));
    return () => {
      active = false;
      cleanup();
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
