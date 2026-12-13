export const ACCESSIBILITY_LEVELS = ['broad', 'moderate', 'specialist'] as const;
export type Accessibility = (typeof ACCESSIBILITY_LEVELS)[number];

export type ClassifiableQuestion = {
  id?: string;
  questionId?: string;
  category: string;
  subcategory: string;
  prompt?: string;
  difficulty?: string;
  accessibility?: string | null;
};

const SPECIALIST_SUBCATEGORIES = new Set([
  'Mammal taxonomy',
  'Planetary moons',
  'Pokédex abilities',
  'Pokédex typing',
  'Nobel laureates',
  'Academy Awards',
  'Grammy Awards',
  'Olympic champions',
  'Ancient civilizations',
  'Country languages',
]);

const BROAD_IDS = new Set([
  // Starter broad general-knowledge prompts
  'original-1', 'original-2', 'original-3', 'original-4', 'original-5',
  'original-8', 'original-9', 'original-11', 'original-14', 'original-19',
  'original-20', 'original-21', 'un-languages',
  // Generation I Pokémon (widely recognized)
  'dex-gen-1',
  // Accessible supplement broad prompts
  'geo-eurozone', 'language-eu-official', 'geo-us-canada-border',
  'games-nintendo-system', 'games-zelda-title', 'food-pasta-shape',
  'food-sushi-form', 'food-culinary-herb', 'language-nato',
  'language-greek-letter', 'lit-shakespeare-play', 'astro-iau-constellation',
  'music-brass', 'music-percussion', 'music-woodwind',
  'myth-olympian', 'myth-norse-deity', 'animal-penguin', 'animal-seal',
  'pop-pixar-film', 'pop-ghibli-film',
]);

const SPECIALIST_IDS = new Set([
  'original-12', 'original-18', 'uranus-moons', 'galilean-orbits',
  'lit-oz-books', 'tech-space-telescope', 'astro-saturn-moon', 'chem-scientist-eponym',
  'abundant', 'deficient-odd', 'semiprimes', 'highly-composite',
  'lucas', 'harshad', 'square-free',
  'dex-gen-4', 'dex-gen-5', 'dex-gen-6', 'dex-gen-7', 'dex-gen-8', 'dex-gen-9',
]);

const BROAD_REGION_IDS = new Set([
  'region-south-america', 'region-western-europe', 'region-northern-europe',
  'region-southern-europe', 'region-eastern-europe', 'region-caribbean',
  'region-central-america', 'region-northern-africa', 'region-eastern-asia',
  'region-south-eastern-asia', 'region-southern-asia', 'region-western-asia',
]);

export function isAccessibility(value: unknown): value is Accessibility {
  return value === 'broad' || value === 'moderate' || value === 'specialist';
}

/**
 * Classifies a question's accessibility independently of answer rarity or pool size.
 * Explicit metadata takes precedence; otherwise family- and subcategory-level rules apply.
 */
export function classifyAccessibility(question: ClassifiableQuestion): Accessibility {
  if (isAccessibility(question.accessibility)) return question.accessibility;

  const id = (question.id ?? question.questionId ?? '').trim();
  if (id.startsWith('broad-') || BROAD_IDS.has(id) || BROAD_REGION_IDS.has(id)) return 'broad';
  if (SPECIALIST_IDS.has(id)) return 'specialist';
  if (SPECIALIST_SUBCATEGORIES.has(question.subcategory)) return 'specialist';

  if (question.subcategory === 'United States' && id.startsWith('state-letter-')) return 'broad';
  if (question.subcategory === 'Land borders') return 'moderate';
  if (question.subcategory === 'World regions') return 'moderate';
  if (question.subcategory === 'Olympic hosts') return 'moderate';
  if (question.subcategory === 'Pokédex traits') return 'moderate';
  if (question.subcategory === 'Pokédex generations') return 'moderate';
  if (question.subcategory === 'Number sequences') return 'moderate';

  if (question.difficulty === 'easy') return 'broad';
  if (question.difficulty === 'hard') return 'specialist';
  return 'moderate';
}
