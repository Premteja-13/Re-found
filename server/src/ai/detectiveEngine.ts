import { GoogleGenAI, Type } from '@google/genai';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import {
  ContradictionDetail,
  EvidenceComparisonPoint,
  ExtractedEvidence,
  InvestigationCase,
  InvestigationVerdict,
  ItemReport,
  ProductTaxonomy,
  ReportType,
} from '../types.js';

export interface IntakeAnalysisInput {
  type: ReportType;
  title: string;
  description: string;
  locationName: string;
  locationZone: string;
  eventTimestamp: string;
  imagePath?: string | null;
  imageBuffer?: Buffer | null;
  imageMimeType?: string | null;
  apiKeyOverride?: string;
}

export interface PairInvestigationResult {
  overallScore: number;
  visualScore: number;
  semanticScore: number;
  spatialScore: number;
  temporalScore: number;
  scoreDisclaimer: string;
  verdict: InvestigationVerdict;
  executiveBrief: string;
  supportingSignals: string[];
  uncertainSignals: string[];
  contradictions: string[];
  contradictionDetails: ContradictionDetail[];
  resolvedContradictions: ContradictionDetail[];
  evidenceMatrix: EvidenceComparisonPoint[];
  recommendedNextStep: string;
  analysisEngine: 'GEMINI_REASONING' | 'DETERMINISTIC_FORENSIC';
}

export interface VerificationEvalResult {
  verified: boolean;
  confidence: number;
  evaluationNote: string;
}

export const SCORE_DISCLAIMER =
  'Heuristic evidence-alignment index (0–100) derived from reported clues; not a statistically validated probability.';

const GEMINI_SUPPORTED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

