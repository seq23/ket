import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Appearance, AppState, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FREE_EPISODES, LANE_SHELVES, LOCALES, SERIES, type Series, type StoryItem } from '../src/catalog';
import { endingTease, laneName, seriesHook, seriesPairing } from '../src/catalog-copy';
import { useLanguage } from '../src/language';
import { LANGUAGE_NAMES, LANGUAGE_TAGS, type StringKey } from '../src/strings';
import { EndingPlayer, EpisodePlayer, IconButton } from '../src/episode-player';
import { EpisodeAd, episodeAdsEnabled } from '../src/episode-ad';
import { billing } from '../src/billing/adapter';
import { ENDING_PRICE_USD, PLANS, endingsSpent, PLAN_FIRST_MONTH_CENTS,
  freeAccess, hasPlan, ownsEnding, priceUSD, seriesEndingsCapped, type Access, type Plan } from '../src/billing/products';
import type { PlanQuote, Quote, ReminderStatus } from '../src/billing/purchase';
import { posterColors, themes, type Theme } from '../src/theme';
import { privacyOptionsRequired, showPrivacyOptions } from '../src/ad-consent';
import { LEGAL_DRAFT_NOTICE, PRIVACY, TERMS } from '../src/legal';
import { useClearedAds } from '../src/use-cleared-ads';
import { useWatchHistory } from '../src/use-watch-history';
import { type Position } from '../src/watch-history';

type Selection = { series: Series; episode: number; resumeAt: number };
type Page = { kind: 'player' } | { kind: 'browse' } | { kind: 'series'; series: Series };

const previewPurchasesEnabled = process.env.EXPO_PUBLIC_KET_PREVIEW === '1' && Platform.OS === 'web';
const tabs = [
  { label: 'forYou', icon: 'play-circle-outline' },
  { label: 'library', icon: 'bookmark-outline' },
  { label: 'profile', icon: 'person-circle-outline' },
] as const;
type Tab = (typeof tabs)[number]['label'];

function subscribeToAppearance(onChange: () => void) {
  const subscription = Appearance.addChangeListener(onChange);
  return () => subscription.remove();
}

