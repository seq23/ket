const skAdNetworkItems = require('./config/skadnetwork-items');

module.exports = ({ config }) => {
  if (process.env.EXPO_PUBLIC_KET_PREVIEW === '1') {
    const args = process.argv.slice(2);
    const platformFlags = args.filter((arg) => ['-p', '--platform'].includes(arg) || arg.startsWith('--platform='));
    const platformAt = args.indexOf('--platform');
    const webExport = args.includes('export') && platformFlags.length === 1 && platformAt >= 0 && args[platformAt + 1] === 'web';
    if (!webExport || process.env.KET_WEB_PREVIEW !== '1' || process.env.KET_RELEASE_BUILD === '1' ||
      process.env.EAS_BUILD || process.env.EAS_BUILD_PROFILE) {
      throw new Error('KET preview purchases are restricted to the local review web export.');
    }
  }
  return {
    ...config,
    plugins: [
      ...config.plugins,
      'expo-secure-store',
      'expo-notifications',
      ['react-native-google-mobile-ads', {
        androidAppId: 'ca-app-pub-3940256099942544~3347511713',
        iosAppId: 'ca-app-pub-3940256099942544~1458002511',
        delayAppMeasurementInit: true,
        // Install attribution on iPhone: Google's full list (config/skadnetwork-items.js). No userTrackingUsageDescription
        // on purpose: KET requests non-personalized ads and never asks for App Tracking Transparency (docs/store-compliance.md).
        skAdNetworkItems,
      }],
    ],
  };
};