export function sanitizeGeminiError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED_API_KEY]')
    .replace(/(key=)[^&\s"']+/gi, '$1[REDACTED_API_KEY]');
}

function getGeminiClient(apiKeyOverride?: string): GoogleGenAI | null {
  const key = (apiKeyOverride || config.geminiApiKey || '').trim();
  if (!key) {
    return null;
  }
  return new GoogleGenAI({ apiKey: key });
}

export async function verifyGeminiConnection(apiKeyOverride?: string): Promise<{
  connected: boolean;
  mode: 'LIVE_GEMINI' | 'DETERMINISTIC_FALLBACK';
  model: string;
  message: string;
}> {
  const ai = getGeminiClient(apiKeyOverride);
  if (!ai) {
    return {
      connected: false,
      mode: 'DETERMINISTIC_FALLBACK',
      model: config.geminiModel,
      message: 'GEMINI_API_KEY is not configured; running in Deterministic Forensic fallback mode.',
    };
  }

  try {
    const response = await ai.models.generateContent({
      model: config.geminiModel,
      contents: 'Reply with OK.',
    });
    const text = (response.text || '').trim();
    return {
      connected: Boolean(text),
      mode: 'LIVE_GEMINI',
      model: config.geminiModel,
      message: text
        ? `Connected to Google Gemini (${config.geminiModel}).`
        : `Gemini (${config.geminiModel}) returned an empty response.`,
    };
  } catch (error) {
    return {
      connected: false,
      mode: 'DETERMINISTIC_FALLBACK',
      model: config.geminiModel,
      message: `Gemini API call failed: ${sanitizeGeminiError(error)}`,
    };
  }
}

const CATEGORY_KEYWORDS: Array<{ category: string; terms: string[] }> = [
  {
    category: 'Audio & Headphones',
    terms: ['headphone', 'headphones', 'earbud', 'earbuds', 'airpods', 'wh-1000', 'wf-1000', 'quietcomfort', 'earcup', 'sony xm'],
  },
  {
    category: 'Laptop & Tablet',
    terms: ['macbook', 'laptop', 'notebook', 'ipad', 'tablet', 'thinkpad', 'surface', 'computer', 'ideapad', 'yoga'],
  },
  {
    category: 'Smartphone',
    terms: ['iphone', 'pixel', 'galaxy s', 'galaxy z', 'smartphone', 'phone', 'mobile'],
  },
  {
    category: 'Wallet & ID',
    terms: ['wallet', 'cardholder', 'purse', 'id card', 'passport', 'license', 'badge'],
  },
  {
    category: 'Bag & Backpack',
    terms: ['backpack', 'bag', 'tote', 'satchel', 'duffel', 'messenger', 'bellroy'],
  },
  {
    category: 'Drinkware & Gear',
    terms: ['bottle', 'flask', 'hydro', 'thermos', 'tumbler', 'umbrella'],
  },
  {
    category: 'Keys & Access',
    terms: ['key', 'keys', 'keychain', 'carabiner', 'fob', 'lanyard'],
  },
  {
    category: 'Jewelry & Watch',
    terms: ['watch', 'ring', 'bracelet', 'necklace', 'garmin', 'apple watch'],
  },
];

interface TaxonomyRule {
  brand: string;
  productFamily: string | null;
  defaultCategory?: string;
  aliases: string[];
  modelRegex?: RegExp;
}

const PRODUCT_TAXONOMY_RULES: TaxonomyRule[] = [
  // Apple product families
  {
    brand: 'Apple',
    productFamily: 'MacBook Pro',
    defaultCategory: 'Laptop & Tablet',
    aliases: ['macbook pro'],
    modelRegex: /macbook\s+pro(?:\s+(?:13|14|15|16)(?:"|\s*inch|\s*-inch)?(?:\s*m[1-5](?:\s*(?:pro|max))?)?)?/i,
  },
  {
    brand: 'Apple',
    productFamily: 'MacBook Air',
    defaultCategory: 'Laptop & Tablet',
    aliases: ['macbook air'],
    modelRegex: /macbook\s+air(?:\s+(?:13|15)(?:"|\s*inch|\s*-inch)?(?:\s*m[1-5])?)?/i,
  },
  {
    brand: 'Apple',
    productFamily: 'MacBook',
    defaultCategory: 'Laptop & Tablet',
    aliases: ['macbook'],
  },
  {
    brand: 'Apple',
    productFamily: 'AirPods Pro',
    defaultCategory: 'Audio & Headphones',
    aliases: ['airpods pro'],
    modelRegex: /airpods\s+pro(?:\s*(?:gen\s*\d|\d))?/i,
  },
  {
    brand: 'Apple',
    productFamily: 'AirPods',
    defaultCategory: 'Audio & Headphones',
    aliases: ['airpods'],
  },
  {
    brand: 'Apple',
    productFamily: 'iPhone',
    defaultCategory: 'Smartphone',
    aliases: ['iphone'],
    modelRegex: /iphone\s*(?:\d{1,2}(?:\s*(?:pro\s*max|pro|plus|mini))?|se)?/i,
  },
  {
    brand: 'Apple',
    productFamily: 'iPad',
    defaultCategory: 'Laptop & Tablet',
    aliases: ['ipad'],
    modelRegex: /ipad\s*(?:pro|air|mini)?/i,
  },
  {
    brand: 'Apple',
    productFamily: 'Apple Watch',
    defaultCategory: 'Jewelry & Watch',
    aliases: ['apple watch'],
  },
  // Sony product families
  {
    brand: 'Sony',
    productFamily: 'WH-1000XM Series',
    defaultCategory: 'Audio & Headphones',
    aliases: ['wh-1000xm5', 'wh-1000xm4', 'wh-1000xm3', 'wh-1000xm', 'wh1000xm5', 'wh1000xm4', 'sony xm5', 'sony xm4'],
    modelRegex: /(?:wh-?1000xm\d|sony\s+xm\d)/i,
  },
  {
    brand: 'Sony',
    productFamily: 'WF-1000XM Series',
    defaultCategory: 'Audio & Headphones',
    aliases: ['wf-1000xm5', 'wf-1000xm4', 'wf-1000xm'],
    modelRegex: /wf-?1000xm\d/i,
  },
  // Samsung product families
  {
    brand: 'Samsung',
    productFamily: 'Galaxy S Series',
    defaultCategory: 'Smartphone',
    aliases: ['galaxy s series', 'galaxy s25', 'galaxy s24', 'galaxy s23', 'galaxy s22', 'galaxy s21', 'galaxy s'],
    modelRegex: /galaxy\s+s\d{1,2}(?:\s*(?:ultra|plus|\+|fe))?/i,
  },
  {
    brand: 'Samsung',
    productFamily: 'Galaxy Buds',
    defaultCategory: 'Audio & Headphones',
    aliases: ['galaxy buds'],
  },
  {
    brand: 'Samsung',
    productFamily: 'Galaxy Tab',
    defaultCategory: 'Laptop & Tablet',
    aliases: ['galaxy tab'],
  },
  // Other brands & product lines
  {
    brand: 'Lenovo',
    productFamily: 'ThinkPad',
    defaultCategory: 'Laptop & Tablet',
    aliases: ['thinkpad'],
  },
  {
    brand: 'Google',
    productFamily: 'Pixel',
    defaultCategory: 'Smartphone',
    aliases: ['google pixel', 'pixel 9', 'pixel 8', 'pixel 7', 'pixel'],
    modelRegex: /pixel\s*\d{1,2}(?:\s*(?:pro|a))?/i,
  },
  {
    brand: 'Microsoft',
    productFamily: 'Surface',
    defaultCategory: 'Laptop & Tablet',
    aliases: ['surface pro', 'surface laptop', 'microsoft surface'],
  },
  {
    brand: 'Bose',
    productFamily: 'QuietComfort',
    defaultCategory: 'Audio & Headphones',
    aliases: ['quietcomfort', 'qc45', 'qc ultra'],
  },
  { brand: 'Bellroy', productFamily: null, defaultCategory: 'Bag & Backpack', aliases: ['bellroy'] },
  { brand: 'Hydro Flask', productFamily: null, defaultCategory: 'Drinkware & Gear', aliases: ['hydro flask', 'hydroflask'] },
  { brand: 'Yeti', productFamily: null, defaultCategory: 'Drinkware & Gear', aliases: ['yeti'] },
  { brand: 'Garmin', productFamily: null, defaultCategory: 'Jewelry & Watch', aliases: ['garmin'] },
  { brand: 'Fjallraven', productFamily: null, defaultCategory: 'Bag & Backpack', aliases: ['fjallraven', 'kanken'] },
  { brand: 'North Face', productFamily: null, defaultCategory: 'Bag & Backpack', aliases: ['north face'] },
  { brand: 'Patagonia', productFamily: null, defaultCategory: 'Bag & Backpack', aliases: ['patagonia'] },
  { brand: 'Dell', productFamily: 'XPS', defaultCategory: 'Laptop & Tablet', aliases: ['dell xps', 'xps 13', 'xps 15'] },
  { brand: 'Dell', productFamily: null, defaultCategory: 'Laptop & Tablet', aliases: ['dell'] },
  { brand: 'HP', productFamily: null, defaultCategory: 'Laptop & Tablet', aliases: ['hp spectre', 'hp envy', 'hp laptop'] },
  { brand: 'Logitech', productFamily: null, aliases: ['logitech'] },
  { brand: 'Anker', productFamily: null, aliases: ['anker'] },
  // Standalone brand fallbacks
  { brand: 'Apple', productFamily: null, aliases: ['apple'] },
  { brand: 'Sony', productFamily: null, aliases: ['sony'] },
  { brand: 'Samsung', productFamily: null, aliases: ['samsung'] },
  { brand: 'Lenovo', productFamily: null, aliases: ['lenovo'] },
  { brand: 'Bose', productFamily: null, aliases: ['bose'] },
  { brand: 'Google', productFamily: null, aliases: ['google'] },
  { brand: 'Microsoft', productFamily: null, aliases: ['microsoft'] },
];

const COLOR_FAMILIES: Array<{ canonical: string; family: string; aliases: string[] }> = [
  { canonical: 'Midnight Blue / Dark Navy', family: 'blue', aliases: ['midnight blue', 'dark navy', 'navy', 'dark blue', 'blue'] },
  { canonical: 'Space Black / Matte Black', family: 'black', aliases: ['space black', 'matte black', 'black', 'charcoal', 'obsidian'] },
  { canonical: 'Silver / Brushed Aluminum', family: 'silver', aliases: ['silver', 'aluminum', 'metallic', 'chrome'] },
  { canonical: 'Space Grey / Slate Grey', family: 'grey', aliases: ['space grey', 'space gray', 'grey', 'gray', 'slate', 'graphite', 'fabric zip'] },
  { canonical: 'Tan / Camel Leather', family: 'brown', aliases: ['tan', 'camel', 'brown', 'cognac', 'chestnut', 'leather'] },
  { canonical: 'Crimson Red', family: 'red', aliases: ['red', 'crimson', 'maroon', 'burgundy'] },
  { canonical: 'Forest Green', family: 'green', aliases: ['green', 'olive', 'sage', 'emerald'] },
  { canonical: 'White / Ivory', family: 'white', aliases: ['white', 'ivory', 'cream'] },
  { canonical: 'Gold / Brass', family: 'gold', aliases: ['gold', 'brass', 'champagne'] },
];

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'near', 'from', 'that', 'this', 'have', 'left', 'found',
  'lost', 'item', 'inside', 'around', 'somewhere', 'after', 'before', 'minor', 'small',
  'tiny', 'note', 'there', 'into', 'onto', 'over', 'your', 'mine', 'picked', 'desk',
]);

// Words already scored by dedicated color/brand/location pillars (prevents double-counting)
const ALREADY_SCORED_TOKENS = new Set([
  'apple', 'macbook', 'pro', 'air', 'sony', 'wh-1000xm5', 'samsung', 'galaxy',
  'black', 'space', 'silver', 'blue', 'navy', 'midnight', 'grey', 'gray', 'tan',
  'camel', 'red', 'green', 'white', 'gold', 'matte', 'dark', 'campus', 'north',
  'south', 'central', 'west', 'east',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
}

export function resolveProductTaxonomy(text: string): ProductTaxonomy {
  const lower = text.toLowerCase();
  let matchedBrand: string | null = null;
  let matchedFamily: string | null = null;
  let matchedModel: string | null = null;

  for (const rule of PRODUCT_TAXONOMY_RULES) {
    if (rule.aliases.some((alias) => lower.includes(alias))) {
      if (!matchedBrand) matchedBrand = rule.brand;
      if (!matchedFamily && rule.productFamily) matchedFamily = rule.productFamily;
      if (!matchedModel && rule.modelRegex) {
        const m = text.match(rule.modelRegex);
        if (m) {
          matchedModel = m[0].trim();
        }
      }
      if (matchedBrand && matchedFamily) {
        break;
      }
    }
  }

  return {
    brand: matchedBrand,
    productFamily: matchedFamily,
    model: matchedModel || matchedFamily,
  };
}

function formatBrandOrModel(tax: ProductTaxonomy): string | null {
  if (tax.brand && tax.model) {
    return tax.model.toLowerCase().includes(tax.brand.toLowerCase())
      ? tax.model
      : `${tax.brand} ${tax.model}`;
  }
  return tax.model || tax.brand || null;
}

function detectColors(text: string): { primary: string; secondary: string[]; families: string[] } {
  const lower = text.toLowerCase();
  const matched: Array<{ canonical: string; family: string; index: number }> = [];
  for (const entry of COLOR_FAMILIES) {
    let bestIdx = Infinity;
    for (const alias of entry.aliases) {
      const idx = lower.indexOf(alias);
      if (idx !== -1 && idx < bestIdx) {
        bestIdx = idx;
      }
    }
    if (bestIdx !== Infinity) {
      matched.push({ canonical: entry.canonical, family: entry.family, index: bestIdx });
    }
  }
  matched.sort((a, b) => a.index - b.index);
  if (matched.length === 0) {
    return { primary: 'Unspecified', secondary: [], families: [] };
  }
  return {
    primary: matched[0].canonical,
    secondary: matched.slice(1).map((m) => m.canonical),
    families: [...new Set(matched.map((m) => m.family))],
  };
}

function detectCategory(text: string): string {
  const lower = text.toLowerCase();
  for (const group of CATEGORY_KEYWORDS) {
    if (group.terms.some((term) => lower.includes(term))) {
      return group.category;
    }
  }
  return 'Personal Belonging';
}

function extractDistinguishingMarks(text: string): string[] {
  const marks: string[] = [];
  const patterns: Array<{ regex: RegExp; label: (m: RegExpMatchArray) => string }> = [
    { regex: /(?:no\s+scratches|no\s+stickers|no\s+dents|clean\s+lid|blank\s+lid|unmarked|pristine|mint\s+condition)[^.,;]*/gi, label: (m) => m[0].trim() },
    { regex: /(?:scuff|scratch|dent|crack|chip)[^.,;]*/gi, label: (m) => m[0].trim() },
    { regex: /(?:sticker|decal|patch|engraving|initials)[^.,;]*/gi, label: (m) => m[0].trim() },
    { regex: /(?:carabiner|keychain|charm|pendant|lanyard)[^.,;]*/gi, label: (m) => m[0].trim() },
    { regex: /(?:case|sleeve|pouch|zipper)[^.,;]*/gi, label: (m) => m[0].trim() },
  ];
  for (const p of patterns) {
    const matches = text.matchAll(p.regex);
    for (const match of matches) {
      const cleaned = p.label(match);
      if (cleaned.length > 4 && !marks.some((existing) => existing.toLowerCase() === cleaned.toLowerCase())) {
        marks.push(cleaned.charAt(0).toUpperCase() + cleaned.slice(1));
      }
    }
  }
  return marks.slice(0, 5);
}

export function deterministicIntakeAnalysis(input: IntakeAnalysisInput): ExtractedEvidence {
  const combined = `${input.title}. ${input.description}`;
  const category = detectCategory(combined);
  const taxonomy = resolveProductTaxonomy(combined);
  const brandOrModel = formatBrandOrModel(taxonomy);
  const colorInfo = detectColors(combined);
  const marks = extractDistinguishingMarks(combined);

  const lower = combined.toLowerCase();
  let condition = 'Unspecified / Not stated';
  if (/(no\s+scratches|pristine|mint\s+condition|brand\s+new|unscratched)/.test(lower)) {
    condition = 'Explicitly clean / unmarked';
  } else if (/(scuff|scratch|dent|crack|chip)/.test(lower)) {
    condition = 'Used with visible wear/marking';
  } else if (/(clean|good|well-kept)/.test(lower)) {
    condition = 'Clean / Well-kept';
  }

  const inferredContext = `${input.locationZone} corridor (${input.locationName})`;
  const confidence = Math.min(
    94,
    58 +
      (taxonomy.brand ? 10 : 0) +
      (taxonomy.productFamily ? 6 : 0) +
      (colorInfo.primary !== 'Unspecified' ? 10 : 0) +
      Math.min(10, marks.length * 4) +
      (input.imagePath ? 6 : 0),
  );

  return {
    category,
    itemName: input.title.trim() || `${colorInfo.primary} ${category}`,
    brand: taxonomy.brand,
    productFamily: taxonomy.productFamily,
    model: taxonomy.model,
    brandOrModel,
    primaryColor: colorInfo.primary,
    secondaryColors: colorInfo.secondary,
    distinguishingMarks: marks.length > 0 ? marks : ['No explicit surface mark stated'],
    condition,
    inferredContext,
    confidence,
    analysisMode: 'DETERMINISTIC_FORENSIC',
    aiSummary: `Classified as ${category}${brandOrModel ? ` (${brandOrModel})` : ''} in ${colorInfo.primary}. Extracted ${marks.length} distinguishing clue(s) around ${input.locationZone}.`,
  };
}

export async function analyzeReportIntake(input: IntakeAnalysisInput): Promise<ExtractedEvidence> {
  const fallback = deterministicIntakeAnalysis(input);
  const ai = getGeminiClient(input.apiKeyOverride);
  if (!ai) {
    return fallback;
  }

  try {
    const parts: Array<Record<string, unknown>> = [
      {
        text: [
          'You are RE:FOUND AI, a forensic Lost & Found evidence analyst.',
          'Extract structured physical and contextual characteristics from this report and any attached image.',
          'Separate manufacturer brand (e.g. Apple, Sony, Samsung), productFamily (e.g. MacBook Pro, WH-1000XM Series, Galaxy S Series), and specific model.',
          'Do not invent serial numbers or unseen labels. If color or marks are not visible/stated, output "Unspecified".',
          `Report Type: ${input.type}`,
          `Title: ${input.title}`,
          `Description: ${input.description}`,
          `Location: ${input.locationName} (Zone: ${input.locationZone})`,
          `Event Timestamp: ${input.eventTimestamp}`,
        ].join('\n'),
      },
    ];

    let usedVision = false;
    if (input.imageMimeType && GEMINI_SUPPORTED_IMAGE_MIMES.has(input.imageMimeType)) {
      let imageBytes: Buffer | null = null;
      if (input.imageBuffer && input.imageBuffer.length > 0) {
        imageBytes = input.imageBuffer;
      } else if (input.imagePath) {
        const resolvedPath = path.isAbsolute(input.imagePath)
          ? input.imagePath
          : path.resolve(config.uploadsDir, path.basename(input.imagePath));
        imageBytes = await fs.readFile(resolvedPath);
      }

      if (imageBytes) {
        parts.push({
          inlineData: {
            mimeType: input.imageMimeType === 'image/jpg' ? 'image/jpeg' : input.imageMimeType,
            data: imageBytes.toString('base64'),
          },
        });
        usedVision = true;
      }
    }

    const response = await ai.models.generateContent({
      model: config.geminiModel,
      contents: [{ role: 'user', parts: parts as never }],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            category: { type: Type.STRING },
            itemName: { type: Type.STRING },
            brand: { type: Type.STRING, nullable: true },
            productFamily: { type: Type.STRING, nullable: true },
            model: { type: Type.STRING, nullable: true },
            brandOrModel: { type: Type.STRING, nullable: true },
            primaryColor: { type: Type.STRING },
            secondaryColors: { type: Type.ARRAY, items: { type: Type.STRING } },
            distinguishingMarks: { type: Type.ARRAY, items: { type: Type.STRING } },
            condition: { type: Type.STRING },
            inferredContext: { type: Type.STRING },
            confidence: { type: Type.NUMBER },
            aiSummary: { type: Type.STRING },
          },
          required: [
            'category',
            'itemName',
            'primaryColor',
            'secondaryColors',
            'distinguishingMarks',
            'condition',
            'inferredContext',
            'confidence',
            'aiSummary',
          ],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}') as Partial<ExtractedEvidence>;
    if (!parsed.category || !parsed.primaryColor) {
      return fallback;
    }
    const tax = resolveProductTaxonomy(
      [parsed.brand, parsed.productFamily, parsed.model, parsed.brandOrModel, input.title, input.description]
        .filter(Boolean)
        .join(' '),
    );
    const brand = parsed.brand || tax.brand || fallback.brand;
    const productFamily = parsed.productFamily || tax.productFamily || fallback.productFamily;
    const model = parsed.model || tax.model || fallback.model;

    return {
      category: parsed.category,
      itemName: parsed.itemName || fallback.itemName,
      brand,
      productFamily,
      model,
      brandOrModel: parsed.brandOrModel || formatBrandOrModel({ brand, productFamily, model }) || fallback.brandOrModel,
      primaryColor: parsed.primaryColor,
      secondaryColors: Array.isArray(parsed.secondaryColors) ? parsed.secondaryColors : [],
      distinguishingMarks:
        Array.isArray(parsed.distinguishingMarks) && parsed.distinguishingMarks.length > 0
          ? parsed.distinguishingMarks
          : fallback.distinguishingMarks,
      condition: parsed.condition || fallback.condition,
      inferredContext: parsed.inferredContext || fallback.inferredContext,
      confidence: Math.max(40, Math.min(99, Math.round(Number(parsed.confidence || 85)))),
      analysisMode: usedVision ? 'GEMINI_VISION' : 'GEMINI_TEXT',
      aiSummary: parsed.aiSummary || fallback.aiSummary,
    };
  } catch (error) {
    console.warn('[RE:FOUND AI] Gemini intake fallback activated:', sanitizeGeminiError(error));
    return fallback;
  }
}

function jaccardSimilarity(tokensA: string[], tokensB: string[]): number {
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection++;
  }
  const union = new Set([...setA, ...setB]).size;
  return intersection / union;
}

function getColorFamily(colorText: string): string | null {
  const lower = colorText.toLowerCase().trim();
  if (!lower || lower === 'unspecified' || lower === 'unknown' || lower === 'not stated') {
    return null;
  }
  for (const entry of COLOR_FAMILIES) {
    if (entry.canonical.toLowerCase() === lower || entry.aliases.some((a) => lower.includes(a))) {
      return entry.family;
    }
  }
  return null;
}

function areColorsCompatible(
  colorA: string,
  colorB: string,
): 'EXACT' | 'ADJACENT' | 'CONFLICT' | 'UNKNOWN' {
  const famA = getColorFamily(colorA);
  const famB = getColorFamily(colorB);
  if (!famA || !famB) return 'UNKNOWN';
  if (famA === famB) return 'EXACT';
  if ((famA === 'black' && famB === 'grey') || (famA === 'grey' && famB === 'black')) {
    return 'ADJACENT';
  }
  return 'CONFLICT';
}

function resolveEffectiveTaxonomy(report: ItemReport): ProductTaxonomy {
  const textTax = resolveProductTaxonomy(
    `${report.evidence.brand || ''} ${report.evidence.productFamily || ''} ${report.evidence.model || ''} ${report.evidence.brandOrModel || ''} ${report.title} ${report.description}`,
  );
  return {
    brand: report.evidence.brand || textTax.brand,
    productFamily: report.evidence.productFamily || textTax.productFamily,
    model: report.evidence.model || textTax.model,
  };
}

function parseTimestampSafe(value: string): { valid: boolean; ms: number; iso: string } {
  if (!value || !value.trim()) {
    return { valid: false, ms: NaN, iso: 'Unspecified' };
  }
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) {
    return { valid: false, ms: NaN, iso: value };
  }
  return { valid: true, ms, iso: new Date(ms).toISOString() };
}

function formatReadableTimestamp(ms: number): string {
  return new Date(ms).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
    timeZoneName: 'short',
  });
}

