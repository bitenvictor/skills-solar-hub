import { useEffect, useRef, useState } from 'react';
import type { AgentProfile, Category, UpdateCheckResult, UpdateProgress } from '../../shared/types';
import { AgentIcon } from './AgentManagerModal';
import {
  Check,
  ChevronDown,
  Download,
  HelpCircle,
  Loader2,
  Plus,
  RefreshCw,
  Settings2,
  X,
} from 'lucide-react';

interface CategorySidebarProps {
  agents: AgentProfile[];
  activeAgent: AgentProfile | null;
  categories: Category[];
  totalSkills: number;
  selectedCategoryId: string | null;
  onSelectCategory: (categoryId: string | null) => void;
  onActivateAgent: (agentId: string) => void;
  onOpenNewAgent: () => void;
  onOpenManageAgents: () => void;
  onOpenHelp: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function CategorySidebar({
  agents,
  activeAgent,
  categories,
  totalSkills,
  selectedCategoryId,
  onSelectCategory,
  onActivateAgent,
  onOpenNewAgent,
  onOpenManageAgents,
  onOpenHelp,
  mobileOpen,
  onCloseMobile,
}: CategorySidebarProps) {
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const switcherRef = useRef<HTMLDivElement>(null);

  const desktopHub = typeof window !== 'undefined' ? window.desktopHub : undefined;
  const isDesktop = Boolean(desktopHub?.isDesktop);
  const [appVersion, setAppVersion] = useState<string>('');
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [updateNote, setUpdateNote] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<UpdateProgress | null>(null);

  useEffect(() => {
    if (!desktopHub) return;
    let mounted = true;
    desktopHub
      .getAppVersion()
      .then((v) => {
        if (mounted) setAppVersion(v);
      })
      .catch(() => {});
    const unsub = desktopHub.onUpdateProgress((p) => {
      if (mounted) setProgress(p);
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, [desktopHub]);

  const handleManualUpdateCheck = async () => {
    if (!desktopHub || checkingUpdate || installing) return;
    if (updateResult?.hasUpdate && updateResult.downloadUrl && updateResult.assetName) {
      setInstalling(true);
      setUpdateNote('Baixando atualização...');
      try {
        await desktopHub.downloadAndInstallUpdate(
          updateResult.downloadUrl,
          updateResult.assetName
        );
      } catch (err) {
        setInstalling(false);
        setUpdateNote(err instanceof Error ? err.message : 'Erro ao atualizar.');
      }
      return;
    }

    setCheckingUpdate(true);
    setUpdateNote(null);
    try {
      const res = await desktopHub.checkForUpdates();
      setUpdateResult(res);
      if (res.error) {
        setUpdateNote(res.error);
      } else if (res.hasUpdate) {
        setUpdateNote(`Nova versão v${res.latestVersion} disponível!`);
      } else {
        setUpdateNote(`Você já está na última versão (v${res.currentVersion}).`);
      }
    } catch {
      setUpdateNote('Falha ao verificar atualizações.');
    } finally {
      setCheckingUpdate(false);
    }
  };

  useEffect(() => {
    if (!switcherOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        switcherRef.current &&
        !switcherRef.current.contains(e.target as Node)
      ) {
        setSwitcherOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSwitcherOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [switcherOpen]);

  const handlePick = (categoryId: string | null) => {
    onSelectCategory(categoryId);
    onCloseMobile();
  };

  const accent = activeAgent?.accentColor ?? '#FFDE96';
  const hasAgents = agents.length > 0 && activeAgent !== null;
  const agentName = hasAgents ? activeAgent.name : 'Nenhum agente';

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#19171F]">
      {/* Header + Agent Switcher */}
      <div className="relative border-b border-[#F6FFEA]/10 px-3 pb-3.5 pt-3.5">
        <div className="flex items-start justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[#FFDE96]/22 bg-[#FFDE96]/10">
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden="true">
                <circle cx="12" cy="12" r="4.2" fill="#FFDE96" />
                <ellipse
                  cx="12"
                  cy="12"
                  rx="9"
                  ry="3.6"
                  fill="none"
                  stroke="#F6FFEA"
                  strokeWidth="1.2"
                  strokeOpacity="0.6"
                  transform="rotate(-22 12 12)"
                />
                <circle cx="19" cy="9.2" r="1.4" fill="#FA855A" />
              </svg>
            </div>
            <h1 className="text-[13px] font-semibold tracking-[-0.015em] text-[#F6FFEA]">
              Skills Solar
            </h1>
          </div>

          <button
            type="button"
            onClick={onCloseMobile}
            title="Fechar menu"
            className="rounded-lg border border-[#F6FFEA]/10 p-1 text-[#F6FFEA]/65 transition hover:border-[#F6FFEA]/25 hover:text-[#F6FFEA] md:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Agent Switcher dropdown */}
        <div ref={switcherRef} className="relative mt-2.5">
          {!hasAgents ? (
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onOpenNewAgent();
              }}
              className="flex w-full items-center justify-between gap-2 rounded-xl border border-dashed border-[#FFDE96]/35 bg-[#141318]/80 px-2.5 py-2 text-left text-xs transition hover:border-[#FFDE96]/60 hover:bg-[#FFDE96]/[0.06]"
            >
              <span className="min-w-0 leading-tight">
                <span className="block truncate font-medium text-[#F6FFEA]/82">
                  Nenhum agente
                </span>
                <span className="block text-[10px] text-[#FFDE96]">
                  + Novo Agente
                </span>
              </span>
              <Plus className="h-3.5 w-3.5 shrink-0 text-[#FFDE96]" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSwitcherOpen((prev) => !prev)}
              aria-expanded={switcherOpen}
              className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#F6FFEA]/10 bg-[#141318]/85 px-2.5 py-2 text-left transition hover:border-[#F6FFEA]/22"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[#F6FFEA]/12 bg-[#19171F]"
                  style={{ color: accent }}
                >
                  <AgentIcon name={activeAgent?.icon} className="h-3.5 w-3.5" />
                </span>
                <span className="min-w-0 leading-tight">
                  <span className="block truncate text-xs font-semibold text-[#F6FFEA]">
                    {agentName}
                  </span>
                  <span className="block text-[10px] tabular-nums text-[#F6FFEA]/50">
                    {totalSkills} {totalSkills === 1 ? 'skill' : 'skills'}
                  </span>
                </span>
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 text-[#F6FFEA]/48 transition-transform ${
                  switcherOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
          )}

          {switcherOpen && hasAgents && (
            <div className="absolute inset-x-0 top-full z-40 mt-1.5 overflow-hidden rounded-xl border border-[#F6FFEA]/14 bg-[#19171F] p-1.5 shadow-[0_14px_34px_rgba(0,0,0,0.52)] animate-tooltip-in">
              <div className="custom-scrollbar max-h-48 space-y-0.5 overflow-y-auto">
                {agents.map((agent) => {
                  const isActive = agent.id === activeAgent?.id;
                  return (
                    <button
                      key={agent.id}
                      type="button"
                      onClick={() => {
                        setSwitcherOpen(false);
                        if (!isActive) {
                          onActivateAgent(agent.id);
                        }
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition ${
                        isActive
                          ? 'bg-[#F6FFEA]/[0.08] font-medium text-[#F6FFEA]'
                          : 'text-[#F6FFEA]/72 hover:bg-[#F6FFEA]/[0.04] hover:text-[#F6FFEA]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-[#F6FFEA]/10 bg-[#141318]"
                          style={{ color: agent.accentColor }}
                        >
                          <AgentIcon name={agent.icon} className="h-3 w-3" />
                        </span>
                        <span className="truncate">{agent.name}</span>
                      </span>
                      {isActive && (
                        <Check
                          className="h-3.5 w-3.5 shrink-0"
                          style={{ color: agent.accentColor }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="my-1.5 border-t border-[#F6FFEA]/10" />

              <button
                type="button"
                onClick={() => {
                  setSwitcherOpen(false);
                  onCloseMobile();
                  onOpenNewAgent();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-[#FFDE96] transition hover:bg-[#FFDE96]/12"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span>Novo Agente</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSwitcherOpen(false);
                  onCloseMobile();
                  onOpenManageAgents();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-[#F6FFEA]/75 transition hover:bg-[#F6FFEA]/[0.06] hover:text-[#F6FFEA]"
              >
                <Settings2 className="h-3.5 w-3.5 shrink-0 text-[#F6FFEA]/55" />
                <span className="truncate">Gerenciar agentes</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Scrollable category navigation */}
      <nav
        className="custom-scrollbar flex-1 overflow-y-auto px-2.5 py-3"
        aria-label="Categorias de skills"
      >
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => handlePick(null)}
            className={`group flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
              selectedCategoryId === null
                ? 'border-[#FFDE96]/35 bg-[#FFDE96]/10 font-medium text-[#F6FFEA]'
                : 'border-transparent text-[#F6FFEA]/70 hover:bg-[#F6FFEA]/[0.04] hover:text-[#F6FFEA]'
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <span
                className={`h-2 w-2 shrink-0 rounded-full transition ${
                  selectedCategoryId === null
                    ? 'bg-[#FFDE96]'
                    : 'bg-[#F6FFEA]/35 group-hover:bg-[#F6FFEA]/65'
                }`}
              />
              <span className="truncate">Todas</span>
            </span>
            <span
              className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] tabular-nums transition ${
                selectedCategoryId === null
                  ? 'bg-[#FFDE96]/18 text-[#FFDE96]'
                  : 'bg-[#F6FFEA]/[0.05] text-[#F6FFEA]/55'
              }`}
            >
              {totalSkills}
            </span>
          </button>

          <div className="my-2.5 border-t border-[#F6FFEA]/[0.07]" />

          {categories.map((cat) => {
            const isSelected = selectedCategoryId === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => handlePick(isSelected ? null : cat.id)}
                title={cat.description}
                className={`group flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                  isSelected
                    ? 'bg-[#F6FFEA]/[0.07] font-medium text-[#F6FFEA]'
                    : 'border-transparent text-[#F6FFEA]/70 hover:bg-[#F6FFEA]/[0.04] hover:text-[#F6FFEA]'
                }`}
                style={
                  isSelected
                    ? {
                        borderColor: `${cat.color}66`,
                      }
                    : undefined
                }
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full border border-[#F6FFEA]/15 transition-transform group-hover:scale-110"
                    style={{
                      backgroundColor: cat.color,
                      opacity: isSelected ? 1 : 0.85,
                    }}
                  />
                  <span className="truncate">{cat.name}</span>
                </span>
                <span
                  className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] tabular-nums transition ${
                    isSelected
                      ? 'bg-[#F6FFEA]/12 text-[#F6FFEA]'
                      : 'bg-[#F6FFEA]/[0.05] text-[#F6FFEA]/55 group-hover:text-[#F6FFEA]/75'
                  }`}
                >
                  {cat.count}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Subtle footer note + Help button */}
      <div className="space-y-2 border-t border-[#F6FFEA]/[0.08] px-3 py-2.5 text-[10px] leading-relaxed text-[#F6FFEA]/48">
        {selectedCategoryId ? (
          <button
            type="button"
            onClick={() => handlePick(null)}
            className="block w-full px-1 text-left font-medium text-[#FFDE96] transition hover:text-[#F6FFEA]"
          >
            ← Voltar à visão orbital
          </button>
        ) : (
          <p className="px-1">
            {hasAgents
              ? 'Selecione uma categoria para alinhar suas skills em linha.'
              : 'Importe um preset ou crie um agente para começar.'}
          </p>
        )}

        <button
          type="button"
          onClick={() => {
            onCloseMobile();
            onOpenHelp();
          }}
          className="flex w-full items-center gap-2 rounded-lg border border-[#F6FFEA]/10 bg-[#141318]/70 px-2.5 py-1.5 text-[11px] font-medium text-[#F6FFEA]/72 transition hover:border-[#F6FFEA]/22 hover:text-[#F6FFEA]"
        >
          <HelpCircle className="h-3.5 w-3.5 shrink-0 text-[#62C4DA]" />
          <span>Ajuda</span>
        </button>

        {isDesktop && (
          <div className="space-y-1">
            <button
              type="button"
              onClick={handleManualUpdateCheck}
              disabled={checkingUpdate || installing}
              className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition disabled:opacity-75 ${
                updateResult?.hasUpdate
                  ? 'border-[#9CC4A8]/45 bg-[#9CC4A8]/14 text-[#9CC4A8] hover:bg-[#9CC4A8]/22'
                  : 'border-[#F6FFEA]/10 bg-[#141318]/70 text-[#F6FFEA]/65 hover:border-[#F6FFEA]/22 hover:text-[#F6FFEA]'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                {checkingUpdate || installing ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                ) : updateResult?.hasUpdate ? (
                  <Download className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5 shrink-0 text-[#F6FFEA]/48" />
                )}
                <span className="truncate">
                  {installing
                    ? progress?.status === 'installing'
                      ? 'Instalando...'
                      : `Baixando ${progress?.percent ?? 0}%`
                    : updateResult?.hasUpdate
                    ? `Atualizar v${updateResult.latestVersion}`
                    : 'Verificar atualização'}
                </span>
              </span>
              {appVersion && (
                <span className="shrink-0 font-mono text-[9.5px] tabular-nums text-[#F6FFEA]/42">
                  v{appVersion}
                </span>
              )}
            </button>
            {updateNote && !installing && (
              <p className="px-1 text-[9.5px] leading-tight text-[#F6FFEA]/55">{updateNote}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-[#F6FFEA]/10 md:block">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="animate-sidebar-in fixed inset-y-0 left-0 z-10 w-64 max-w-[82vw] border-r border-[#F6FFEA]/12 shadow-[8px_0_32px_rgba(0,0,0,0.45)]">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
