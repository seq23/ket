// Fails the build when the iOS ad config would ship without Google's SKAdNetwork list, or when the App Tracking
// Transparency string and the code disagree. Reads the config exactly as Expo resolves it (app.json + app.config.js).
// Usage: node scripts/validate-skadnetwork.mjs [--self-test]
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const ADS_PLUGIN = 'react-native-google-mobile-ads';
const GOOGLE_ID = 'cstr6suwn9.skadnetwork';
const ID_SHAPE = /^[a-z0-9]{8,}\.skadnetwork$/;
const ATT_CALL = /requestTrackingPermission|requestTrackingAuthorization|expo-tracking-transparency|ATTrackingManager/;

// Returns a list of problems; an empty list means the config is sound. Anything unreadable is a problem, never a pass.
export function checkAdsConfig(expoConfig, sourceFiles = []) {
  const problems = [];
  const plugins = Array.isArray(expoConfig?.plugins) ? expoConfig.plugins : [];
  const entry = plugins.find((p) => (Array.isArray(p) ? p[0] : p) === ADS_PLUGIN);
  if (!Array.isArray(entry)) {
    return [`${ADS_PLUGIN} plugin has no options in the resolved config (no iosAppId, no skAdNetworkItems)`];
  }
  const options = entry[1] ?? {};
  const items = options.skAdNetworkItems;
  if (!Array.isArray(items) || items.length === 0) {
    problems.push('skAdNetworkItems is missing or empty: iPhone installs from AdMob ads go unattributed');
  } else {
    const bad = items.filter((id) => typeof id !== 'string' || !ID_SHAPE.test(id));
    if (bad.length) problems.push(`skAdNetworkItems has malformed identifiers: ${bad.map(String).join(', ')}`);
    if (new Set(items).size !== items.length) problems.push('skAdNetworkItems repeats an identifier');
    if (!items.includes(GOOGLE_ID)) problems.push(`skAdNetworkItems lacks Google's own identifier ${GOOGLE_ID}`);
  }
  const description = options.userTrackingUsageDescription;
  if (description !== undefined && (typeof description !== 'string' || !description.trim())) {
    problems.push('userTrackingUsageDescription is present but blank: Apple rejects an empty purpose string');
  }
  const callers = sourceFiles.filter((f) => ATT_CALL.test(f.text)).map((f) => f.path);
  if (callers.length && description === undefined) {
    problems.push(`code asks for App Tracking Transparency (${callers.join(', ')}) but userTrackingUsageDescription is not set`);
  }
  return problems;
}

function sourceFiles(dir, found = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sourceFiles(path, found);
    else if (/\.(ts|tsx|js|mjs)$/.test(name)) found.push({ path: path.slice(root.length + 1), text: readFileSync(path, 'utf8') });
  }
  return found;
}

function resolvedConfig() {
  const savedPreview = process.env.EXPO_PUBLIC_KET_PREVIEW;
  delete process.env.EXPO_PUBLIC_KET_PREVIEW;
  try {
    const base = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8')).expo;
    return require(join(root, 'app.config.js'))({ config: base });
  } finally {
    if (savedPreview !== undefined) process.env.EXPO_PUBLIC_KET_PREVIEW = savedPreview;
  }
}

function selfTest() {
  const ok = (items, extra = {}) => ({ plugins: [[ADS_PLUGIN, { iosAppId: 'x', skAdNetworkItems: items, ...extra }]] });
  const must = [
    ['no plugin', { plugins: [] }],
    ['no options', { plugins: [ADS_PLUGIN] }],
    ['list missing', ok(undefined)],
    ['list empty', ok([])],
    ['malformed id', ok([GOOGLE_ID, 'not-an-id'])],
    ['no Google id', ok(['4fzdc2evr5.skadnetwork'])],
    ['repeated id', ok([GOOGLE_ID, GOOGLE_ID])],
    ['blank ATT string', ok([GOOGLE_ID], { userTrackingUsageDescription: '  ' })],
  ];
  for (const [name, cfg] of must) {
    if (!checkAdsConfig(cfg).length) throw new Error(`self-test: "${name}" passed and must fail`);
  }
  const att = [{ path: 'src/x.ts', text: 'await requestTrackingPermissionsAsync()' }];
  if (!checkAdsConfig(ok([GOOGLE_ID]), att).length) throw new Error('self-test: ATT call without a string passed and must fail');
  if (checkAdsConfig(ok([GOOGLE_ID], { userTrackingUsageDescription: 'ok' }), att).length) throw new Error('self-test: ATT call with a string must pass');
  if (checkAdsConfig(ok([GOOGLE_ID])).length) throw new Error('self-test: a sound config must pass');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    selfTest();
    const files = [...sourceFiles(join(root, 'src')), ...sourceFiles(join(root, 'app'))];
    const problems = checkAdsConfig(resolvedConfig(), files);
    if (problems.length) {
      for (const p of problems) process.stderr.write(`NAMED STOP [SKADNETWORK_CONFIG] ${p}\n`);
      process.exit(1);
    }
    const items = resolvedConfig().plugins.find((p) => Array.isArray(p) && p[0] === ADS_PLUGIN)[1].skAdNetworkItems;
    process.stdout.write(`OUTPUT ${items.length} SKAdNetwork identifiers validated\n`);
  } catch (error) {
    process.stderr.write(`NAMED STOP [SKADNETWORK_UNREADABLE] ${error.message}\n`);
    process.exit(1);
  }
}
