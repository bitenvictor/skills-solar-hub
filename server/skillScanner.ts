import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AgentSource, Skill, SkillIssue, SkillSource } from '../shared/types.js';
import { categorizeSkill, computePlanetSize, tintPlanetColor } from './categorizer.js';

export interface SkillDirInfo {
  path: string;
  source: SkillSource;
  exists: boolean;
}

export interface ParseSkillOptions {
  disabled?: boolean;
  sourceId?: string;
}

export function normalizePath(filePath: string): string {
  return path.resolve(filePath).replace(/\\/g, '/').toLowerCase();
}

export function getSkillDirs(): SkillDirInfo[] {
  const home = os.homedir();
  const candidates: Array<{ path: string; source: SkillSource }> = [
    { path: path.join(home, '.gemini', 'config', 'skills'), source: 'config' },
    { path: path.join(home, '.gemini', 'config', 'plugins'), source: 'plugin' },
    { path: path.join(home, '.gemini', 'antigravity', 'builtin', 'skills'), source: 'builtin' },
    { path: path.resolve(process.cwd(), 'skills'), source: 'local' },
  ];

  return candidates.map((entry) => ({
    ...entry,
    exists: fs.existsSync(entry.path),
  }));
}

function getDefaultSources(): AgentSource[] {
  return getSkillDirs().map((dir, i) => ({
    id: `default-${dir.source}-${i}`,
    label: dir.source,
    path: dir.path,
    kind: dir.source,
    enabled: true,
    exists: dir.exists,
  }));
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'skill'
  );
}

export function buildSkillId(source: SkillSource, folderName: string, pluginName?: string): string {
  if (source === 'plugin' && pluginName) {
    return `plugin-${slugify(pluginName)}-${slugify(folderName)}`;
  }
  return `${source}-${slugify(folderName)}`;
}

export function isInsideDisabledDir(filePath: string): boolean {
  const dirPath = path.dirname(path.resolve(filePath));
  const parentName = path.basename(path.dirname(dirPath)).toLowerCase();
  return parentName === '_disabled';
}

export function inferSourceFromPath(
  filePath: string,
  sources?: AgentSource[]
): { source: SkillSource; pluginName?: string; sourceId?: string; disabled?: boolean } | null {
  const normalized = normalizePath(filePath);
  const candidateSources = sources ? sources.filter((s) => s.enabled) : getDefaultSources();

  // Sort longest path first so nested folders match the most specific source
  const sorted = [...candidateSources].sort((a, b) => b.path.length - a.path.length);

  for (const src of sorted) {
    const dirNorm = normalizePath(src.path).replace(/\/+$/, '');
    if (normalized === dirNorm || normalized.startsWith(`${dirNorm}/`)) {
      const disabled = isInsideDisabledDir(filePath);
      if (src.kind === 'plugin') {
        const rel = normalized.slice(dirNorm.length + 1);
        const parts = rel.split('/');
        const pluginName = parts.length >= 2 ? getOriginalSegment(src.path, parts[0]) : undefined;
        return { source: 'plugin', pluginName, sourceId: src.id, disabled };
      }
      return { source: src.kind, sourceId: src.id, disabled };
    }
  }

  return null;
}

function getOriginalSegment(parentDir: string, lowerSegment: string): string {
  try {
    const entries = fs.readdirSync(parentDir);
    const match = entries.find((entry) => entry.toLowerCase() === lowerSegment);
    return match ?? lowerSegment;
  } catch {
    return lowerSegment;
  }
}

function unquoteYamlString(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed
      .slice(1, -1)
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '\r')
      .replace(/\\t/g, '\t')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
  }
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
}

function parseScalarValue(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed === '') return '';
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed === 'null' || trimmed === '~') return null;
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    const inner = trimmed.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(',').map((item) => unquoteYamlString(item));
  }
  return unquoteYamlString(trimmed);
}

/**
 * Lightweight YAML frontmatter parser handling single-line, quoted, folded/literal
 * multiline (`|`, `>`, `|-`, `>-`), wrapped plain descriptions, inline lists,
 * and 1-level nested objects (e.g. `metadata:`).
 */
