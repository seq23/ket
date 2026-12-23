import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeCleared, unlockWithAd, type AdOutcome, type AdProof } from '../src/ad-flow';

const granted = { source: 'signed-url', cleared: 'token' };

function run(options: { cleared?: string; ad?: AdOutcome | 'throws'; startFails?: boolean; unlockFails?: (proof: AdProof) => boolean }) {
  const proofs: AdProof[] = [];
  let adsShown = 0;
  const result = unlockWithAd({
    cleared: options.cleared,
    startAd: async () => { if (options.startFails) throw new Error('down'); return 'ticket-1'; },
    showAd: async () => {
      adsShown += 1;
      if (options.ad === 'throws') throw new Error('sdk');
      return options.ad ?? 'shown';
    },
    unlock: async (proof) => {
      proofs.push(proof);
      if (options.unlockFails?.(proof)) throw new Error('refused');
      return granted;
    },
  });
  return { result, proofs, shown: () => adsShown };
}

test('a finished or closed ad unlocks the episode with the ticket and what happened', async () => {
  for (const ad of ['shown', 'closed'] as const) {
    const run1 = run({ ad });
    assert.deepEqual(await run1.result, granted);
    assert.deepEqual(run1.proofs, [{ ticket: 'ticket-1', outcome: ad }]);
  }
});

test('an ad that cannot load or crashes still unlocks the episode as unavailable', async () => {
  for (const ad of ['unavailable', 'throws'] as const) {
    const attempt = run({ ad });
    assert.deepEqual(await attempt.result, granted);
    assert.deepEqual(attempt.proofs, [{ ticket: 'ticket-1', outcome: 'unavailable' }]);
  }
});

test('a rewatch uses the saved token and never shows the ad again', async () => {
  const attempt = run({ cleared: 'saved' });
  assert.deepEqual(await attempt.result, granted);
  assert.deepEqual(attempt.proofs, [{ cleared: 'saved' }]);
  assert.equal(attempt.shown(), 0);
});

test('a saved token the server refuses falls back to one normal ad', async () => {
  const attempt = run({ cleared: 'stale', unlockFails: (proof) => 'cleared' in proof });
  assert.deepEqual(await attempt.result, granted);
  assert.equal(attempt.shown(), 1);
});

test('a server that cannot be reached gives null, never an unlock', async () => {
  assert.equal(await run({ startFails: true }).result, null);
  assert.equal(await run({ unlockFails: () => true }).result, null);
});

test('saved tokens that are junk decode to nothing', () => {
  assert.deepEqual(decodeCleared(null), {});
  assert.deepEqual(decodeCleared('not json'), {});
  assert.deepEqual(decodeCleared('[1,2]'), {});
  assert.deepEqual(decodeCleared(JSON.stringify({ a: 'ok', b: 5, c: '', d: 'x'.repeat(300) })), { a: 'ok' });
});
