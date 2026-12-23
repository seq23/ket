import Ionicons from '@expo/vector-icons/Ionicons';
import { useEvent, useEventListener } from 'expo';
import { shareAsync } from 'expo-sharing'; // Copied from: keepmyproof src/native/files.ts @ 7155163
import { useVideoPlayer, VideoView, type VideoSource } from 'expo-video';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { AppState, Modal, PanResponder, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureRef, releaseCapture } from 'react-native-view-shot';
import { FREE_EPISODES, type StoryItem, type Series } from './catalog';
import { seriesHook } from './catalog-copy';
import { useLanguage } from './language';
import { FREE_MEDIA } from './preview-media';
import type { StringKey } from './strings';
import type { Theme } from './theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

async function shareText(message: string) {
  if (Platform.OS !== 'web') {
    await Share.share({ message });
  } else if (typeof navigator.share === 'function') {
    await navigator.share({ text: message });
  } else {
    await navigator.clipboard.writeText(message);
    return 'copied';
  }
}

function shareWasCancelled(error: unknown) {
  return error instanceof Error && error.name === 'AbortError';
}

export function IconButton({
  icon, label, theme, onPress, selected, disabled = false, testID,
}: {
  icon: IconName; label: string; theme: Theme; onPress: () => void; selected?: boolean; disabled?: boolean; testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => ({
        width: theme.size.hit, height: theme.size.hit, borderRadius: theme.size.hit / 2,
        alignItems: 'center', justifyContent: 'center',
        backgroundColor: pressed ? theme.player.line : theme.player.control, opacity: disabled ? 0.5 : 1,
      })}
    >
      <Ionicons name={icon} size={theme.size.icon} color={selected ? theme.player.accent : theme.player.text} />
    </Pressable>
  );
}

function Clip({
  item, source, active, shouldPlay, seekTo, captions, theme, onProgress, onEnded,
}: {
  item: StoryItem; source: VideoSource; active: boolean; shouldPlay: boolean; seekTo: number;
  captions: boolean; theme: Theme; onProgress: (seconds: number) => void;
  onEnded: () => void;
}) {
  const { locale, t } = useLanguage();
  const player = useVideoPlayer(source, (instance) => {
    // Browsers permit automatic playback of muted media.
    instance.muted = Platform.OS === 'web';
    instance.timeUpdateEventInterval = 0.25;
  });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const { availableSubtitleTracks } = useEvent(player, 'availableSubtitleTracksChange', {
    availableSubtitleTracks: player.availableSubtitleTracks,
  });
  const didSeek = useRef(false);
  const initialSeek = useRef(seekTo);
  initialSeek.current = seekTo;

  useEffect(() => {
    if (!active) {
      player.pause();
      return;
    }
    if (status !== 'readyToPlay') return;
    if (!didSeek.current) {
      const start = initialSeek.current;
      player.currentTime = start < item.durationSeconds - 1 ? start : 0;
      didSeek.current = true;
    }
    if (!shouldPlay) {
      player.pause();
      return;
    }
    if (player.currentTime >= item.durationSeconds - 0.1) player.currentTime = 0;
    player.play();
  }, [active, item.durationSeconds, player, shouldPlay, status]);

  useEffect(() => {
    if (!availableSubtitleTracks?.length) return;
    player.subtitleTrack = captions
      ? availableSubtitleTracks.find(({ language }) => language.toLowerCase().split('-')[0] === locale) ?? null
      : null;
  }, [availableSubtitleTracks, captions, locale, player]);

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (active && didSeek.current) onProgress(currentTime);
  });
  useEventListener(player, 'playToEnd', () => {
    if (active) onEnded();
  });

  return (
    <View
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
      style={[StyleSheet.absoluteFill, { opacity: active ? 1 : 0, pointerEvents: 'none' }]}
      testID={active ? 'active-clip' : undefined}
    >
      <VideoView
        player={player}
        style={{ width: '100%', height: '100%' }}
        contentFit="contain"
        surfaceType="textureView"
        nativeControls={false}
        playsInline
      />
      {active && status === 'error' && (
        <View style={[StyleSheet.absoluteFill, {
          alignItems: 'center', justifyContent: 'center', backgroundColor: theme.player.background,
          padding: theme.spacing.large,
        }]}>
          <Text accessibilityRole="alert" style={{ color: theme.player.text, fontSize: theme.type.body }}>
            {t('videoError')}
          </Text>
        </View>
      )}
    </View>
  );
}

