import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  AgentPreset,
  AgentProfile,
  AgentSource,
  AgentSourceKind,
  AgentSunStyle,
  SunFillMode,
  SunGradientOrigin,
} from '../shared/types.js';

export interface AgentStoreData {
  agents: AgentProfile[];
  activeAgentId: string;
}

export interface CreateAgentInput {
  name: string;
  accentColor?: string;
  icon?: string;
  sunStyle?: AgentSunStyle;
  sources?: Partial<AgentSource>[];
}

export interface UpdateAgentPatch {
  name?: string;
  accentColor?: string;
  icon?: string;
  sunStyle?: AgentSunStyle;
  sources?: Partial<AgentSource>[];
}

const VALID_HEX = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/;
const VALID_ORIGINS: SunGradientOrigin[] = [
  'top-left',
  'top',
  'top-right',
  'center',
  'bottom-left',
  'bottom-right',
];

function sanitizeSunStyle(raw: unknown, fallbackColor: string): AgentSunStyle | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const mode: SunFillMode = obj.mode === 'gradient' ? 'gradient' : 'solid';
  const primaryColor =
    typeof obj.primaryColor === 'string' && VALID_HEX.test(obj.primaryColor.trim())
      ? obj.primaryColor.trim()
      : VALID_HEX.test(fallbackColor)
      ? fallbackColor
      : '#62C4DA';
  const secondaryColor =
    typeof obj.secondaryColor === 'string' && VALID_HEX.test(obj.secondaryColor.trim())
      ? obj.secondaryColor.trim()
      : primaryColor;
  const gradientOrigin: SunGradientOrigin = VALID_ORIGINS.includes(
    obj.gradientOrigin as SunGradientOrigin
  )
    ? (obj.gradientOrigin as SunGradientOrigin)
    : 'top-left';

  return { mode, primaryColor, secondaryColor, gradientOrigin };
}

const DEFAULT_CONFIG_PATH = path.join(os.homedir(), '.skills-solar-hub', 'config.json');

function safeExists(targetPath: string): boolean {
  try {
    return fs.existsSync(targetPath);
  } catch {
    return false;
  }
}

export function getDefaultConfigPath(): string {
  return DEFAULT_CONFIG_PATH;
}

export function detectInstalledSources(cwd = process.cwd()): AgentSource[] {
  const home = os.homedir();
  const claudeRoot = path.join(home, '.claude');
  const codexRoot = path.join(home, '.codex');
  const workspaceSkills = path.resolve(cwd, 'skills');

  const candidates: Array<{
    id: string;
    label: string;
    path: string;
    kind: AgentSourceKind;
    enabled: boolean;
    requireExists?: boolean;
    requireChildFile?: string;
  }> = [
    // Antigravity
    {
      id: 'antigravity-config',
      label: 'Antigravity — Minhas Skills',
      path: path.join(home, '.gemini', 'config', 'skills'),
      kind: 'config',
      enabled: true,
    },
    {
      id: 'antigravity-plugins',
      label: 'Antigravity — Plugins',
      path: path.join(home, '.gemini', 'config', 'plugins'),
      kind: 'plugin',
      enabled: true,
    },
    {
      id: 'antigravity-builtin',
      label: 'Antigravity — Builtin',
      path: path.join(home, '.gemini', 'antigravity', 'builtin', 'skills'),
      kind: 'builtin',
      enabled: true,
    },
    // Claude Code
    {
      id: 'claude-skills',
      label: 'Claude Code — Skills',
      path: path.join(claudeRoot, 'skills'),
      kind: 'custom',
      enabled: true,
    },
    {
      id: 'claude-commands',
      label: 'Claude Code — Commands',
      path: path.join(claudeRoot, 'commands'),
      kind: 'custom',
      enabled: true,
    },
    {
      id: 'claude-root',
      label: 'Claude Code — CLAUDE.md',
      path: claudeRoot,
      kind: 'custom',
      enabled: true,
      requireChildFile: 'CLAUDE.md',
    },
    // ChatGPT / Codex
    {
      id: 'codex-skills',
      label: 'ChatGPT / Codex — Skills',
      path: path.join(codexRoot, 'skills'),
      kind: 'custom',
      enabled: true,
    },
    {
      id: 'codex-root',
      label: 'ChatGPT / Codex — AGENTS.md',
      path: codexRoot,
      kind: 'custom',
      enabled: true,
      requireChildFile: 'AGENTS.md',
    },
    // Cursor
    {
      id: 'cursor-skills',
      label: 'Cursor — Skills',
      path: path.join(home, '.cursor', 'skills'),
      kind: 'custom',
      enabled: true,
    },
    {
      id: 'cursor-rules',
      label: 'Cursor — Rules',
      path: path.join(home, '.cursor', 'rules'),
      kind: 'custom',
      enabled: true,
    },
    // Generic
    {
      id: 'agents-local',
      label: 'Agentes Locais (~/.agents/skills)',
      path: path.join(home, '.agents', 'skills'),
      kind: 'custom',
      enabled: false,
    },
    {
      id: 'workspace-local',
      label: 'Workspace — ./skills',
      path: workspaceSkills,
      kind: 'local',
      enabled: true,
      requireExists: true,
    },
  ];

  const results: AgentSource[] = [];
  for (const entry of candidates) {
    if (entry.requireChildFile && !safeExists(path.join(entry.path, entry.requireChildFile))) {
      continue;
    }
    const exists = safeExists(entry.path);
    if (entry.requireExists && !exists) {
      continue;
    }
    results.push({
      id: entry.id,
      label: entry.label,
      path: entry.path,
      kind: entry.kind,
      enabled: entry.enabled,
      exists,
    });
  }

  return results;
}

