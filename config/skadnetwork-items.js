// SKAdNetwork identifiers for AdMob, copied in page order from Google's published list:
//   https://developers.google.com/admob/ios/3p-skadnetworks  (page "Last updated: January 30, 2026"; read 22 Dec 2026)
// Why: the Google Mobile Ads SDK attributes an install through Apple's SKAdNetwork only when Google and its buyers'
// identifiers sit under Info.plist SKAdNetworkItems (https://developers.google.com/admob/ios/ios14). Without them an
// ad can load and the install behind it still go unattributed, so the ad earns less. The first entry is Google's own.
// app.config.js passes this list to the react-native-google-mobile-ads config plugin (option skAdNetworkItems).
// Re-copy the whole list from Google's page before each store submission; scripts/validate-skadnetwork.mjs fails the
// build when the list is missing, empty, malformed or without Google's own id. Do not trim it by hand.
module.exports = [
  'cstr6suwn9.skadnetwork', // Google
  '4fzdc2evr5.skadnetwork', // Aarki
  '2fnua5tdw4.skadnetwork', // Adform
  'ydx93a7ass.skadnetwork', // Adikteev
  'p78axxw29g.skadnetwork', // Amazon
  'v72qych5uu.skadnetwork', // Appier
  'ludvb6z3bs.skadnetwork', // Applovin
  'cp8zw746q7.skadnetwork', // Arpeely
  '3sh42y64q3.skadnetwork', // Basis
  'c6k4g5qg8m.skadnetwork', // Beeswax.io
  's39g8k73mm.skadnetwork', // Bidease
  'wg4vff78zm.skadnetwork', // BidMachine
  '3qy4746246.skadnetwork', // Bigabid Media
  'f38h382jlk.skadnetwork', // Chartboost
  'hs6bdukanm.skadnetwork', // Criteo
  'mlmmfzh3r3.skadnetwork', // Digital Turbine DSP
  'v4nxqhlyqp.skadnetwork', // i-mobile
  'wzmmz9fp6w.skadnetwork', // InMobi
  'su67r6k2v3.skadnetwork', // ironsource Ads
  'yclnxrl5pm.skadnetwork', // Jampp
  't38b2kh725.skadnetwork', // LifeStreet Media
  '7ug5zh24hu.skadnetwork', // Liftoff
  'gta9lk7p23.skadnetwork', // Liftoff Monetize
  'vutu7akeur.skadnetwork', // LINE Ads Network
  'y5ghdn5j9k.skadnetwork', // Mediaforce
  'v9wttpbfk9.skadnetwork', // Meta (1 of 2)
  'n38lu8286q.skadnetwork', // Meta (2 of 2)
  '47vhws6wlr.skadnetwork', // MicroAd
  'kbd757ywx3.skadnetwork', // Mintegral / Mobvista
  '9t245vhmpl.skadnetwork', // Moloco
  'a2p9lx4jpn.skadnetwork', // Opera
  '22mmun2rn5.skadnetwork', // Pangle
  '44jx6755aq.skadnetwork', // Persona.ly Ltd.
  'k674qkevps.skadnetwork', // Pubmatic
  '4468km3ulz.skadnetwork', // Realtime Technologies GmbH
  '2u9pt9hc89.skadnetwork', // Remerge
  '8s468mfl3y.skadnetwork', // RTB House
  'klf5c3l5u5.skadnetwork', // Sift Media
  'ppxm28t8ap.skadnetwork', // Smadex
  'kbmxgpxpgc.skadnetwork', // StackAdapt
  'uw77j35x4d.skadnetwork', // The Trade Desk
  '578prtvx9j.skadnetwork', // Unicorn
  '4dzt52r2t5.skadnetwork', // Unity Ads
  'tl55sbb4fm.skadnetwork', // Verve
  'c3frkrj4fj.skadnetwork', // Viant
  'e5fvkxwrpn.skadnetwork', // Yahoo!
  '8c4e2ghe7u.skadnetwork', // Yahoo! Japan Ads
  '3rd42ekr43.skadnetwork', // YouAppi
  '97r2b46745.skadnetwork', // Zemanta
  '3qcr597p9d.skadnetwork', // Zucks
];