function formatContradictionLine(c: ContradictionDetail): string {
  return `[${c.severity} · ${c.certainty}] ${c.dimension}: ${c.explanation}`;
}

function extractSurfaceClaims(report: ItemReport) {
  const text = `${report.title} ${report.description} ${report.evidence.condition}`.toLowerCase();
  const hasWearOrScratch = /(scuff|scratch|scratched|dent|dented|crack|cracked|chip|chipped|worn)/.test(text);
  const hasStickerOrDecal = /(sticker|decal|nasa|patch|engraving|initials)/.test(text);
  const explicitlyNoStickers = /(no\s+sticker|no\s+stickers|no\s+decal|clean\s+lid|blank\s+lid|sticker-free|unmarked)/.test(text);
  const explicitlyCleanWear = /(no\s+scratch|no\s+scratches|unscratched|no\s+dent|no\s+dents|no\s+scuffs|pristine|mint\s+condition|brand\s+new|flawless)/.test(text);
  return {
    hasWearOrScratch,
    hasStickerOrDecal,
    explicitlyNoStickers,
    explicitlyCleanWear,
  };
}

export function deterministicPairInvestigation(
  lost: ItemReport,
  found: ItemReport,
): PairInvestigationResult {
  const supportingSignals: string[] = [];
  const uncertainSignals: string[] = [];
  const contradictionDetails: ContradictionDetail[] = [];
  const resolvedContradictions: ContradictionDetail[] = [];
  const evidenceMatrix: EvidenceComparisonPoint[] = [];

  // 1. Category, Brand & Product Taxonomy (Apple -> MacBook Pro, Sony -> WH-1000XM5, Samsung -> Galaxy S)
  const sameCategory =
    lost.evidence.category.toLowerCase() === found.evidence.category.toLowerCase() ||
    lost.evidence.category.toLowerCase().includes(found.evidence.category.toLowerCase()) ||
    found.evidence.category.toLowerCase().includes(lost.evidence.category.toLowerCase());

  const lostTax = resolveEffectiveTaxonomy(lost);
  const foundTax = resolveEffectiveTaxonomy(found);

  const rawLostLabel = lost.evidence.brandOrModel || formatBrandOrModel(lostTax);
  const rawFoundLabel = found.evidence.brandOrModel || formatBrandOrModel(foundTax);

  const brandConflict = Boolean(
    lostTax.brand && foundTax.brand && lostTax.brand.toLowerCase() !== foundTax.brand.toLowerCase(),
  );
  const familyConflict = Boolean(
    !brandConflict &&
      lostTax.productFamily &&
      foundTax.productFamily &&
      lostTax.productFamily.toLowerCase() !== foundTax.productFamily.toLowerCase(),
  );
  const brandAligned = Boolean(
    lostTax.brand && foundTax.brand && lostTax.brand.toLowerCase() === foundTax.brand.toLowerCase(),
  );

  // Track cases where raw surface strings differed (e.g., "Apple" vs "MacBook Pro") but taxonomy resolved them cleanly
  if (
    brandAligned &&
    !familyConflict &&
    rawLostLabel &&
    rawFoundLabel &&
    rawLostLabel.toLowerCase() !== rawFoundLabel.toLowerCase()
  ) {
    resolvedContradictions.push({
      id: 'RESOLVED-TAXONOMY-BRAND',
      dimension: 'Category & Model',
      severity: 'LOW',
      certainty: 'CONFIRMED',
      lostFact: rawLostLabel,
      foundFact: rawFoundLabel,
      explanation: `Surface label "${rawLostLabel}" vs "${rawFoundLabel}" resolved to shared manufacturer "${lostTax.brand}".`,
      resolved: true,
      resolutionNote: `Resolved via product taxonomy (${lostTax.brand} → ${lostTax.productFamily || foundTax.productFamily || 'compatible product line'}).`,
    });
  }

  let identityScore = 45;
  if (!sameCategory) {
    identityScore = 10;
    contradictionDetails.push({
      id: 'CAT-MISMATCH',
      dimension: 'Category & Model',
      severity: 'HIGH',
      certainty: 'CONFIRMED',
      lostFact: `${lost.evidence.category}${rawLostLabel ? ` (${rawLostLabel})` : ''}`,
      foundFact: `${found.evidence.category}${rawFoundLabel ? ` (${rawFoundLabel})` : ''}`,
      explanation: `Reported object categories are incompatible ("${lost.evidence.category}" vs "${found.evidence.category}").`,
    });
    evidenceMatrix.push({
      dimension: 'Category & Model',
      status: 'CONTRADICTION',
      lostValue: `${lost.evidence.category}${rawLostLabel ? ` (${rawLostLabel})` : ''}`,
      foundValue: `${found.evidence.category}${rawFoundLabel ? ` (${rawFoundLabel})` : ''}`,
      note: 'Object categories diverge significantly.',
    });
  } else if (brandConflict) {
    identityScore = 18;
    contradictionDetails.push({
      id: 'BRAND-MISMATCH',
      dimension: 'Category & Model',
      severity: 'HIGH',
      certainty: 'CONFIRMED',
      lostFact: `${lostTax.brand}${lostTax.productFamily ? ` (${lostTax.productFamily})` : ''}`,
      foundFact: `${foundTax.brand}${foundTax.productFamily ? ` (${foundTax.productFamily})` : ''}`,
      explanation: `Resolved manufacturers are incompatible ("${lostTax.brand}" vs "${foundTax.brand}").`,
    });
    evidenceMatrix.push({
      dimension: 'Category & Model',
      status: 'CONTRADICTION',
      lostValue: `${lost.evidence.category} · ${lostTax.brand}${lostTax.productFamily ? ` ${lostTax.productFamily}` : ''}`,
      foundValue: `${found.evidence.category} · ${foundTax.brand}${foundTax.productFamily ? ` ${foundTax.productFamily}` : ''}`,
      note: 'Incompatible manufacturers after taxonomy normalization.',
    });
  } else if (familyConflict) {
    identityScore = 35;
    contradictionDetails.push({
      id: 'PRODUCT-FAMILY-MISMATCH',
      dimension: 'Category & Model',
      severity: 'MEDIUM',
      certainty: 'POTENTIAL',
      lostFact: `${lostTax.brand} ${lostTax.productFamily}`,
      foundFact: `${foundTax.brand} ${foundTax.productFamily}`,
      explanation: `Same manufacturer (${lostTax.brand}), but different product families were reported ("${lostTax.productFamily}" vs "${foundTax.productFamily}").`,
    });
    evidenceMatrix.push({
      dimension: 'Category & Model',
      status: 'CONTRADICTION',
      lostValue: `${lostTax.brand} ${lostTax.productFamily}`,
      foundValue: `${foundTax.brand} ${foundTax.productFamily}`,
      note: 'Same brand, different product lines.',
    });
  } else if (brandAligned) {
    const familyAligned = Boolean(
      lostTax.productFamily &&
        foundTax.productFamily &&
        lostTax.productFamily.toLowerCase() === foundTax.productFamily.toLowerCase(),
    );
    identityScore = familyAligned ? 96 : 88;
    const displayFamily = lostTax.productFamily || foundTax.productFamily;
    supportingSignals.push(
      familyAligned
        ? `Confirmed brand & product family alignment (${lostTax.brand} · ${displayFamily}).`
        : `Compatible brand taxonomy (${lostTax.brand}${displayFamily ? ` · ${displayFamily} matches generic brand report` : ''}).`,
    );
    evidenceMatrix.push({
      dimension: 'Category & Model',
      status: 'MATCH',
      lostValue: `${lost.evidence.category} · ${lostTax.brand}${lostTax.model ? ` (${lostTax.model})` : ''}`,
      foundValue: `${found.evidence.category} · ${foundTax.brand}${foundTax.model ? ` (${foundTax.model})` : ''}`,
      note: familyAligned
        ? 'Manufacturer and product family align.'
        : 'Compatible brand/product taxonomy (one report is more specific).',
    });
  } else {
    identityScore = 76;
    if (lostTax.brand || foundTax.brand) {
      uncertainSignals.push(
        `Category matches (${lost.evidence.category}); only one report specifies brand (${lostTax.brand || foundTax.brand}). Missing brand on the other report is not treated as a contradiction.`,
      );
    } else {
      supportingSignals.push(`Consistent object category (${lost.evidence.category}).`);
    }
    evidenceMatrix.push({
      dimension: 'Category & Model',
      status: 'PARTIAL',
      lostValue: `${lost.evidence.category}${rawLostLabel ? ` · ${rawLostLabel}` : ' (brand unspecified)'}`,
      foundValue: `${found.evidence.category}${rawFoundLabel ? ` · ${rawFoundLabel}` : ' (brand unspecified)'}`,
      note: 'Category aligns; brand/model omitted on at least one report.',
    });
  }

  // 2. Color & Visuals (Distinguish reliable contradiction vs adjacent tone vs missing color)
  const colorCompat = areColorsCompatible(lost.evidence.primaryColor, found.evidence.primaryColor);
  let colorScore = 55;
  if (colorCompat === 'EXACT') {
    colorScore = 92;
    supportingSignals.push(
      `Primary color profile aligns (${lost.evidence.primaryColor} ↔ ${found.evidence.primaryColor}).`,
    );
    evidenceMatrix.push({
      dimension: 'Color & Visuals',
      status: 'MATCH',
      lostValue: lost.evidence.primaryColor,
      foundValue: found.evidence.primaryColor,
      note: 'Visual color family matches under normal lighting.',
    });
  } else if (colorCompat === 'ADJACENT') {
    colorScore = 72;
    uncertainSignals.push(
      `Adjacent dark tones reported ("${lost.evidence.primaryColor}" vs "${found.evidence.primaryColor}") — treated as an uncertain visual difference rather than a contradiction.`,
    );
    evidenceMatrix.push({
      dimension: 'Color & Visuals',
      status: 'PARTIAL',
      lostValue: lost.evidence.primaryColor,
      foundValue: found.evidence.primaryColor,
      note: 'Adjacent dark tones; possible ambient lighting perception difference.',
    });
  } else if (colorCompat === 'CONFLICT') {
    colorScore = 15;
    contradictionDetails.push({
      id: 'COLOR-MISMATCH',
      dimension: 'Color & Visuals',
      severity: 'HIGH',
      certainty: 'POTENTIAL',
      lostFact: lost.evidence.primaryColor,
      foundFact: found.evidence.primaryColor,
      explanation: `Conflicting primary colors reported ("${lost.evidence.primaryColor}" vs "${found.evidence.primaryColor}") when both reports describe explicit finishes.`,
    });
    evidenceMatrix.push({
      dimension: 'Color & Visuals',
      status: 'CONTRADICTION',
      lostValue: lost.evidence.primaryColor,
      foundValue: found.evidence.primaryColor,
      note: 'Potential strong color contradiction across explicit descriptions.',
    });
  } else {
    colorScore = 55;
    uncertainSignals.push(
      'Color missing on at least one report ("Unspecified") — classified as unknown, never as contradictory evidence.',
    );
    evidenceMatrix.push({
      dimension: 'Color & Visuals',
      status: 'UNKNOWN',
      lostValue: lost.evidence.primaryColor,
      foundValue: found.evidence.primaryColor,
      note: 'Missing color detail on one or both reports (neutral impact).',
    });
  }

  // 3. Distinguishing Marks & Condition (Explicit contradiction vs omitted mark)
  const lostClaims = extractSurfaceClaims(lost);
  const foundClaims = extractSurfaceClaims(found);
  const lostMarkTokens = tokenize(lost.evidence.distinguishingMarks.join(' ') + ' ' + lost.description).filter(
    (t) => !ALREADY_SCORED_TOKENS.has(t),
  );
  const foundMarkTokens = tokenize(found.evidence.distinguishingMarks.join(' ') + ' ' + found.description).filter(
    (t) => !ALREADY_SCORED_TOKENS.has(t),
  );
  const markOverlap = jaccardSimilarity(lostMarkTokens, foundMarkTokens);

  const stickerContradiction =
    (lostClaims.hasStickerOrDecal && foundClaims.explicitlyNoStickers) ||
    (foundClaims.hasStickerOrDecal && lostClaims.explicitlyNoStickers);
  const scratchVsCleanContradiction =
    (lostClaims.hasWearOrScratch && foundClaims.explicitlyCleanWear) ||
    (foundClaims.hasWearOrScratch && lostClaims.explicitlyCleanWear);

  let marksScore = 55;
  if (stickerContradiction || scratchVsCleanContradiction) {
    marksScore = 22;
    const lostMarkSummary = lost.evidence.distinguishingMarks.join('; ');
    const foundMarkSummary = found.evidence.distinguishingMarks.join('; ');
    contradictionDetails.push({
      id: stickerContradiction ? 'SURFACE-DECAL-CONFLICT' : 'SURFACE-CONDITION-CONFLICT',
      dimension: 'Distinguishing Marks',
      severity: 'MEDIUM',
      certainty: 'POTENTIAL',
      lostFact: lostMarkSummary,
      foundFact: foundMarkSummary,
      explanation: stickerContradiction
        ? 'One report describes a sticker/decal while the other explicitly describes an unmarked/sticker-free surface (potential contradiction; sticker removal is possible).'
        : 'One report specifies scratches/wear while the other explicitly states a clean/unscratched surface (potential contradiction subject to inspection quality).',
    });
    evidenceMatrix.push({
      dimension: 'Distinguishing Marks',
      status: 'CONTRADICTION',
      lostValue: lostMarkSummary,
      foundValue: foundMarkSummary,
      note: 'Explicit surface condition/mark conflict (potential contradiction).',
    });
  } else if (markOverlap >= 0.16) {
    marksScore = 92;
    supportingSignals.push(
      `Distinguishing marks corroborate (${lost.evidence.distinguishingMarks[0]} ↔ ${found.evidence.distinguishingMarks[0]}).`,
    );
    evidenceMatrix.push({
      dimension: 'Distinguishing Marks',
      status: 'MATCH',
      lostValue: lost.evidence.distinguishingMarks.join('; '),
      foundValue: found.evidence.distinguishingMarks.join('; '),
      note: 'Shared wear, accessory, or physical mark signatures.',
    });
  } else if (
    (lostClaims.hasWearOrScratch || lostClaims.hasStickerOrDecal) &&
    !foundClaims.explicitlyCleanWear &&
    !foundClaims.explicitlyNoStickers
  ) {
    marksScore = 55;
    uncertainSignals.push(
      'Lost report notes surface marks/wear, while Found report omitted condition details — omission is treated as missing evidence, not a contradiction.',
    );
    evidenceMatrix.push({
      dimension: 'Distinguishing Marks',
      status: 'UNKNOWN',
      lostValue: lost.evidence.distinguishingMarks.join('; '),
      foundValue: found.evidence.distinguishingMarks.join('; '),
      note: 'Finder omitted condition/marks; missing evidence is not a conflict.',
    });
  } else {
    marksScore = 58;
    evidenceMatrix.push({
      dimension: 'Distinguishing Marks',
      status: 'PARTIAL',
      lostValue: lost.evidence.distinguishingMarks.join('; '),
      foundValue: found.evidence.distinguishingMarks.join('; '),
      note: 'Marks neither strongly confirm nor refute the lead.',
    });
  }

  const visualScore = Math.round(colorScore * 0.58 + marksScore * 0.42);

  // 4. Spatial Proximity
  const sameZone = lost.locationZone.toLowerCase() === found.locationZone.toLowerCase();
  const samePlace =
    lost.locationName.toLowerCase() === found.locationName.toLowerCase() ||
    jaccardSimilarity(tokenize(lost.locationName), tokenize(found.locationName)) >= 0.35;

  let spatialScore = 35;
  if (samePlace) {
    spatialScore = 95;
    supportingSignals.push(`Reported in the same immediate venue (${lost.locationName}).`);
    evidenceMatrix.push({
      dimension: 'Location Proximity',
      status: 'MATCH',
      lostValue: `${lost.locationName} (${lost.locationZone})`,
      foundValue: `${found.locationName} (${found.locationZone})`,
      note: 'Exact venue overlap.',
    });
  } else if (sameZone) {
    spatialScore = 84;
    supportingSignals.push(
      `Both incidents occurred along the ${lost.locationZone} corridor (${lost.locationName} → ${found.locationName}).`,
    );
    evidenceMatrix.push({
      dimension: 'Location Proximity',
      status: 'MATCH',
      lostValue: `${lost.locationName} (${lost.locationZone})`,
      foundValue: `${found.locationName} (${found.locationZone})`,
      note: 'Same pedestrian/campus zone — plausible movement path.',
    });
  } else {
    spatialScore = 38;
    uncertainSignals.push(
      `Different zones reported (${lost.locationZone} vs ${found.locationZone}); transit movement would be required.`,
    );
    evidenceMatrix.push({
      dimension: 'Location Proximity',
      status: 'PARTIAL',
      lostValue: `${lost.locationName} (${lost.locationZone})`,
      foundValue: `${found.locationName} (${found.locationZone})`,
      note: 'Different zones; requires transit explanation.',
    });
  }

  // 5. Timeline Validation (Actual timestamps, timezone-aware ISO parsing, reporting order)
  const lostParsed = parseTimestampSafe(lost.eventTimestamp);
  const foundParsed = parseTimestampSafe(found.eventTimestamp);
  const lostReported = parseTimestampSafe(lost.reportedAt);
  const foundReported = parseTimestampSafe(found.reportedAt);

  let temporalScore = 55;
  if (!lostParsed.valid || !foundParsed.valid) {
    temporalScore = 55;
    uncertainSignals.push(
      'At least one incident timestamp is missing or unparseable; timeline order cannot be validated.',
    );
    evidenceMatrix.push({
      dimension: 'Timeline Consistency',
      status: 'UNKNOWN',
      lostValue: lostParsed.iso,
      foundValue: foundParsed.iso,
      note: 'Insufficient timestamp data to verify chronological sequence.',
    });
  } else {
    const diffHours = (foundParsed.ms - lostParsed.ms) / (1000 * 60 * 60);
    const lostReadable = formatReadableTimestamp(lostParsed.ms);
    const foundReadable = formatReadableTimestamp(foundParsed.ms);

    // Sanity check reporting order (whether eventTimestamp was logged after reportedAt)
    if (lostReported.valid && lostParsed.ms - lostReported.ms > 60 * 60 * 1000) {
      uncertainSignals.push(
        `Lost event timestamp (${lostReadable}) is later than report submission time — possible timezone or date entry error.`,
      );
    }
    if (foundReported.valid && foundParsed.ms - foundReported.ms > 60 * 60 * 1000) {
      uncertainSignals.push(
        `Found event timestamp (${foundReadable}) is later than report submission time — possible timezone or date entry error.`,
      );
    }

    if (diffHours < -1.5) {
      temporalScore = 6;
      const severity = Math.abs(diffHours) >= 4 ? 'HIGH' : 'MEDIUM';
      contradictionDetails.push({
        id: 'TIMELINE-IMPOSSIBLE-ORDER',
        dimension: 'Timeline Consistency',
        severity,
        certainty: 'CONFIRMED',
        lostFact: `Lost at ${lostReadable} (${lostParsed.iso})`,
        foundFact: `Found at ${foundReadable} (${foundParsed.iso})`,
        explanation: `Found timestamp precedes Lost timestamp by ${Math.abs(diffHours).toFixed(1)} hours — impossible physical ordering unless a date or timezone was misentered.`,
      });
      evidenceMatrix.push({
        dimension: 'Timeline Consistency',
        status: 'CONTRADICTION',
        lostValue: lostReadable,
        foundValue: foundReadable,
        note: `Found ${Math.abs(diffHours).toFixed(1)}h before reported loss — impossible ordering.`,
      });
    } else if (diffHours < 0) {
      temporalScore = 62;
      uncertainSignals.push(
        `Found timestamp (${foundReadable}) is ${Math.round(Math.abs(diffHours) * 60)} minutes earlier than Lost timestamp (${lostReadable}); within minor clock/estimation uncertainty.`,
      );
      evidenceMatrix.push({
        dimension: 'Timeline Consistency',
        status: 'PARTIAL',
        lostValue: lostReadable,
        foundValue: foundReadable,
        note: 'Minor sub-90-minute offset; likely approximate time entry or clock skew.',
      });
    } else if (diffHours <= 6) {
      temporalScore = 95;
      supportingSignals.push(
        `Valid chronological order: Found ${Math.max(0.1, diffHours).toFixed(1)} hours after reported loss.`,
      );
      evidenceMatrix.push({
        dimension: 'Timeline Consistency',
        status: 'MATCH',
        lostValue: lostReadable,
        foundValue: foundReadable,
        note: `Valid ${Math.max(0.1, diffHours).toFixed(1)}h post-loss recovery window.`,
      });
    } else if (diffHours <= 72) {
      temporalScore = 78;
      supportingSignals.push(
        `Chronologically valid: Found ${diffHours.toFixed(1)} hours after reported loss.`,
      );
      evidenceMatrix.push({
        dimension: 'Timeline Consistency',
        status: 'PARTIAL',
        lostValue: lostReadable,
        foundValue: foundReadable,
        note: `Found ${diffHours.toFixed(1)}h later; chronologically valid.`,
      });
    } else {
      temporalScore = 58;
      evidenceMatrix.push({
        dimension: 'Timeline Consistency',
        status: 'PARTIAL',
        lostValue: lostReadable,
        foundValue: foundReadable,
        note: `Valid sequence (${Math.round(diffHours / 24)}d gap between loss and recovery).`,
      });
    }
  }

  // 6. Semantic Context (Non-redundant tokens excluding color/brand/location words already scored above)
  const residualLostTokens = tokenize(`${lost.title} ${lost.description}`).filter(
    (t) => !ALREADY_SCORED_TOKENS.has(t),
  );
  const residualFoundTokens = tokenize(`${found.title} ${found.description}`).filter(
    (t) => !ALREADY_SCORED_TOKENS.has(t),
  );
  const residualOverlap = jaccardSimilarity(residualLostTokens, residualFoundTokens);
  const semanticScore = Math.min(96, Math.round(identityScore * 0.65 + residualOverlap * 85));

  evidenceMatrix.push({
    dimension: 'Semantic Context',
    status: semanticScore >= 72 ? 'MATCH' : semanticScore >= 45 ? 'PARTIAL' : 'CONTRADICTION',
    lostValue: lost.evidence.aiSummary,
    foundValue: found.evidence.aiSummary,
    note:
      semanticScore >= 72
        ? 'High identity & contextual alignment without double-counting visual/spatial clues.'
        : 'Limited overlapping contextual clues.',
  });

  // Compute orthogonal weighted heuristic alignment score
  let overallScore = Math.round(
    visualScore * 0.30 +
      semanticScore * 0.28 +
      spatialScore * 0.22 +
      temporalScore * 0.20,
  );

  // Apply severity-aware contradiction penalties
  const highCount = contradictionDetails.filter((c) => c.severity === 'HIGH').length;
  const mediumCount = contradictionDetails.filter((c) => c.severity === 'MEDIUM').length;
  const confirmedCount = contradictionDetails.filter((c) => c.certainty === 'CONFIRMED').length;

  if (contradictionDetails.length > 0) {
    const penalty = highCount * 16 + mediumCount * 9 + confirmedCount * 6;
    const cap = confirmedCount > 0 || highCount >= 2 ? 42 : 56;
    overallScore = Math.min(cap, Math.max(10, overallScore - penalty));
  }

  let verdict: InvestigationVerdict = 'WEAK_LEAD';
  if (contradictionDetails.length > 0) {
    verdict = 'CONFLICTING_EVIDENCE';
  } else if (overallScore >= 80) {
    verdict = 'STRONG_MATCH';
  } else if (overallScore >= 62) {
    verdict = 'PROBABLE_LEAD';
  }

  const contradictions = contradictionDetails.map(formatContradictionLine);

  const executiveBrief =
    verdict === 'CONFLICTING_EVIDENCE'
      ? `Investigation flagged ${contradictionDetails.length} contradiction(s) (${confirmedCount} confirmed, ${contradictionDetails.length - confirmedCount} potential) between ${lost.id} and ${found.id}. Primary issue: ${contradictionDetails[0].explanation}`
      : verdict === 'STRONG_MATCH'
        ? `Strong alignment index (${overallScore}/100): ${lost.evidence.itemName} aligns with ${found.evidence.itemName} across taxonomy, physical cues, ${lost.locationZone} corridor, and valid timeline. Proceed to blind ownership verification.`
        : verdict === 'PROBABLE_LEAD'
          ? `Probable lead (${overallScore}/100): Core identity and corridor/timing align with ${uncertainSignals.length} uncertain/missing signal(s). Run a blind ownership challenge to confirm.`
          : `Weak lead (${overallScore}/100): Insufficient corroborating signals to justify handoff.`;

  const recommendedNextStep =
    verdict === 'CONFLICTING_EVIDENCE'
      ? confirmedCount > 0
        ? 'Hold as Conflicting Lead — confirmed incompatibility detected; verify manually only if a date/typo error is suspected.'
        : 'Review Potential Contradictions before contacting parties — ask clarifying questions if uncertain.'
      : verdict === 'STRONG_MATCH' || verdict === 'PROBABLE_LEAD'
        ? 'Issue Blind Ownership Challenge using sealed private proof before revealing contact or handoff details.'
        : 'Keep monitoring incoming reports for stronger corroboration.';

  return {
    overallScore,
    visualScore,
    semanticScore,
    spatialScore,
    temporalScore,
    scoreDisclaimer: SCORE_DISCLAIMER,
    verdict,
    executiveBrief,
    supportingSignals,
    uncertainSignals,
    contradictions,
    contradictionDetails,
    resolvedContradictions,
    evidenceMatrix,
    recommendedNextStep,
    analysisEngine: 'DETERMINISTIC_FORENSIC',
  };
}