export function parseFrontmatter(rawText: string): {
  hasFrontmatter: boolean;
  frontmatter: Record<string, unknown>;
  content: string;
} {
  const cleaned = rawText.replace(/^\uFEFF/, '');
  const match = cleaned.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
  if (!match) {
    return { hasFrontmatter: false, frontmatter: {}, content: cleaned.trim() };
  }

  const yamlBlock = match[1];
  const content = cleaned.slice(match[0].length).trim();
  const lines = yamlBlock.split(/\r?\n/);
  const frontmatter: Record<string, unknown> = {};

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith('#')) {
      i += 1;
      continue;
    }

    const kvMatch = line.match(/^([A-Za-z0-9_-]+)[ \t]*:[ \t]*(.*)$/);
    if (!kvMatch) {
      i += 1;
      continue;
    }

    const key = kvMatch[1];
    const valuePart = kvMatch[2].trim();

    if (/^[|>][+-]?$/.test(valuePart)) {
      const folded = valuePart.startsWith('>');
      const blockLines: string[] = [];
      let baseIndent: number | null = null;
      i += 1;
      while (i < lines.length) {
        const nextLine = lines[i];
        if (!nextLine.trim()) {
          blockLines.push('');
          i += 1;
          continue;
        }
        const indent = nextLine.match(/^([ \t]*)/)?.[1].length ?? 0;
        if (indent === 0) break;
        if (baseIndent === null) baseIndent = indent;
        blockLines.push(nextLine.slice(Math.min(indent, baseIndent)));
        i += 1;
      }
      while (blockLines.length > 0 && blockLines[blockLines.length - 1] === '') {
        blockLines.pop();
      }
      frontmatter[key] = folded
        ? blockLines
            .join('\n')
            .replace(/\n{2,}/g, '\0')
            .replace(/\n/g, ' ')
            .replace(/\0/g, '\n\n')
            .trim()
        : blockLines.join('\n').trim();
      continue;
    }

    if (valuePart === '') {
      const nestedObj: Record<string, unknown> = {};
      const nestedList: string[] = [];
      let mode: 'none' | 'map' | 'list' = 'none';
      i += 1;
      while (i < lines.length) {
        const nextLine = lines[i];
        if (!nextLine.trim() || nextLine.trim().startsWith('#')) {
          i += 1;
          continue;
        }
        const indent = nextLine.match(/^([ \t]*)/)?.[1].length ?? 0;
        if (indent === 0) break;
        const trimmedNext = nextLine.trim();
        if (trimmedNext.startsWith('- ')) {
          mode = 'list';
          nestedList.push(unquoteYamlString(trimmedNext.slice(2)));
        } else {
          const subKv = trimmedNext.match(/^([A-Za-z0-9_.-]+)[ \t]*:[ \t]*(.*)$/);
          if (subKv) {
            mode = 'map';
            nestedObj[subKv[1]] = parseScalarValue(subKv[2]);
          }
        }
        i += 1;
      }
      frontmatter[key] = mode === 'list' ? nestedList : mode === 'map' ? nestedObj : '';
      continue;
    }

    const isQuoted =
      (valuePart.startsWith('"') && valuePart.endsWith('"')) ||
      (valuePart.startsWith("'") && valuePart.endsWith("'"));

    if (!isQuoted && !valuePart.startsWith('[')) {
      const continuation: string[] = [valuePart];
      i += 1;
      while (i < lines.length) {
        const nextLine = lines[i];
        if (!nextLine.trim()) break;
        const indent = nextLine.match(/^([ \t]*)/)?.[1].length ?? 0;
        if (indent === 0) break;
        continuation.push(nextLine.trim());
        i += 1;
      }
      frontmatter[key] = parseScalarValue(continuation.join(' '));
      continue;
    }

    frontmatter[key] = parseScalarValue(valuePart);
    i += 1;
  }

  return { hasFrontmatter: true, frontmatter, content };
}

