import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AgentProfile, AgentSource, AgentSourceKind } from '../shared/types.js';

export interface AgentStoreData {
  agents: AgentProfile[];
  activeAgentId: string;
}

export interface CreateAgentInput {
  name: string;
  accentColor?: string;
  icon?: string;
  sources?: Partial<AgentSource>[];
}

export interface UpdateAgentPatch {
  name?: string;
  accentColor?: string;
  icon?: string;
  sources?: Partial<AgentSource>[];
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

export function detectInstalledSources(): AgentSource[] {
  const home = os.homedir();
  const candidates: Array<{
    id: string;
    label: string;
    path: string;
    kind: AgentSourceKind;
    enabled: boolean;
  }> = [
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
    {
      id: 'workspace-local',
      label: 'Workspace — ./skills',
      path: path.resolve(process.cwd(), 'skills'),
      kind: 'local',
      enabled: true,
    },
    {
      id: 'claude-code',
      label: 'Claude Code Skills',
      path: path.join(home, '.claude', 'skills'),
      kind: 'custom',
      enabled: false,
    },
    {
      id: 'codex',
      label: 'Codex Skills',
      path: path.join(home, '.codex', 'skills'),
      kind: 'custom',
      enabled: false,
    },
    {
      id: 'cursor',
      label: 'Cursor Skills',
      path: path.join(home, '.cursor', 'skills'),
      kind: 'custom',
      enabled: false,
    },
    {
      id: 'agents-local',
      label: 'Agentes Locais (~/.agents/skills)',
      path: path.join(home, '.agents', 'skills'),
      kind: 'custom',
      enabled: false,
    },
  ];

  return candidates.map((entry) => ({
    ...entry,
    exists: safeExists(entry.path),
  }));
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

function createDefaultAgentStore(): AgentStoreData {
  const detected = detectInstalledSources();
  const defaultSources = detected
    .filter((s) => s.kind !== 'custom' && (s.exists || s.kind === 'local'))
    .map((s) => ({ ...s, enabled: true }));

  const defaultAgent: AgentProfile = {
    id: 'agent-default',
    name: 'Agente IA',
    accentColor: '#FFDE96',
    icon: 'Sparkles',
    sources: defaultSources,
    createdAt: new Date().toISOString(),
  };

  return {
    agents: [defaultAgent],
    activeAgentId: defaultAgent.id,
  };
}

function hydrateStore(data: AgentStoreData): AgentStoreData {
  const agents = data.agents.map((agent) => ({
    ...agent,
    sources: (agent.sources ?? []).map((src, i) => normalizeSource(src, i)),
  }));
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
    activeAgentId: data.activeAgentId,
    agents: data.agents.map((agent) => ({
      ...agent,
      sources: agent.sources.map(({ exists: _exists, ...rest }) => rest),
    })),
  };
  fs.writeFileSync(configPath, JSON.stringify(serializable, null, 2), 'utf8');
}

export function loadAgentStore(configPath = DEFAULT_CONFIG_PATH): AgentStoreData {
  if (!fs.existsSync(configPath)) {
    const initial = createDefaultAgentStore();
    try {
      saveAgentStore(initial, configPath);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException | null)?.code;
      if (code === 'EPERM' || code === 'EACCES') {
        console.warn(`[agentStore] Sem permissão para gravar ${configPath} (${code}); usando perfil padrão em memória.`);
      } else {
        console.warn('[agentStore] Não foi possível salvar config inicial:', err);
      }
    }
    return hydrateStore(initial);
  }

  try {
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AgentStoreData>;
    if (!Array.isArray(parsed.agents) || parsed.agents.length === 0) {
      const initial = createDefaultAgentStore();
      saveAgentStore(initial, configPath);
      return hydrateStore(initial);
    }
    return hydrateStore({
      agents: parsed.agents,
      activeAgentId:
        typeof parsed.activeAgentId === 'string'
          ? parsed.activeAgentId
          : parsed.agents[0].id,
    });
  } catch (err) {
    console.warn('[agentStore] Config inválido, recriando padrão:', err);
    const initial = createDefaultAgentStore();
    try {
      saveAgentStore(initial, configPath);
    } catch {
      // ignore write error
    }
    return hydrateStore(initial);
  }
}

export function getActiveAgent(store: AgentStoreData): AgentProfile {
  return store.agents.find((a) => a.id === store.activeAgentId) ?? store.agents[0];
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

  const agent: AgentProfile = {
    id: `agent-${crypto.randomUUID().slice(0, 8)}`,
    name,
    accentColor: input.accentColor?.trim() || '#62C4DA',
    icon: input.icon?.trim() || 'Bot',
    sources,
    createdAt: new Date().toISOString(),
  };

  store.agents.push(agent);
  saveAgentStore(store, configPath);
  return { store: hydrateStore(store), agent };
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

  const updated: AgentProfile = {
    ...current,
    name: nextName,
    accentColor:
      patch.accentColor !== undefined && patch.accentColor.trim()
        ? patch.accentColor.trim()
        : current.accentColor,
    icon:
      patch.icon !== undefined && patch.icon.trim()
        ? patch.icon.trim()
        : current.icon,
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
  if (store.agents.length <= 1) {
    throw new Error('Não é possível excluir o último agente restante.');
  }

  const idx = store.agents.findIndex((a) => a.id === id);
  if (idx === -1) {
    throw new Error('Agente não encontrado.');
  }

  const [deleted] = store.agents.splice(idx, 1);
  if (store.activeAgentId === id) {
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
