import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AgentPreset,
  AgentProfile,
  AgentSource,
  Category,
  Skill,
  UsageHistoryEntry,
  WsMessage,
} from '../../shared/types';
import type { ConnectionStatus } from '../components/TopHud';

export interface SkillDetailResponse extends Skill {
  skillHistory?: UsageHistoryEntry[];
}

interface SkillsApiResponse {
  skills: Skill[];
  categories: Category[];
  activeSkillIds: string[];
  history: UsageHistoryEntry[];
  watchedDirs: string[];
  agents?: AgentProfile[];
  activeAgentId?: string;
  detectedSources?: AgentSource[];
  agentPresets?: AgentPreset[];
}

const MAX_HISTORY = 100;
const EXIT_ANIMATION_MS = 600;
const BIRTH_ANIMATION_MS = 1600;
const COMPLETED_HIGHLIGHT_MS = 2800;

function mergeHistory(
  prev: UsageHistoryEntry[],
  entry: UsageHistoryEntry
): UsageHistoryEntry[] {
  const withoutExisting = prev.filter((item) => item.id !== entry.id);
  return [entry, ...withoutExisting].slice(0, MAX_HISTORY);
}

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string; message?: string };
    return data.error || data.message || fallback;
  } catch {
    return fallback;
  }
}