export function detectAgentPresets(cwd = process.cwd()): AgentPreset[] {
  const home = os.homedir();
  const claudeRoot = path.join(home, '.claude');
  const codexRoot = path.join(home, '.codex');
  const claudeMdExists = safeExists(path.join(claudeRoot, 'CLAUDE.md'));
  const agentsMdExists = safeExists(path.join(codexRoot, 'AGENTS.md'));

  const buildPresetSources = (defs: Array<{ id: string; label: string; path: string; kind: AgentSourceKind }>): AgentSource[] =>
    defs.map((d) => ({
      ...d,
      enabled: true,
      exists: safeExists(d.path),
    }));

  const antigravitySources = buildPresetSources([
    {
      id: 'antigravity-config',
      label: 'Antigravity — Minhas Skills',
      path: path.join(home, '.gemini', 'config', 'skills'),
      kind: 'config',
    },
    {
      id: 'antigravity-plugins',
      label: 'Antigravity — Plugins',
      path: path.join(home, '.gemini', 'config', 'plugins'),
      kind: 'plugin',
    },
    {
      id: 'antigravity-builtin',
      label: 'Antigravity — Builtin',
      path: path.join(home, '.gemini', 'antigravity', 'builtin', 'skills'),
      kind: 'builtin',
    },
  ]);

  const claudeDefs: Array<{ id: string; label: string; path: string; kind: AgentSourceKind }> = [
    {
      id: 'claude-skills',
      label: 'Claude Code — Skills',
      path: path.join(claudeRoot, 'skills'),
      kind: 'custom',
    },
    {
      id: 'claude-commands',
      label: 'Claude Code — Commands',
      path: path.join(claudeRoot, 'commands'),
      kind: 'custom',
    },
  ];
  if (claudeMdExists) {
    claudeDefs.push({
      id: 'claude-root',
      label: 'Claude Code — CLAUDE.md',
      path: claudeRoot,
      kind: 'custom',
    });
  }
  const claudeSources = buildPresetSources(claudeDefs);

  const codexDefs: Array<{ id: string; label: string; path: string; kind: AgentSourceKind }> = [
    {
      id: 'codex-skills',
      label: 'ChatGPT / Codex — Skills',
      path: path.join(codexRoot, 'skills'),
      kind: 'custom',
    },
  ];
  if (agentsMdExists) {
    codexDefs.push({
      id: 'codex-root',
      label: 'ChatGPT / Codex — AGENTS.md',
      path: codexRoot,
      kind: 'custom',
    });
  }
  const codexSources = buildPresetSources(codexDefs);

  const cursorSources = buildPresetSources([
    {
      id: 'cursor-skills',
      label: 'Cursor — Skills',
      path: path.join(home, '.cursor', 'skills'),
      kind: 'custom',
    },
    {
      id: 'cursor-rules',
      label: 'Cursor — Rules',
      path: path.join(home, '.cursor', 'rules'),
      kind: 'custom',
    },
  ]);

  // Also check workspace local skills for display awareness (not added to presets by default)
  void cwd;

  return [
    {
      id: 'antigravity',
      name: 'Antigravity',
      description: 'Skills pessoais, plugins instalados e recursos nativos em ~/.gemini.',
      accentColor: '#FFDE96',
      icon: 'Sparkles',
      detected: antigravitySources.some((s) => s.exists),
      sources: antigravitySources,
    },
    {
      id: 'claude',
      name: 'Claude Code',
      description: 'Skills, comandos personalizados e instruções CLAUDE.md em ~/.claude.',
      accentColor: '#FA855A',
      icon: 'Bot',
      detected: claudeSources.some((s) => s.exists),
      sources: claudeSources,
    },
    {
      id: 'codex',
      name: 'ChatGPT / Codex',
      description: 'Skills e instruções AGENTS.md configuradas em ~/.codex.',
      accentColor: '#62C4DA',
      icon: 'Cpu',
      detected: codexSources.some((s) => s.exists),
      sources: codexSources,
    },
    {
      id: 'cursor',
      name: 'Cursor',
      description: 'Skills e regras (.mdc / .md) configuradas em ~/.cursor.',
      accentColor: '#9CC4A8',
      icon: 'Terminal',
      detected: cursorSources.some((s) => s.exists),
      sources: cursorSources,
    },
  ];
}