export async function investigatePair(
  lost: ItemReport,
  found: ItemReport,
  apiKeyOverride?: string,
): Promise<PairInvestigationResult> {
  const baseline = deterministicPairInvestigation(lost, found);
  const ai = getGeminiClient(apiKeyOverride);
  if (!ai) {
    return baseline;
  }

  try {
    const response = await ai.models.generateContent({
      model: config.geminiModel,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: [
                'You are RE:FOUND AI, an expert Lost & Found Detective.',
                'Investigate whether the LOST report and FOUND report describe the same physical item.',
                'CRITICAL RULES:',
                '1. Product taxonomy: Brand vs product family/model of the SAME maker is COMPATIBLE (e.g. Apple ↔ MacBook Pro, Sony ↔ WH-1000XM5, Samsung ↔ Galaxy S24). Never flag those as brand conflicts.',
                '2. Missing information (unspecified color, omitted scratches/marks, missing timestamp) is UNKNOWN — never a contradiction.',
                '3. Distinguish confirmed contradictions (impossible timeline, incompatible brands) from potential contradictions (color mismatch, scratched vs explicitly clean) and uncertain signals.',
                '4. Scores are heuristic alignment indices (0-100), not statistical probabilities.',
                '5. Never leak private secretDetail verbatim.',
                '',
                `LOST REPORT (${lost.id}):`,
                JSON.stringify({
                  title: lost.title,
                  description: lost.description,
                  locationName: lost.locationName,
                  locationZone: lost.locationZone,
                  eventTimestamp: lost.eventTimestamp,
                  evidence: lost.evidence,
                }),
                '',
                `FOUND REPORT (${found.id}):`,
                JSON.stringify({
                  title: found.title,
                  description: found.description,
                  locationName: found.locationName,
                  locationZone: found.locationZone,
                  eventTimestamp: found.eventTimestamp,
                  evidence: found.evidence,
                }),
              ].join('\n'),
            },
          ],
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            overallScore: { type: Type.NUMBER },
            visualScore: { type: Type.NUMBER },
            semanticScore: { type: Type.NUMBER },
            spatialScore: { type: Type.NUMBER },
            temporalScore: { type: Type.NUMBER },
            verdict: {
              type: Type.STRING,
              enum: ['STRONG_MATCH', 'PROBABLE_LEAD', 'CONFLICTING_EVIDENCE', 'WEAK_LEAD'],
            },
            executiveBrief: { type: Type.STRING },
            supportingSignals: { type: Type.ARRAY, items: { type: Type.STRING } },
            uncertainSignals: { type: Type.ARRAY, items: { type: Type.STRING } },
            recommendedNextStep: { type: Type.STRING },
          },
          required: [
            'overallScore',
            'visualScore',
            'semanticScore',
            'spatialScore',
            'temporalScore',
            'verdict',
            'executiveBrief',
            'supportingSignals',
            'uncertainSignals',
            'recommendedNextStep',
          ],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}') as Partial<PairInvestigationResult>;
    if (typeof parsed.overallScore !== 'number' || !parsed.verdict || !parsed.executiveBrief) {
      return baseline;
    }

    const hasBaselineContradiction = baseline.contradictionDetails.length > 0;
    const boundedOverall = hasBaselineContradiction
      ? Math.min(Math.round(parsed.overallScore), baseline.overallScore + 8)
      : Math.max(0, Math.min(100, Math.round(parsed.overallScore)));

    return {
      overallScore: boundedOverall,
      visualScore: Math.max(0, Math.min(100, Math.round(parsed.visualScore ?? baseline.visualScore))),
      semanticScore: Math.max(0, Math.min(100, Math.round(parsed.semanticScore ?? baseline.semanticScore))),
      spatialScore: Math.max(0, Math.min(100, Math.round(parsed.spatialScore ?? baseline.spatialScore))),
      temporalScore: Math.max(0, Math.min(100, Math.round(parsed.temporalScore ?? baseline.temporalScore))),
      scoreDisclaimer: SCORE_DISCLAIMER,
      verdict: hasBaselineContradiction ? 'CONFLICTING_EVIDENCE' : parsed.verdict,
      executiveBrief: parsed.executiveBrief,
      supportingSignals:
        Array.isArray(parsed.supportingSignals) && parsed.supportingSignals.length > 0
          ? parsed.supportingSignals
          : baseline.supportingSignals,
      uncertainSignals:
        Array.isArray(parsed.uncertainSignals) && parsed.uncertainSignals.length > 0
          ? parsed.uncertainSignals
          : baseline.uncertainSignals,
      contradictions: baseline.contradictions,
      contradictionDetails: baseline.contradictionDetails,
      resolvedContradictions: baseline.resolvedContradictions,
      evidenceMatrix: baseline.evidenceMatrix,
      recommendedNextStep: parsed.recommendedNextStep || baseline.recommendedNextStep,
      analysisEngine: 'GEMINI_REASONING',
    };
  } catch (error) {
    console.warn('[RE:FOUND AI] Gemini investigation fallback activated:', sanitizeGeminiError(error));
    return baseline;
  }
}

