export const DESIGN_MIN_VARIANTS = 2;
export const DESIGN_MAX_VARIANTS = 6;
export const DESIGN_DEFAULT_VARIATION = 'balanced';
export const DESIGN_LETTERS = 'ABCDEF';
// How many models the step shows before More.
export const DESIGN_OFFERS = 4;

export const DESIGN_VARIATIONS = [
  {
    id: 'subtle',
    label: 'Subtle',
    hint: 'Small tweaks to spacing, type, and polish. Same layout and look.',
  },
  {
    id: 'balanced',
    label: 'Balanced',
    hint: 'Different layouts, same colours and style.',
  },
  {
    id: 'bold',
    label: 'Bold',
    hint: 'Bigger visual swings, still feels like your app.',
  },
  {
    id: 'wild',
    label: 'Wild',
    hint: 'Anything goes — ignore the current style and try fresh looks.',
  },
];

const VARIATION_MAP = new Map(DESIGN_VARIATIONS.map(entry => [entry.id, entry]));

export function validDesignVariation(value) {
  return typeof value === 'string' && VARIATION_MAP.has(value) ? value : DESIGN_DEFAULT_VARIATION;
}

export function designVariationLabel(value) {
  return typeof value === 'string' && VARIATION_MAP.has(value) ? VARIATION_MAP.get(value).label : '';
}
