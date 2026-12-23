// DRAFT legal text, marked for her counsel to review and replace before launch. It is shown inside the app and
// rendered into store/privacy-policy.md and store/terms.md (npm run legal:render); a test keeps the two in step.
export const LEGAL_DRAFT_NOTICE = 'DRAFT for counsel review. Not yet approved. Do not publish as it stands.';

export type LegalSection = { heading: string; body: string };
export type LegalDocument = { id: 'privacy' | 'terms'; title: string; sections: LegalSection[] };

export const PRIVACY: LegalDocument = {
  id: 'privacy',
  title: 'Privacy Policy',
  sections: [
    { heading: 'What KET keeps on your phone', body: 'Your language, the series you saved, where you stopped watching, and a note of which episodes you already watched an ad for. This stays on your device.' },
    { heading: 'What our server sees', body: 'A random customer code made by the app (not your name, email or phone number) so the server can check what you bought and send the right video. KET has no accounts and does not ask for your name or email.' },
    { heading: 'Ads', body: 'Free viewers see one short ad before each episode past the sixth. Ads come from Google AdMob. KET asks for non-personalized ads only. Google may process device and usage data to serve ads and prevent fraud. In the EU, the UK and other regions that need it, you are asked for your choice before any ad, and you can change it later under Profile, Ad privacy choices.' },
    { heading: 'Purchases', body: 'Purchases and subscriptions are handled by the Apple App Store or Google Play, and checked through RevenueCat. KET never sees your card details. A plan removes ads.' },
    { heading: 'Children', body: 'KET is for adults and is not directed to children under 13. [Counsel to confirm the age rating and audience statement.]' },
    { heading: 'Your choices', body: 'You can delete the app to remove what it keeps on your phone, change your ad choices in the app, and manage or cancel a plan in your store account. [Counsel to add the rights and request process that apply by region.]' },
    { heading: 'Contact', body: '[Contact address to be set by the owner before launch.]' },
  ],
};

export const TERMS: LegalDocument = {
  id: 'terms',
  title: 'Terms of Use',
  sections: [
    { heading: 'The service', body: 'KET is a story app. Episodes 1 to 6 of each series are free. Episodes 7 and up are free with one short ad, or ad-free with a plan.' },
    { heading: 'Endings and plans', body: 'Each story ending costs $0.99, one time. A plan removes ads and lets you watch every episode and ending. The price and renewal terms are shown before you pay. If you bought all three endings of one series, your first plan month is $3.00 lower.' },
    { heading: 'Subscriptions', body: 'A plan renews automatically until you cancel in your App Store or Google Play account, at least a day before the renewal date. Refunds follow the store policy.' },
    { heading: 'Restoring purchases', body: 'Use Restore in Profile on a new phone to bring back purchases made with the same store account.' },
    { heading: 'Content', body: 'All stories, video and art in KET belong to their owners and are licensed for personal viewing only. Placeholder content in test builds is marked as such.' },
    { heading: 'Limits', body: '[Counsel to add warranty, liability, governing law and dispute terms.]' },
    { heading: 'Contact', body: '[Contact address to be set by the owner before launch.]' },
  ],
};

export const LEGAL = [PRIVACY, TERMS] as const;

export function renderLegalMarkdown({ title, sections }: LegalDocument) {
  return [`# ${title}`, '', `> ${LEGAL_DRAFT_NOTICE}`, '',
    ...sections.flatMap(({ heading, body }) => [`## ${heading}`, '', body, '']),
  ].join('\n');
}