function normalizeSource(raw: Partial<AgentSource>, index: number): AgentSource {
  const sourcePath = path.resolve(String(raw.path ?? '').trim());
  const validKinds: AgentSourceKind[] = ['config', 'plugin', 'builtin', 'local', 'custom'];
  const kind: AgentSourceKind =
    raw.kind && validKinds.includes(raw.kind) ? raw.kind : 'custom';
  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim()
      : `src-${kind}-${crypto.randomUUID().slice(0, 8)}`;
  const fallbackLabel = path.basename(sourcePath) || `Fonte ${index + 1}`;
  const label =
    typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : fallbackLabel;

  return {
    id,
    label,
    path: sourcePath,
    kind,
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
    exists: safeExists(sourcePath),
  };
}

function createEmptyAgentStore(): AgentStoreData {
  return {
    agents: [],
    activeAgentId: '',
  };
}

function hydrateStore(data: AgentStoreData): AgentStoreData {
  const agents = (data.agents ?? []).map((agent) => ({
    ...agent,
    sources: (agent.sources ?? []).map((src, i) => normalizeSource(src, i)),
  }));
  if (agents.length === 0) {
    return createEmptyAgentStore();
  }
  const hasActive = agents.some((a) => a.id === data.activeAgentId);
  return {
    agents,
    activeAgentId: hasActive ? data.activeAgentId : agents[0].id,
  };
}

export function saveAgentStore(data: AgentStoreData, configPath = DEFAULT_CONFIG_PATH): void {
  const dir = path.dirname(configPath);
  fs.mkdirSync(dir, { recursive: true });
  const serializable: AgentStoreData = {
    activeAgentId: data.agents.length === 0 ? '' : data.activeAgentId,
    agents: data.agents.map((agent) => ({
      ...agent,
      sources: agent.sources.map(({ exists: _exists, ...rest }) => rest),
    })),
  };
  fs.writeFileSync(configPath, JSON.stringify(serializable, null, 2), 'utf8');
}

export function loadAgentStore(configPath = DEFAULT_CONFIG_PATH): AgentStoreData {
  if (!fs.existsSync(configPath)) {
    return createEmptyAgentStore();
  }

  try {
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AgentStoreData>;
    if (!Array.isArray(parsed.agents)) {
      return createEmptyAgentStore();
    }
    return hydrateStore({
      agents: parsed.agents,
      activeAgentId: typeof parsed.activeAgentId === 'string' ? parsed.activeAgentId : '',
    });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | null)?.code;
    if (code === 'EPERM' || code === 'EACCES') {
      console.warn(`[agentStore] Sem permissão para ler ${configPath} (${code}); iniciando zerado.`);
    } else {
      console.warn('[agentStore] Config inválido; iniciando zerado:', err);
    }
    return createEmptyAgentStore();
  }
}

export function getActiveAgent(store: AgentStoreData): AgentProfile | null {
  if (store.agents.length === 0) return null;
  return store.agents.find((a) => a.id === store.activeAgentId) ?? store.agents[0] ?? null;
}

export function createAgent(
  input: CreateAgentInput,
  configPath = DEFAULT_CONFIG_PATH
): { store: AgentStoreData; agent: AgentProfile } {
  const name = input.name?.trim();
  if (!name) {
    throw new Error('O nome do agente é obrigatório.');
  }

  const store = loadAgentStore(configPath);
  const sources = (input.sources ?? [])
    .filter((s) => typeof s.path === 'string' && s.path.trim().length > 0)
    .map((s, idx) => normalizeSource(s, idx));

  const baseColor = input.accentColor?.trim() || '#62C4DA';
  const sunStyle = sanitizeSunStyle(input.sunStyle, baseColor);
  const effectiveAccent = sunStyle?.primaryColor || baseColor;

  const agent: AgentProfile = {
    id: `agent-${crypto.randomUUID().slice(0, 8)}`,
    name,
    accentColor: effectiveAccent,
    icon: input.icon?.trim() || 'Bot',
    sunStyle,
    sources,
    createdAt: new Date().toISOString(),
  };

  store.agents.push(agent);
  if (!store.activeAgentId || store.agents.length === 1) {
    store.activeAgentId = agent.id;
  }
  saveAgentStore(store, configPath);
  return { store: hydrateStore(store), agent };
}

