import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FREE_EPISODES, LANE_SHELVES, SERIES, type Series, type StoryItem } from '../src/catalog';
import { EpisodePlayer, IconButton } from '../src/episode-player';
import { posterColors, themes, type Theme } from '../src/theme';
import { useWatchHistory } from '../src/use-watch-history';
import { type Position } from '../src/watch-history';

type Tab = 'For you' | 'Library' | 'Profile';
type Selection = { series: Series; episode: number; resumeAt: number };
type Page = { kind: 'player' } | { kind: 'browse' } | { kind: 'series'; series: Series };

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
  const [locked, setLocked] = useState<StoryItem | null>(null);
  const initialSeries = SERIES.find(({ id }) => id === history?.lastSeries) ?? SERIES[0];
  const initial = history?.positions[initialSeries.id];
  const current = selection ?? { series: initialSeries, episode: initial?.episode ?? 1, resumeAt: initial?.seconds ?? 0 };
  const { series, episode } = current;
  const lastPosition = history?.positions[series.id];
  const resumeAt = lastPosition?.episode === episode ? lastPosition.seconds : current.resumeAt;
  const playerVisible = tab === 'For you' && page.kind === 'player';

  const openEpisode = useCallback((target: Series, number: number) => {
    const item = target.episodes[number - 1];
    if (!item) return;
    if (number > FREE_EPISODES) {
      setLocked(item);
      return;
    }
    const position = history?.positions[target.id];
    const resumeAt = position?.episode === number ? position.seconds : 0;
    setSelection({ series: target, episode: number, resumeAt });
    setTab('For you');
    setPage({ kind: 'player' });
    setSheet(false);
  }, [history?.positions]);

  return (
    <SafeAreaView style={{ flex: 1, alignItems: 'center', backgroundColor: theme.color.backdrop }}
      edges={['bottom', 'left', 'right']}>
      <View style={{ flex: 1, width: '100%', maxWidth: theme.size.maxWidth, backgroundColor: theme.color.surface }}>
        <View style={{ flex: 1 }}>
          {playerVisible && (
            <SafeAreaView style={{ flex: 1, backgroundColor: theme.player.background }} edges={['top']}>
              <EpisodePlayer
                key={series.id} series={series} episode={series.episodes[episode - 1]} resumeAt={resumeAt}
                theme={theme} mediaReady={history !== null} active={history !== null && !sheet && !locked}
                saved={history?.saved.includes(series.id) ?? false}
                onRemember={(seconds) => remember(series.id, { episode, seconds })}
                onEpisode={(number) => openEpisode(series, number)}
                onBrowse={() => setPage({ kind: 'browse' })}
                onSeries={() => setPage({ kind: 'series', series })}
                onEpisodes={() => setSheet(true)}
                onSave={() => toggleSaved(series.id)}
              />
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
            <SeriesPage series={page.series} theme={theme} position={history?.positions[page.series.id]}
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
      {sheet && !locked && <Drawer theme={theme} title="Episodes" onClose={() => setSheet(false)}>
        <Body theme={theme}>{series.title}</Body>
        <EpisodeGrid series={series} theme={theme} current={episode} onEpisode={(number) => openEpisode(series, number)} />
      </Drawer>}
      {locked && <Drawer theme={theme} title={`Episode ${locked.number} is locked`} onClose={() => setLocked(null)}>
        <Body theme={theme}>{locked.title}</Body>
        <Body theme={theme}>The first {FREE_EPISODES} episodes are available to watch.</Body>
      </Drawer>}
    </SafeAreaView>
  );
}

function SeriesPage({ series, theme, position, back, onEpisode }: {
  series: Series; theme: Theme; position?: Position; back: () => void; onEpisode: (number: number) => void;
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
        <EpisodeGrid series={series} theme={theme} current={position?.episode} onEpisode={onEpisode} />
      </View>
    </PageLayout>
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

function EpisodeGrid({ series, theme, current, onEpisode }: {
  series: Series; theme: Theme; current?: number; onEpisode: (number: number) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', margin: -theme.spacing.tiny }}>
      {series.episodes.map(({ number }) => {
        const locked = number > FREE_EPISODES;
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

function Action({ title, icon, theme, onPress }: {
  title: string; icon: React.ComponentProps<typeof Ionicons>['name']; theme: Theme; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({
      flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
      height: theme.size.hit, gap: theme.spacing.small, borderRadius: theme.size.radius,
      backgroundColor: theme.color.accent, opacity: pressed ? 0.8 : 1,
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

function Body({ theme, children }: { theme: Theme; children: React.ReactNode }) {
  return <Text style={{ color: theme.color.muted, fontSize: theme.type.caption, lineHeight: theme.type.bodyLeading }}>
    {children}
  </Text>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
