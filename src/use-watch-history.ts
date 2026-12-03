import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { decodeHistory, emptyHistory, type Position, type WatchHistory } from './watch-history';

const key = 'ket:watch-history:v1';

export function useWatchHistory() {
  const [history, setHistory] = useState<WatchHistory | null>(null);
  const current = useRef(emptyHistory);
  const writes = useRef(Promise.resolve());

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(key).catch(() => null).then((raw) => {
      if (!mounted) return;
      current.current = decodeHistory(raw);
      setHistory(current.current);
    });
    return () => { mounted = false; };
  }, []);

  const update = useCallback((change: (previous: WatchHistory) => WatchHistory) => {
    const next = change(current.current);
    if (next === current.current) return;
    current.current = next;
    setHistory(next);
    const serialized = JSON.stringify(next);
    writes.current = writes.current.then(() => AsyncStorage.setItem(key, serialized)).catch(() => {});
  }, []);

  const remember = useCallback((seriesId: string, position: Position) => update((previous) => {
    const existing = previous.positions[seriesId];
    if (previous.lastSeries === seriesId && existing?.episode === position.episode
      && existing.seconds === position.seconds) return previous;
    return {
      ...previous,
      positions: { ...previous.positions, [seriesId]: position },
      lastSeries: seriesId,
    };
  }), [update]);

  const toggleSaved = useCallback((seriesId: string) => update((previous) => ({
    ...previous,
    saved: previous.saved.includes(seriesId)
      ? previous.saved.filter((id) => id !== seriesId)
      : [...previous.saved, seriesId],
  })), [update]);

  return { history, remember, toggleSaved };
}
