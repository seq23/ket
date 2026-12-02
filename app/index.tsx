import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FREE_EPISODES, LANE_SHELVES, SERIES, type Series, type StoryItem } from '../src/catalog';
import { EndingPlayer, EpisodePlayer, IconButton } from '../src/episode-player';
import { billing } from '../src/billing/adapter';
import { ENDING_PRICE_USD, ENDING_PURCHASE_LIMIT, PLANS, PLAN_CREDIT_CENTS, PLAN_FIRST_MONTH_CENTS,
  freeAccess, hasPlan, ownsEnding, priceUSD, type Access, type Plan } from '../src/billing/products';
import type { PlanQuote, Quote, ReminderStatus } from '../src/billing/purchase';
import { posterColors, themes, type Theme } from '../src/theme';
import { useWatchHistory } from '../src/use-watch-history';
import { type Position } from '../src/watch-history';

type Tab = 'For you' | 'Library' | 'Profile';
type Selection = { series: Series; episode: number; resumeAt: number };
type Page = { kind: 'player' } | { kind: 'browse' } | { kind: 'series'; series: Series };

const previewPurchasesEnabled = process.env.EXPO_PUBLIC_KET_PREVIEW === '1' && Platform.OS === 'web';
const centralDate = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', dateStyle: 'medium' });
const tabs = [
  { label: 'For you', icon: 'play-circle-outline' },
  { label: 'Library', icon: 'bookmark-outline' },
  { label: 'Profile', icon: 'person-circle-outline' },
] as const;