export function useSkillsSocket() {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeSkillIds, setActiveSkillIds] = useState<string[]>([]);
  const [history, setHistory] = useState<UsageHistoryEntry[]>([]);
  const [watchedDirs, setWatchedDirs] = useState<string[]>([]);
  const [agents, setAgents] = useState<AgentProfile[]>([]);
  const [activeAgentId, setActiveAgentId] = useState<string>('');
  const [detectedSources, setDetectedSources] = useState<AgentSource[]>([]);
  const [agentPresets, setAgentPresets] = useState<AgentPreset[]>([]);
  const [rescanning, setRescanning] = useState(false);

  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>('connecting');
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [lastError, setLastError] = useState<string | null>(null);

  const [exitingSkills, setExitingSkills] = useState<Skill[]>([]);
  const [newlyAddedSkillIds, setNewlyAddedSkillIds] = useState<Set<string>>(
    () => new Set()
  );
  const [recentlyCompletedSkillIds, setRecentlyCompletedSkillIds] = useState<
    Set<string>
  >(() => new Set());

  const skillsRef = useRef<Skill[]>([]);
  skillsRef.current = skills;

  const timersRef = useRef<Map<string, number>>(new Map());
  const mountedRef = useRef(true);

  const scheduleCleanup = useCallback((key: string, delayMs: number, fn: () => void) => {
    const existing = timersRef.current.get(key);
    if (existing !== undefined) {
      window.clearTimeout(existing);
    }
    const timer = window.setTimeout(() => {
      timersRef.current.delete(key);
      if (mountedRef.current) {
        fn();
      }
    }, delayMs);
    timersRef.current.set(key, timer);
  }, []);

  const applySnapshot = useCallback((data: SkillsApiResponse) => {
    setSkills(data.skills ?? []);
    setCategories(data.categories ?? []);
    setActiveSkillIds(data.activeSkillIds ?? []);
    setHistory(data.history ?? []);
    setWatchedDirs(data.watchedDirs ?? []);
    if (Array.isArray(data.agents)) {
      setAgents(data.agents);
    }
    if (typeof data.activeAgentId === 'string') {
      setActiveAgentId(data.activeAgentId);
    }
    if (Array.isArray(data.detectedSources)) {
      setDetectedSources(data.detectedSources);
    }
    if (Array.isArray(data.agentPresets)) {
      setAgentPresets(data.agentPresets);
    }
    setIsInitialLoading(false);
    setLastError(null);
  }, []);

  const handleMessage = useCallback(
    (msg: WsMessage) => {
      switch (msg.type) {
        case 'skills:snapshot': {
          applySnapshot(msg);
          break;
        }
        case 'agents:updated': {
          setAgents(msg.agents);
          setActiveAgentId(msg.activeAgentId);
          setDetectedSources(msg.detectedSources);
          if (Array.isArray(msg.agentPresets)) {
            setAgentPresets(msg.agentPresets);
          }
          break;
        }
        case 'skill:added': {
          setCategories(msg.categories);
          setSkills((prev) => {
            const exists = prev.some((s) => s.id === msg.skill.id);
            if (exists) {
              return prev.map((s) => (s.id === msg.skill.id ? msg.skill : s));
            }
            return [...prev, msg.skill];
          });
          setExitingSkills((prev) => prev.filter((s) => s.id !== msg.skill.id));
          setNewlyAddedSkillIds((prev) => {
            const next = new Set(prev);
            next.add(msg.skill.id);
            return next;
          });
          scheduleCleanup(`birth:${msg.skill.id}`, BIRTH_ANIMATION_MS, () => {
            setNewlyAddedSkillIds((prev) => {
              const next = new Set(prev);
              next.delete(msg.skill.id);
              return next;
            });
          });
          break;
        }
        case 'skill:updated': {
          setCategories(msg.categories);
          setSkills((prev) => {
            const exists = prev.some((s) => s.id === msg.skill.id);
            if (!exists) {
              return [...prev, msg.skill];
            }
            return prev.map((s) => (s.id === msg.skill.id ? msg.skill : s));
          });
          break;
        }
        case 'skill:removed': {
          setCategories(msg.categories);
          const removedSkill = skillsRef.current.find((s) => s.id === msg.skillId);
          setSkills((prev) => prev.filter((s) => s.id !== msg.skillId));
          setActiveSkillIds((prev) => prev.filter((id) => id !== msg.skillId));
          if (removedSkill) {
            setExitingSkills((prev) => [
              ...prev.filter((s) => s.id !== removedSkill.id),
              removedSkill,
            ]);
            scheduleCleanup(`exit:${removedSkill.id}`, EXIT_ANIMATION_MS, () => {
              setExitingSkills((prev) =>
                prev.filter((s) => s.id !== removedSkill.id)
              );
            });
          }
          break;
        }
        case 'execution:start': {
          const { skillId, timestamp } = msg.event;
          setActiveSkillIds((prev) =>
            prev.includes(skillId) ? prev : [...prev, skillId]
          );
          setRecentlyCompletedSkillIds((prev) => {
            if (!prev.has(skillId)) return prev;
            const next = new Set(prev);
            next.delete(skillId);
            return next;
          });
          setSkills((prev) =>
            prev.map((s) =>
              s.id === skillId
                ? {
                    ...s,
                    status: 'running',
                    lastUsedAt: timestamp,
                    useCount: s.useCount + 1,
                  }
                : s
            )
          );
          if (msg.historyEntry) {
            setHistory((prev) => mergeHistory(prev, msg.historyEntry));
          }
          break;
        }
        case 'execution:end': {
          const { skillId, timestamp } = msg.event;
          setActiveSkillIds((prev) => prev.filter((id) => id !== skillId));
          setSkills((prev) =>
            prev.map((s) =>
              s.id === skillId
                ? {
                    ...s,
                    status: 'completed',
                    lastUsedAt: timestamp,
                  }
                : s
            )
          );
          setRecentlyCompletedSkillIds((prev) => {
            const next = new Set(prev);
            next.add(skillId);
            return next;
          });
          scheduleCleanup(
            `complete:${skillId}`,
            COMPLETED_HIGHLIGHT_MS,
            () => {
              setRecentlyCompletedSkillIds((prev) => {
                const next = new Set(prev);
                next.delete(skillId);
                return next;
              });
              setSkills((prev) =>
                prev.map((s) =>
                  s.id === skillId && s.status === 'completed'
                    ? { ...s, status: 'idle' }
                    : s
                )
              );
            }
          );
          if (msg.historyEntry) {
            setHistory((prev) => mergeHistory(prev, msg.historyEntry!));
          } else {
            setHistory((prev) =>
              prev.map((entry) =>
                entry.skillId === skillId && entry.status === 'running'
                  ? {
                      ...entry,
                      status: 'completed',
                      endedAt: timestamp,
                      durationMs: msg.event.durationMs ?? entry.durationMs,
                    }
                  : entry
              )
            );
          }
          break;
        }
      }
    },
    [applySnapshot, scheduleCleanup]
  );

  // Fallback initial fetch
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/skills', { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<SkillsApiResponse>;
      })
      .then((data) => {
        if (mountedRef.current) {
          applySnapshot(data);
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (mountedRef.current) {
          setLastError('Não foi possível conectar ao servidor de skills.');
          setIsInitialLoading(false);
        }
      });

    return () => controller.abort();
  }, [applySnapshot]);

  // WebSocket lifecycle with exponential reconnect backoff
  useEffect(() => {
    mountedRef.current = true;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (!mountedRef.current) return;
      setConnectionStatus(attempt === 0 ? 'connecting' : 'disconnected');

      const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const url = `${protocol}://${window.location.host}/ws`;

      try {
        ws = new WebSocket(url);
      } catch {
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        if (!mountedRef.current) return;
        attempt = 0;
        setConnectionStatus('connected');
        setLastError(null);
      };

      ws.onmessage = (event) => {
        if (!mountedRef.current) return;
        try {
          const parsed = JSON.parse(event.data as string) as WsMessage;
          handleMessage(parsed);
        } catch {
          // Ignore malformed payloads
        }
      };

      ws.onerror = () => {
        if (!mountedRef.current) return;
        setConnectionStatus('disconnected');
      };

      ws.onclose = () => {
        if (!mountedRef.current) return;
        setConnectionStatus('disconnected');
        scheduleReconnect();
      };
    };

    const scheduleReconnect = () => {
      if (!mountedRef.current) return;
      attempt += 1;
      const delay = Math.min(1000 * Math.pow(1.45, attempt - 1), 10000);
      reconnectTimer = window.setTimeout(connect, delay);
    };

    connect();

    return () => {
      mountedRef.current = false;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
      timersRef.current.forEach((timer) => window.clearTimeout(timer));
      timersRef.current.clear();
    };
  }, [handleMessage]);

  const simulateExecution = useCallback(
    async (skillId: string, durationMs = 5200) => {
      const response = await fetch('/api/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'start',
          skillId,
          durationMs,
          source: 'simulation',
        }),
      });
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, `Falha ao simular execução (HTTP ${response.status})`)
        );
      }
      return response.json();
    },
    []
  );

  const fetchSkillDetail = useCallback(
    async (skillId: string): Promise<SkillDetailResponse> => {
      const response = await fetch(`/api/skills/${encodeURIComponent(skillId)}`);
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, `Falha ao carregar skill (HTTP ${response.status})`)
        );
      }
      return (await response.json()) as SkillDetailResponse;
    },
    []
  );

  const activateAgent = useCallback(async (id: string) => {
    const response = await fetch(`/api/agents/${encodeURIComponent(id)}/activate`, {
      method: 'POST',
    });
    if (!response.ok) {
      throw new Error(
        await readErrorMessage(response, 'Falha ao alternar agente.')
      );
    }
  }, []);

  const createAgent = useCallback(
    async (payload: {
      name: string;
      accentColor: string;
      icon: string;
      sunStyle?: import('../../shared/types').AgentSunStyle;
      sources?: AgentSource[];
    }): Promise<AgentProfile> => {
      const response = await fetch('/api/agents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        throw new Error(await readErrorMessage(response, 'Falha ao criar agente.'));
      }
      const data = (await response.json()) as { agent?: AgentProfile } & AgentProfile;
      return data.agent ?? data;
    },
    []
  );

  const updateAgent = useCallback(
    async (
      id: string,
      patch: Partial<Pick<AgentProfile, 'name' | 'accentColor' | 'icon' | 'sunStyle' | 'sources'>>
    ) => {
      const response = await fetch(`/api/agents/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, 'Falha ao atualizar agente.')
        );
      }
    },
    []
  );

  const deleteAgent = useCallback(async (id: string) => {
    const response = await fetch(`/api/agents/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!response.ok) {
      throw new Error(
        await readErrorMessage(response, 'Falha ao excluir agente.')
      );
    }
  }, []);

  const forceRescan = useCallback(async () => {
    setRescanning(true);
    try {
      const response = await fetch('/api/rescan', { method: 'POST' });
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, 'Falha ao reescanear skills.')
        );
      }
    } finally {
      window.setTimeout(() => {
        if (mountedRef.current) setRescanning(false);
      }, 380);
    }
  }, []);

  const deleteSkill = useCallback(
    async (skillId: string): Promise<{ trashId: string; skillName: string }> => {
      const response = await fetch(`/api/skills/${encodeURIComponent(skillId)}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, 'Falha ao mover skill para a Lixeira.')
        );
      }
      return (await response.json()) as { trashId: string; skillName: string };
    },
    []
  );

  const restoreSkill = useCallback(async (trashId: string): Promise<void> => {
    const response = await fetch('/api/skills/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashId }),
    });
    if (!response.ok) {
      throw new Error(
        await readErrorMessage(response, 'Falha ao restaurar skill da Lixeira.')
      );
    }
  }, []);

  const toggleSkillDisabled = useCallback(async (skillId: string): Promise<void> => {
    const response = await fetch(
      `/api/skills/${encodeURIComponent(skillId)}/toggle`,
      { method: 'POST' }
    );
    if (!response.ok) {
      throw new Error(
        await readErrorMessage(response, 'Falha ao alterar estado da skill.')
      );
    }
  }, []);

  const transferSkill = useCallback(
    async (skillId: string, targetAgentId: string, mode: 'copy' | 'move') => {
      const response = await fetch(
        `/api/skills/${encodeURIComponent(skillId)}/transfer`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ targetAgentId, mode }),
        }
      );
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(
            response,
            mode === 'copy'
              ? 'Falha ao clonar skill para o agente.'
              : 'Falha ao mover skill para o agente.'
          )
        );
      }
    },
    []
  );

  const importAgentPreset = useCallback(
    async (presetId: string): Promise<AgentProfile> => {
      const response = await fetch('/api/agents/import-preset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ presetId }),
      });
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, 'Falha ao importar preset de agente.')
        );
      }
      const data = (await response.json()) as { agent?: AgentProfile } & AgentProfile;
      return data.agent ?? data;
    },
    []
  );

  const revealSkill = useCallback(async (skill: Skill): Promise<void> => {
    if (window.desktopHub?.revealInExplorer) {
      await window.desktopHub.revealInExplorer(skill.filePath);
      return;
    }
    const response = await fetch(
      `/api/skills/${encodeURIComponent(skill.id)}/reveal`,
      { method: 'POST' }
    );
    if (!response.ok) {
      throw new Error(
        await readErrorMessage(response, 'Falha ao abrir pasta da skill.')
      );
    }
  }, []);

  return {
    skills,
    exitingSkills,
    categories,
    activeSkillIds,
    history,
    watchedDirs,
    agents,
    activeAgentId,
    detectedSources,
    agentPresets,
    rescanning,
    connectionStatus,
    isInitialLoading,
    lastError,
    newlyAddedSkillIds,
    recentlyCompletedSkillIds,
    simulateExecution,
    fetchSkillDetail,
    activateAgent,
    createAgent,
    updateAgent,
    deleteAgent,
    forceRescan,
    deleteSkill,
    restoreSkill,
    toggleSkillDisabled,
    transferSkill,
    importAgentPreset,
    revealSkill,
  };
}