export function importAgentPreset(
  presetId: string,
  configPath = DEFAULT_CONFIG_PATH,
  cwd = process.cwd()
): { store: AgentStoreData; agent: AgentProfile } {
  const presets = detectAgentPresets(cwd);
  const preset = presets.find((p) => p.id === presetId);
  if (!preset) {
    throw new Error(`Preset "${presetId}" não encontrado.`);
  }

  const existingSources = preset.sources.filter((s) => s.exists);
  const chosenSources = existingSources.length > 0 ? existingSources : preset.sources;

  return createAgent(
    {
      name: preset.name,
      accentColor: preset.accentColor,
      icon: preset.icon,
      sources: chosenSources.map((s) => ({ ...s, enabled: true })),
    },
    configPath
  );
}

export function updateAgent(
  id: string,
  patch: UpdateAgentPatch,
  configPath = DEFAULT_CONFIG_PATH
): { store: AgentStoreData; agent: AgentProfile } {
  const store = loadAgentStore(configPath);
  const idx = store.agents.findIndex((a) => a.id === id);
  if (idx === -1) {
    throw new Error('Agente não encontrado.');
  }

  const current = store.agents[idx];
  const nextName = patch.name !== undefined ? patch.name.trim() : current.name;
  if (!nextName) {
    throw new Error('O nome do agente não pode ficar vazio.');
  }

  const nextSources =
    patch.sources !== undefined
      ? patch.sources
          .filter((s) => typeof s.path === 'string' && s.path.trim().length > 0)
          .map((s, i) => normalizeSource(s, i))
      : current.sources;

  const nextAccentInput =
    patch.accentColor !== undefined && patch.accentColor.trim()
      ? patch.accentColor.trim()
      : current.accentColor;
  const nextSunStyle =
    patch.sunStyle !== undefined
      ? sanitizeSunStyle(patch.sunStyle, nextAccentInput)
      : current.sunStyle;
  const effectiveAccent =
    patch.sunStyle !== undefined && nextSunStyle
      ? nextSunStyle.primaryColor
      : nextAccentInput;

  const updated: AgentProfile = {
    ...current,
    name: nextName,
    accentColor: effectiveAccent,
    icon:
      patch.icon !== undefined && patch.icon.trim()
        ? patch.icon.trim()
        : current.icon,
    sunStyle: nextSunStyle,
    sources: nextSources,
  };

  store.agents[idx] = updated;
  saveAgentStore(store, configPath);
  return { store: hydrateStore(store), agent: updated };
}

export function deleteAgent(
  id: string,
  configPath = DEFAULT_CONFIG_PATH
): { store: AgentStoreData; deleted: AgentProfile } {
  const store = loadAgentStore(configPath);
  const idx = store.agents.findIndex((a) => a.id === id);
  if (idx === -1) {
    throw new Error('Agente não encontrado.');
  }

  const [deleted] = store.agents.splice(idx, 1);
  if (store.agents.length === 0) {
    store.activeAgentId = '';
  } else if (store.activeAgentId === id) {
    store.activeAgentId = store.agents[0].id;
  }

  saveAgentStore(store, configPath);
  return { store: hydrateStore(store), deleted };
}

export function setActiveAgent(
  id: string,
  configPath = DEFAULT_CONFIG_PATH
): { store: AgentStoreData; agent: AgentProfile } {
  const store = loadAgentStore(configPath);
  const target = store.agents.find((a) => a.id === id);
  if (!target) {
    throw new Error('Agente não encontrado.');
  }

  store.activeAgentId = target.id;
  saveAgentStore(store, configPath);
  return { store: hydrateStore(store), agent: target };
}

export function getPrimaryWritableDir(agent: AgentProfile): string {
  const writableKinds: AgentSourceKind[] = ['config', 'local', 'custom'];
  const enabledWritable = agent.sources.filter(
    (s) => s.enabled && writableKinds.includes(s.kind)
  );

  if (enabledWritable.length > 0) {
    const existing = enabledWritable.find((s) => safeExists(s.path));
    return (existing ?? enabledWritable[0]).path;
  }

  throw new Error(
    `O agente "${agent.name}" não possui nenhuma pasta gravável habilitada (config, local ou custom).`
  );
}