type Props = {
  series: Series;
  episode: StoryItem;
  resumeAt: number;
  active: boolean;
  mediaReady: boolean;
  protectedMedia?: Record<string, string>;
  /** True for a viewer without a plan: episodes past the free six play after one ad. */
  freeWithAds: boolean;
  saved: boolean;
  theme: Theme;
  onRemember: (seconds: number) => void;
  onEpisode: (number: number) => void;
  onBrowse: () => void;
  onSeries: () => void;
  onEpisodes: () => void;
  onSave: () => void;
  onFinale: () => void;
};

export function EpisodePlayer({
  series, episode, resumeAt, active, mediaReady, protectedMedia, freeWithAds, saved, theme, onRemember, onEpisode, onBrowse, onSeries, onEpisodes, onSave, onFinale,
}: Props) {
  const { locale, t } = useLanguage();
  const [pausedEpisode, setPausedEpisode] = useState<string | null>(null);
  const [captions, setCaptions] = useState(true);
  const [position, setPosition] = useState({ id: episode.id, seconds: resumeAt });
  const [foreground, setForeground] = useState(true);
  const [shareStatus, setShareStatus] = useState<StringKey | null>(null);
  const remembered = useRef({ id: episode.id, seconds: Math.floor(resumeAt) });

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setForeground(state === 'active'));
    return () => subscription.remove();
  }, []);

  const previous = episode.number > 1 ? episode.number - 1 : null;
  const next = episode.number < series.episodes.length ? episode.number + 1 : null;
  const adNext = !!next && next > FREE_EPISODES && freeWithAds;
  const finaleReached = next === null && (position.id === episode.id ? position.seconds : resumeAt) >= episode.durationSeconds;
  function togglePlayback() {
    setPausedEpisode((paused) => paused === episode.id ? null : episode.id);
  }

  function releasePlaybackGesture(dx: number, dy: number) {
    if (Math.hypot(dx, dy) < 12) {
      togglePlayback();
    } else if (Math.abs(dy) > Math.abs(dx)) {
      if (dy < -38 && next) onEpisode(next);
      if (dy > 38 && previous) onEpisode(previous);
    }
  }

  const releaseGesture = useRef(releasePlaybackGesture);
  releaseGesture.current = releasePlaybackGesture;
  const nativeGestures = useMemo(() => Platform.OS === 'web' ? null : PanResponder.create({
    onStartShouldSetPanResponderCapture: () => true,
    onPanResponderRelease: (_, { dx, dy }) => releaseGesture.current(dx, dy),
  }), []);
  const playbackSurface = useRef<ComponentRef<typeof View>>(null);
  const pointerStart = useRef<{ id: number; x: number; y: number } | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const surface = playbackSurface.current;
    if (!(surface instanceof HTMLElement)) return;
    const stopBrowserSwipe = (event: TouchEvent) => {
      const start = pointerStart.current;
      if (!start || event.touches.length !== 1 || !event.cancelable) return;
      const touch = event.touches[0];
      if (Math.abs(touch.clientY - start.y) > Math.abs(touch.clientX - start.x)) event.preventDefault();
    };
    // The player handles vertical drags. Keep the browser from treating them as a scroll gesture.
    surface.addEventListener('touchmove', stopBrowserSwipe, { passive: false });
    return () => surface.removeEventListener('touchmove', stopBrowserSwipe);
  }, []);

  const ready = active && foreground;
  const wantsPlay = ready && pausedEpisode !== episode.id;
  const elapsed = position.id === episode.id ? position.seconds : resumeAt;

  function saveTime(seconds: number) {
    const withinClip = Math.max(0, Math.min(episode.durationSeconds, seconds));
    if (!Number.isFinite(withinClip)) return;
    setPosition({ id: episode.id, seconds: withinClip });
    const whole = Math.floor(withinClip);
    if (remembered.current.id === episode.id && remembered.current.seconds === whole) return;
    remembered.current = { id: episode.id, seconds: whole };
    onRemember(whole);
  }

  async function shareEpisode() {
    const message = `${series.title} · ${t('episode', { number: episode.number })}\n${seriesHook(series, locale)}`;
    try {
      setShareStatus(await shareText(message) === 'copied' ? 'episodeCopied' : null);
    } catch (error) {
      if (!shareWasCancelled(error)) setShareStatus('episodeShareError');
    }
  }

  const playerText = { color: theme.player.text, fontSize: theme.type.caption };
  const queued = series.episodes.slice(Math.max(0, episode.number - 2), episode.number + 1);

  return (
    <View style={{ flex: 1, backgroundColor: theme.player.background }} testID="episode-player">
      {/* The video stage sits above the controls panel, so the controls never cover the picture. */}
      <View style={{ flex: 1 }}>
      {/* Attach media after hydration so the browser player hears the initial canplay event. */}
      {mediaReady && queued.map((item) => {
        const source = FREE_MEDIA[item.id] ?? protectedMedia?.[item.id];
        return source === undefined ? null : (
          <Clip key={item.id} item={item} source={source} active={item.id === episode.id}
            shouldPlay={wantsPlay} seekTo={item.id === episode.id ? resumeAt : 0} captions={captions}
            theme={theme} onProgress={saveTime}
            onEnded={() => {
              setPausedEpisode(item.id);
              saveTime(item.durationSeconds);
              if (item.number === series.episodes.length) onFinale();
              // The next episode plays by itself. A free viewer's next ad episode goes through the ad first.
              else if (item.id === episode.id && foreground) onEpisode(item.number + 1);
            }}
          />
        );
      })}
      <View
        {...nativeGestures?.panHandlers}
        ref={playbackSurface}
        onPointerDown={Platform.OS === 'web' ? ({ nativeEvent }) => {
          const { button, clientX, clientY, isPrimary, pointerId } = nativeEvent;
          if (!isPrimary || button !== 0) return;
          pointerStart.current = { id: pointerId, x: clientX, y: clientY };
          if (nativeEvent.pointerType === 'mouse') playbackSurface.current?.setPointerCapture(pointerId);
        } : undefined}
        onPointerUp={Platform.OS === 'web' ? ({ nativeEvent }) => {
          const start = pointerStart.current;
          if (!start || start.id !== nativeEvent.pointerId) return;
          pointerStart.current = null;
          releasePlaybackGesture(nativeEvent.clientX - start.x, nativeEvent.clientY - start.y);
        } : undefined}
        onPointerCancel={Platform.OS === 'web' ? ({ nativeEvent }) => {
          if (pointerStart.current?.id === nativeEvent.pointerId) pointerStart.current = null;
        } : undefined}
        onClick={Platform.OS === 'web' ? ({ nativeEvent }) => {
          if ('detail' in nativeEvent && nativeEvent.detail === 0) togglePlayback();
        } : undefined}
        accessible
        accessibilityRole="button"
        accessibilityLabel={t(wantsPlay ? 'pauseEpisode' : 'playEpisode')}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === 'activate') togglePlayback();
        }}
        tabIndex={0}
        onKeyDown={Platform.OS === 'web' ? (event) => {
          const { key, repeat } = event.nativeEvent;
          if (key !== 'Enter' && key !== ' ') return;
          event.preventDefault();
          if (!repeat) togglePlayback();
        } : undefined}
        style={[StyleSheet.absoluteFill, Platform.OS === 'web' ? ({ touchAction: 'none', userSelect: 'none' } as object) : null]}
        testID="playback-toggle"
      />

      <View style={[styles.row, { padding: theme.spacing.medium, gap: theme.spacing.small }]}>
        <Pressable onPress={onBrowse} accessibilityRole="button" testID="browse-series"
          style={({ pressed }) => [styles.row, {
            minHeight: theme.size.hit, paddingHorizontal: theme.spacing.medium,
            gap: theme.spacing.small, borderRadius: theme.size.hit / 2,
            backgroundColor: pressed ? theme.player.line : theme.player.control,
          }]}>
          <Ionicons name="layers-outline" size={theme.size.icon} color={theme.player.text} />
          <Text style={playerText}>{t('browseSeries')}</Text>
        </Pressable>
        <IconButton icon="list-outline" label={t('episodes')} theme={theme} onPress={onEpisodes} testID="open-episodes" />
      </View>

      <View style={{ flex: 1, pointerEvents: 'none', justifyContent: 'center', alignItems: 'center' }}>
        {ready && pausedEpisode === episode.id && (
          <View style={{
            pointerEvents: 'none', marginTop: theme.spacing.section * 3,
            backgroundColor: theme.player.control, borderRadius: theme.size.hit, padding: theme.spacing.small,
          }}>
            <Ionicons name="play" color={theme.player.text} size={theme.size.icon} />
          </View>
        )}
      </View>

      </View>

      <View style={{ backgroundColor: theme.player.chrome, padding: theme.spacing.medium, gap: theme.spacing.small }}>
        <View style={[styles.row, { gap: theme.spacing.small }]}>
          <Text style={{
            color: theme.player.accent, fontSize: theme.type.label, fontWeight: theme.weight.bold,
          }} testID="episode-count">{t('episodeCount', { number: episode.number, total: series.episodes.length })}</Text>
          <View style={[styles.row, { gap: theme.spacing.small }]}>
            <IconButton icon={saved ? 'heart' : 'heart-outline'} label={t(saved ? 'removeSavedSeries' : 'saveSeries')}
              theme={theme} onPress={onSave} selected={saved} testID="save-series" />
            <IconButton icon="share-outline" label={t('shareEpisode')} theme={theme} onPress={() => void shareEpisode()} />
          </View>
        </View>
        <Pressable onPress={onSeries} accessibilityRole="button" testID="open-series"
          style={({ pressed }) => ({ opacity: pressed ? 0.72 : 1 })}>
          <Text style={{ color: theme.player.text, fontSize: theme.type.heading, fontWeight: theme.weight.bold }}>
            {series.title}
          </Text>
        </Pressable>
        <Text style={[playerText, { color: theme.player.muted }]}>{episode.title}</Text>
        <Text style={[playerText, { color: theme.player.muted, fontSize: theme.type.label }]}>{t('placeholder')}</Text>
        {shareStatus && <Text accessibilityLiveRegion="polite" style={playerText}>{t(shareStatus)}</Text>}
        <View style={{
          backgroundColor: theme.player.line, height: theme.size.progress, marginTop: theme.spacing.tiny,
        }} accessibilityRole="progressbar" accessibilityLabel={t('episodeProgress')}
          accessibilityValue={{ min: 0, max: episode.durationSeconds, now: Math.floor(elapsed) }}>
          <View style={{ width: `${elapsed / episode.durationSeconds * 100}%`, height: '100%', backgroundColor: theme.player.accent }} />
        </View>
        <View style={styles.row}>
          <IconButton icon="chevron-down" label={t('previousEpisode')} theme={theme} testID="previous-episode" disabled={!previous}
            onPress={() => previous && onEpisode(previous)} />
          <IconButton icon="text-outline" label={t(captions ? 'captionsOff' : 'captionsOn')} theme={theme}
            onPress={() => setCaptions(!captions)} selected={captions} />
          {finaleReached
            ? <IconButton icon="git-branch-outline" label={t('chooseEnding')} theme={theme} onPress={onFinale} />
            : <View style={[styles.row, { gap: theme.spacing.tiny }]}>
                {adNext && <Text style={[playerText, { color: theme.player.muted }]}>{t('adBadge')}</Text>}
                <IconButton icon="chevron-up" label={t(adNext ? 'nextEpisodeWithAd' : 'nextEpisode')} theme={theme}
                  testID="next-episode" disabled={!next} onPress={() => next && onEpisode(next)} />
              </View>}
        </View>
      </View>
    </View>
  );
}

