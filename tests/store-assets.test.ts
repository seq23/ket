import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import sharp from 'sharp';

const expo = JSON.parse(readFileSync('app.json', 'utf8')).expo;

test('the placeholder icon set exists at store size and app.json points at it', async () => {
  const paths = [expo.icon, expo.android.adaptiveIcon.foregroundImage, expo.splash.image];
  assert.equal(new Set(paths).size, 3);
  for (const path of paths) {
    const { width, height } = await sharp(path).metadata();
    assert.deepEqual([width, height], [1024, 1024], path);
  }
});

test('the placeholder icons are made by the script that marks them DRAFT', () => {
  assert.match(readFileSync('scripts/make-draft-icons.mjs', 'utf8'), />DRAFT</);
});