export default function Home() {
  const theme = themes[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const { history, remember, toggleSaved } = useWatchHistory();
  const [selection, setSelection] = useState<Selection | null>(null);
  const [page, setPage] = useState<Page>({ kind: 'player' });
  const [tab, setTab] = useState<Tab>('For you');
  const [sheet, setSheet] = useState(false);
  const [locked, setLocked] = useState<{ series: Series; item: StoryItem } | null>(null);
  const [finale, setFinale] = useState<Series | null>(null);
  const [libraryEnding, setLibraryEnding] = useState<{ series: Series; item: StoryItem } | null>(null);
  const [access, setAccess] = useState<Access>(freeAccess);
  const [accessReady, setAccessReady] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [accountMessage, setAccountMessage] = useState('');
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
  const current = requested.episode > FREE_EPISODES && !planActive
    ? { series: requested.series, episode: FREE_EPISODES, resumeAt: 0 } : requested;
  const { series, episode } = current;
  const lastPosition = history?.positions[series.id];
  const resumeAt = lastPosition?.episode === episode ? lastPosition.seconds : current.resumeAt;
  const playerVisible = tab === 'For you' && page.kind === 'player';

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
    if (accessReady) void billing.reminder(access).then((status) => { if (active) setReminder(status); });
    return () => { active = false; };
  }, [access, accessReady]);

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

  const openEpisode = useCallback((target: Series, number: number) => {
    const item = target.episodes[number - 1];
    if (!item) return;
    if (number > FREE_EPISODES && !planActive) {
      setLocked({ series: target, item });
      return;
    }
    const position = history?.positions[target.id];
    const resumeAt = position?.episode === number ? position.seconds : 0;
    setSelection({ series: target, episode: number, resumeAt });
    setTab('For you');
    setPage({ kind: 'player' });
    setSheet(false);
    setLocked(null);
  }, [history?.positions, planActive]);

  useEffect(() => {
    if (locked && planActive && !planOpen) openEpisode(locked.series, locked.item.number);
  }, [locked, openEpisode, planActive, planOpen]);

  async function accountAction(action: 'restore' | 'manage' | 'reminder') {
    if (accountRunning.current) return;
    accountRunning.current = true;
    setAccountBusy(true);
    setAccountMessage('');
    try {
      const result = action === 'reminder' ? await billing.access() : await billing[action]();
      updateAccess(result);
      if (action === 'restore') setAccountMessage(hasPlan(result) || result.endings.length ? 'Purchases restored.' : 'No purchases found.');
      if (action === 'reminder') {
        const status = await billing.reminder(result, true);
        setReminder(status);
        if (status === 'unavailable') setAccountMessage('Allow notifications in your device settings to receive renewal reminders.');
      }
    } catch {
      setAccountMessage('Couldn’t check. Try again.');
    } finally {
      setAccountBusy(false);
      accountRunning.current = false;
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, alignItems: 'center', backgroundColor: theme.color.backdrop }}
      edges={['bottom', 'left', 'right']}>
      <View style={{ flex: 1, width: '100%', maxWidth: theme.size.maxWidth, backgroundColor: theme.color.surface }}>
        <View style={{ flex: 1 }}>
          {playerVisible && (
            <SafeAreaView style={{ flex: 1, backgroundColor: theme.player.background }} edges={['top']}>
              <EpisodePlayer
                key={series.id} series={series} episode={series.episodes[episode - 1]} resumeAt={resumeAt}
                theme={theme} mediaReady={history !== null && (accessReady || requested.episode <= FREE_EPISODES)}
                protectedMedia={planActive ? protectedMedia : undefined}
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
                <Body theme={theme}>Couldn’t check. Try again.</Body>
                <Action theme={theme} title="Retry episode" icon="refresh-outline" onPress={() => setMediaRetry((value) => value + 1)} />
              </View>}
            </SafeAreaView>
          )}
          {tab === 'For you' && page.kind === 'browse' && (
            <PageLayout theme={theme} title="Browse series" back={() => setPage({ kind: 'player' })}>
              {LANE_SHELVES.map(({ lane, series: shelf }) => (
                <View key={lane} style={{ gap: theme.spacing.small }} testID="lane-shelf">
                  <Heading theme={theme}>{lane}</Heading>
                  {shelf.map((entry) => (
                    <View key={entry.id} style={{ gap: theme.spacing.small }}>
                      <SeriesLink theme={theme} series={entry} onPress={() => setPage({ kind: 'series', series: entry })} />
                      <Action theme={theme} title="Play episode 1" icon="play-outline" onPress={() => openEpisode(entry, 1)} />
                    </View>
                  ))}
                </View>
              ))}
            </PageLayout>
          )}
          {tab === 'For you' && page.kind === 'series' && (
            <SeriesPage series={page.series} theme={theme} position={history?.positions[page.series.id]} planActive={planActive}
              onFinale={() => setFinale(page.series)}
              back={() => setPage({ kind: 'browse' })} onEpisode={(number) => openEpisode(page.series, number)} />
          )}
          {tab === 'Library' && (
            <PageLayout title="Library" theme={theme}>
              <View style={{ gap: theme.spacing.small }}>
                <Heading theme={theme}>Continue watching</Heading>
                {SERIES.filter(({ id }) => history?.positions[id]).map((entry) => {
                  const { episode } = history!.positions[entry.id];
                  return <SeriesLink key={entry.id} series={entry} detail={`Episode ${episode}`}
                    theme={theme} onPress={() => openEpisode(entry, episode)} />;
                })}
                {!Object.keys(history?.positions ?? {}).length && (
                  <Body theme={theme}>Episodes you start appear here.</Body>
                )}
              </View>
              <View style={{ gap: theme.spacing.small }}>
                <Heading theme={theme}>Endings you own</Heading>
                {SERIES.flatMap((entry) => entry.endings.filter((item) => access.endings.includes(item.id))
                  .map((item) => <Action key={item.id} theme={theme} title={item.title} icon="play-outline"
                    onPress={() => setLibraryEnding({ series: entry, item })} />))}
                {!access.endings.length && <Body theme={theme}>Endings you buy appear here.</Body>}
              </View>
              <View style={{ gap: theme.spacing.small }}>
                <Heading theme={theme}>Saved series</Heading>
                {SERIES.filter(({ id }) => history?.saved.includes(id)).map((entry) => (
                  <SeriesLink key={entry.id} series={entry} theme={theme} onPress={() => {
                    setTab('For you');
                    setPage({ kind: 'series', series: entry });
                  }} />
                ))}
                {!history?.saved.length && <Body theme={theme}>Use the heart to save a series.</Body>}
              </View>
            </PageLayout>
          )}
          {tab === 'Profile' && (
            <PageLayout title="Profile" theme={theme}>
              <Body theme={theme}>KET is a diaspora-centred micro-drama app where African diaspora leads meet other worlds.</Body>
              <View style={{ gap: theme.spacing.small }}>
                <Heading theme={theme}>Subscription</Heading>
                {planActive && access.plan ? <>
                  <Body theme={theme} testID={access.plan.renewsAt ? undefined : 'plan-expiry'}>{access.plan.kind === 'monthly' ? 'Monthly plan' : 'Yearly plan'} · {access.plan.renewsAt
                    ? `Renews ${centralDate.format(new Date(access.plan.renewsAt))}`
                    : `Access through ${centralDate.format(new Date(access.plan.expiresAt))}`}</Body>
                  {!previewPurchasesEnabled && access.plan.renewsAt && (reminder === 'scheduled'
                    ? <Body theme={theme}>Renewal reminder scheduled.</Body>
                    : <Action theme={theme} title="Enable renewal reminders" icon="notifications-outline" disabled={accountBusy}
                      onPress={() => void accountAction('reminder')} />)}
                </> : <Action theme={theme} title="View plans" icon="card-outline" onPress={() => setPlanOpen(true)} />}
                {(!previewPurchasesEnabled || planActive) && <>
                  <Body theme={theme}>{previewPurchasesEnabled ? 'Cancel renewal in this preview.' :
                    'Open your store subscription settings, select KET, then tap Cancel subscription.'}</Body>
                  <Action theme={theme} title={previewPurchasesEnabled ? 'Cancel renewal (preview)' : 'Manage or cancel subscription'}
                    icon="settings-outline" disabled={accountBusy || (previewPurchasesEnabled && !access.plan?.renewsAt)}
                    onPress={() => void accountAction('manage')} />
                </>}
                <Action theme={theme} title="Restore purchases" icon="refresh-outline" disabled={accountBusy}
                  onPress={() => void accountAction('restore')} />
                {!!accountMessage && <Text accessibilityRole="alert" style={{ color: theme.color.text }}>{accountMessage}</Text>}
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
              <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected: tab === label }}
                onPress={() => {
                  setTab(label);
                  if (label === 'For you') setPage({ kind: 'player' });
                }}
                style={({ pressed }) => ({
                  flex: 1, alignSelf: 'stretch', justifyContent: 'center', alignItems: 'center', gap: theme.spacing.tiny,
                  backgroundColor: pressed ? theme.color.panel : theme.color.surface,
                })}>
                <Ionicons size={theme.size.icon} name={icon} color={color} />
                <Text style={{ color, fontSize: theme.type.label, fontWeight: tab === label ? theme.weight.bold : theme.weight.medium }}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      {sheet && !locked && !planOpen && <Drawer theme={theme} title="Episodes" onClose={() => setSheet(false)}>
        <Body theme={theme}>{series.title}</Body>
        <EpisodeGrid series={series} theme={theme} current={episode} planActive={planActive} onEpisode={(number) => openEpisode(series, number)} />
      </Drawer>}
      {locked && !planOpen && <Drawer theme={theme} title={`Episode ${locked.item.number} is locked`} onClose={() => setLocked(null)}>
        <Body theme={theme}>{locked.item.title}</Body>
        <Action theme={theme} title="Watch with a plan" icon="play-outline" onPress={() => setPlanOpen(true)} />
      </Drawer>}
      {finale && !planOpen && <Finale key={finale.id} series={finale} theme={theme} onAccess={updateAccess}
        onPlans={() => setPlanOpen(true)} onClose={() => setFinale(null)} />}
      {libraryEnding && !planOpen && <Finale key={libraryEnding.item.id} series={libraryEnding.series} initialEnding={libraryEnding.item}
        theme={theme} onAccess={updateAccess} onPlans={() => setPlanOpen(true)} onClose={() => setLibraryEnding(null)} />}
      {planOpen && <PlanScreen theme={theme} access={access} onAccess={updateAccess} onClose={() => setPlanOpen(false)} />}
    </SafeAreaView>
  );
}

