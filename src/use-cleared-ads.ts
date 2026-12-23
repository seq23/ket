import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { decodeCleared } from './ad-flow';

const key = 'ket:cleared-ads:v1';

/** Rewatch tokens: once an ad for an episode was seen or closed, that episode plays again without another ad. */
export function useClearedAds() {
  const [cleared, setCleared] = useState<Record<string, string> | null>(null);
  const current = useRef<Record<string, string>>({});
  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(key).catch(() => null).then((raw) => {
      if (!mounted) return;
      current.current = { ...decodeCleared(raw), ...current.current };
      setCleared(current.current);
    });
    return () => { mounted = false; };
  }, []);
  const remember = useCallback((episodeId: string, token: string) => {
    current.current = { ...current.current, [episodeId]: token };
    setCleared(current.current);
    void AsyncStorage.setItem(key, JSON.stringify(current.current)).catch(() => {});
  }, []);
  return { cleared, remember };
}