export async function generateBlindVerificationQuestions(
  lost: ItemReport,
  found: ItemReport,
  apiKeyOverride?: string,
): Promise<string[]> {
  const secretSource = found.secretDetail.trim() || lost.secretDetail.trim();
  const fallbackQuestions = [
    found.secretHintQuestion || lost.secretHintQuestion || 'Describe a unique non-public item, note, or identifier associated with this belonging.',
    `What specific personal detail or hidden mark distinguishes this ${lost.evidence.category.toLowerCase()} from an identical store-bought model?`,
  ];

  const ai = getGeminiClient(apiKeyOverride);
  if (!ai || !secretSource) {
    return fallbackQuestions;
  }

  try {
    const response = await ai.models.generateContent({
      model: config.geminiModel,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: [
                'Generate 2 blind ownership verification questions for a Lost & Found claimant.',
                'NEVER reveal the secret answer, exact numbers, initials, or contents inside the question.',
                'Ask open-ended specific questions that only the true owner could answer.',
                `Item: ${lost.evidence.itemName}`,
                `Finder sealed observation: ${found.secretDetail}`,
                `Owner sealed note: ${lost.secretDetail}`,
              ].join('\n'),
            },
          ],
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            questions: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['questions'],
        },
      },
    });
    const parsed = JSON.parse(response.text || '{}') as { questions?: string[] };
    if (Array.isArray(parsed.questions) && parsed.questions.length > 0) {
      return parsed.questions.slice(0, 3);
    }
    return fallbackQuestions;
  } catch {
    return fallbackQuestions;
  }
}

