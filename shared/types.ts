export type AgentSourceKind = 'config' | 'plugin' | 'builtin' | 'local' | 'custom';

export type SkillSource = AgentSourceKind;

export type SkillStatus = 'idle' | 'running' | 'completed';

export interface AgentSource {
  id: string;
  label: string;
  path: string;
  kind: AgentSourceKind;
  enabled: boolean;
  exists?: boolean;
}

export type SunFillMode = 'solid' | 'gradient';

export type SunGradientOrigin =
  | 'top-left'
  | 'top'
  | 'top-right'
  | 'center'
  | 'bottom-left'
  | 'bottom-right';

export interface AgentSunStyle {
  mode: SunFillMode;
  primaryColor: string;
  secondaryColor: string;
  gradientOrigin: SunGradientOrigin;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseUrl: string;
  downloadUrl: string | null;
  assetName: string | null;
  releaseNotes: string;
  error?: string;
}

export interface UpdateProgress {
  status: 'downloading' | 'installing' | 'error';
  percent: number;
  message?: string;
}

export interface AgentProfile {
  id: string;
  name: string;
  accentColor: string;
  icon: string;
  sunStyle?: AgentSunStyle;
  sources: AgentSource[];
  createdAt: string;
}

export interface AgentPreset {
  id: string;
  name: string;
  description: string;
  accentColor: string;
  icon: string;
  detected: boolean;
  sources: AgentSource[];
}

export interface SkillIssue {
  code: 'invalid_frontmatter' | 'missing_description' | 'duplicate_name' | 'read_error';
  message: string;
}

export interface Category {
  id: string;
  name: string;
  color: string;
  orbitRadius: number;
  icon: string;
  count: number;
  description: string;
}

export interface UsageHistoryEntry {
  id: string;
  skillId: string;
  skillName: string;
  startedAt: string;
  endedAt?: string;
  durationMs?: number;
  source: 'transcript' | 'api' | 'simulation';
  status: 'running' | 'completed';
}

export interface Skill {
  id: string;
  name: string;
  description: string;
  categoryId: string;
  categoryName: string;
  source: SkillSource;
  pluginName?: string;
  filePath: string;
  dirPath: string;
  color: string;
  size: number;
  angleOffset: number;
  orbitSpeed: number;
  status: SkillStatus;
  lastUsedAt?: string;
  useCount: number;
  disabled?: boolean;
  issues?: SkillIssue[];
  sourceId?: string;
  fileKind?: 'folder' | 'file';
  content?: string;
  frontmatter?: Record<string, unknown>;
}

export interface ExecutionEvent {
  type: 'start' | 'end';
  skillId: string;
  skillName?: string;
  timestamp: string;
  durationMs?: number;
  source: 'transcript' | 'api' | 'simulation';
}

export type WsMessage =
  | {
      type: 'skills:snapshot';
      skills: Skill[];
      categories: Category[];
      activeSkillIds: string[];
      history: UsageHistoryEntry[];
      watchedDirs: string[];
      agents: AgentProfile[];
      activeAgentId: string;
      detectedSources: AgentSource[];
      agentPresets: AgentPreset[];
    }
  | {
      type: 'agents:updated';
      agents: AgentProfile[];
      activeAgentId: string;
      detectedSources: AgentSource[];
      agentPresets: AgentPreset[];
    }
  | {
      type: 'skill:added';
      skill: Skill;
      categories: Category[];
    }
  | {
      type: 'skill:updated';
      skill: Skill;
      categories: Category[];
    }
  | {
      type: 'skill:removed';
      skillId: string;
      categories: Category[];
    }
  | {
      type: 'execution:start';
      event: ExecutionEvent;
      historyEntry: UsageHistoryEntry;
    }
  | {
      type: 'execution:end';
      event: ExecutionEvent;
      historyEntry?: UsageHistoryEntry;
    };