export default function Home() {
  const { locale, ready: languageReady, t } = useLanguage();
  const centralDate = useMemo(() => new Intl.DateTimeFormat(LANGUAGE_TAGS[locale], {
    timeZone: 'America/Chicago', dateStyle: 'medium',
  }), [locale]);
  // Start with the static export's palette during hydration, then apply the device preference.
  const colorScheme = useSyncExternalStore(subscribeToAppearance, Appearance.getColorScheme, () => 'light');
  const theme = themes[colorScheme === 'dark' ? 'dark' : 'light'];
  const { history, remember, toggleSaved } = useWatchHistory();
  const { cleared: clearedAds, remember: rememberCleared } = useClearedAds();
  const resumed = useRef(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [page, setPage] = useState<Page>({ kind: 'player' });
  const [tab, setTab] = useState<Tab>('forYou');
  const [sheet, setSheet] = useState(false);
  const [locked, setLocked] = useState<{ series: Series; item: StoryItem } | null>(null);
  const [adFailed, setAdFailed] = useState(false);
  const [adMedia, setAdMedia] = useState<{ id: string; source: string } | null>(null);
  const [finale, setFinale] = useState<Series | null>(null);
  const [libraryEnding, setLibraryEnding] = useState<{ series: Series; item: StoryItem } | null>(null);
  const [access, setAccess] = useState<Access>(freeAccess);
  const [accessReady, setAccessReady] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [legal, setLegal] = useState<'privacy' | 'terms' | null>(null);
  const [privacyChoices, setPrivacyChoices] = useState(false);
  useEffect(() => { void privacyOptionsRequired().then(setPrivacyChoices, () => setPrivacyChoices(false)); }, []);
  const [accountMessage, setAccountMessage] = useState<StringKey | null>(null);
  const [accountBusy, setAccountBusy] = useState(false);
  const [reminder, setReminder] = useState<ReminderStatus>('inactive');
  const [protectedMedia, setProtectedMedia] = useState<Record<string, string>>({});
  const [mediaError, setMediaError] = useState(false);
  const [mediaRetry, setMediaRetry] = useState(0);
  const refreshing = useRef(0);
  const accountRunning = useRef(false);
  const planActive = hasPlan(access);
  const initialSeries = SERIES.find(({ id }) => id === history?.lastSeries) ?? SERIES[0];
  const initial = history?.positions[initialSeries.id];
  const requested = selection ?? { series: initialSeries, episode: initial?.episode ?? 1, resumeAt: initial?.seconds ?? 0 };
  const adAllowsEpisode = !!adMedia && requested.series.episodes[requested.episode - 1]?.id === adMedia.id;
  const current = requested.episode > FREE_EPISODES && !planActive && !adAllowsEpisode
    ? { series: requested.series, episode: FREE_EPISODES, resumeAt: 0 } : requested;
  const { series, episode } = current;
  const lastPosition = history?.positions[series.id];
  const resumeAt = lastPosition?.episode === episode ? lastPosition.seconds : current.resumeAt;
  const playerVisible = tab === 'forYou' && page.kind === 'player';
  const adPending = !!locked && episodeAdsEnabled && !adFailed && !planActive && !planOpen;

  const updateAccess = useCallback((result: Access) => {
    refreshing.current++;
    setAccess(result);
    setAccessReady(true);
  }, []);

  useEffect(() => {
    function refresh() {
      const request = ++refreshing.current;
      void billing.access().then((result) => {
        if (request === refreshing.current) updateAccess(result);
      }).catch(() => { if (request === refreshing.current) setAccessReady(true); });
    }
    refresh();
    const stop = billing.observe(refresh);
    const state = AppState.addEventListener('change', (value) => { if (value === 'active') refresh(); });
    return () => { refreshing.current++; state.remove(); stop(); };
  }, [updateAccess]);

  useEffect(() => {
    let active = true;
    if (accessReady && languageReady) void billing.reminder(access, locale).then((status) => { if (active) setReminder(status); });
    return () => { active = false; };
  }, [access, accessReady, languageReady, locale]);

  useEffect(() => {
    if (!planActive || !playerVisible) {
      setProtectedMedia({});
      return;
    }
    let active = true;
    const items = series.episodes.slice(episode - 1, episode + 1).filter(({ number }) => number > FREE_EPISODES);
    setMediaError(false);
    setProtectedMedia((known) => Object.fromEntries(items.flatMap(({ id }) => known[id] ? [[id, known[id]]] : [])));
    for (const item of items) {
      void billing.media(item.id).then((source) => {
        if (active) setProtectedMedia((known) => ({ ...known, [item.id]: source }));
      }).catch(() => { if (active && item.number === episode) setMediaError(true); });
    }
    return () => { active = false; };
  }, [episode, mediaRetry, planActive, playerVisible, series]);

  const playEpisode = useCallback((target: Series, number: number) => {
    const position = history?.positions[target.id];
    const resumeAt = position?.episode === number ? position.seconds : 0;
    remember(target.id, { episode: number, seconds: resumeAt });
    setSelection({ series: target, episode: number, resumeAt });
    setTab('forYou');
    setPage({ kind: 'player' });
    setSheet(false);
    setLocked(null);
  }, [history?.positions, remember]);

  const openEpisode = useCallback((target: Series, number: number) => {
    const item = target.episodes[number - 1];
    if (!item) return;
    // Every open of an episode past the free six goes through the unlock: a fresh signed link, and the ad only the first time.
    if (number > FREE_EPISODES && !planActive) {
      setAdFailed(false);
      setLocked({ series: target, item });
      return;
    }
    setAdMedia(null);
    playEpisode(target, number);
  }, [planActive, playEpisode]);

  // Resume for every viewer: a free viewer who stopped past episode 6 returns to it through the ad, or straight in once cleared.
  useEffect(() => {
    if (resumed.current || !history || !accessReady || clearedAds === null) return;
    resumed.current = true;
    if (!selection && initial && initial.episode > FREE_EPISODES && !planActive) openEpisode(initialSeries, initial.episode);
  }, [accessReady, clearedAds, history, initial, initialSeries, openEpisode, planActive, selection]);

  useEffect(() => {
    if (locked && planActive && !planOpen) openEpisode(locked.series, locked.item.number);
  }, [locked, openEpisode, planActive, planOpen]);

  async function accountAction(action: 'restore' | 'manage' | 'reminder') {
    if (accountRunning.current) return;
    accountRunning.current = true;
    setAccountBusy(true);
    setAccountMessage(null);
    try {
      const result = action === 'reminder' ? await billing.access() : await billing[action]();
      updateAccess(result);
      if (action === 'restore') setAccountMessage(hasPlan(result) || result.endings.length ? 'restored' : 'noPurchases');
      if (action === 'reminder') {
        const status = await billing.reminder(result, locale, true);
        setReminder(status);
        if (status === 'unavailable') setAccountMessage('notificationSettings');
      }
    } catch {
      setAccountMessage('checkError');
    } finally {
      setAccountBusy(false);
      accountRunning.current = false;
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, alignItems: 'center', backgroundColor: theme.color.backdrop }}
      edges={['bottom', 'left', 'right']}>
      <View testID="app-surface" pointerEvents={adPending ? 'none' : 'auto'}
        style={{ flex: 1, width: '100%', maxWidth: theme.size.maxWidth, backgroundColor: theme.color.surface }}>
        <View style={{ flex: 1 }}>
          {playerVisible && (
            <SafeAreaView style={{ flex: 1, backgroundColor: theme.player.background }} edges={['top']}>
              <EpisodePlayer
                key={series.id} series={series} episode={series.episodes[episode - 1]} resumeAt={resumeAt}
                theme={theme} mediaReady={languageReady && history !== null && (accessReady || requested.episode <= FREE_EPISODES)}
                freeWithAds={!planActive}
                protectedMedia={planActive ? protectedMedia : adMedia ? { [adMedia.id]: adMedia.source } : undefined}
                active={history !== null && !sheet && !locked && !finale && !planOpen}
                saved={history?.saved.includes(series.id) ?? false}
                onRemember={(seconds) => { if (requested.episode === episode) remember(series.id, { episode, seconds }); }}
                onEpisode={(number) => openEpisode(series, number)}
                onBrowse={() => setPage({ kind: 'browse' })}
                onSeries={() => setPage({ kind: 'series', series })}
                onEpisodes={() => setSheet(true)}
                onSave={() => toggleSaved(series.id)}
                onFinale={() => setFinale(series)}
              />
              {episode > FREE_EPISODES && mediaError && <View style={{ padding: theme.spacing.medium, gap: theme.spacing.small }}>
                <Body theme={theme}>{t('checkError')}</Body>
                <Action theme={theme} title={t('retryEpisode')} icon="refresh-outline" onPress={() => setMediaRetry((value) => value + 1)} />
              </View>}
            </SafeAreaView>
          )}
          {tab === 'forYou' && page.kind === 'browse' && (
            <PageLayout theme={theme} title={t('browseSeries')} back={() => setPage({ kind: 'player' })}>
              {LANE_SHELVES.map(({ lane, series: shelf }) => (
                <View key={lane} style={{ gap: theme.spacing.small }} testID="lane-shelf">
                  <Heading theme={theme}>{laneName(lane, locale)}</Heading>
                  {shelf.map((entry) => (
                    <View key={entry.id} style={{ gap: theme.spacing.small }}>
                      <SeriesLink theme={theme} series={entry} onPress={() => setPage({ kind: 'series', series: entry })} />
                      <Action theme={theme} title={t('playFirst')} icon="play-outline" onPress={() => openEpisode(entry, 1)} />
                    </View>
                  ))}
                </View>
              ))}
            </PageLayout>
          )}
          {tab === 'forYou' && page.kind === 'series' && (
            <SeriesPage series={page.series} theme={theme} position={history?.positions[page.series.id]} planActive={planActive}
              onFinale={() => setFinale(page.series)}
              back={() => setPage({ kind: 'browse' })} onEpisode={(number) => openEpisode(page.series, number)} />
          )}
          {tab === 'library' && (
            <PageLayout title={t('library')} theme={theme}>
              <View style={{ gap: theme.spacing.small }}>
                <Heading theme={theme}>{t('continueWatching')}</Heading>
                {SERIES.filter(({ id }) => history?.positions[id]).map((entry) => {
                  const { episode } = history!.positions[entry.id];
                  return <SeriesLink key={entry.id} series={entry} detail={t('episode', { number: episode })}
                    theme={theme} onPress={() => openEpisode(entry, episode)} />;
                })}
                {!Object.keys(history?.positions ?? {}).length && (
                  <Body theme={theme}>{t('startedEpisodes')}</Body>
                )}
              </View>
              <View style={{ gap: theme.spacing.small }}>
                <Heading theme={theme}>{t('ownedEndings')}</Heading>
                {SERIES.flatMap((entry) => entry.endings.filter((item) => access.endings.includes(item.id))
                  .map((item) => <Action key={item.id} theme={theme} title={item.title} icon="play-outline"
                    onPress={() => setLibraryEnding({ series: entry, item })} />))}
                {!access.endings.length && <Body theme={theme}>{t('purchasedEndings')}</Body>}
              </View>
              <View style={{ gap: theme.spacing.small }}>
                <Heading theme={theme}>{t('savedSeries')}</Heading>
                {SERIES.filter(({ id }) => history?.saved.includes(id)).map((entry) => (
                  <SeriesLink key={entry.id} series={entry} theme={theme} onPress={() => {
                    setTab('forYou');
                    setPage({ kind: 'series', series: entry });
                  }} />
                ))}
                {!history?.saved.length && <Body theme={theme}>{t('saveHint')}</Body>}
              </View>
            </PageLayout>
          )}
          {tab === 'profile' && (
            <PageLayout title={t('profile')} theme={theme}>
              <Body theme={theme}>{t('about')}</Body>
              <LanguageSettings theme={theme} />
              <View style={{ gap: theme.spacing.small }}>
                <Heading theme={theme}>{t('subscription')}</Heading>
                {planActive && access.plan ? <>
                  <Body theme={theme} testID={access.plan.renewsAt ? undefined : 'plan-expiry'}>{t(access.plan.kind === 'monthly' ? 'monthlyPlan' : 'yearlyPlan')} · {access.plan.renewsAt
                    ? t('renewsOn', { date: centralDate.format(new Date(access.plan.renewsAt)) })
                    : t('accessThrough', { date: centralDate.format(new Date(access.plan.expiresAt)) })}</Body>
                  {!previewPurchasesEnabled && access.plan.renewsAt && (reminder === 'scheduled'
                    ? <Body theme={theme}>{t('renewalScheduled')}</Body>
                    : <Action theme={theme} title={t('enableReminders')} icon="notifications-outline" disabled={accountBusy}
                      onPress={() => void accountAction('reminder')} />)}
                </> : <Action theme={theme} title={t('viewPlans')} icon="card-outline" onPress={() => setPlanOpen(true)} />}
                {(!previewPurchasesEnabled || planActive) && <>
                  <Body theme={theme}>{t(previewPurchasesEnabled ? 'previewCancelHint' : 'cancelHint')}</Body>
                  <Action theme={theme} title={t(previewPurchasesEnabled ? 'previewCancel' : 'manage')}
                    icon="settings-outline" disabled={accountBusy || (previewPurchasesEnabled && !access.plan?.renewsAt)}
                    onPress={() => void accountAction('manage')} />
                </>}
                <Action theme={theme} title={t('restore')} icon="refresh-outline" disabled={accountBusy}
                  onPress={() => void accountAction('restore')} />
                {!!accountMessage && <Text accessibilityRole="alert" style={{ color: theme.color.text }}>{t(accountMessage)}</Text>}
              </View>
              {episodeAdsEnabled && <Body theme={theme}>{t('adPrivacy')}</Body>}
              <View style={{ gap: 8 }}>
                {privacyChoices && <Action theme={theme} title={t('adPrivacyChoices')} icon="shield-checkmark-outline"
                  onPress={() => void showPrivacyOptions()} />}
                <Action theme={theme} testID="legal-privacy" title={t('privacyPolicy')} icon="document-text-outline" onPress={() => setLegal('privacy')} />
                <Action theme={theme} testID="legal-terms" title={t('termsOfUse')} icon="document-text-outline" onPress={() => setLegal('terms')} />
              </View>
            </PageLayout>
          )}
        </View>

        <View accessibilityRole="tablist" style={[styles.row, {
          minHeight: theme.size.tabBar, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.color.line,
        }]}>
          {tabs.map(({ label, icon }) => {
            const color = tab === label ? theme.color.accent : theme.color.muted;
            return (
              <Pressable key={label} accessibilityRole="tab" accessibilityLabel={t(label)} accessibilityState={{ selected: tab === label }}
                onPress={() => {
                  setTab(label);
                  if (label === 'forYou') setPage({ kind: 'player' });
                }}
                style={({ pressed }) => ({
                  flex: 1, alignSelf: 'stretch', justifyContent: 'center', alignItems: 'center', gap: theme.spacing.tiny,
                  backgroundColor: pressed ? theme.color.panel : theme.color.surface,
                })}>
                <Ionicons size={theme.size.icon} name={icon} color={color} />
                <Text style={{ color, fontSize: theme.type.label, fontWeight: tab === label ? theme.weight.bold : theme.weight.medium }}>
                  {t(label)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      {sheet && !locked && !planOpen && <Drawer theme={theme} title={t('episodes')} onClose={() => setSheet(false)}>
        <Body theme={theme}>{series.title}</Body>
        {!planActive && <Body theme={theme}>{t('adEpisodesNote', { from: FREE_EPISODES + 1, to: series.episodes.length })}</Body>}
        <EpisodeGrid series={series} theme={theme} current={episode} planActive={planActive} onEpisode={(number) => openEpisode(series, number)} />
      </Drawer>}
      {locked && adPending && <EpisodeAd key={locked.item.id} episodeId={locked.item.id} theme={theme}
        cleared={clearedAds?.[locked.item.id]} onResult={(unlock) => {
          if (!unlock) {
            setAdFailed(true);
            return;
          }
          rememberCleared(locked.item.id, unlock.cleared);
          setAdMedia({ id: locked.item.id, source: unlock.source });
          playEpisode(locked.series, locked.item.number);
        }} />}
      {locked && !adPending && !planOpen && <Drawer theme={theme} title={t('episodeWithAd', { number: locked.item.number })} onClose={() => setLocked(null)}>
        <Body theme={theme}>{locked.item.title}</Body>
        {adFailed && <>
          <Body theme={theme}>{t('episodeUnavailable')}</Body>
          <Action theme={theme} title={t('retryEpisode')} icon="refresh-outline" onPress={() => setAdFailed(false)} />
        </>}
        <Action theme={theme} title={t('watchWithPlan')} icon="play-outline" onPress={() => setPlanOpen(true)} />
      </Drawer>}
      {finale && !planOpen && <Finale key={finale.id} series={finale} theme={theme} onAccess={updateAccess}
        onPlans={() => setPlanOpen(true)} onClose={() => setFinale(null)} />}
      {libraryEnding && !planOpen && <Finale key={libraryEnding.item.id} series={libraryEnding.series} initialEnding={libraryEnding.item}
        theme={theme} onAccess={updateAccess} onPlans={() => setPlanOpen(true)} onClose={() => setLibraryEnding(null)} />}
      {planOpen && <PlanScreen theme={theme} access={access} onAccess={updateAccess} onLegal={setLegal} onClose={() => setPlanOpen(false)} />}
      {legal && <LegalDrawer theme={theme} doc={legal} onClose={() => setLegal(null)} />}
    </SafeAreaView>
  );
}

function LanguageSettings({ theme }: { theme: Theme }) {
  const { preference, ready, saving, saveFailed, choose, t } = useLanguage();
  return (
    <View style={{ gap: theme.spacing.small }}>
      <Heading theme={theme}>{t('language')}</Heading>
      {[null, ...LOCALES].map((value) => {
        const selected = value === preference && ready;
        return (
          <Pressable key={value ?? 'device'} accessibilityRole="button" accessibilityState={{ selected }}
            accessibilityLanguage={value ? LANGUAGE_TAGS[value] : undefined}
            testID={`language-${value ?? 'device'}`} disabled={!ready || saving}
            onPress={() => void choose(value)} style={({ pressed }) => [styles.row, {
              justifyContent: 'space-between', minHeight: theme.size.hit, paddingHorizontal: theme.spacing.medium,
              borderRadius: theme.size.radius, backgroundColor: theme.color.panel, opacity: pressed ? 0.72 : 1,
            }]}>
            <Text style={{ color: theme.color.text, fontSize: theme.type.body }}>
              {value ? LANGUAGE_NAMES[value] : t('deviceLanguage')}
            </Text>
            {selected && <Ionicons name="checkmark" color={theme.color.accent} size={theme.size.icon} />}
          </Pressable>
        );
      })}
      {saveFailed && <Text accessibilityRole="alert" style={{ color: theme.color.text }}>{t('languageSaveError')}</Text>}
    </View>
  );
}

function SeriesPage({ series, theme, position, planActive, back, onEpisode, onFinale }: {
  series: Series; theme: Theme; position?: Position; planActive: boolean;
  back: () => void; onEpisode: (number: number) => void; onFinale: () => void;
}) {
  const { locale, t } = useLanguage();
  const colors = posterColors[series.id as keyof typeof posterColors];
  return (
    <PageLayout title={series.title} theme={theme} back={back}>
      <View style={{ gap: theme.spacing.medium }}>
        <View style={{
          backgroundColor: colors.background, padding: theme.spacing.wide, minHeight: theme.size.poster * 2,
          justifyContent: 'space-between', gap: theme.spacing.large, borderRadius: theme.size.radius,
        }}>
          <Text style={{ color: colors.ink, fontSize: theme.type.label, fontWeight: theme.weight.bold }}>{laneName(series.lane, locale)}</Text>
          <Text style={{ color: colors.ink, fontSize: theme.type.title, lineHeight: theme.type.titleLeading, fontWeight: theme.weight.bold }}>
            {series.title}
          </Text>
          <Text style={{ color: colors.ink, fontSize: theme.type.caption }}>{seriesPairing(series, locale)}</Text>
        </View>
        <Body theme={theme}>{seriesHook(series, locale)}</Body>
        <Action theme={theme} title={t(position ? 'continueWatching' : 'startWatching')}
          icon="play-outline" onPress={() => onEpisode(position?.episode ?? 1)} />
      </View>
      <View style={{ gap: theme.spacing.small }}>
        <Heading theme={theme}>{t('episodes')}</Heading>
        <EpisodeGrid series={series} theme={theme} current={position?.episode} planActive={planActive} onEpisode={onEpisode} />
      </View>
      {(previewPurchasesEnabled || (position?.episode === series.episodes.length &&
        position.seconds >= series.episodes.at(-1)!.durationSeconds)) && (
        <Action theme={theme} title={t(previewPurchasesEnabled ? 'previewFinale' : 'chooseEnding')}
          icon="git-branch-outline" onPress={onFinale} />
      )}
    </PageLayout>
  );
}

function Finale({ series, theme, initialEnding, onAccess, onPlans, onClose }: {
  series: Series; theme: Theme; initialEnding?: StoryItem; onAccess: (access: Access) => void; onPlans: () => void; onClose: () => void;
}) {
  const { locale, t } = useLanguage();
  const [access, setAccess] = useState<Access | null>(null);
  const [confirmation, setConfirmation] = useState<{ item: StoryItem; quote: Quote } | null>(null);
  const [playback, setPlayback] = useState<{ item: StoryItem; source: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<StringKey | null>(null);
  const operating = useRef(false);

  async function run(task: () => Promise<void>) {
    if (operating.current) return;
    operating.current = true;
    setBusy(true);
    setMessage(null);
    try {
      await task();
    } catch (error) {
      setMessage(error instanceof Error && error.message === 'pending_purchase'
        ? 'endingPending'
        : 'checkError');
    } finally {
      operating.current = false;
      setBusy(false);
    }
  }

  async function refresh() {
    const result = await billing.access();
    setAccess(result);
    onAccess(result);
    return result;
  }

  async function play(item: StoryItem) {
    setPlayback({ item, source: await billing.media(item.id) });
  }

  useEffect(() => {
    void run(async () => {
      const result = await refresh();
      if (initialEnding && ownsEnding(result, initialEnding.id)) await play(initialEnding);
    });
  }, [initialEnding]);

  function choose(item: StoryItem) {
    void run(async () => {
      const latest = await refresh();
      if (ownsEnding(latest, item.id)) await play(item);
      else if (!seriesEndingsCapped(latest.endings, series.id)) {
        setConfirmation({ item, quote: await billing.quote(item.id) });
      }
    });
  }

  function purchase() {
    if (!confirmation) return;
    const { item, quote } = confirmation;
    setConfirmation(null);
    void run(async () => {
      const result = await billing.buy(item.id, quote);
      if (result.outcome === 'cancelled') return;
      setAccess(result.access);
      onAccess(result.access);
      if (ownsEnding(result.access, item.id)) await play(item);
      else setMessage('checkError');
    });
  }

  function close() {
    if (operating.current) return;
    if (playback) setPlayback(null);
    else if (confirmation) setConfirmation(null);
    else onClose();
  }

  if (playback) return <EndingPlayer series={series} item={playback.item} source={playback.source} theme={theme} onClose={close} />;
  return (
    <Drawer theme={theme} title={t(confirmation ? 'confirmPurchase' : 'chooseEnding')} onClose={close}>
      {!!message && <Text accessibilityRole="alert" style={{ color: theme.color.text, fontSize: theme.type.body }}>{t(message)}</Text>}
      {busy && <Text accessibilityRole="progressbar" style={{ color: theme.color.muted, fontSize: theme.type.caption }}>{t('checking')}</Text>}
      {confirmation ? (
        <>
          <Heading theme={theme}>{confirmation.item.title}</Heading>
          <Body theme={theme}>{t('oneTimeCharge', { price: confirmation.quote.price })}</Body>
          {previewPurchasesEnabled && <Body theme={theme}>{t('previewPurchase')}</Body>}
          <Action theme={theme} title={t('confirmPrice', { price: confirmation.quote.price })} icon="card-outline" onPress={purchase} />
        </>
      ) : (
        <>
          <Body theme={theme}>{series.title}</Body>
          {!!message && <Action theme={theme} title={t('checkPurchases')} icon="refresh-outline" disabled={busy}
            onPress={() => void run(async () => { await refresh(); })} />}
          {series.endings.map((item) => {
            const owned = access && ownsEnding(access, item.id);
            return (
              <View key={item.id} testID={`ending-${item.number}`} style={{
                padding: theme.spacing.medium, gap: theme.spacing.small, backgroundColor: theme.color.panel,
                borderRadius: theme.size.radius,
              }}>
                <Body theme={theme}>{t('ending', { number: item.number })}</Body>
                <Heading theme={theme}>{item.title}</Heading>
                <Body theme={theme}>{endingTease(series, item, locale)}</Body>
                <Action theme={theme} title={t(owned ? 'watchEnding' : 'buyEnding')}
                  icon={owned ? 'play-outline' : 'card-outline'}
                  testID={`choose-ending-${item.number}`} disabled={busy || !access} onPress={() => choose(item)} />
              </View>
            );
          })}
          {previewPurchasesEnabled && <Body theme={theme}>{t('previewEndingPrice', { price: ENDING_PRICE_USD })}</Body>}
          {!!access && !hasPlan(access) && seriesEndingsCapped(access.endings, series.id) &&
            <Action theme={theme} title={t('viewPlans')} icon="card-outline" onPress={onPlans} />}
        </>
      )}
    </Drawer>
  );
}

function LegalDrawer({ theme, doc, onClose }: { theme: Theme; doc: 'privacy' | 'terms'; onClose: () => void }) {
  const { t } = useLanguage();
  const { title, sections } = doc === 'privacy' ? PRIVACY : TERMS;
  return (
    <Drawer theme={theme} title={t(doc === 'privacy' ? 'privacyPolicy' : 'termsOfUse')} onClose={onClose}>
      <Body theme={theme} testID={`legal-${doc}-draft`}>{LEGAL_DRAFT_NOTICE}</Body>
      {sections.map((section) => <View key={section.heading} style={{ gap: 4 }}>
        <Heading theme={theme}>{section.heading}</Heading>
        <Body theme={theme}>{section.body}</Body>
      </View>)}
    </Drawer>
  );
}

function PlanScreen({ theme, access, onAccess, onLegal, onClose }: {
  theme: Theme; access: Access; onAccess: (access: Access) => void; onLegal: (doc: 'privacy' | 'terms') => void; onClose: () => void;
}) {
  const { locale, t } = useLanguage();
  const [confirmation, setConfirmation] = useState<PlanQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<StringKey | null>(null);
  const running = useRef(false);

  async function run(task: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMessage(null);
    try {
      await task();
    } catch (error) {
      const reason = error instanceof Error ? error.message : '';
      setMessage(reason === 'CREDIT_UNAVAILABLE' ? 'creditUnavailable'
        : reason === 'pending_purchase' ? 'purchasePending'
        : 'checkError');
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  function close() {
    if (running.current) return;
    if (confirmation) {
      setConfirmation(null);
      setMessage(null);
    } else onClose();
  }

  function confirm() {
    if (!confirmation) return;
    void run(async () => {
      setConfirmation(null);
      const result = await billing.buyPlan(confirmation);
      if (result.outcome === 'cancelled') return;
      onAccess(result.access);
      if (result.outcome === 'checking') setMessage('checkError');
      else if (!previewPurchasesEnabled) await billing.reminder(result.access, locale, true);
    });
  }

  return (
    <Drawer theme={theme} title={t(confirmation ? 'confirmSubscription' : 'plans')} onClose={close}>
      {!!message && <Text accessibilityRole="alert" style={{ color: theme.color.text, fontSize: theme.type.body }}>{t(message)}</Text>}
      {busy && <Text accessibilityRole="progressbar" style={{ color: theme.color.muted }}>{t('checking')}</Text>}
      {confirmation ? <>
        <Heading theme={theme}>{t(confirmation.plan === 'monthly' ? 'monthlyPlan' : 'yearlyPlan')}</Heading>
        <Body theme={theme}>{t('dueToday', { price: confirmation.price })}</Body>
        <Body theme={theme}>{t(confirmation.plan === 'monthly' ? 'renewsMonthly' : 'renewsYearly', { price: confirmation.renewalPrice })}</Body>
        <Body theme={theme}>{t('cancelBefore')}{!previewPurchasesEnabled && ` ${t('allowReminders')}`}</Body>
        {previewPurchasesEnabled && <Body theme={theme}>{t('previewSubscription')}</Body>}
        <Action theme={theme} title={t('subscribePrice', { price: confirmation.price })} icon="card-outline" disabled={busy} onPress={confirm} />
      </> : hasPlan(access) ? <>
        <Heading theme={theme}>{t('planActive')}</Heading>
        <Body theme={theme}>{t('planBenefit')}</Body>
        <Action theme={theme} title={t('continue')} icon="play-outline" disabled={busy} onPress={close} />
      </> : <>
        <Body theme={theme}>{t('planBenefit')}</Body>
        {access.creditEligible && <Body theme={theme}>{previewPurchasesEnabled
          ? t('firstMonthCredit', { spent: endingsSpent(access.endings), price: priceUSD(PLAN_FIRST_MONTH_CENTS) })
          : t('checkCredit')}</Body>}
        {(Object.keys(PLANS) as Plan[]).map((plan) => (
          <Action key={plan} theme={theme} testID={`plan-${plan}`}
            title={t(plan) + (previewPurchasesEnabled ? ` · ${t(plan === 'monthly' ? 'perMonth' : 'perYear', { price: priceUSD(PLANS[plan].cents) })}` : '')}
            icon="card-outline" disabled={busy} onPress={() => void run(async () => setConfirmation(await billing.quotePlan(plan)))} />
        ))}
        {!!message && <Action theme={theme} title={t('checkPurchases')} icon="refresh-outline" disabled={busy}
          onPress={() => void run(async () => onAccess(await billing.access()))} />}
        <Action theme={theme} title={t('restore')} icon="refresh-outline" disabled={busy}
          onPress={() => void run(async () => {
            const result = await billing.restore();
            onAccess(result);
            setMessage(hasPlan(result) || result.endings.length ? 'restored' : 'noPurchases');
          })} />
      </>}
      <Action theme={theme} testID="plan-privacy" title={t('privacyPolicy')} icon="document-text-outline" onPress={() => onLegal('privacy')} />
      <Action theme={theme} testID="plan-terms" title={t('termsOfUse')} icon="document-text-outline" onPress={() => onLegal('terms')} />
    </Drawer>
  );
}

function PageLayout({ title, theme, back, children }: {
  title: string; theme: Theme; back?: () => void; children: React.ReactNode;
}) {
  const { t } = useLanguage();
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1 }}>
      <View style={[styles.row, {
        justifyContent: 'flex-start', gap: theme.spacing.small, padding: theme.spacing.medium,
        borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.color.line,
      }]}>
        {back && <IconButton icon="arrow-back" label={t('back')} theme={theme} onPress={back} />}
        <Heading theme={theme}>{title}</Heading>
      </View>
      <ScrollView contentContainerStyle={{ padding: theme.spacing.medium, gap: theme.spacing.large }}>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

function Drawer({ title, theme, onClose, children }: {
  title: string; theme: Theme; onClose: () => void; children: React.ReactNode;
}) {
  const { t } = useLanguage();
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: theme.player.background, opacity: 0.72 }]}
          accessibilityRole="button" accessibilityLabel={t('dismiss')} onPress={onClose} />
        <SafeAreaView edges={['bottom']} style={{
          width: '100%', maxWidth: theme.size.maxWidth, backgroundColor: theme.color.surface,
          borderTopLeftRadius: theme.size.radius, borderTopRightRadius: theme.size.radius, maxHeight: '80%',
        }} accessibilityViewIsModal testID="sheet-surface">
          <View style={[styles.row, { padding: theme.spacing.medium, gap: theme.spacing.small }]}>
            <Heading theme={theme}>{title}</Heading>
            <IconButton icon="close" label={t('close')} theme={theme} onPress={onClose} />
          </View>
          <ScrollView contentContainerStyle={{ padding: theme.spacing.medium, paddingTop: 0, gap: theme.spacing.small }}>
            {children}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

function EpisodeGrid({ series, theme, current, planActive, onEpisode }: {
  series: Series; theme: Theme; current?: number; planActive: boolean; onEpisode: (number: number) => void;
}) {
  const { t } = useLanguage();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', margin: -theme.spacing.tiny }}>
      {series.episodes.map(({ number }) => {
        const withAd = number > FREE_EPISODES && !planActive;
        const selected = number === current;
        const color = selected ? theme.color.onAccent : theme.color.text;
        return (
          <View key={number} style={{ flexBasis: '20%', padding: theme.spacing.tiny }}>
            <Pressable accessibilityRole="button" accessibilityLabel={t(withAd ? 'episodeWithAd' : 'episode', { number })}
              accessibilityState={{ selected }} testID={`episode-${number}`} onPress={() => onEpisode(number)}
              style={({ pressed }) => ({
                minHeight: theme.size.hit, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
                gap: theme.spacing.tiny, borderRadius: theme.size.radius, opacity: pressed ? 0.72 : 1,
                backgroundColor: selected ? theme.color.accent : theme.color.panel,
              })}>
              <Text style={{ color, fontSize: theme.type.caption, fontWeight: theme.weight.semibold }}>{number}</Text>
              {withAd && <Text style={{ color, fontSize: theme.type.label }}>{t('adBadge')}</Text>}
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

function SeriesLink({ series, detail, theme, onPress }: {
  series: Series; detail?: string; theme: Theme; onPress: () => void;
}) {
  const { locale } = useLanguage();
  const colors = posterColors[series.id as keyof typeof posterColors];
  return (
    <Pressable accessibilityRole="button" onPress={onPress} testID={`series-${series.id}`}
      style={({ pressed }) => ([styles.row, {
        backgroundColor: pressed ? theme.color.panel : theme.color.surface,
        borderColor: theme.color.line, borderWidth: StyleSheet.hairlineWidth, borderRadius: theme.size.radius,
        minHeight: theme.size.poster, overflow: 'hidden', gap: theme.spacing.small,
      }])}>
      <View style={{
        width: theme.size.hit, alignSelf: 'stretch', backgroundColor: colors.background,
        alignItems: 'center', justifyContent: 'center',
      }}>
        <Ionicons name="film-outline" color={colors.ink} size={theme.size.icon} />
      </View>
      <View style={{ flex: 1, paddingVertical: theme.spacing.small, gap: theme.spacing.tiny }}>
        <Text style={{ color: theme.color.text, fontWeight: theme.weight.bold, fontSize: theme.type.body }}>{series.title}</Text>
        <Body theme={theme}>{detail ?? seriesHook(series, locale)}</Body>
      </View>
      <Ionicons name="chevron-forward" color={theme.color.muted} size={theme.size.icon}
        style={{ marginEnd: theme.spacing.small }} />
    </Pressable>
  );
}

function Action({ title, icon, theme, onPress, disabled = false, testID }: {
  title: string; icon: React.ComponentProps<typeof Ionicons>['name']; theme: Theme; onPress: () => void; disabled?: boolean;
  testID?: string;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} testID={testID}
      disabled={disabled} onPress={onPress} style={({ pressed }) => ({
      flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
      height: theme.size.hit, gap: theme.spacing.small, borderRadius: theme.size.radius,
      backgroundColor: theme.color.accent, opacity: disabled ? 0.55 : pressed ? 0.8 : 1,
    })}>
      <Ionicons name={icon} color={theme.color.onAccent} size={theme.size.icon} />
      <Text style={{ color: theme.color.onAccent, fontSize: theme.type.caption, fontWeight: theme.weight.bold }}>{title}</Text>
    </Pressable>
  );
}

function Heading({ theme, children }: { theme: Theme; children: React.ReactNode }) {
  return <Text accessibilityRole="header" style={{
    flexShrink: 1, color: theme.color.text, fontSize: theme.type.heading, fontWeight: theme.weight.bold,
  }}>{children}</Text>;
}

function Body({ theme, children, testID }: { theme: Theme; children: React.ReactNode; testID?: string }) {
  return <Text testID={testID} style={{ color: theme.color.muted, fontSize: theme.type.caption, lineHeight: theme.type.bodyLeading }}>
    {children}
  </Text>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
