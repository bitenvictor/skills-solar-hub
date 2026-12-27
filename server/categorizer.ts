import type { Category, Skill, SkillSource } from '../shared/types.js';

export interface CategoryDefinition {
  id: string;
  name: string;
  color: string;
  icon: string;
  description: string;
  order: number;
}

const ORBIT_BASE_RADIUS = 88;
const ORBIT_STEP = 48;

export const CATEGORY_DEFINITIONS: CategoryDefinition[] = [
  {
    id: 'my-skills',
    name: 'Minhas Skills',
    color: '#FFDE96',
    icon: 'Star',
    description: 'Skills criadas ou instaladas por você.',
    order: 0,
  },
  {
    id: 'ai-gemini',
    name: 'Gemini & IA',
    color: '#FA855A',
    icon: 'Sparkles',
    description: 'Modelos Gemini, APIs de IA generativa, áudio em tempo real e otimização para respostas de IA.',
    order: 1,
  },
  {
    id: 'media',
    name: 'Mídia & Design',
    color: '#C93638',
    icon: 'Film',
    description: 'Vídeo programático, áudio, FFmpeg, modelagem 3D, UI/UX e copywriting criativo.',
    order: 2,
  },
  {
    id: 'docs-data',
    name: 'Documentos & Dados',
    color: '#62C4DA',
    icon: 'FileText',
    description: 'PDF, Word, planilhas, apresentações, bancos PostgreSQL e Supabase.',
    order: 3,
  },
  {
    id: 'workspace',
    name: 'Google & Canva',
    color: '#9CC4A8',
    icon: 'LayoutGrid',
    description: 'Integrações de produtividade com Gmail, Google Drive, Docs e automação de designs no Canva.',
    order: 4,
  },
  {
    id: 'firebase',
    name: 'Firebase',
    color: '#E8A87C',
    icon: 'Flame',
    description: 'Firestore, Auth, App Hosting, Remote Config, Crashlytics e regras de segurança Firebase.',
    order: 5,
  },
  {
    id: 'engineering',
    name: 'Engenharia & Qualidade',
    color: '#D47272',
    icon: 'Code2',
    description: 'Planejamento técnico, TDD, depuração sistemática, auditoria de segurança e MCP.',
    order: 6,
  },
  {
    id: 'system',
    name: 'Sistema & Automação',
    color: '#D8C7A6',
    icon: 'Cpu',
    description: 'Orquestração nativa, enxames, automações agendadas, plugins, temas e ciclo de skills.',
    order: 7,
  },
  {
    id: 'cloudflare',
    name: 'Cloud & Cloudflare',
    color: '#7CA5B8',
    icon: 'Cloud',
    description: 'Workers, Durable Objects, Wrangler, Sandboxes, edge computing e infraestrutura Cloudflare.',
    order: 8,
  },
];

const CATEGORY_MAP = new Map<string, CategoryDefinition>(
  CATEGORY_DEFINITIONS.map((def) => [def.id, def])
);

export interface CategorizeInput {
  name: string;
  description: string;
  source: SkillSource;
  pluginName?: string;
  folderName: string;
}