export function deterministicVerifyClaimant(
  lost: ItemReport,
  found: ItemReport,
  claimantResponse: string,
): VerificationEvalResult {
  const sealedTruth = `${found.secretDetail} ${lost.secretDetail}`.trim();
  const responseClean = claimantResponse.trim();
  if (!responseClean || responseClean.length < 4) {
    return {
      verified: false,
      confidence: 10,
      evaluationNote: 'Response is too brief to verify ownership against sealed evidence.',
    };
  }

  const truthTokens = tokenize(sealedTruth);
  const responseTokens = tokenize(responseClean);
  const truthNumbers: string[] = sealedTruth.match(/\d{2,}/g) ?? [];
  const responseNumbers: string[] = responseClean.match(/\d{2,}/g) ?? [];

  const matchedTokens = truthTokens.filter((t) => responseTokens.includes(t));
  const numberMatch = truthNumbers.some((n) => responseNumbers.includes(n));
  const tokenCoverage = truthTokens.length > 0 ? matchedTokens.length / Math.min(truthTokens.length, 6) : 0;

  const codeTokens = (sealedTruth.match(/[A-Za-z]{1,4}\d{2,4}|[A-Z]\.[A-Z]\.?/g) || []).map((s) =>
    s.toLowerCase().replace(/\./g, ''),
  );
  const respNormalized = responseClean.toLowerCase().replace(/\./g, '');
  const codeMatch = codeTokens.some((code) => respNormalized.includes(code));

  const score = Math.min(
    98,
    Math.round(tokenCoverage * 65 + (numberMatch ? 28 : 0) + (codeMatch ? 30 : 0)),
  );
  const verified = score >= 52 || (matchedTokens.length >= 2 && (numberMatch || codeMatch || tokenCoverage >= 0.45));

  return {
    verified,
    confidence: Math.max(15, score),
    evaluationNote: verified
      ? `Ownership confirmed (${Math.max(70, score)}/100 alignment): Claimant accurately corroborated sealed evidence (${matchedTokens.slice(0, 3).join(', ')}${codeMatch || numberMatch ? ' + exact identifier' : ''}).`
      : `Verification failed (${score}/100 alignment): Claimant response did not corroborate the sealed ownership evidence.`,
  };
}

