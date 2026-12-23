import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { checkAdsConfig } from '../scripts/validate-skadnetwork.mjs';

const PLUGIN = 'react-native-google-mobile-ads';
const GOOGLE = 'cstr6suwn9.skadnetwork';
const cfg = (options: Record<string, unknown>) => ({ plugins: [[PLUGIN, { iosAppId: 'x', ...options }]] });

test('a config with Google\'s list and no ATT call is sound', () => {
  assert.deepEqual(checkAdsConfig(cfg({ skAdNetworkItems: [GOOGLE, '4fzdc2evr5.skadnetwork'] })), []);
});

test('a missing, empty, malformed, repeated or Google-less list fails', () => {
  assert.match(checkAdsConfig(cfg({})).join(), /missing or empty/, 'missing');
  assert.match(checkAdsConfig(cfg({ skAdNetworkItems: [] })).join(), /missing or empty/, 'empty');
  assert.ok(checkAdsConfig(cfg({ skAdNetworkItems: 'cstr6suwn9.skadnetwork' })).length, 'a string, not a list');
  assert.ok(checkAdsConfig(cfg({ skAdNetworkItems: [GOOGLE, 'oops'] })).length, 'malformed');
  assert.ok(checkAdsConfig(cfg({ skAdNetworkItems: [GOOGLE, GOOGLE] })).length, 'repeated');
  assert.ok(checkAdsConfig(cfg({ skAdNetworkItems: ['4fzdc2evr5.skadnetwork'] })).length, 'no Google id');
});

test('an unreadable config is a failure, never a pass', () => {
  assert.ok(checkAdsConfig(undefined).length);
  assert.ok(checkAdsConfig({ plugins: [PLUGIN] }).length, 'plugin listed with no options');
  assert.ok(checkAdsConfig({}).length);
});

test('asking for tracking permission needs the purpose string, and a blank string fails', () => {
  const asks = [{ path: 'src/att.ts', text: 'await requestTrackingPermissionsAsync();' }];
  assert.ok(checkAdsConfig(cfg({ skAdNetworkItems: [GOOGLE] }), asks).length);
  assert.deepEqual(checkAdsConfig(cfg({ skAdNetworkItems: [GOOGLE], userTrackingUsageDescription: 'Used for ads.' }), asks), []);
  assert.ok(checkAdsConfig(cfg({ skAdNetworkItems: [GOOGLE], userTrackingUsageDescription: ' ' })).length);
});

test('the validator exits 0 on this repo and its self-test passes', () => {
  const out = execFileSync('node', ['scripts/validate-skadnetwork.mjs'], { encoding: 'utf8' });
  assert.match(out, /OUTPUT \d+ SKAdNetwork identifiers validated/);
});

test('Expo resolves the list into the iOS Info.plist, and KET does not ask for tracking', () => {
  const run = spawnSync('npx', ['expo', 'config', '--type', 'introspect', '--json'], { encoding: 'utf8', timeout: 90_000, env: { ...process.env, EXPO_NO_TELEMETRY: '1', EXPO_PUBLIC_KET_PREVIEW: '' } });
  assert.equal(run.status, 0, run.stderr);
  const plist = JSON.parse(run.stdout).ios.infoPlist;
  const ids = (plist.SKAdNetworkItems as { SKAdNetworkIdentifier: string }[]).map((i) => i.SKAdNetworkIdentifier);
  assert.ok(ids.includes(GOOGLE));
  assert.ok(ids.length >= 1 && new Set(ids).size === ids.length);
  assert.equal(plist.NSUserTrackingUsageDescription, undefined, 'KET never asks for ATT; if that changes, add the string and the store checklist step together');
  assert.match(plist.GADApplicationIdentifier, /^ca-app-pub-/);
});