function SeriesPage({ series, theme, position, planActive, back, onEpisode, onFinale }: {
  series: Series; theme: Theme; position?: Position; planActive: boolean;
  back: () => void; onEpisode: (number: number) => void; onFinale: () => void;
}) {
  const colors = posterColors[series.id as keyof typeof posterColors];
  return (
    <PageLayout title={series.title} theme={theme} back={back}>
      <View style={{ gap: theme.spacing.medium }}>
        <View style={{
          backgroundColor: colors.background, padding: theme.spacing.wide, minHeight: theme.size.poster * 2,
          justifyContent: 'space-between', gap: theme.spacing.large, borderRadius: theme.size.radius,
        }}>
          <Text style={{ color: colors.ink, fontSize: theme.type.label, fontWeight: theme.weight.bold }}>{series.lane}</Text>
          <Text style={{ color: colors.ink, fontSize: theme.type.title, lineHeight: theme.type.titleLeading, fontWeight: theme.weight.bold }}>
            {series.title}
          </Text>
          <Text style={{ color: colors.ink, fontSize: theme.type.caption }}>{series.pairing}</Text>
        </View>
        <Body theme={theme}>{series.hook}</Body>
        <Action theme={theme} title={position ? 'Continue watching' : 'Start watching'}
          icon="play-outline" onPress={() => onEpisode(position?.episode ?? 1)} />
      </View>
      <View style={{ gap: theme.spacing.small }}>
        <Heading theme={theme}>Episodes</Heading>
        <EpisodeGrid series={series} theme={theme} current={position?.episode} planActive={planActive} onEpisode={onEpisode} />
      </View>
      {(previewPurchasesEnabled || (position?.episode === series.episodes.length &&
        position.seconds >= series.episodes.at(-1)!.durationSeconds)) && (
        <Action theme={theme} title={previewPurchasesEnabled ? 'Preview finale' : 'Choose an ending'}
          icon="git-branch-outline" onPress={onFinale} />
      )}
    </PageLayout>
  );
}

