import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import cors from 'cors';
import express, { type Request, type Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  AgentPreset,
  AgentSource,
  Category,
  ExecutionEvent,
  Skill,
  UsageHistoryEntry,
  WsMessage,
} from '../shared/types.js';
import {
  createAgent,
  deleteAgent,
  detectAgentPresets,
  detectInstalledSources,
  getActiveAgent,
  getPrimaryWritableDir,
  importAgentPreset,
  loadAgentStore,
  setActiveAgent,
  updateAgent,
  type AgentStoreData,
} from './agentStore.js';
import { layoutSkillsInOrbits } from './categorizer.js';
import {
  restoreSkill,
  revealInExplorer,
  softDeleteSkill,
  toggleSkillDisabled,
  transferSkill,
} from './skillManager.js';
import { markDuplicateNameIssues, normalizePath, scanAllSkills } from './skillScanner.js';
import { startWatchers, type WatchersHandle } from './watchers.js';

const DEFAULT_PORT = Number(process.env.PORT) || 3001;
const MAX_HISTORY_ENTRIES = 100;
const COMPLETED_RESET_MS = 4000;
const DEFAULT_DURATION_API_MS = 4500;

interface ActiveExecution {
  timeout: NodeJS.Timeout | null;
  historyEntry: UsageHistoryEntry;
  startedAtMs: number;
}

export interface StartServerOptions {
  port?: number;
  staticDir?: string;
  enableWatchers?: boolean;
  configPath?: string;
  trashRoot?: string;
}

export interface RunningServer {
  server: http.Server;
  port: number;
  close: () => Promise<void>;
}

function listenWithFallback(server: http.Server, preferredPort: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const attemptListen = (port: number, allowFallback: boolean) => {
      const onError = (err: NodeJS.ErrnoException) => {
        server.off('listening', onListening);
        if (allowFallback && err.code === 'EADDRINUSE' && port !== 0) {
          console.warn(
            `[Skills Solar Server] Porta ${port} já está em uso; usando porta efêmera disponível...`
          );
          attemptListen(0, false);
          return;
        }
        reject(err);
      };

      const onListening = () => {
        server.off('error', onError);
        const addr = server.address();
        if (!addr || typeof addr === 'string') {
          reject(new Error('Não foi possível determinar a porta do servidor.'));
          return;
        }
        resolve(addr.port);
      };

      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, '127.0.0.1');
    };

    attemptListen(preferredPort, true);
  });
}

function getErrorStatus(err: unknown): number {
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  if (msg.includes('não encontrad')) return 404;
  if (msg.includes('permissão negada')) return 403;
  return 400;
}

function getErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export async function startServer(options: StartServerOptions = {}): Promise<RunningServer> {
  const preferredPort = options.port ?? DEFAULT_PORT;
  const enableWatchers = options.enableWatchers ?? true;
  const distDir = options.staticDir ?? path.resolve(process.cwd(), 'dist');
  const configPath = options.configPath;
  const trashRoot = options.trashRoot;

  const app = express();
  app.use(cors());
  app.use(express.json());

  const server = http.createServer(app);
  let wss: WebSocketServer | null = null;

  let agentStore: AgentStoreData = loadAgentStore(configPath);
  let detectedSources: AgentSource[] = detectInstalledSources();
  let agentPresets: AgentPreset[] = detectAgentPresets();
  let skillsMap = new Map<string, Skill>();
  let categories: Category[] = [];
  const activeExecutions = new Map<string, ActiveExecution>();
  const completedResetTimers = new Map<string, NodeJS.Timeout>();
  const history: UsageHistoryEntry[] = [];
  let watchedDirs: string[] = [];
  let watcherHandle: WatchersHandle | null = null;

  function refreshDiscovery(): void {
    detectedSources = detectInstalledSources();
    agentPresets = detectAgentPresets();
  }

  function stripSkillContent(skill: Skill): Skill {
    const { content: _content, frontmatter: _frontmatter, ...lite } = skill;
    return lite;
  }

  function getActiveSkillIds(): string[] {
    return Array.from(activeExecutions.keys());
  }

  function getLiteSkills(): Skill[] {
    return Array.from(skillsMap.values()).map(stripSkillContent);
  }

  function refreshDuplicateIssues(): void {
    const withFreshIssues = Array.from(skillsMap.values()).map((skill) => ({
      ...skill,
      issues: (skill.issues ?? []).filter((issue) => issue.code !== 'duplicate_name'),
    }));
    const checked = markDuplicateNameIssues(withFreshIssues).map((skill) => {
      if (skill.issues && skill.issues.length === 0) {
        const { issues: _empty, ...rest } = skill;
        return rest;
      }
      return skill;
    });
    skillsMap = new Map(checked.map((s) => [s.id, s]));
  }

  function rebuildLayout(preserveExisting?: Map<string, Skill>): void {
    refreshDuplicateIssues();
    const all = Array.from(skillsMap.values());
    const result = layoutSkillsInOrbits(all, preserveExisting);
    const nextMap = new Map<string, Skill>();
    for (const s of result.skills) {
      nextMap.set(s.id, s);
    }
    skillsMap = nextMap;
    categories = result.categories;
  }

  function sendWs(ws: WebSocket, message: WsMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  function broadcast(message: WsMessage): void {
    if (!wss) return;
    const payload = JSON.stringify(message);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  function buildAgentsUpdatedMessage(): WsMessage {
    return {
      type: 'agents:updated',
      agents: agentStore.agents,
      activeAgentId: agentStore.activeAgentId,
      detectedSources,
      agentPresets,
    };
  }

  function buildSnapshotMessage(): WsMessage {
    return {
      type: 'skills:snapshot',
      skills: getLiteSkills(),
      categories,
      activeSkillIds: getActiveSkillIds(),
      history,
      watchedDirs,
      agents: agentStore.agents,
      activeAgentId: agentStore.activeAgentId,
      detectedSources,
      agentPresets,
    };
  }

  function resolveSkill(idOrName: string): Skill | undefined {
    const query = idOrName.trim();
    if (!query) return undefined;

    const exact = skillsMap.get(query);
    if (exact) return exact;

    const lower = query.toLowerCase();
    for (const skill of skillsMap.values()) {
      if (skill.id.toLowerCase() === lower) return skill;
    }
    for (const skill of skillsMap.values()) {
      if (skill.name.toLowerCase() === lower) return skill;
    }
    for (const skill of skillsMap.values()) {
      if (skill.fileKind !== 'file' && path.basename(skill.dirPath).toLowerCase() === lower) {
        return skill;
      }
    }
    return undefined;
  }

  function startExecution(
    skillId: string,
    source: 'transcript' | 'api' | 'simulation',
    durationMs?: number
  ): { event: ExecutionEvent; historyEntry: UsageHistoryEntry } | null {
    const skill = skillsMap.get(skillId);
    if (!skill) return null;

    const resetTimer = completedResetTimers.get(skillId);
    if (resetTimer) {
      clearTimeout(resetTimer);
      completedResetTimers.delete(skillId);
    }

    const now = new Date();
    const timestamp = now.toISOString();
    const nowMs = now.getTime();
    const autoEndMs =
      typeof durationMs === 'number' && Number.isFinite(durationMs) && durationMs > 0
        ? Math.min(durationMs, 120000)
        : DEFAULT_DURATION_API_MS;

    const existing = activeExecutions.get(skillId);
    if (existing) {
      if (existing.timeout) clearTimeout(existing.timeout);
      existing.timeout = setTimeout(() => {
        endExecution(skillId, source);
      }, autoEndMs);
      const event: ExecutionEvent = {
        type: 'start',
        skillId: skill.id,
        skillName: skill.name,
        timestamp,
        durationMs: autoEndMs,
        source,
      };
      return { event, historyEntry: existing.historyEntry };
    }

    const historyEntry: UsageHistoryEntry = {
      id: crypto.randomUUID(),
      skillId: skill.id,
      skillName: skill.name,
      startedAt: timestamp,
      source,
      status: 'running',
    };

    history.unshift(historyEntry);
    if (history.length > MAX_HISTORY_ENTRIES) {
      history.length = MAX_HISTORY_ENTRIES;
    }

    skill.status = 'running';
    skill.lastUsedAt = timestamp;
    skill.useCount += 1;

    const timeout = setTimeout(() => {
      endExecution(skill.id, source);
    }, autoEndMs);

    activeExecutions.set(skill.id, {
      timeout,
      historyEntry,
      startedAtMs: nowMs,
    });

    const event: ExecutionEvent = {
      type: 'start',
      skillId: skill.id,
      skillName: skill.name,
      timestamp,
      durationMs: autoEndMs,
      source,
    };

    broadcast({
      type: 'execution:start',
      event,
      historyEntry,
    });

    return { event, historyEntry };
  }

  function endExecution(
    skillId: string,
    source?: 'transcript' | 'api' | 'simulation'
  ): { event: ExecutionEvent; historyEntry?: UsageHistoryEntry } | null {
    const skill = skillsMap.get(skillId);
    if (!skill) return null;

    const now = new Date();
    const timestamp = now.toISOString();
    const active = activeExecutions.get(skillId);
    let historyEntry: UsageHistoryEntry | undefined;
    let durationMs = 0;
    let effectiveSource = source ?? 'api';

    if (active) {
      if (active.timeout) clearTimeout(active.timeout);
      durationMs = Math.max(0, now.getTime() - active.startedAtMs);
      active.historyEntry.endedAt = timestamp;
      active.historyEntry.durationMs = durationMs;
      active.historyEntry.status = 'completed';
      historyEntry = active.historyEntry;
      effectiveSource = source ?? active.historyEntry.source;
      activeExecutions.delete(skillId);
    }

    skill.status = 'completed';

    const prevReset = completedResetTimers.get(skillId);
    if (prevReset) clearTimeout(prevReset);
    const resetTimer = setTimeout(() => {
      completedResetTimers.delete(skillId);
      const current = skillsMap.get(skillId);
      if (current && !activeExecutions.has(skillId)) {
        current.status = 'idle';
      }
    }, COMPLETED_RESET_MS);
    completedResetTimers.set(skillId, resetTimer);

    const event: ExecutionEvent = {
      type: 'end',
      skillId: skill.id,
      skillName: skill.name,
      timestamp,
      durationMs,
      source: effectiveSource,
    };

    broadcast({
      type: 'execution:end',
      event,
      historyEntry,
    });

    return { event, historyEntry };
  }

  function findSkillIdByFilePath(filePath: string): string | undefined {
    const target = normalizePath(filePath);
    for (const skill of skillsMap.values()) {
      if (normalizePath(skill.filePath) === target) {
        return skill.id;
      }
    }
    return undefined;
  }

  function removeSkillById(skillId: string): void {
    if (!skillsMap.has(skillId)) return;

    const active = activeExecutions.get(skillId);
    if (active?.timeout) clearTimeout(active.timeout);
    activeExecutions.delete(skillId);

    const resetTimer = completedResetTimers.get(skillId);
    if (resetTimer) clearTimeout(resetTimer);
    completedResetTimers.delete(skillId);

    skillsMap.delete(skillId);
    rebuildLayout(skillsMap);

    broadcast({
      type: 'skill:removed',
      skillId,
      categories,
    });
  }

  function attachWatchers(): void {
    const activeAgent = getActiveAgent(agentStore);
    if (!enableWatchers || !activeAgent) {
      watchedDirs = [];
      return;
    }

    watcherHandle = startWatchers(
      {
        onSkillAdded: (skill) => {
          const prevMap = new Map(skillsMap);
          const prev = skillsMap.get(skill.id);
          if (prev) {
            skill.useCount = prev.useCount;
            skill.lastUsedAt = prev.lastUsedAt;
            skill.status = prev.status;
          }
          skillsMap.set(skill.id, skill);
          rebuildLayout(prevMap);
          const updated = skillsMap.get(skill.id)!;
          broadcast({
            type: prev ? 'skill:updated' : 'skill:added',
            skill: stripSkillContent(updated),
            categories,
          });
          console.log(
            `[sync] Skill ${prev ? 'atualizada' : 'adicionada'}: ${updated.id} (${updated.categoryName})`
          );
        },
        onSkillUpdated: (skill) => {
          const prevMap = new Map(skillsMap);
          const prev = skillsMap.get(skill.id);
          if (prev) {
            skill.useCount = prev.useCount;
            skill.lastUsedAt = prev.lastUsedAt;
            skill.status = prev.status;
            skill.angleOffset = prev.angleOffset;
          }
          skillsMap.set(skill.id, skill);
          rebuildLayout(prevMap);
          const updated = skillsMap.get(skill.id)!;
          broadcast({
            type: 'skill:updated',
            skill: stripSkillContent(updated),
            categories,
          });
          console.log(`[sync] Skill atualizada: ${updated.id}`);
        },
        onSkillRemoved: (filePath) => {
          const skillId = findSkillIdByFilePath(filePath);
          if (skillId) {
            removeSkillById(skillId);
            console.log(`[sync] Skill removida: ${skillId}`);
          }
        },
        onDirRemoved: (dirPath) => {
          const dirNorm = normalizePath(dirPath);
          const toRemove: string[] = [];
          for (const skill of skillsMap.values()) {
            const skillFileNorm = normalizePath(skill.filePath);
            if (skillFileNorm.startsWith(`${dirNorm}/`)) {
              toRemove.push(skill.id);
            }
          }
          for (const id of toRemove) {
            removeSkillById(id);
            console.log(`[sync] Skill removida (pasta excluída): ${id}`);
          }
        },
        onExecutionStart: (skillId, source, durationMs) => {
          const res = startExecution(skillId, source, durationMs);
          if (res) {
            console.log(`[live] Execução detectada (${source}): ${skillId}`);
          }
        },
        getKnownSkills: () => Array.from(skillsMap.values()),
      },
      activeAgent.sources
    );

    watchedDirs = watcherHandle.watchedDirs;
  }

  async function rescanActiveAgent(restartWatcher: boolean): Promise<void> {
    refreshDiscovery();
    const prevMap = new Map(skillsMap);
    const activeAgent = getActiveAgent(agentStore);

    if (!activeAgent) {
      skillsMap = new Map();
      categories = [];
      for (const exec of activeExecutions.values()) {
        if (exec.timeout) clearTimeout(exec.timeout);
      }
      activeExecutions.clear();
      if (restartWatcher && watcherHandle) {
        await watcherHandle.stop();
        watcherHandle = null;
      }
      watchedDirs = [];
      return;
    }

    const scanned = scanAllSkills(activeAgent.sources).map((skill) => {
      const prev = prevMap.get(skill.id);
      if (prev) {
        return {
          ...skill,
          useCount: prev.useCount,
          lastUsedAt: prev.lastUsedAt,
          status: activeExecutions.has(skill.id) ? 'running' : prev.status,
        };
      }
      return skill;
    });

    const layout = layoutSkillsInOrbits(scanned, prevMap.size > 0 ? prevMap : undefined);
    skillsMap = new Map(layout.skills.map((s) => [s.id, s]));
    categories = layout.categories;

    for (const [skillId, exec] of activeExecutions.entries()) {
      if (!skillsMap.has(skillId)) {
        if (exec.timeout) clearTimeout(exec.timeout);
        activeExecutions.delete(skillId);
      }
    }

    if (restartWatcher && enableWatchers) {
      if (watcherHandle) {
        await watcherHandle.stop();
        watcherHandle = null;
      }
      attachWatchers();
    }
  }

  // Initial scan & watchers (handles zero-config empty state cleanly!)
  const initialActiveAgent = getActiveAgent(agentStore);
  if (initialActiveAgent) {
    const initialSkills = scanAllSkills(initialActiveAgent.sources);
    const initialLayout = layoutSkillsInOrbits(initialSkills);
    skillsMap = new Map(initialLayout.skills.map((s) => [s.id, s]));
    categories = initialLayout.categories;
    attachWatchers();
  }

  // REST API — Health & Rescan
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      skillCount: skillsMap.size,
      categoryCount: categories.length,
      watchedDirs,
    });
  });

  app.post('/api/rescan', async (_req: Request, res: Response) => {
    try {
      await rescanActiveAgent(true);
      broadcast(buildSnapshotMessage());
      res.json({
        ok: true,
        skillCount: skillsMap.size,
        categoryCount: categories.length,
        activeAgentId: agentStore.activeAgentId,
      });
    } catch (err) {
      res.status(500).json({ error: getErrorMessage(err) });
    }
  });

  // REST API — Agents
  app.get('/api/agents', (_req: Request, res: Response) => {
    refreshDiscovery();
    res.json({
      agents: agentStore.agents,
      activeAgentId: agentStore.activeAgentId,
      detectedSources,
      agentPresets,
    });
  });

  app.post('/api/agents/import-preset', async (req: Request, res: Response) => {
    try {
      const body = req.body as { presetId?: unknown };
      if (typeof body?.presetId !== 'string' || !body.presetId.trim()) {
        res.status(400).json({ error: 'Campo "presetId" é obrigatório.' });
        return;
      }
      const wasActiveEmpty = !agentStore.activeAgentId;
      const result = importAgentPreset(body.presetId.trim(), configPath);
      agentStore = result.store;
      refreshDiscovery();

      if (wasActiveEmpty || result.agent.id === agentStore.activeAgentId) {
        await rescanActiveAgent(true);
        broadcast(buildSnapshotMessage());
      }
      broadcast(buildAgentsUpdatedMessage());

      res.status(201).json({
        ok: true,
        agent: result.agent,
        agents: agentStore.agents,
        activeAgentId: agentStore.activeAgentId,
        detectedSources,
        agentPresets,
      });
    } catch (err) {
      res.status(getErrorStatus(err)).json({ error: getErrorMessage(err) });
    }
  });

  app.post('/api/agents', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        name?: string;
        accentColor?: string;
        icon?: string;
        sunStyle?: import('../shared/types.js').AgentSunStyle;
        sources?: Partial<AgentSource>[];
      };
      const wasEmpty = agentStore.agents.length === 0;
      const result = createAgent(
        {
          name: body?.name ?? '',
          accentColor: body?.accentColor,
          icon: body?.icon,
          sunStyle: body?.sunStyle,
          sources: body?.sources,
        },
        configPath
      );
      agentStore = result.store;
      refreshDiscovery();

      if (wasEmpty || result.agent.id === agentStore.activeAgentId) {
        await rescanActiveAgent(true);
        broadcast(buildSnapshotMessage());
      }
      broadcast(buildAgentsUpdatedMessage());

      res.status(201).json({
        ok: true,
        agent: result.agent,
        agents: agentStore.agents,
        activeAgentId: agentStore.activeAgentId,
        detectedSources,
        agentPresets,
      });
    } catch (err) {
      res.status(getErrorStatus(err)).json({ error: getErrorMessage(err) });
    }
  });

  app.patch('/api/agents/:id', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        name?: string;
        accentColor?: string;
        icon?: string;
        sunStyle?: import('../shared/types.js').AgentSunStyle;
        sources?: Partial<AgentSource>[];
      };
      const result = updateAgent(req.params.id, body ?? {}, configPath);
      agentStore = result.store;
      refreshDiscovery();

      if (result.agent.id === agentStore.activeAgentId) {
        await rescanActiveAgent(true);
        broadcast(buildSnapshotMessage());
      }
      broadcast(buildAgentsUpdatedMessage());

      res.json({
        ok: true,
        agent: result.agent,
        agents: agentStore.agents,
        activeAgentId: agentStore.activeAgentId,
        detectedSources,
        agentPresets,
      });
    } catch (err) {
      res.status(getErrorStatus(err)).json({ error: getErrorMessage(err) });
    }
  });

  app.delete('/api/agents/:id', async (req: Request, res: Response) => {
    try {
      const wasActive = req.params.id === agentStore.activeAgentId;
      const result = deleteAgent(req.params.id, configPath);
      agentStore = result.store;
      refreshDiscovery();

      if (wasActive || agentStore.agents.length === 0) {
        await rescanActiveAgent(true);
        broadcast(buildSnapshotMessage());
      }
      broadcast(buildAgentsUpdatedMessage());

      res.json({
        ok: true,
        deletedId: result.deleted.id,
        agents: agentStore.agents,
        activeAgentId: agentStore.activeAgentId,
        detectedSources,
        agentPresets,
      });
    } catch (err) {
      res.status(getErrorStatus(err)).json({ error: getErrorMessage(err) });
    }
  });

  app.post('/api/agents/:id/activate', async (req: Request, res: Response) => {
    try {
      const result = setActiveAgent(req.params.id, configPath);
      agentStore = result.store;
      await rescanActiveAgent(true);
      broadcast(buildSnapshotMessage());
      broadcast(buildAgentsUpdatedMessage());

      res.json({
        ok: true,
        agent: result.agent,
        agents: agentStore.agents,
        activeAgentId: agentStore.activeAgentId,
        detectedSources,
        agentPresets,
        skillCount: skillsMap.size,
      });
    } catch (err) {
      res.status(getErrorStatus(err)).json({ error: getErrorMessage(err) });
    }
  });

  // REST API — Skills
  app.get('/api/skills', (_req: Request, res: Response) => {
    res.json({
      skills: getLiteSkills(),
      categories,
      activeSkillIds: getActiveSkillIds(),
      history,
      watchedDirs,
      agents: agentStore.agents,
      activeAgentId: agentStore.activeAgentId,
      detectedSources,
      agentPresets,
    });
  });

  app.post('/api/skills/restore', async (req: Request, res: Response) => {
    try {
      const body = req.body as { trashId?: unknown };
      if (typeof body?.trashId !== 'string' || !body.trashId.trim()) {
        res.status(400).json({ error: 'Campo "trashId" é obrigatório.' });
        return;
      }
      const restored = restoreSkill(body.trashId.trim());
      await rescanActiveAgent(false);
      broadcast(buildSnapshotMessage());
      res.json({ ok: true, ...restored });
    } catch (err) {
      res.status(getErrorStatus(err)).json({ error: getErrorMessage(err) });
    }
  });

  app.get('/api/skills/:id', (req: Request, res: Response) => {
    const skill = resolveSkill(req.params.id);
    if (!skill) {
      res.status(404).json({ error: 'Skill não encontrada.' });
      return;
    }
    const skillHistory = history.filter((entry) => entry.skillId === skill.id).slice(0, 20);
    res.json({
      ...skill,
      skillHistory,
    });
  });

  app.delete('/api/skills/:id', (req: Request, res: Response) => {
    const skill = resolveSkill(req.params.id);
    if (!skill) {
      res.status(404).json({ error: 'Skill não encontrada.' });
      return;
    }
    try {
      const result = softDeleteSkill(skill, trashRoot);
      removeSkillById(skill.id);
      res.json({ ok: true, trashId: result.trashId, skillName: result.skillName });
    } catch (err) {
      res.status(getErrorStatus(err)).json({ error: getErrorMessage(err) });
    }
  });

  app.post('/api/skills/:id/toggle', async (req: Request, res: Response) => {
    const skill = resolveSkill(req.params.id);
    if (!skill) {
      res.status(404).json({ error: 'Skill não encontrada.' });
      return;
    }
    try {
      const result = toggleSkillDisabled(skill);
      await rescanActiveAgent(false);
      broadcast(buildSnapshotMessage());
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(getErrorStatus(err)).json({ error: getErrorMessage(err) });
    }
  });

  app.post('/api/skills/:id/transfer', async (req: Request, res: Response) => {
    const skill = resolveSkill(req.params.id);
    if (!skill) {
      res.status(404).json({ error: 'Skill não encontrada.' });
      return;
    }
    const body = req.body as { targetAgentId?: unknown; mode?: unknown };
    if (typeof body?.targetAgentId !== 'string' || !body.targetAgentId.trim()) {
      res.status(400).json({ error: 'Campo "targetAgentId" é obrigatório.' });
      return;
    }
    const mode: 'copy' | 'move' = body.mode === 'move' ? 'move' : 'copy';
    const targetAgent = agentStore.agents.find((a) => a.id === body.targetAgentId);
    if (!targetAgent) {
      res.status(404).json({ error: 'Agente de destino não encontrado.' });
      return;
    }

    try {
      const targetDir = getPrimaryWritableDir(targetAgent);
      const result = transferSkill(skill, targetDir, mode);
      await rescanActiveAgent(false);
      broadcast(buildSnapshotMessage());
      res.json({ ok: true, ...result, targetAgentId: targetAgent.id });
    } catch (err) {
      res.status(getErrorStatus(err)).json({ error: getErrorMessage(err) });
    }
  });

  app.post('/api/skills/:id/reveal', (req: Request, res: Response) => {
    const skill = resolveSkill(req.params.id);
    if (!skill) {
      res.status(404).json({ error: 'Skill não encontrada.' });
      return;
    }
    try {
      revealInExplorer(skill.filePath);
      res.json({ ok: true, filePath: skill.filePath });
    } catch (err) {
      res.status(500).json({ error: getErrorMessage(err) });
    }
  });

  // REST API — Execution Events
  app.post('/api/events', (req: Request, res: Response) => {
    const body = req.body as {
      type?: unknown;
      skillId?: unknown;
      durationMs?: unknown;
      source?: unknown;
    };

    if (body?.type !== 'start' && body?.type !== 'end') {
      res.status(400).json({ error: 'Campo "type" deve ser "start" ou "end".' });
      return;
    }

    if (typeof body.skillId !== 'string' || !body.skillId.trim()) {
      res.status(400).json({ error: 'Campo "skillId" é obrigatório.' });
      return;
    }

    const skill = resolveSkill(body.skillId);
    if (!skill) {
      res.status(404).json({ error: `Skill "${body.skillId}" não encontrada.` });
      return;
    }

    const source: 'api' | 'simulation' =
      body.source === 'simulation' ? 'simulation' : 'api';
    const durationMs =
      typeof body.durationMs === 'number' && Number.isFinite(body.durationMs)
        ? body.durationMs
        : undefined;

    if (body.type === 'start') {
      const result = startExecution(skill.id, source, durationMs);
      if (!result) {
        res.status(500).json({ error: 'Não foi possível iniciar execução.' });
        return;
      }
      res.json({ ok: true, event: result.event, historyEntry: result.historyEntry });
      return;
    }

    const result = endExecution(skill.id, source);
    if (!result) {
      res.status(500).json({ error: 'Não foi possível finalizar execução.' });
      return;
    }
    res.json({ ok: true, event: result.event, historyEntry: result.historyEntry });
  });

  // Serve built frontend in production or Electron staticDir if it exists
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const effectivePort = await listenWithFallback(server, preferredPort);

  // Attach WebSocketServer after HTTP server successfully binds (avoids ws re-emitting EADDRINUSE)
  wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('connection', (ws) => {
    sendWs(ws, buildSnapshotMessage());
  });
  wss.on('error', (err) => {
    console.error('[Skills Solar Server] Erro no WebSocket:', err);
  });

  console.log(
    `[Skills Solar Server] http://127.0.0.1:${effectivePort} — ${skillsMap.size} skills em ${categories.length} órbitas`
  );
  console.log(`[Skills Solar Server] WS em ws://127.0.0.1:${effectivePort}/ws`);

  let closed = false;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;

    for (const active of activeExecutions.values()) {
      if (active.timeout) clearTimeout(active.timeout);
    }
    activeExecutions.clear();

    for (const timer of completedResetTimers.values()) {
      clearTimeout(timer);
    }
    completedResetTimers.clear();

    if (watcherHandle) {
      await watcherHandle.stop();
      watcherHandle = null;
    }

    if (wss) {
      for (const client of wss.clients) {
        client.terminate();
      }
      const activeWss = wss;
      wss = null;
      await new Promise<void>((resolve) => activeWss.close(() => resolve()));
    }

    await new Promise<void>((resolve) => {
      server.closeAllConnections?.();
      server.close(() => resolve());
    });
  };

  return {
    server,
    port: effectivePort,
    close,
  };
}

function shouldAutoStart(): boolean {
  if (process.env.SKILLS_SOLAR_NO_AUTOSTART === '1') return false;
  const entry = process.argv[1];
  if (!entry) return false;
  const normalized = entry.replace(/\\/g, '/').toLowerCase();
  return normalized.endsWith('/server/index.ts') || normalized.endsWith('/server/index.js');
}

if (shouldAutoStart()) {
  let running: RunningServer | null = null;
  let shuttingDown = false;

  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[Skills Solar Server] Encerrando (${signal})...`);
    if (running) {
      await running.close();
    }
    process.exit(0);
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });

  void startServer().then(
    (instance) => {
      running = instance;
    },
    (err) => {
      console.error('[Skills Solar Server] Falha ao iniciar servidor:', err);
      process.exit(1);
    }
  );
}
