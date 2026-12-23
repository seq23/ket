import assert from 'node:assert/strict';
import test from 'node:test';
import { FREE_EPISODES, SERIES } from '../src/catalog';
import { decodeHistory, emptyHistory } from '../src/watch-history';

const id = SERIES[0].id;

test('restores an episode position and a saved series', () => {
  const history = { positions: { [id]: { episode: 2, seconds: 17 } }, saved: [id], lastSeries: id };
  assert.deepEqual(decodeHistory(JSON.stringify(history)), history);
});

test('resumes the last episode watched, including a late episode past the free six', () => {
  const late = SERIES[0].episodes.length;
  const history = { positions: { [id]: { episode: late, seconds: 5 } }, saved: [], lastSeries: id };
  assert.deepEqual(decodeHistory(JSON.stringify(history)), history);
  const seventh = { positions: { [id]: { episode: FREE_EPISODES + 1, seconds: 9 } }, saved: [], lastSeries: id };
  assert.deepEqual(decodeHistory(JSON.stringify(seventh)), seventh);
});

test('discards invalid episodes and falls back when local progress is unreadable', () => {
  const history = {
    positions: { [id]: { episode: SERIES[0].episodes.length + 1, seconds: 17 } },
    saved: ['unknown-series'],
    lastSeries: id,
  };
  assert.deepEqual(decodeHistory(JSON.stringify(history)), emptyHistory);
  assert.deepEqual(decodeHistory('{'), emptyHistory);
});