function Finale({ series, theme, initialEnding, onAccess, onPlans, onClose }: {
  series: Series; theme: Theme; initialEnding?: StoryItem; onAccess: (access: Access) => void; onPlans: () => void; onClose: () => void;
}) {
  const [access, setAccess] = useState<Access | null>(null);
  const [confirmation, setConfirmation] = useState<{ item: StoryItem; quote: Quote } | null>(null);
  const [playback, setPlayback] = useState<{ item: StoryItem; source: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const operating = useRef(false);

  async function run(task: () => Promise<void>) {
    if (operating.current) return;
    operating.current = true;
    setBusy(true);
    setMessage('');
    try {
      await task();
    } catch (error) {
      setMessage(error instanceof Error && error.message === 'pending_purchase'
        ? 'Another ending purchase is still pending. Check that ending again.'
        : 'Couldn’t check. Try again.');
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
      else if (latest.endings.length < ENDING_PURCHASE_LIMIT) {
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
      else setMessage('Couldn’t check. Try again.');
    });
  }

  function close() {
    if (operating.current) return;
    if (playback) setPlayback(null);
    else if (confirmation) setConfirmation(null);
    else onClose();
  }

  const capped = (access?.endings.length ?? 0) >= ENDING_PURCHASE_LIMIT;
  if (playback) return <EndingPlayer series={series} item={playback.item} source={playback.source} theme={theme} onClose={close} />;
  return (
    <Drawer theme={theme} title={confirmation ? 'Confirm purchase' : 'Choose an ending'} onClose={close}>
      {!!message && <Text accessibilityRole="alert" style={{ color: theme.color.text, fontSize: theme.type.body }}>{message}</Text>}
      {busy && <Text accessibilityRole="progressbar" style={{ color: theme.color.muted, fontSize: theme.type.caption }}>Checking…</Text>}
      {confirmation ? (
        <>
          <Heading theme={theme}>{confirmation.item.title}</Heading>
          <Body theme={theme}>One-time charge of {confirmation.quote.price} for this ending.</Body>
          {previewPurchasesEnabled && <Body theme={theme}>Preview purchase. No charge.</Body>}
          <Action theme={theme} title={`Confirm ${confirmation.quote.price}`} icon="card-outline" onPress={purchase} />
        </>
      ) : (
        <>
          <Body theme={theme}>{series.title}</Body>
          {capped && !hasPlan(access) && <>
            <Body theme={theme}>You’ve bought {ENDING_PURCHASE_LIMIT} endings. More endings require a plan.</Body>
            <Action theme={theme} title="View plans" icon="card-outline" onPress={onPlans} />
          </>}
          {!!message && <Action theme={theme} title="Check purchases" icon="refresh-outline" disabled={busy}
            onPress={() => void run(async () => { await refresh(); })} />}
          {series.endings.map((item) => {
            const owned = access && ownsEnding(access, item.id);
            return (
              <View key={item.id} testID={`ending-${item.number}`} style={{
                padding: theme.spacing.medium, gap: theme.spacing.small, backgroundColor: theme.color.panel,
                borderRadius: theme.size.radius,
              }}>
                <Body theme={theme}>Ending {item.number}</Body>
                <Heading theme={theme}>{item.title}</Heading>
                <Body theme={theme}>{item.synopsis[0]}</Body>
                <Action theme={theme} title={owned ? 'Watch ending' : capped ? 'Plan required' : 'Buy ending'}
                  icon={owned ? 'play-outline' : capped ? 'lock-closed-outline' : 'card-outline'}
                  testID={`choose-ending-${item.number}`} disabled={busy || !access || (!owned && capped)} onPress={() => choose(item)} />
              </View>
            );
          })}
          {previewPurchasesEnabled && <Body theme={theme}>Preview ending price {ENDING_PRICE_USD}</Body>}
        </>
      )}
    </Drawer>
  );
}

function PlanScreen({ theme, access, onAccess, onClose }: {
  theme: Theme; access: Access; onAccess: (access: Access) => void; onClose: () => void;
}) {
  const [confirmation, setConfirmation] = useState<PlanQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const running = useRef(false);

  async function run(task: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMessage('');
    try {
      await task();
    } catch (error) {
      const reason = error instanceof Error ? error.message : '';
      setMessage(reason === 'CREDIT_UNAVAILABLE' ? 'The store couldn’t apply your credit. Try again before subscribing.'
        : reason === 'pending_purchase' ? 'A purchase is still pending. Check purchases before trying again.'
        : 'Couldn’t check. Try again.');
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  function close() {
    if (running.current) return;
    if (confirmation) {
      setConfirmation(null);
      setMessage('');
    } else onClose();
  }

  function confirm() {
    if (!confirmation) return;
    void run(async () => {
      setConfirmation(null);
      const result = await billing.buyPlan(confirmation);
      if (result.outcome === 'cancelled') return;
      onAccess(result.access);
      if (result.outcome === 'checking') setMessage('Couldn’t check. Try again.');
      else if (!previewPurchasesEnabled) await billing.reminder(result.access, true);
    });
  }

  return (
    <Drawer theme={theme} title={confirmation ? 'Confirm subscription' : 'KET plans'} onClose={close}>
      {!!message && <Text accessibilityRole="alert" style={{ color: theme.color.text, fontSize: theme.type.body }}>{message}</Text>}
      {busy && <Text accessibilityRole="progressbar" style={{ color: theme.color.muted }}>Checking…</Text>}
      {confirmation ? <>
        <Heading theme={theme}>{confirmation.plan === 'monthly' ? 'Monthly plan' : 'Yearly plan'}</Heading>
        <Body theme={theme}>You’ll be charged {confirmation.price} today.</Body>
        <Body theme={theme}>Renews at {confirmation.renewalPrice} every {PLANS[confirmation.plan].term} until you cancel.</Body>
        <Body theme={theme}>Cancel in Profile before renewal.{!previewPurchasesEnabled && ' Allow notifications to receive renewal reminders.'}</Body>
        {previewPurchasesEnabled && <Body theme={theme}>Preview subscription. No charge.</Body>}
        <Action theme={theme} title={`Subscribe · ${confirmation.price}`} icon="card-outline" disabled={busy} onPress={confirm} />
      </> : hasPlan(access) ? <>
        <Heading theme={theme}>Plan active</Heading>
        <Body theme={theme}>Watch every episode and ending without ads.</Body>
        <Action theme={theme} title="Continue" icon="play-outline" disabled={busy} onPress={close} />
      </> : <>
        <Body theme={theme}>Watch every episode and ending without ads.</Body>
        {access.creditEligible && <Body theme={theme}>{previewPurchasesEnabled
          ? `You’ve spent ${priceUSD(PLAN_CREDIT_CENTS).replace('.00', '')}. Your first month is ${priceUSD(PLAN_FIRST_MONTH_CENTS)}.`
          : 'Check your monthly price to apply your ending credit.'}</Body>}
        {(Object.keys(PLANS) as Plan[]).map((plan) => (
          <Action key={plan} theme={theme} testID={`plan-${plan}`}
            title={`${plan === 'monthly' ? 'Monthly' : 'Yearly'}${previewPurchasesEnabled ? ` · ${priceUSD(PLANS[plan].cents)}/${PLANS[plan].term}` : ''}`}
            icon="card-outline" disabled={busy} onPress={() => void run(async () => setConfirmation(await billing.quotePlan(plan)))} />
        ))}
        {!!message && <Action theme={theme} title="Check purchases" icon="refresh-outline" disabled={busy}
          onPress={() => void run(async () => onAccess(await billing.access()))} />}
        <Action theme={theme} title="Restore purchases" icon="refresh-outline" disabled={busy}
          onPress={() => void run(async () => {
            const result = await billing.restore();
            onAccess(result);
            setMessage(hasPlan(result) || result.endings.length ? 'Purchases restored.' : 'No purchases found.');
          })} />
      </>}
    </Drawer>
  );
}

function PageLayout({ title, theme, back, children }: {
  title: string; theme: Theme; back?: () => void; children: React.ReactNode;
}) {
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1 }}>
      <View style={[styles.row, {
        justifyContent: 'flex-start', gap: theme.spacing.small, padding: theme.spacing.medium,
        borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.color.line,
      }]}>
        {back && <IconButton icon="arrow-back" label="Back" theme={theme} onPress={back} />}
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
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: theme.player.background, opacity: 0.72 }]}
          accessibilityRole="button" accessibilityLabel="Dismiss" onPress={onClose} />
        <SafeAreaView edges={['bottom']} style={{
          width: '100%', maxWidth: theme.size.maxWidth, backgroundColor: theme.color.surface,
          borderTopLeftRadius: theme.size.radius, borderTopRightRadius: theme.size.radius, maxHeight: '80%',
        }} accessibilityViewIsModal>
          <View style={[styles.row, { padding: theme.spacing.medium, gap: theme.spacing.small }]}>
            <Heading theme={theme}>{title}</Heading>
            <IconButton icon="close" label="Close" theme={theme} onPress={onClose} />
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
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', margin: -theme.spacing.tiny }}>
      {series.episodes.map(({ number }) => {
        const locked = number > FREE_EPISODES && !planActive;
        const selected = number === current;
        const color = selected ? theme.color.onAccent : theme.color.text;
        return (
          <View key={number} style={{ flexBasis: '20%', padding: theme.spacing.tiny }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Episode ${number}${locked ? ', locked' : ''}`}
              accessibilityState={{ selected }} testID={`episode-${number}`} onPress={() => onEpisode(number)}
              style={({ pressed }) => ({
                minHeight: theme.size.hit, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
                gap: theme.spacing.tiny, borderRadius: theme.size.radius, opacity: pressed ? 0.72 : 1,
                backgroundColor: selected ? theme.color.accent : theme.color.panel,
              })}>
              <Text style={{ color, fontSize: theme.type.caption, fontWeight: theme.weight.semibold }}>{number}</Text>
              {locked && <Ionicons name="lock-closed-outline" size={theme.type.label} color={color} />}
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
        <Body theme={theme}>{detail ?? series.hook}</Body>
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