function extractFallbackDescription(content: string): string {
  const lines = content.split(/\r?\n/);
  const paragraph: string[] = [];
  for (const line of lines) {
    const t = line.trim();
    if (!t) {
      if (paragraph.length > 0) break;
      continue;
    }
    if (t.startsWith('#') || t.startsWith('```') || t.startsWith('|') || t.startsWith('---')) {
      if (paragraph.length > 0) break;
      continue;
    }
    paragraph.push(t.replace(/[*_`]/g, ''));
    if (paragraph.join(' ').length > 260) break;
  }
  return paragraph.join(' ').slice(0, 320);
}

function extractFallbackName(content: string, folderName: string): string {
  const h1 = content.match(/^#[ \t]+(.+)$/m);
  if (h1?.[1]) return h1[1].trim();
  return folderName;
}

export function parseSkillFile(
  filePath: string,
  source: SkillSource,
  pluginName?: string,
  options: ParseSkillOptions = {}
): Skill | null {
  const resolvedFile = path.resolve(filePath);
  if (!fs.existsSync(resolvedFile)) return null;

  const dirPath = path.dirname(resolvedFile);
  const folderName = path.basename(dirPath);
  const disabled = options.disabled ?? isInsideDisabledDir(resolvedFile);
  const sourceId = options.sourceId;
  const id = buildSkillId(source, folderName, pluginName);

  try {
    const raw = fs.readFileSync(resolvedFile, 'utf8');
    const { hasFrontmatter, frontmatter, content } = parseFrontmatter(raw);
    const issues: SkillIssue[] = [];

    const rawName = typeof frontmatter.name === 'string' ? frontmatter.name.trim() : '';
    if (!hasFrontmatter) {
      issues.push({
        code: 'invalid_frontmatter',
        message: 'Bloco de frontmatter YAML (---) ausente ou inválido.',
      });
    } else if (!rawName) {
      issues.push({
        code: 'invalid_frontmatter',
        message: 'Campo "name" ausente ou vazio no frontmatter YAML.',
      });
    }

    const name = rawName || extractFallbackName(content, folderName);

    const rawDesc = typeof frontmatter.description === 'string' ? frontmatter.description.trim() : '';
    const fallbackDesc = extractFallbackDescription(content);
    const effectiveDesc = (rawDesc || fallbackDesc).replace(/\s+/g, ' ').trim();

    if (!rawDesc) {
      issues.push({
        code: 'missing_description',
        message: 'Descrição ausente no frontmatter da skill.',
      });
    }

    const category = categorizeSkill({ name, description: effectiveDesc, source, pluginName, folderName });
    const size = computePlanetSize(raw.length, 0);
    const color = tintPlanetColor(category.color, id);

    return {
      id,
      name,
      description:
        effectiveDesc ||
        `Skill "${name}" carregada de ${source}${pluginName ? ` (${pluginName})` : ''}.`,
      categoryId: category.id,
      categoryName: category.name,
      source,
      ...(sourceId ? { sourceId } : {}),
      ...(pluginName ? { pluginName } : {}),
      ...(disabled ? { disabled: true } : {}),
      ...(issues.length > 0 ? { issues } : {}),
      filePath: resolvedFile,
      dirPath,
      color,
      size,
      angleOffset: 0,
      orbitSpeed: 0.03,
      status: 'idle',
      useCount: 0,
      content,
      frontmatter,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    const category = categorizeSkill({ name: folderName, description: '', source, pluginName, folderName });
    const color = tintPlanetColor(category.color, id);
    console.error(`[skillScanner] Erro ao ler ${filePath}:`, err);

    return {
      id,
      name: folderName,
      description: `Não foi possível ler o arquivo SKILL.md.`,
      categoryId: category.id,
      categoryName: category.name,
      source,
      ...(sourceId ? { sourceId } : {}),
      ...(pluginName ? { pluginName } : {}),
      ...(disabled ? { disabled: true } : {}),
      issues: [
        {
          code: 'read_error',
          message: `Erro ao ler SKILL.md: ${errMsg}`,
        },
      ],
      filePath: resolvedFile,
      dirPath,
      color,
      size: 6,
      angleOffset: 0,
      orbitSpeed: 0.03,
      status: 'idle',
      useCount: 0,
    };
  }
}

function findSkillFileInDir(dirPath: string): string | null {
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    const skillEntry = entries.find(
      (entry) => entry.isFile() && entry.name.toLowerCase() === 'skill.md'
    );
    return skillEntry ? path.join(dirPath, skillEntry.name) : null;
  } catch {
    return null;
  }
}

function scanFlatSkillRoot(
  rootDir: string,
  source: SkillSource,
  sourceId?: string,
  allowDirectFile = false
): Skill[] {
  const results: Skill[] = [];
  if (!fs.existsSync(rootDir)) return results;

  if (allowDirectFile) {
    const direct = findSkillFileInDir(rootDir);
    if (direct) {
      const parsed = parseSkillFile(direct, source, undefined, { disabled: false, sourceId });
      if (parsed) results.push(parsed);
    }
  }

  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(rootDir, { withFileTypes: true });
  } catch {
    return results;
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;

    // Scan _disabled subfolder for disabled skills
    if (entry.name.toLowerCase() === '_disabled') {
      const disabledRoot = path.join(rootDir, entry.name);
      let disabledEntries: fs.Dirent[];
      try {
        disabledEntries = fs.readdirSync(disabledRoot, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const dEntry of disabledEntries) {
        if (!dEntry.isDirectory()) continue;
        const skillFile = findSkillFileInDir(path.join(disabledRoot, dEntry.name));
        if (!skillFile) continue;
        const parsed = parseSkillFile(skillFile, source, undefined, {
          disabled: true,
          sourceId,
        });
        if (parsed) results.push(parsed);
      }
      continue;
    }

    const skillDir = path.join(rootDir, entry.name);
    const skillFile = findSkillFileInDir(skillDir);
    if (!skillFile) continue;
    const parsed = parseSkillFile(skillFile, source, undefined, { disabled: false, sourceId });
    if (parsed) results.push(parsed);
  }

  return results;
}

function scanPluginsRoot(pluginsDir: string, sourceId?: string): Skill[] {
  const results: Skill[] = [];
  if (!fs.existsSync(pluginsDir)) return results;

  let pluginEntries: fs.Dirent[];
  try {
    pluginEntries = fs.readdirSync(pluginsDir, { withFileTypes: true });
  } catch {
    return results;
  }

  for (const pluginEntry of pluginEntries) {
    if (!pluginEntry.isDirectory()) continue;
    const pluginName = pluginEntry.name;
    const pluginPath = path.join(pluginsDir, pluginName);
    const nestedSkillsDir = path.join(pluginPath, 'skills');

    if (fs.existsSync(nestedSkillsDir)) {
      let skillDirs: fs.Dirent[];
      try {
        skillDirs = fs.readdirSync(nestedSkillsDir, { withFileTypes: true });
      } catch {
        continue;
      }

      for (const skillDirEntry of skillDirs) {
        if (!skillDirEntry.isDirectory()) continue;

        if (skillDirEntry.name.toLowerCase() === '_disabled') {
          const disabledRoot = path.join(nestedSkillsDir, skillDirEntry.name);
          let disabledEntries: fs.Dirent[];
          try {
            disabledEntries = fs.readdirSync(disabledRoot, { withFileTypes: true });
          } catch {
            continue;
          }
          for (const dEntry of disabledEntries) {
            if (!dEntry.isDirectory()) continue;
            const skillFile = findSkillFileInDir(path.join(disabledRoot, dEntry.name));
            if (!skillFile) continue;
            const parsed = parseSkillFile(skillFile, 'plugin', pluginName, {
              disabled: true,
              sourceId,
            });
            if (parsed) results.push(parsed);
          }
          continue;
        }

        const skillFile = findSkillFileInDir(path.join(nestedSkillsDir, skillDirEntry.name));
        if (!skillFile) continue;
        const parsed = parseSkillFile(skillFile, 'plugin', pluginName, {
          disabled: false,
          sourceId,
        });
        if (parsed) results.push(parsed);
      }
    } else {
      const directFile = findSkillFileInDir(pluginPath);
      if (directFile) {
        const parsed = parseSkillFile(directFile, 'plugin', pluginName, {
          disabled: false,
          sourceId,
        });
        if (parsed) results.push(parsed);
      }
    }
  }

  return results;
}

export function markDuplicateNameIssues(skills: Skill[]): Skill[] {
  const byName = new Map<string, Skill[]>();

  for (const skill of skills) {
    if (skill.disabled) continue;
    const key = skill.name.trim().toLowerCase();
    if (!key) continue;
    const list = byName.get(key) ?? [];
    list.push(skill);
    byName.set(key, list);
  }

  return skills.map((skill) => {
    if (skill.disabled) return skill;
    const key = skill.name.trim().toLowerCase();
    const matches = byName.get(key);
    if (!matches || matches.length < 2) return skill;

    const existing = skill.issues ?? [];
    if (existing.some((issue) => issue.code === 'duplicate_name')) return skill;

    return {
      ...skill,
      issues: [
        ...existing,
        {
          code: 'duplicate_name',
          message: `Nome duplicado: "${skill.name}" aparece em ${matches.length} skills ativas.`,
        },
      ],
    };
  });
}

export function scanAllSkills(sources?: AgentSource[]): Skill[] {
  const activeSources = (sources ?? getDefaultSources()).filter((s) => s.enabled);
  const seen = new Map<string, Skill>();
  const collected: Skill[] = [];

  for (const src of activeSources) {
    if (!fs.existsSync(src.path)) continue;

    const batch =
      src.kind === 'plugin'
        ? scanPluginsRoot(src.path, src.id)
        : scanFlatSkillRoot(src.path, src.kind, src.id, src.kind === 'custom');

    for (const skill of batch) {
      let uniqueId = skill.id;
      if (seen.has(uniqueId)) {
        let counter = 2;
        while (seen.has(`${skill.id}-${counter}`)) {
          counter += 1;
        }
        uniqueId = `${skill.id}-${counter}`;
      }
      const finalSkill = uniqueId === skill.id ? skill : { ...skill, id: uniqueId };
      seen.set(uniqueId, finalSkill);
      collected.push(finalSkill);
    }
  }

  return markDuplicateNameIssues(collected);
}