function fnv1aHash(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function hexToHsl(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  return [h * 360, s * 100, l * 100];
}

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const light = Math.max(0, Math.min(100, l)) / 100;

  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;

  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function tintPlanetColor(baseHex: string, seed: string): string {
  const hash = fnv1aHash(seed);
  const [h, s, l] = hexToHsl(baseHex);
  const hueShift = (hash % 13) - 6; // +/- 6 deg
  const satShift = ((hash >>> 5) % 11) - 5; // +/- 5%
  const lightShift = ((hash >>> 10) % 11) - 5; // +/- 5%
  return hslToHex(
    h + hueShift,
    Math.max(28, Math.min(72, s + satShift)),
    Math.max(44, Math.min(78, l + lightShift))
  );
}

export function computePlanetSize(contentLength: number, useCount = 0): number {
  const contentBoost = Math.min(1.6, (Math.log10(Math.max(100, contentLength)) - 2) * 0.65);
  const usageBoost = Math.min(0.9, useCount * 0.18);
  const size = 5.5 + Math.max(0, contentBoost) + usageBoost;
  return Math.round(Math.max(5.5, Math.min(8, size)) * 10) / 10;
}

export function categorizeSkill(input: CategorizeInput): CategoryDefinition {
  if (input.source === 'config' || input.source === 'local') {
    return CATEGORY_MAP.get('my-skills')!;
  }

  const plugin = (input.pluginName ?? '').toLowerCase();
  const key = `${input.name} ${input.folderName}`.toLowerCase().replace(/[_-]+/g, ' ');
  const desc = input.description.toLowerCase();

  // 1. Direct plugin ownership (highest confidence)
  if (plugin === 'cloudflare') return CATEGORY_MAP.get('cloudflare')!;
  if (plugin === 'firebase') return CATEGORY_MAP.get('firebase')!;
  if (plugin === 'gemini-api') return CATEGORY_MAP.get('ai-gemini')!;
  if (plugin === 'canva' || plugin === 'gdocs' || plugin === 'gdrive' || plugin === 'gmail') {
    return CATEGORY_MAP.get('workspace')!;
  }
  if (plugin === 'supabase') return CATEGORY_MAP.get('docs-data')!;
  if (plugin === 'meshy') return CATEGORY_MAP.get('media')!;

  // 2. Strong name / folder rules
  if (/\b(cloudflare|wrangler|durable object|workers dev|workers best|turnstile|k2|basin)\b/.test(key)) {
    return CATEGORY_MAP.get('cloudflare')!;
  }
  if (/\b(firebase|firestore|crashlytics)\b/.test(key)) {
    return CATEGORY_MAP.get('firebase')!;
  }
  if (/\b(gemini|genie|ai seo|llm|embedding|rag|prompt)\b/.test(key)) {
    return CATEGORY_MAP.get('ai-gemini')!;
  }
  if (/\b(canva|gmail|gdrive|gdocs|google docs|google drive|workspace|calendar|sheets)\b/.test(key)) {
    return CATEGORY_MAP.get('workspace')!;
  }
  if (
    /\b(ffmpeg|hyperframes|remotion|sound|audio|video|media|meshy|3d|impeccable|copywriting|cro|design|ui ux|banner|animation)\b/.test(
      key
    )
  ) {
    return CATEGORY_MAP.get('media')!;
  }
  if (/\b(pdf|docx|pptx|xlsx|csv|spreadsheet|document|document deliverables|supabase|postgres|sql|database|data)\b/.test(key)) {
    return CATEGORY_MAP.get('docs-data')!;
  }
  if (
    /\b(test driven|tdd|systematic debugging|debug|security audit|security|mcp builder|mcp app|agent browser|app idea to launch|brainstorming|writing plans|executing plans|permissioned github|github|git|review|lint)\b/.test(
      key
    )
  ) {
    return CATEGORY_MAP.get('engineering')!;
  }
  if (
    /\b(swarm|automation|agy customizations|antigravity|conversations|migrate|plugin|run workflow|theme|ui plugin|skill creator|skill inspector|find skills|generative ui)\b/.test(
      key
    )
  ) {
    return CATEGORY_MAP.get('system')!;
  }

  // 3. Builtin source defaults to system
  if (input.source === 'builtin') {
    return CATEGORY_MAP.get('system')!;
  }

  // 4. Weighted description fallback
  const scored: Array<{ id: string; score: number }> = [
    { id: 'cloudflare', score: countMatches(desc, ['cloudflare', 'wrangler', 'worker', 'durable object', 'edge']) },
    { id: 'firebase', score: countMatches(desc, ['firebase', 'firestore', 'crashlytics', 'remote config']) },
    { id: 'ai-gemini', score: countMatches(desc, ['gemini', 'ai answer', 'chatgpt', 'perplexity', 'llm', 'model']) },
    { id: 'workspace', score: countMatches(desc, ['canva', 'gmail', 'google drive', 'google docs', 'brand kit']) },
    { id: 'media', score: countMatches(desc, ['video', 'audio', 'ffmpeg', 'animation', '3d', 'frontend', 'copy', 'conversion']) },
    { id: 'docs-data', score: countMatches(desc, ['pdf', 'word', 'docx', 'spreadsheet', 'xlsx', 'pptx', 'postgres', 'sql', 'supabase']) },
    { id: 'engineering', score: countMatches(desc, ['test', 'debug', 'security', 'vulnerability', 'mcp', 'browser', 'code', 'plan']) },
    { id: 'system', score: countMatches(desc, ['skill', 'plugin', 'workflow', 'automation', 'swarm', 'antigravity']) },
  ];

  scored.sort((a, b) => b.score - a.score);
  if (scored[0].score > 0) {
    return CATEGORY_MAP.get(scored[0].id)!;
  }

  return CATEGORY_MAP.get('system')!;
}

function countMatches(text: string, terms: string[]): number {
  let score = 0;
  for (const term of terms) {
    if (text.includes(term)) score += 1;
  }
  return score;
}

export function getCategoryDefinition(categoryId: string): CategoryDefinition {
  return CATEGORY_MAP.get(categoryId) ?? CATEGORY_MAP.get('system')!;
}

export function getCategoryOrder(categoryId: string): number {
  return getCategoryDefinition(categoryId).order;
}

export function computeOrbitSpeed(ringIndex: number): number {
  // Inner orbits faster, outer orbits slower; alternate subtle direction per ring
  const magnitude = Math.max(0.018, 0.072 - ringIndex * 0.0072);
  const direction = ringIndex % 2 === 0 ? 1 : -1;
  return Math.round(magnitude * direction * 10000) / 10000;
}

export function buildCategories(skills: Iterable<Skill>): Category[] {
  const counts = new Map<string, number>();
  for (const skill of skills) {
    counts.set(skill.categoryId, (counts.get(skill.categoryId) ?? 0) + 1);
  }

  const activeDefs = CATEGORY_DEFINITIONS.filter((def) => (counts.get(def.id) ?? 0) > 0).sort(
    (a, b) => a.order - b.order
  );

  return activeDefs.map((def, idx) => ({
    id: def.id,
    name: def.name,
    color: def.color,
    orbitRadius: ORBIT_BASE_RADIUS + idx * ORBIT_STEP,
    icon: def.icon,
    count: counts.get(def.id) ?? 0,
    description: def.description,
  }));
}

function normalizeAngle(rad: number): number {
  const twoPi = Math.PI * 2;
  return ((rad % twoPi) + twoPi) % twoPi;
}

function findLargestAngularGapAngle(angles: number[], seed: string): number {
  if (angles.length === 0) {
    return ((fnv1aHash(seed) % 360) * Math.PI) / 180;
  }
  const sorted = angles.map(normalizeAngle).sort((a, b) => a - b);
  const twoPi = Math.PI * 2;

  let bestGap = -1;
  let bestMid = 0;

  for (let i = 0; i < sorted.length; i++) {
    const current = sorted[i];
    const next = i === sorted.length - 1 ? sorted[0] + twoPi : sorted[i + 1];
    const gap = next - current;
    if (gap > bestGap) {
      bestGap = gap;
      bestMid = current + gap / 2;
    }
  }

  return normalizeAngle(bestMid);
}

/**
 * Computes orbital layout for a full collection of skills.
 * When `preserveExisting` is provided, skills already present keep their angleOffset
 * so live additions/removals never make the solar system jump around.
 */
export function layoutSkillsInOrbits(
  skills: Skill[],
  preserveExisting?: Map<string, Skill>
): { skills: Skill[]; categories: Category[] } {
  const categories = buildCategories(skills);
  const ringIndexByCat = new Map<string, number>();
  categories.forEach((cat, idx) => ringIndexByCat.set(cat.id, idx));

  const byCategory = new Map<string, Skill[]>();
  for (const skill of skills) {
    const list = byCategory.get(skill.categoryId) ?? [];
    list.push(skill);
    byCategory.set(skill.categoryId, list);
  }

  const laidOut: Skill[] = [];

  for (const [categoryId, group] of byCategory.entries()) {
    const def = getCategoryDefinition(categoryId);
    const ringIndex = ringIndexByCat.get(categoryId) ?? 0;
    const orbitSpeed = computeOrbitSpeed(ringIndex);

    // Stable deterministic order within ring
    group.sort((a, b) => a.id.localeCompare(b.id));

    if (preserveExisting && preserveExisting.size > 0) {
      const existingAngles: number[] = [];
      const pending: Skill[] = [];

      for (const skill of group) {
        const prev = preserveExisting.get(skill.id);
        if (prev && prev.categoryId === categoryId) {
          existingAngles.push(prev.angleOffset);
          laidOut.push({
            ...skill,
            categoryName: def.name,
            angleOffset: prev.angleOffset,
            orbitSpeed,
            color: prev.color || tintPlanetColor(def.color, skill.id),
          });
        } else {
          pending.push(skill);
        }
      }

      for (const skill of pending) {
        const angle = findLargestAngularGapAngle(existingAngles, skill.id);
        existingAngles.push(angle);
        laidOut.push({
          ...skill,
          categoryName: def.name,
          angleOffset: Math.round(angle * 10000) / 10000,
          orbitSpeed,
          color: tintPlanetColor(def.color, skill.id),
        });
      }
    } else {
      const phase = ((fnv1aHash(categoryId) % 360) * Math.PI) / 180;
      const step = (Math.PI * 2) / group.length;
      const maxJitter = Math.min(0.08, step * 0.14);

      group.forEach((skill, idx) => {
        const hash = fnv1aHash(skill.id);
        const jitter = ((hash % 1000) / 1000 - 0.5) * 2 * maxJitter;
        const angle = normalizeAngle(phase + idx * step + jitter);
        laidOut.push({
          ...skill,
          categoryName: def.name,
          angleOffset: Math.round(angle * 10000) / 10000,
          orbitSpeed,
          color: tintPlanetColor(def.color, skill.id),
        });
      });
    }
  }

  laidOut.sort((a, b) => {
    const orderDiff = getCategoryOrder(a.categoryId) - getCategoryOrder(b.categoryId);
    if (orderDiff !== 0) return orderDiff;
    return a.name.localeCompare(b.name);
  });

  return { skills: laidOut, categories };
}
