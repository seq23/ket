import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { hasPlan, PROTECTED_EPISODES } from './billing/products';
import { billing } from './billing/adapter';
import { useLanguage } from './language';
import type { EpisodeAdProps } from './episode-ad';

export const episodeAdsEnabled = process.env.EXPO_PUBLIC_KET_ADS === '1' && process.env.EXPO_PUBLIC_KET_PREVIEW === '1';

export function EpisodeAd({ episodeId, theme, onResult }: EpisodeAdProps) {
  const { t } = useLanguage();
  const [shown, setShown] = useState(false);
  const closing = useRef(false);
  useEffect(() => {
    if (!episodeAdsEnabled) return;
    const timer = setTimeout(() => setShown(true), 800);
    return () => clearTimeout(timer);
  }, []);
  if (!episodeAdsEnabled) return null;

  async function close() {
    if (closing.current) return;
    closing.current = true;
    try {
      const episode = PROTECTED_EPISODES.find(({ id }) => id === episodeId);
      // Review exports serve public placeholder files. This never calls the Worker.
      if (shown && episode && !hasPlan(await billing.access())) {
        onResult(episode.mediaPath);
        return;
      }
      onResult(null);
    } catch {
      onResult(null);
    }
  }

  return (
    <Modal visible animationType="none" onRequestClose={() => void close()}>
      <View testID="preview-interstitial" accessibilityViewIsModal style={{
        flex: 1, justifyContent: 'center', alignItems: 'center', gap: theme.spacing.medium,
        padding: theme.spacing.large, backgroundColor: theme.color.surface,
      }}>
        <Text accessibilityRole="header" style={{
          color: theme.color.text, fontSize: theme.type.heading, fontWeight: theme.weight.bold,
        }}>{t('testAd')}</Text>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !shown }} disabled={!shown}
          testID="close-test-ad" onPress={() => void close()}
          style={{ justifyContent: 'center', minHeight: theme.size.hit, paddingHorizontal: theme.spacing.medium }}>
          <Text style={{ color: shown ? theme.color.accent : theme.color.muted, fontSize: theme.type.body }}>
            {t('closeAd')}
          </Text>
        </Pressable>
      </View>
    </Modal>
  );
}
