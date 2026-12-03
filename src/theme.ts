const common = {
  spacing: { tiny: 4, small: 8, medium: 16, large: 24, wide: 32, section: 40 },
  type: { label: 12, caption: 14, body: 16, heading: 24, title: 38, bodyLeading: 23, titleLeading: 41 },
  weight: { medium: '500', semibold: '600', bold: '700' },
  size: { hit: 44, icon: 22, tabBar: 58, progress: 3, radius: 8, maxWidth: 540, poster: 108 },
  player: {
    background: '#101513',
    chrome: '#171C19',
    control: '#262D29',
    text: '#F7F4EC',
    muted: '#CCCFC6',
    accent: '#DAE4B9',
    line: '#596358',
  },
} as const;

export const themes = {
  light: {
    ...common,
    color: { backdrop: '#E8E9E0', surface: '#F7F7F1', panel: '#EEEEE6', text: '#222723', muted: '#555F55', line: '#D5DAD0', accent: '#324839', onAccent: '#FFFFFF' },
  },
  dark: {
    ...common,
    color: { backdrop: '#101513', surface: '#1A211D', panel: '#252E28', text: '#F4F3EA', muted: '#C1C8BA', line: '#39463D', accent: '#DAE4B9', onAccent: '#222C22' },
  },
} as const;

export type Theme = (typeof themes)[keyof typeof themes];

export const posterColors = {
  'lagos-to-houston': { background: '#273B31', ink: '#F3E5C7' },
  'heir-from-accra': { background: '#323943', ink: '#E1EAF0' },
  'reading-of-the-will': { background: '#483328', ink: '#F3DEC8' },
  'luanda-to-salvador': { background: '#4D352B', ink: '#F3DFBF' },
  'guangzhou': { background: '#293942', ink: '#DDE9E4' },
  'first-lady': { background: '#443347', ink: '#F2DEE8' },
} as const;
