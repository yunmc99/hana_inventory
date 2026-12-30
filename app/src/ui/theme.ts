export const color = {
  ink: '#1D2B2A',
  soft: '#3F5560',
  muted: '#586866',
  air: '#DDECF3',
  shade: '#B7CFDB',
  edge: '#C3D7E1',
  line: '#D3E1E8',
  white: '#FFFFFF',
  low: '#B52B15',
  warn: '#A3230F',
  warnGround: '#FBE6E1',
  blue: '#1F5E8C',
  yellow: '#FFD37A',
  /** Something the person changed and has not saved yet. */
  changed: '#FFF3D6',
  off: '#6F7F85',
  carton: '#DDAE70',
  flap: '#EBC48D',
  plank: '#9C6B34',
  cartonInk: '#3B220C',
  veil: 'rgba(20,24,28,0.45)',
} as const;

export type Weight = 400 | 500 | 600 | 700 | 800;
const FACES: Record<Weight, string> = { 400: 'AstaSans_400Regular', 500: 'AstaSans_500Medium', 600: 'AstaSans_600SemiBold', 700: 'AstaSans_700Bold', 800: 'AstaSans_800ExtraBold' };
export const face = (weight: Weight) => FACES[weight];

/** On a tablet or a computer the app keeps the width of a large phone. */
export const MAX_WIDTH = 560;
