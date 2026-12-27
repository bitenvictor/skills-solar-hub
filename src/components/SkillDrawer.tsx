import { useEffect, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type {
  AgentProfile,
  Skill,
  SkillSource,
  UsageHistoryEntry,
} from '../../shared/types';
import type { SkillDetailResponse } from '../hooks/useSkillsSocket';
import {
  X,
  Copy,
  Check,
  Zap,
  Loader2,
  Clock,
  Activity,
  FolderOpen,
  Package,
  CheckCircle2,
  Orbit,
  History,
  FileCode2,
  AlertTriangle,
  Eye,
  EyeOff,
  Trash2,
  ArrowRightLeft,
} from 'lucide-react';

interface SkillDrawerProps {
  skill: Skill | null;
  agents: AgentProfile[];
  activeAgentId: string;
  isRunning: boolean;
  isRecentlyCompleted: boolean;
  globalHistory: UsageHistoryEntry[];
  onClose: () => void;
  onSimulate: (skillId: string) => Promise<void> | void;
  onReveal: (skill: Skill) => Promise<void>;
  onToggleDisabled: (skillId: string) => Promise<void>;
  onTransfer: (
    skillId: string,
    targetAgentId: string,
    mode: 'copy' | 'move'
  ) => Promise<void>;
  onDelete: (skillId: string) => Promise<void>;
  fetchSkillDetail: (skillId: string) => Promise<SkillDetailResponse>;
}

const SOURCE_LABELS: Record<SkillSource, string> = {
  config: 'Configuração',
  plugin: 'Plugin',
  builtin: 'Nativa',
  local: 'Local',
  custom: 'Custom',
};

const SOURCE_BADGES: Record<SkillSource, string> = {
  config: 'border-[#FFDE96]/25 bg-[#FFDE96]/12 text-[#FFDE96]',
  plugin: 'border-[#62C4DA]/25 bg-[#62C4DA]/12 text-[#62C4DA]',
  builtin: 'border-[#9CC4A8]/25 bg-[#9CC4A8]/12 text-[#9CC4A8]',
  local: 'border-[#FA855A]/25 bg-[#FA855A]/12 text-[#FA855A]',
  custom: 'border-[#D8C7A6]/25 bg-[#D8C7A6]/12 text-[#D8C7A6]',
};

const HISTORY_SOURCE_LABELS: Record<UsageHistoryEntry['source'], string> = {
  transcript: 'Agente IA',
  api: 'API',
  simulation: 'Simulação',
};

function formatDateTimePt(iso?: string): string {
  if (!iso) return 'Nunca utilizada';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const diffMs = Date.now() - date.getTime();
  if (diffMs >= 0 && diffMs < 60_000) return 'Agora mesmo';
  if (diffMs >= 0 && diffMs < 3_600_000) {
    const mins = Math.floor(diffMs / 60_000);
    return `há ${mins} min`;
  }
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatDuration(ms?: number): string {
  if (ms === undefined || ms === null) return '';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function SkillDrawer({
  skill,
  agents,
  activeAgentId,
  isRunning,
  isRecentlyCompleted,
  globalHistory,
  onClose,
  onSimulate,
  onReveal,
  onToggleDisabled,
  onTransfer,
  onDelete,
  fetchSkillDetail,
}: SkillDrawerProps) {
  const [detail, setDetail] = useState<SkillDetailResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<'name' | 'path' | null>(null);
  const [isTriggering, setIsTriggering] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [targetAgentId, setTargetAgentId] = useState<string>('');

  const otherAgents = useMemo(
    () => agents.filter((a) => a.id !== activeAgentId),
    [agents, activeAgentId]
  );

  useEffect(() => {
    setConfirmDelete(false);
    setShowTransfer(false);
    setTargetAgentId(otherAgents[0]?.id ?? agents[0]?.id ?? '');
  }, [skill?.id, otherAgents, agents]);

  useEffect(() => {
    if (!skill) {
      setDetail(null);
      setLoadError(null);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setLoadError(null);
    setDetail(null);

    fetchSkillDetail(skill.id)
      .then((res) => {
        if (!cancelled) {
          setDetail(res);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : 'Erro ao carregar SKILL.md'
          );
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [skill?.id, fetchSkillDetail]);

  const mergedHistory = useMemo(() => {
    if (!skill) return [];
    const byId = new Map<string, UsageHistoryEntry>();
    for (const entry of globalHistory) {
      if (entry.skillId === skill.id) {
        byId.set(entry.id, entry);
      }
    }
    if (detail?.skillHistory) {
      for (const entry of detail.skillHistory) {
        if (!byId.has(entry.id)) {
          byId.set(entry.id, entry);
        }
      }
    }
    return Array.from(byId.values())
      .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
      .slice(0, 12);
  }, [skill, globalHistory, detail?.skillHistory]);

  if (!skill) return null;

  const displaySkill =
    detail && detail.id === skill.id
      ? {
          ...detail,
          ...skill,
          content: detail.content ?? skill.content,
          frontmatter: detail.frontmatter ?? skill.frontmatter,
        }
      : skill;

  const issues = displaySkill.issues ?? [];

  const handleCopy = async (text: string, field: 'name' | 'path') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedField(field);
    window.setTimeout(() => {
      setCopiedField((prev) => (prev === field ? null : prev));
    }, 1800);
  };

  const handleSimulateClick = async () => {
    setIsTriggering(true);
    try {
      await onSimulate(skill.id);
    } finally {
      setIsTriggering(false);
    }
  };

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setBusyAction(key);
    try {
      await fn();
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px] sm:bg-transparent sm:backdrop-blur-none"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        className="animate-drawer-in fixed right-0 top-0 bottom-0 z-50 flex h-[100dvh] w-full max-w-[460px] flex-col border-l border-[#F6FFEA]/12 bg-[#19171F] shadow-[-12px_0_40px_rgba(0,0,0,0.52)]"
        role="dialog"
        aria-label={`Detalhes da skill ${skill.name}`}
      >
        {/* Header */}
        <div className="border-b border-[#F6FFEA]/10 px-5 pb-4 pt-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#F6FFEA]/12 bg-[#141318]">
                <div
                  className="h-6 w-6 rounded-full border border-[#F6FFEA]/18"
                  style={{
                    background: `radial-gradient(circle at 35% 32%, color-mix(in srgb, ${skill.color} 72%, #F6FFEA) 0%, ${skill.color} 58%, #211e28 115%)`,
                    opacity: skill.disabled ? 0.42 : 1,
                  }}
                />
                {isRunning && !skill.disabled && (
                  <span className="absolute inset-0 rounded-2xl ring-1 ring-[#FA855A]/70 animate-pulse" />
                )}
              </div>

              <div className="min-w-0">
                <h2 className="truncate text-lg font-semibold tracking-[-0.02em] text-[#F6FFEA]">
                  {displaySkill.name}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#F6FFEA]/10 bg-[#F6FFEA]/[0.04] px-2 py-0.5 text-[10px] font-medium text-[#F6FFEA]/82">
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: skill.color }}
                    />
                    {skill.categoryName}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${SOURCE_BADGES[skill.source]}`}
                  >
                    {SOURCE_LABELS[skill.source]}
                  </span>
                  {skill.fileKind === 'file' && (
                    <span className="rounded-full border border-[#F6FFEA]/15 bg-[#F6FFEA]/[0.05] px-2 py-0.5 text-[10px] font-medium text-[#F6FFEA]/72">
                      Arquivo
                    </span>
                  )}
                  {skill.pluginName && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#62C4DA]/20 bg-[#62C4DA]/10 px-2 py-0.5 text-[10px] text-[#62C4DA]">
                      <Package className="h-2.5 w-2.5" />
                      {skill.pluginName}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              title="Fechar painel (Esc)"
              className="rounded-xl border border-[#F6FFEA]/10 bg-[#F6FFEA]/[0.04] p-1.5 text-[#F6FFEA]/60 transition hover:border-[#F6FFEA]/22 hover:text-[#F6FFEA]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Status pill */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {skill.disabled ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F6FFEA]/18 bg-[#F6FFEA]/[0.06] px-2.5 py-1 text-[11px] font-medium text-[#F6FFEA]/68">
                <EyeOff className="h-3 w-3" />
                Desativada (_disabled)
              </span>
            ) : isRunning ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FA855A]/40 bg-[#FA855A]/15 px-2.5 py-1 text-[11px] font-semibold text-[#FFDE96]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#FA855A] animate-pulse" />
                Em execução agora
              </span>
            ) : isRecentlyCompleted ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#9CC4A8]/35 bg-[#9CC4A8]/14 px-2.5 py-1 text-[11px] font-semibold text-[#9CC4A8]">
                <CheckCircle2 className="h-3 w-3" />
                Concluída recentemente
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F6FFEA]/10 bg-[#141318]/80 px-2.5 py-1 text-[11px] font-medium text-[#F6FFEA]/58">
                <Orbit className="h-3 w-3" />
                Em órbita
              </span>
            )}
          </div>

          {/* Quick actions bar */}
          <div className="mt-3.5 grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => handleCopy(displaySkill.name, 'name')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#F6FFEA]/10 bg-[#F6FFEA]/[0.04] px-2.5 py-2 text-[11px] font-medium text-[#F6FFEA]/82 transition hover:border-[#F6FFEA]/22 hover:bg-[#F6FFEA]/[0.08]"
            >
              {copiedField === 'name' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#9CC4A8]" />
                  <span className="text-[#9CC4A8]">Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-[#F6FFEA]/55" />
                  <span>Copiar nome</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleCopy(displaySkill.filePath, 'path')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#F6FFEA]/10 bg-[#F6FFEA]/[0.04] px-2.5 py-2 text-[11px] font-medium text-[#F6FFEA]/82 transition hover:border-[#F6FFEA]/22 hover:bg-[#F6FFEA]/[0.08]"
            >
              {copiedField === 'path' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#9CC4A8]" />
                  <span className="text-[#9CC4A8]">Copiado</span>
                </>
              ) : (
                <>
                  <FolderOpen className="h-3.5 w-3.5 text-[#F6FFEA]/55" />
                  <span>Copiar caminho</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSimulateClick}
              disabled={isTriggering || skill.disabled}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#FA855A]/40 bg-[#FA855A]/15 px-2.5 py-2 text-[11px] font-semibold text-[#FFDE96] transition hover:border-[#FA855A]/70 hover:bg-[#FA855A]/24 hover:text-[#F6FFEA] disabled:opacity-50"
            >
              {isRunning || isTriggering ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FA855A]" />
              ) : (
                <Zap className="h-3.5 w-3.5 text-[#FA855A]" />
              )}
              <span>Simular</span>
            </button>
          </div>

          {/* Safe management actions bar (balanced 2x2 grid) */}
          <div className="mt-2 space-y-1.5">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => runAction('reveal', () => onReveal(displaySkill))}
                disabled={busyAction !== null}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#F6FFEA]/10 bg-[#141318]/75 px-2.5 py-1.5 text-[11px] font-medium text-[#F6FFEA]/78 transition hover:border-[#F6FFEA]/22 hover:text-[#F6FFEA] disabled:opacity-50"
              >
                <FolderOpen className="h-3.5 w-3.5 text-[#F6FFEA]/52" />
                Abrir na pasta
              </button>

              <button
                type="button"
                onClick={() => runAction('toggle', () => onToggleDisabled(skill.id))}
                disabled={busyAction !== null}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#F6FFEA]/10 bg-[#141318]/75 px-2.5 py-1.5 text-[11px] font-medium text-[#F6FFEA]/78 transition hover:border-[#F6FFEA]/22 hover:text-[#F6FFEA] disabled:opacity-50"
              >
                {skill.disabled ? (
                  <>
                    <Eye className="h-3.5 w-3.5 text-[#9CC4A8]" />
                    <span>Ativar</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="h-3.5 w-3.5 text-[#F6FFEA]/52" />
                    <span>Desativar</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setConfirmDelete(false);
                  setShowTransfer((prev) => !prev);
                }}
                disabled={busyAction !== null || agents.length === 0}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition disabled:opacity-50 ${
                  showTransfer
                    ? 'border-[#62C4DA]/45 bg-[#62C4DA]/14 text-[#62C4DA]'
                    : 'border-[#F6FFEA]/10 bg-[#141318]/75 text-[#F6FFEA]/78 hover:border-[#F6FFEA]/22 hover:text-[#F6FFEA]'
                }`}
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                Clonar / Mover
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowTransfer(false);
                  setConfirmDelete((prev) => !prev);
                }}
                disabled={busyAction !== null}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition disabled:opacity-50 ${
                  confirmDelete
                    ? 'border-[#C93638]/65 bg-[#C93638]/24 text-[#F6FFEA]'
                    : 'border-[#C93638]/30 bg-[#C93638]/10 text-[#FA855A] hover:border-[#C93638]/60 hover:bg-[#C93638]/20'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Excluir
              </button>
            </div>

            {confirmDelete && (
              <div className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#C93638]/45 bg-[#C93638]/14 px-3 py-2">
                <span className="text-[11px] text-[#F6FFEA]/90">
                  {skill.fileKind === 'file'
                    ? 'Mover apenas este arquivo para a Lixeira?'
                    : 'Mover para a Lixeira?'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="rounded-lg px-2 py-1 text-[11px] text-[#F6FFEA]/65 hover:text-[#F6FFEA]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction('delete', () => onDelete(skill.id))}
                    disabled={busyAction !== null}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#C93638]/70 bg-[#C93638]/35 px-2.5 py-1 text-[11px] font-semibold text-[#F6FFEA] transition hover:bg-[#C93638]/55 disabled:opacity-50"
                  >
                    {busyAction === 'delete' && <Loader2 className="h-3 w-3 animate-spin" />}
                    Confirmar exclusão
                  </button>
                </div>
              </div>
            )}

            {showTransfer && (
              <div className="mt-1 flex w-full flex-col gap-2 rounded-xl border border-[#62C4DA]/30 bg-[#141318]/90 p-2.5">
                <label className="text-[10.5px] font-medium text-[#F6FFEA]/68">
                  Agente de destino
                </label>
                <select
                  value={targetAgentId}
                  onChange={(e) => setTargetAgentId(e.target.value)}
                  className="w-full rounded-lg border border-[#F6FFEA]/12 bg-[#19171F] px-2.5 py-1.5 text-xs text-[#F6FFEA] outline-none focus:border-[#62C4DA]/55"
                >
                  {agents.map((ag) => (
                    <option key={ag.id} value={ag.id}>
                      {ag.name}
                      {ag.id === activeAgentId ? ' (atual)' : ''}
                    </option>
                  ))}
                </select>
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      runAction('copy', async () => {
                        await onTransfer(skill.id, targetAgentId, 'copy');
                        setShowTransfer(false);
                      })
                    }
                    disabled={!targetAgentId || busyAction !== null}
                    className="rounded-lg border border-[#62C4DA]/45 bg-[#62C4DA]/15 px-3 py-1 text-[11px] font-medium text-[#62C4DA] transition hover:bg-[#62C4DA]/25 disabled:opacity-50"
                  >
                    Clonar
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction('move', async () => {
                        await onTransfer(skill.id, targetAgentId, 'move');
                        setShowTransfer(false);
                      })
                    }
                    disabled={!targetAgentId || busyAction !== null}
                    className="rounded-lg border border-[#FFDE96]/40 bg-[#FFDE96]/14 px-3 py-1 text-[11px] font-medium text-[#FFDE96] transition hover:bg-[#FFDE96]/24 disabled:opacity-50"
                  >
                    Mover
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Scrollable body */}
        <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Validation / conflict banner */}
          {issues.length > 0 && (
            <div className="rounded-xl border border-[#C93638]/40 bg-[#C93638]/12 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#FA855A]">
                <AlertTriangle className="h-3.5 w-3.5 text-[#C93638]" />
                {issues.length === 1
                  ? 'Problema detectado nesta skill'
                  : `${issues.length} problemas detectados nesta skill`}
              </div>
              <ul className="mt-1.5 space-y-1 text-[11px] leading-snug text-[#F6FFEA]/86">
                {issues.map((issue, idx) => (
                  <li key={`${issue.code}-${idx}`} className="flex items-start gap-1.5">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#C93638]" />
                    <span>{issue.message}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Description summary */}
          {displaySkill.description && (
            <p className="rounded-xl border border-[#F6FFEA]/10 bg-[#141318]/75 p-3 text-xs leading-relaxed text-[#F6FFEA]/80">
              {displaySkill.description}
            </p>
          )}

          {/* Metadata grid */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-[#F6FFEA]/10 bg-[#141318]/65 p-3">
              <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-[#F6FFEA]/48">
                <Clock className="h-3 w-3" />
                Última utilização
              </div>
              <div className="mt-1 text-xs font-medium text-[#F6FFEA]/90">
                {formatDateTimePt(displaySkill.lastUsedAt)}
              </div>
            </div>

            <div className="rounded-xl border border-[#F6FFEA]/10 bg-[#141318]/65 p-3">
              <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-[#F6FFEA]/48">
                <Activity className="h-3 w-3" />
                Total de execuções
              </div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#F6FFEA]">
                {displaySkill.useCount}
              </div>
            </div>

            <div className="col-span-2 rounded-xl border border-[#F6FFEA]/10 bg-[#141318]/65 p-3">
              <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-[#F6FFEA]/48">
                <FolderOpen className="h-3 w-3" />
                Caminho do arquivo
              </div>
              <div
                className="mt-1 break-all font-mono text-[11px] leading-relaxed text-[#F6FFEA]/75 select-all"
                title={displaySkill.filePath}
              >
                {displaySkill.filePath}
              </div>
            </div>
          </div>

          {/* Usage history */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#F6FFEA]/58">
                <History className="h-3.5 w-3.5" />
                Histórico recente
              </h3>
              {mergedHistory.length > 0 && (
                <span className="rounded-full bg-[#F6FFEA]/[0.06] px-2 py-0.5 font-mono text-[10px] tabular-nums text-[#F6FFEA]/62">
                  {mergedHistory.length}
                </span>
              )}
            </div>

            {mergedHistory.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#F6FFEA]/12 bg-[#141318]/50 px-3 py-3 text-center text-xs text-[#F6FFEA]/48">
                Nenhuma execução registrada nesta sessão.
              </div>
            ) : (
              <ul className="space-y-1.5">
                {mergedHistory.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#F6FFEA]/10 bg-[#141318]/65 px-3 py-2 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          entry.status === 'running'
                            ? 'bg-[#FA855A] animate-pulse'
                            : 'bg-[#9CC4A8]'
                        }`}
                      />
                      <span className="truncate font-medium text-[#F6FFEA]/88">
                        {entry.status === 'running' ? 'Executando' : 'Concluída'}
                      </span>
                      <span className="rounded-md bg-[#F6FFEA]/[0.06] px-1.5 py-0.5 text-[10px] text-[#F6FFEA]/55">
                        {HISTORY_SOURCE_LABELS[entry.source]}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 font-mono text-[10px] tabular-nums text-[#F6FFEA]/55">
                      {entry.durationMs !== undefined && (
                        <span className="text-[#F6FFEA]/80">
                          {formatDuration(entry.durationMs)}
                        </span>
                      )}
                      <span>{formatDateTimePt(entry.startedAt)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* SKILL.md Content */}
          <div>
            <div className="mb-2 flex items-center gap-1.5">
              <FileCode2 className="h-3.5 w-3.5 text-[#FFDE96]" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#F6FFEA]/58">
                Conteúdo SKILL.md
              </h3>
            </div>

            <div className="rounded-2xl border border-[#F6FFEA]/10 bg-[#141318]/75 p-4">
              {isLoading ? (
                <div className="space-y-2.5 animate-pulse">
                  <div className="h-4 w-2/3 rounded bg-[#F6FFEA]/10" />
                  <div className="h-3 w-full rounded bg-[#F6FFEA]/[0.06]" />
                  <div className="h-3 w-5/6 rounded bg-[#F6FFEA]/[0.06]" />
                  <div className="h-3 w-4/6 rounded bg-[#F6FFEA]/[0.05]" />
                  <div className="mt-4 h-16 w-full rounded-lg bg-[#F6FFEA]/[0.05]" />
                  <div className="h-3 w-full rounded bg-[#F6FFEA]/[0.05]" />
                  <div className="h-3 w-3/4 rounded bg-[#F6FFEA]/[0.04]" />
                </div>
              ) : loadError ? (
                <div className="rounded-lg border border-[#C93638]/40 bg-[#C93638]/12 p-3 text-xs text-[#F6FFEA]/90">
                  {loadError}
                </div>
              ) : displaySkill.content ? (
                <div className="markdown-body">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      a: ({ ...props }) => (
                        <a
                          {...props}
                          target="_blank"
                          rel="noopener noreferrer"
                        />
                      ),
                    }}
                  >
                    {displaySkill.content}
                  </ReactMarkdown>
                </div>
              ) : (
                <p className="text-xs text-[#F6FFEA]/48">
                  Nenhum conteúdo markdown encontrado neste arquivo.
                </p>
              )}
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
