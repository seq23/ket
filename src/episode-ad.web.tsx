import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { unlockWithAd } from './ad-flow';
import { billing } from './billing/adapter';
import { useLanguage } from './language';
import type { EpisodeAdProps } from './episode-ad';

export const episodeAdsEnabled = process.env.EXPO_PUBLIC_KET_ADS === '1' && process.env.EXPO_PUBLIC_KET_PREVIEW === '1';

export function EpisodeAd({ episodeId, theme, cleared, onResult }: EpisodeAdProps) {
  const { t } = useLanguage();
  const [shown, setShown] = useState(false);
  const [rewatch, setRewatch] = useState(!!cleared);
  const closing = useRef<(() => void) | null>(null);
  const report = useEffectEvent(onResult);
  useEffect(() => {
    if (!episodeAdsEnabled) return;
    let active = true;
    const timer = setTimeout(() => setShown(true), 800);
    void unlockWithAd({
      cleared,
      startAd: () => billing.startAd(episodeId),
      // The preview's marked test ad waits for the viewer to close it.
      showAd: () => new Promise((resolve) => {
        closing.current = () => resolve('closed');
        setRewatch(false);
      }),
      unlock: (proof) => billing.unlock(episodeId, proof),
    }).then((result) => { if (active) report(result); });
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [episodeId]);
  if (!episodeAdsEnabled || rewatch) return null;

  function close() {
    if (shown) closing.current?.();
  }

  return (
    <Modal visible animationType="none" onRequestClose={close}>
      <View testID="preview-interstitial" accessibilityViewIsModal style={{
        flex: 1, justifyContent: 'center', alignItems: 'center', gap: theme.spacing.medium,
        padding: theme.spacing.large, backgroundColor: theme.color.surface,
      }}>
        <Text accessibilityRole="header" style={{
          color: theme.color.text, fontSize: theme.type.heading, fontWeight: theme.weight.bold,
        }}>{t('testAd')}</Text>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !shown }} disabled={!shown}
          testID="close-test-ad" onPress={close}
          style={{ justifyContent: 'center', minHeight: theme.size.hit, paddingHorizontal: theme.spacing.medium }}>
          <Text style={{ color: shown ? theme.color.accent : theme.color.muted, fontSize: theme.type.body }}>
            {t('closeAd')}
          </Text>
        </Pressable>
      </View>
    </Modal>
  );
}
