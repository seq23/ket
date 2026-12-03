import { FREE_EPISODES, SERIES } from './catalog';

export type Position = { episode: number; seconds: number };
export type WatchHistory = {
  positions: Record<string, Position>;
  saved: string[];
  lastSeries: string | null;
};

export const emptyHistory: WatchHistory = { positions: {}, saved: [], lastSeries: null };

export function decodeHistory(raw: string | null): WatchHistory {
  if (!raw) return emptyHistory;
  try {
    const decoded = JSON.parse(raw);
    const positions: WatchHistory['positions'] = {};
    for (const series of SERIES) {
      const position = decoded?.positions?.[series.id];
      if (!Number.isInteger(position?.episode) || position.episode < 1 || position.episode > FREE_EPISODES) continue;
      const item = series.episodes[position.episode - 1];
      if (typeof position.seconds !== 'number' || !Number.isFinite(position.seconds)
        || position.seconds < 0 || position.seconds > item.durationSeconds) continue;
      positions[series.id] = { episode: position.episode, seconds: position.seconds };
    }
    const saved = Array.isArray(decoded?.saved) ? SERIES.filter(({ id }) => decoded.saved.includes(id)).map(({ id }) => id) : [];
    const lastSeries = typeof decoded?.lastSeries === 'string'
      && Object.hasOwn(positions, decoded.lastSeries) ? decoded.lastSeries : null;
    return { positions, saved, lastSeries };
  } catch {
    return emptyHistory;
  }
}