export async function evaluateOwnershipResponse(
  lost: ItemReport,
  found: ItemReport,
  challengeQuestions: string[],
  claimantResponse: string,
  apiKeyOverride?: string,
): Promise<VerificationEvalResult> {
  const fallback = deterministicVerifyClaimant(lost, found, claimantResponse);
  const ai = getGeminiClient(apiKeyOverride);
  if (!ai) {
    return fallback;
  }

  try {
    const response = await ai.models.generateContent({
      model: config.geminiModel,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: [
                'You are RE:FOUND AI Ownership Verification Judge.',
                'Compare the claimant response against the sealed ground-truth evidence.',
                'Approve ONLY if the claimant proves knowledge of unique sealed facts (contents, serial suffix, notes, initials, hidden marks).',
                'Do NOT reveal the full sealed ground truth in evaluationNote if verification fails.',
                `Questions asked: ${challengeQuestions.join(' | ')}`,
                `Sealed Finder Observation: ${found.secretDetail}`,
                `Sealed Owner Proof: ${lost.secretDetail}`,
                `Claimant Response: ${claimantResponse}`,
              ].join('\n'),
            },
          ],
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            verified: { type: Type.BOOLEAN },
            confidence: { type: Type.NUMBER },
            evaluationNote: { type: Type.STRING },
          },
          required: ['verified', 'confidence', 'evaluationNote'],
        },
      },
    });
    const parsed = JSON.parse(response.text || '{}') as Partial<VerificationEvalResult>;
    if (typeof parsed.verified === 'boolean' && typeof parsed.confidence === 'number') {
      return {
        verified: parsed.verified,
        confidence: Math.max(5, Math.min(99, Math.round(parsed.confidence))),
        evaluationNote: parsed.evaluationNote || fallback.evaluationNote,
      };
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function buildRecoveryPlan(lost: ItemReport, found: ItemReport): InvestigationCase['recoveryPlan'] {
  const zoneSafeDeskMap: Record<string, string> = {
    'North Campus': 'Main Library Security & Lost Property Desk (Ground Floor)',
    'South Transit': 'Metro South Station Customer Care Booth #1',
    'West Athletics': 'Sports Complex Reception & Security Office',
    'Central Union': 'Student Union Information & Safe Exchange Desk',
  };

  const safeLocation =
    zoneSafeDeskMap[found.locationZone] ||
    `${found.locationZone} Public Security / Lost & Found Desk`;

  const suffix = Math.floor(1000 + Math.random() * 9000);
  const handoffCode = `RF-${lost.id.slice(-3)}-${suffix}`;

  return {
    handoffCode,
    safeLocation,
    suggestedWindow: 'Today or Tomorrow, 10:00 AM – 6:00 PM (staffed security desk)',
    safetyChecklist: [
      'Meet only at the staffed public Safe Exchange Desk listed above.',
      `Present verification handoff code ${handoffCode} to confirm both parties.`,
      'Inspect the item together and tap "Confirm Safe Recovery" to seal the case.',
    ],
    confirmedByOwner: false,
    confirmedByFinder: false,
  };
}
