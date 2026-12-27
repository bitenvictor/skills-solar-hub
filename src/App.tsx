import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSkillsSocket } from './hooks/useSkillsSocket';
import { CategorySidebar } from './components/CategorySidebar';
import { AgentManagerModal } from './components/AgentManagerModal';
import { WelcomeOnboarding } from './components/WelcomeOnboarding';
import { HelpModal } from './components/HelpModal';
import { TopHud } from './components/TopHud';
import {
  SolarSystemCanvas,
  type FocusCommand,
  type HoveredPlanetInfo,
  type ZoomCommand,
} from './components/SolarSystemCanvas';
import { PlanetTooltip } from './components/PlanetTooltip';
import { SkillDrawer } from './components/SkillDrawer';
import type { Skill } from '../shared/types';
import { Loader2, Telescope, RotateCcw } from 'lucide-react';

interface UndoTrashToast {
  trashId: string;
  skillName: string;
  createdAt: number;
  durationMs: number;
}

const UNDO_DURATION_MS = 10_000;

export default function App() {
  const {
    skills,
    exitingSkills,
    categories,
    activeSkillIds,
    history,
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
  } = useSkillsSocket();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [selectedSkillId, setSelectedSkillId] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [hoveredInfo, setHoveredInfo] = useState<HoveredPlanetInfo | null>(null);
  const [zoomCommand, setZoomCommand] = useState<ZoomCommand | null>(null);
  const [focusCommand, setFocusCommand] = useState<FocusCommand | null>(null);

  const [agentModalOpen, setAgentModalOpen] = useState(false);
  const [agentModalCreateMode, setAgentModalCreateMode] = useState(false);
  const [helpModalOpen, setHelpModalOpen] = useState(false);

  const [toast, setToast] = useState<{ message: string; isError?: boolean } | null>(null);
  const [undoToast, setUndoToast] = useState<UndoTrashToast | null>(null);
  const [undoProgress, setUndoProgress] = useState(1);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, isError = false) => {
    setToast({ message, isError });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, isError ? 4200 : 2800);
  }, []);

  const clearUndoToast = useCallback(() => {
    setUndoToast(null);
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  // Subtle countdown bar for Undo Toast
  useEffect(() => {
    if (!undoToast) return;
    let raf = 0;
    const tick = () => {
      const elapsed = Date.now() - undoToast.createdAt;
      const remaining = Math.max(0, 1 - elapsed / undoToast.durationMs);
      setUndoProgress(remaining);
      if (remaining > 0) {
        raf = window.requestAnimationFrame(tick);
      }
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [undoToast]);

  const activeAgent = useMemo(
    () => agents.find((a) => a.id === activeAgentId) ?? agents[0] ?? null,
    [agents, activeAgentId]
  );

  // Filtered matching skills (search + category)
  const matchingSkills = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return skills.filter((skill) => {
      if (selectedCategoryId && skill.categoryId !== selectedCategoryId) {
        return false;
      }
      if (!q) return true;
      return (
        skill.name.toLowerCase().includes(q) ||
        skill.description.toLowerCase().includes(q) ||
        skill.categoryName.toLowerCase().includes(q) ||
        (skill.pluginName?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [skills, searchQuery, selectedCategoryId]);

  const matchingSkillIds = useMemo(
    () => new Set(matchingSkills.map((s) => s.id)),
    [matchingSkills]
  );

  const hasActiveFilter = searchQuery.trim().length > 0 || selectedCategoryId !== null;

  const selectedSkill = useMemo(
    () => skills.find((s) => s.id === selectedSkillId) ?? null,
    [skills, selectedSkillId]
  );

  useEffect(() => {
    if (selectedSkillId && !skills.some((s) => s.id === selectedSkillId)) {
      setSelectedSkillId(null);
    }
  }, [skills, selectedSkillId]);

  useEffect(() => {
    if (
      selectedCategoryId &&
      !categories.some((c) => c.id === selectedCategoryId)
    ) {
      setSelectedCategoryId(null);
    }
  }, [categories, selectedCategoryId]);

  const activeSkills = useMemo(() => {
    const set = new Set(activeSkillIds);
    return skills.filter((s) => set.has(s.id));
  }, [skills, activeSkillIds]);

  const activeSkillSet = useMemo(() => new Set(activeSkillIds), [activeSkillIds]);

  const focusSkill = useCallback((skillId: string) => {
    setFocusCommand({ skillId, nonce: Date.now() + Math.random() });
  }, []);

  const handleSearchEnter = useCallback(() => {
    if (matchingSkills.length === 0) return;
    const first = matchingSkills[0];
    focusSkill(first.id);
    setSelectedSkillId(first.id);
  }, [matchingSkills, focusSkill]);

  const handleSimulateGlobal = useCallback(async () => {
    const pool = (matchingSkills.length > 0 ? matchingSkills : skills).filter(
      (s) => !s.disabled
    );
    const target =
      (selectedSkill && !selectedSkill.disabled ? selectedSkill : null) ??
      pool[Math.floor(Math.random() * pool.length)];

    if (!target) {
      showToast('Nenhuma skill ativa disponível para simular.');
      return;
    }

    focusSkill(target.id);
    try {
      await simulateExecution(target.id, 5200);
      showToast(`Simulando execução: ${target.name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao disparar simulação.', true);
    }
  }, [selectedSkill, matchingSkills, skills, focusSkill, simulateExecution, showToast]);

  const handleSimulateSkill = useCallback(
    async (skillId: string) => {
      const target = skills.find((s) => s.id === skillId);
      focusSkill(skillId);
      try {
        await simulateExecution(skillId, 5200);
        if (target) {
          showToast(`Simulando execução: ${target.name}`);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Erro ao disparar simulação.', true);
      }
    },
    [skills, focusSkill, simulateExecution, showToast]
  );

  const handleActivateAgent = useCallback(
    async (id: string) => {
      try {
        await activateAgent(id);
        setSelectedCategoryId(null);
        setSelectedSkillId(null);
        const found = agents.find((a) => a.id === id);
        if (found) {
          showToast(`Agente ativo: ${found.name}`);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Erro ao alternar agente.', true);
      }
    },
    [activateAgent, agents, showToast]
  );

  const handleRescan = useCallback(async () => {
    try {
      await forceRescan();
      showToast('Fontes locais reescaneadas.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao reescanear.', true);
    }
  }, [forceRescan, showToast]);

  const handleDeleteSkill = useCallback(
    async (skillId: string) => {
      try {
        const res = await deleteSkill(skillId);
        setSelectedSkillId(null);
        clearUndoToast();
        const nextUndo: UndoTrashToast = {
          trashId: res.trashId,
          skillName: res.skillName,
          createdAt: Date.now(),
          durationMs: UNDO_DURATION_MS,
        };
        setUndoToast(nextUndo);
        setUndoProgress(1);
        undoTimerRef.current = window.setTimeout(() => {
          setUndoToast(null);
          undoTimerRef.current = null;
        }, UNDO_DURATION_MS);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Erro ao mover skill para a Lixeira.',
          true
        );
      }
    },
    [deleteSkill, clearUndoToast, showToast]
  );

  const handleUndoDelete = useCallback(async () => {
    if (!undoToast) return;
    const { trashId, skillName } = undoToast;
    clearUndoToast();
    try {
      await restoreSkill(trashId);
      showToast(`Skill "${skillName}" restaurada.`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Erro ao restaurar skill.',
        true
      );
    }
  }, [undoToast, clearUndoToast, restoreSkill, showToast]);

  const handleToggleDisabled = useCallback(
    async (skillId: string) => {
      const target = skills.find((s) => s.id === skillId);
      try {
        await toggleSkillDisabled(skillId);
        if (target) {
          showToast(
            target.disabled
              ? `Skill "${target.name}" ativada.`
              : `Skill "${target.name}" desativada.`
          );
        }
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Erro ao alterar estado da skill.',
          true
        );
      }
    },
    [skills, toggleSkillDisabled, showToast]
  );

  const handleTransferSkill = useCallback(
    async (skillId: string, targetAgentId: string, mode: 'copy' | 'move') => {
      const targetAgent = agents.find((a) => a.id === targetAgentId);
      try {
        await transferSkill(skillId, targetAgentId, mode);
        showToast(
          mode === 'copy'
            ? `Skill clonada para "${targetAgent?.name ?? 'agente'}".`
            : `Skill movida para "${targetAgent?.name ?? 'agente'}".`
        );
        if (mode === 'move' && targetAgentId !== activeAgentId) {
          setSelectedSkillId(null);
        }
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Erro ao transferir skill.',
          true
        );
      }
    },
    [agents, activeAgentId, transferSkill, showToast]
  );

  const handleImportPreset = useCallback(
    async (presetId: string) => {
      try {
        const created = await importAgentPreset(presetId);
        setSelectedCategoryId(null);
        setSelectedSkillId(null);
        showToast(`Agente "${created.name}" importado!`);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Erro ao importar preset.',
          true
        );
      }
    },
    [importAgentPreset, showToast]
  );

  const handleRevealSkill = useCallback(
    async (skill: Skill) => {
      try {
        await revealSkill(skill);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Erro ao abrir pasta no Explorer.',
          true
        );
      }
    },
    [revealSkill, showToast]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (agentModalOpen || helpModalOpen) return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;

      if (e.key === 'Escape') {
        if (mobileSidebarOpen) {
          setMobileSidebarOpen(false);
        } else if (selectedSkillId) {
          setSelectedSkillId(null);
        } else if (searchQuery) {
          setSearchQuery('');
        } else if (selectedCategoryId) {
          setSelectedCategoryId(null);
        }
        return;
      }

      if (e.code === 'Space' && !isTyping) {
        if (target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement) {
          return;
        }
        e.preventDefault();
        setIsPaused((prev) => !prev);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [agentModalOpen, helpModalOpen, mobileSidebarOpen, selectedSkillId, searchQuery, selectedCategoryId]);

  const visibleTooltip =
    hoveredInfo &&
    skills.some((s) => s.id === hoveredInfo.skill.id) &&
    hoveredInfo.skill.id !== selectedSkillId
      ? hoveredInfo
      : null;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#141318] text-[#F6FFEA]">
      <SolarSystemCanvas
        activeAgent={activeAgent}
        skills={skills}
        exitingSkills={exitingSkills}
        categories={categories}
        activeSkillIds={activeSkillIds}
        newlyAddedSkillIds={newlyAddedSkillIds}
        recentlyCompletedSkillIds={recentlyCompletedSkillIds}
        selectedCategoryId={selectedCategoryId}
        selectedSkillId={selectedSkillId}
        matchingSkillIds={matchingSkillIds}
        hasActiveFilter={hasActiveFilter}
        isPaused={isPaused}
        zoomCommand={zoomCommand}
        focusCommand={focusCommand}
        onSelectSkill={(id) => {
          setSelectedSkillId(id);
          setHoveredInfo(null);
        }}
        onSelectCategory={setSelectedCategoryId}
        onHoverSkill={setHoveredInfo}
      />

      <CategorySidebar
        agents={agents}
        activeAgent={activeAgent}
        categories={categories}
        totalSkills={skills.length}
        selectedCategoryId={selectedCategoryId}
        onSelectCategory={setSelectedCategoryId}
        onActivateAgent={handleActivateAgent}
        onOpenNewAgent={() => {
          setAgentModalCreateMode(true);
          setAgentModalOpen(true);
        }}
        onOpenManageAgents={() => {
          setAgentModalCreateMode(false);
          setAgentModalOpen(true);
        }}
        onOpenHelp={() => setHelpModalOpen(true)}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      <TopHud
        totalSkills={skills.length}
        matchCount={matchingSkills.length}
        hasActiveFilter={hasActiveFilter}
        connectionStatus={connectionStatus}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSearchEnter={handleSearchEnter}
        isPaused={isPaused}
        onTogglePause={() => setIsPaused((prev) => !prev)}
        onZoomIn={() => setZoomCommand({ type: 'in', nonce: Date.now() + Math.random() })}
        onZoomOut={() => setZoomCommand({ type: 'out', nonce: Date.now() + Math.random() })}
        onResetView={() => setZoomCommand({ type: 'reset', nonce: Date.now() + Math.random() })}
        onSimulate={handleSimulateGlobal}
        onRescan={handleRescan}
        rescanning={rescanning}
        onOpenHelp={() => setHelpModalOpen(true)}
        activeSkills={activeSkills}
        onFocusSkill={(id) => {
          focusSkill(id);
          setSelectedSkillId(id);
        }}
        onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
        searchInputRef={searchInputRef}
      />

      {/* Hover Tooltip */}
      {visibleTooltip && (
        <PlanetTooltip
          skill={visibleTooltip.skill}
          x={visibleTooltip.x}
          y={visibleTooltip.y}
          isRunning={activeSkillSet.has(visibleTooltip.skill.id)}
          isRecentlyCompleted={recentlyCompletedSkillIds.has(visibleTooltip.skill.id)}
        />
      )}

      {/* Skill Details Slide-Over Drawer */}
      <SkillDrawer
        skill={selectedSkill}
        agents={agents}
        activeAgentId={activeAgentId}
        isRunning={selectedSkill ? activeSkillSet.has(selectedSkill.id) : false}
        isRecentlyCompleted={
          selectedSkill ? recentlyCompletedSkillIds.has(selectedSkill.id) : false
        }
        globalHistory={history}
        onClose={() => setSelectedSkillId(null)}
        onSimulate={handleSimulateSkill}
        onReveal={handleRevealSkill}
        onToggleDisabled={handleToggleDisabled}
        onTransfer={handleTransferSkill}
        onDelete={handleDeleteSkill}
        fetchSkillDetail={fetchSkillDetail}
      />

      {/* Agent & Sources Manager Modal */}
      <AgentManagerModal
        open={agentModalOpen}
        agents={agents}
        activeAgentId={activeAgentId}
        detectedSources={detectedSources}
        initialCreateMode={agentModalCreateMode}
        onClose={() => setAgentModalOpen(false)}
        onActivateAgent={handleActivateAgent}
        onCreateAgent={createAgent}
        onUpdateAgent={updateAgent}
        onDeleteAgent={deleteAgent}
        onOpenHelp={() => setHelpModalOpen(true)}
        onError={(msg) => showToast(msg, true)}
        onSuccess={(msg) => showToast(msg)}
      />

      {/* Help & Setup Guide Modal */}
      <HelpModal open={helpModalOpen} onClose={() => setHelpModalOpen(false)} />

      {/* Welcome Onboarding (zero-config first run) */}
      {!isInitialLoading && agents.length === 0 && !agentModalOpen && !helpModalOpen && (
        <WelcomeOnboarding
          presets={agentPresets}
          onImportPreset={handleImportPreset}
          onCreateCustom={() => {
            setAgentModalCreateMode(true);
            setAgentModalOpen(true);
          }}
          onOpenHelp={() => setHelpModalOpen(true)}
        />
      )}

      {/* Initial loading overlay */}
      {isInitialLoading && skills.length === 0 && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center md:left-60">
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-[#F6FFEA]/10 bg-[#19171F]/90 px-6 py-5 shadow-[0_12px_32px_rgba(0,0,0,0.4)] backdrop-blur-md">
            <Loader2 className="h-5 w-5 animate-spin text-[#FFDE96]" />
            <p className="text-xs font-medium text-[#F6FFEA]/78">
              Mapeando constelação de skills...
            </p>
          </div>
        </div>
      )}

      {/* Empty state (only when at least one agent exists) */}
      {!isInitialLoading && agents.length > 0 && skills.length === 0 && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center px-4 md:left-60">
          <div className="pointer-events-auto flex max-w-sm flex-col items-center gap-3 rounded-2xl border border-[#F6FFEA]/10 bg-[#19171F]/90 px-6 py-6 text-center shadow-[0_12px_32px_rgba(0,0,0,0.4)] backdrop-blur-md">
            <Telescope className="h-7 w-7 text-[#FFDE96]/80" />
            <h2 className="text-sm font-semibold text-[#F6FFEA]">
              Nenhuma skill encontrada
            </h2>
            <p className="text-xs leading-relaxed text-[#F6FFEA]/62">
              {lastError
                ? `${lastError} Verifique se o servidor backend está em execução.`
                : 'Vincule uma pasta de skills em Gerenciar Agentes ou adicione arquivos SKILL.md às fontes monitoradas.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setAgentModalCreateMode(false);
                setAgentModalOpen(true);
              }}
              className="mt-1 rounded-xl border border-[#FFDE96]/35 bg-[#FFDE96]/12 px-3.5 py-1.5 text-xs font-medium text-[#FFDE96] transition hover:border-[#FFDE96]/60 hover:bg-[#FFDE96]/20"
            >
              Gerenciar Fontes
            </button>
          </div>
        </div>
      )}

      {/* No-search-results pill */}
      {!isInitialLoading && skills.length > 0 && hasActiveFilter && matchingSkills.length === 0 && (
        <div className="pointer-events-none fixed bottom-16 left-1/2 z-20 -translate-x-1/2 md:left-[calc(50%+112px)]">
          <div className="pointer-events-auto flex items-center gap-2.5 rounded-full border border-[#F6FFEA]/12 bg-[#19171F]/92 px-4 py-1.5 text-xs text-[#F6FFEA]/78 shadow-[0_8px_24px_rgba(0,0,0,0.38)] backdrop-blur-md">
            <span>Nenhuma skill corresponde ao filtro atual.</span>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategoryId(null);
              }}
              className="font-medium text-[#FFDE96] hover:text-[#F6FFEA]"
            >
              Limpar
            </button>
          </div>
        </div>
      )}

      {/* Undo Trash Toast (10s countdown) */}
      {undoToast && (
        <div className="fixed bottom-14 left-1/2 z-50 -translate-x-1/2 animate-tooltip-in md:left-[calc(50%+112px)]">
          <div className="overflow-hidden rounded-2xl border border-[#F6FFEA]/16 bg-[#19171F]/96 shadow-[0_14px_34px_rgba(0,0,0,0.5)] backdrop-blur-md">
            <div className="flex items-center gap-3 px-4 py-2.5 text-xs">
              <span className="max-w-[260px] truncate text-[#F6FFEA]/88">
                Skill <strong className="font-semibold text-[#F6FFEA]">&ldquo;{undoToast.skillName}&rdquo;</strong> movida para a Lixeira
              </span>
              <button
                type="button"
                onClick={handleUndoDelete}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#FFDE96]/40 bg-[#FFDE96]/15 px-2.5 py-1 text-[11px] font-semibold text-[#FFDE96] transition hover:border-[#FFDE96]/70 hover:bg-[#FFDE96]/25 hover:text-[#F6FFEA]"
              >
                <RotateCcw className="h-3 w-3" />
                Desfazer
              </button>
            </div>
            <div className="h-0.5 w-full bg-[#F6FFEA]/[0.08]">
              <div
                className="h-full bg-[#FFDE96]/75"
                style={{ width: `${(undoProgress * 100).toFixed(1)}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Feedback / Error toast */}
      {toast && (
        <div className="pointer-events-none fixed bottom-4 left-1/2 z-50 -translate-x-1/2 animate-tooltip-in md:left-[calc(50%+112px)]">
          <div
            className={`rounded-full border px-4 py-1.5 text-xs font-medium shadow-[0_10px_28px_rgba(0,0,0,0.45)] backdrop-blur-md ${
              toast.isError
                ? 'border-[#C93638]/55 bg-[#19171F]/96 text-[#FA855A]'
                : 'border-[#FFDE96]/30 bg-[#19171F]/95 text-[#FFDE96]'
            }`}
          >
            {toast.message}
          </div>
        </div>
      )}
    </div>
  );
}