export function EndingPlayer({ series, item, source, theme, onClose }: {
  series: Series; item: StoryItem; source: string; theme: Theme; onClose: () => void;
}) {
  const { t } = useLanguage();
  const [playing, setPlaying] = useState(true);
  const [showShareCard, setShowShareCard] = useState(false);

  function close() {
    if (showShareCard) setShowShareCard(false);
    else onClose();
  }

  return (
    <Modal visible animationType="fade" onRequestClose={close}>
      <SafeAreaView style={{ flex: 1, alignItems: 'center', backgroundColor: theme.player.background }} accessibilityViewIsModal>
        <View style={{ flex: 1, width: '100%', maxWidth: theme.size.maxWidth, justifyContent: 'space-between' }} testID="ending-player">
          <Clip item={item} source={source} active={!showShareCard} shouldPlay={playing && !showShareCard} seekTo={0} captions theme={theme}
            onProgress={() => {}} onEnded={() => setPlaying(false)} />
          {showShareCard ? <EndingShareCard series={series} ending={item.number} theme={theme} onClose={close} /> : (
            <>
              <View style={{ alignItems: 'flex-end', padding: theme.spacing.medium }}>
                <IconButton icon="close" label={t('closeEnding')} theme={theme} onPress={close} />
              </View>
              <View style={[styles.row, { padding: theme.spacing.medium, gap: theme.spacing.small, backgroundColor: theme.player.chrome }]}>
                <View style={{ flex: 1, gap: theme.spacing.tiny }}>
                  <Text accessibilityRole="header" style={{ color: theme.player.text, fontSize: theme.type.heading, fontWeight: theme.weight.bold }}>
                    {item.title}
                  </Text>
                  <Text style={{ color: theme.player.muted, fontSize: theme.type.caption }}>{t('placeholder')}</Text>
                </View>
                <IconButton icon={playing ? 'pause' : 'play'} label={t(playing ? 'pauseEnding' : 'playEnding')}
                  theme={theme} onPress={() => setPlaying(!playing)} />
                <IconButton icon="share-outline" label={t('shareEnding')} theme={theme} onPress={() => setShowShareCard(true)} />
              </View>
            </>
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

function EndingShareCard({ series, ending, theme, onClose }: {
  series: Series; ending: number; theme: Theme; onClose: () => void;
}) {
  const { t } = useLanguage();
  const card = useRef<ComponentRef<typeof View>>(null);
  const sharing = useRef(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<StringKey | null>(null);
  const prompt = t('sharePrompt', { number: ending });
  const canShareText = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const action = Platform.OS === 'web' ? (canShareText ? 'shareMessage' : 'copyMessage') : 'shareCard';

  async function shareEnding() {
    if (sharing.current) return;
    sharing.current = true;
    setBusy(true);
    setStatus(null);
    let image: string | undefined;
    try {
      if (Platform.OS === 'web') {
        if (await shareText(`${series.title}\n${prompt}`) === 'copied') setStatus('endingCopied');
      } else {
        if (!card.current) throw new Error('Share card is unavailable');
        image = await captureRef(card.current, { format: 'png', result: 'tmpfile' });
        await shareAsync(image, { mimeType: 'image/png', UTI: 'public.png' });
      }
    } catch (error) {
      if (!shareWasCancelled(error)) setStatus('endingShareError');
    } finally {
      if (image) releaseCapture(image);
      sharing.current = false;
      setBusy(false);
    }
  }

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, padding: theme.spacing.medium, gap: theme.spacing.medium }}>
      <View style={styles.row}>
        <Text accessibilityRole="header" style={{ color: theme.player.text, fontSize: theme.type.heading, fontWeight: theme.weight.bold }}>
          {t('shareEnding')}
        </Text>
        <IconButton icon="close" label={t('closeShareCard')} theme={theme} disabled={busy} onPress={onClose} />
      </View>
      <View style={{ flex: 1, justifyContent: 'center', gap: theme.spacing.medium }}>
        <View ref={card} collapsable={false} testID="ending-share-card" style={{
          backgroundColor: theme.player.chrome, padding: theme.spacing.large, gap: theme.spacing.medium,
          borderTopWidth: theme.size.progress, borderTopColor: theme.player.accent,
        }}>
          <Text style={{ color: theme.player.accent, fontSize: theme.type.body, fontWeight: theme.weight.semibold }}>{series.title}</Text>
          <Text style={{ color: theme.player.text, fontSize: theme.type.heading, fontWeight: theme.weight.bold }}>{prompt}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy, busy }} testID="send-ending-card"
          disabled={busy} onPress={() => void shareEnding()} style={({ pressed }) => ({
            minHeight: theme.size.hit, padding: theme.spacing.small, alignItems: 'center', justifyContent: 'center',
            backgroundColor: pressed || busy ? theme.player.muted : theme.player.accent, borderRadius: theme.size.radius,
          })}>
          <Text style={{ color: theme.player.background, fontSize: theme.type.body, fontWeight: theme.weight.semibold }}>{t(action)}</Text>
        </Pressable>
        {status && <Text accessibilityLiveRegion="polite" style={{ color: theme.player.text, fontSize: theme.type.caption }}>{t(status)}</Text>}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
