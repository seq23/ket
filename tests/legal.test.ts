import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { endingsSpent, ENDING_PRODUCTS } from '../src/billing/products';
import { LEGAL, LEGAL_DRAFT_NOTICE, renderLegalMarkdown } from '../src/legal';

const files = { privacy: 'store/privacy-policy.md', terms: 'store/terms.md' };

test('the store folder holds the same privacy and terms text the app shows, marked as a draft', () => {
  for (const doc of LEGAL) {
    const stored = readFileSync(files[doc.id], 'utf8');
    assert.equal(stored, renderLegalMarkdown(doc), `${files[doc.id]} is stale: run npm run legal:render`);
    assert.ok(stored.includes(LEGAL_DRAFT_NOTICE));
  }
});

test('the drafts name the ad network and carry no owner email address', () => {
  const text = LEGAL.map(renderLegalMarkdown).join('\n');
  assert.match(text, /AdMob/);
  assert.doesNotMatch(text, /[\w.+-]+@[\w-]+\.[\w.]+/);
});

test('the spent line shows the real sum of the endings bought', () => {
  assert.equal(endingsSpent(ENDING_PRODUCTS.slice(0, 3).map(({ item }) => item.id)), '$2.97');
  assert.equal(endingsSpent([]), '$0.00');
});
