import { useEffect, useRef, useState } from 'react';
import type { Skill, UpdateCheckResult, UpdateProgress } from '../../shared/types';
import {
  Search,
  X,
  Pause,
  Play,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Zap,
  Menu,
  Pin,
  PinOff,
  Minimize2,
  Maximize2,
  PanelBottomClose,
  RefreshCw,
  HelpCircle,
  Download,
  Loader2,
} from 'lucide-react';

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';

interface TopHudProps {
  totalSkills: number;
  matchCount: number;
  hasActiveFilter: boolean;
  connectionStatus: ConnectionStatus;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSearchEnter: () => void;
  isPaused: boolean;
  onTogglePause: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetView: () => void;
  onSimulate: () => void;
  onRescan: () => void;
  rescanning: boolean;
  onOpenHelp: () => void;
  activeSkills: Skill[];
  onFocusSkill: (skillId: string) => void;
  onOpenMobileSidebar: () => void;
  searchInputRef?: React.RefObject<HTMLInputElement>;
}

const WS_STATUS_META: Record<
  ConnectionStatus,
  { dotClass: string; label: string; textClass: string }
> = {
  connected: {
    dotClass: 'bg-[#9CC4A8]',
    label: 'Live',
    textClass: 'text-[#9CC4A8]',
  },
  connecting: {
    dotClass: 'bg-[#FFDE96] animate-pulse',
    label: 'Conectando...',
    textClass: 'text-[#FFDE96]',
  },
  disconnected: {
    dotClass: 'bg-[#C93638] animate-pulse',
    label: 'Reconectando...',
    textClass: 'text-[#FA855A]',
  },
};

const DRAG_STYLE = { WebkitAppRegion: 'drag' } as React.CSSProperties;
const NO_DRAG_STYLE = { WebkitAppRegion: 'no-drag' } as React.CSSProperties;

export function TopHud({
  totalSkills,
  matchCount,
  hasActiveFilter,
  connectionStatus,
  searchQuery,
  onSearchChange,
  onSearchEnter,
  isPaused,
  onTogglePause,
  onZoomIn,
  onZoomOut,
  onResetView,
  onSimulate,
  onRescan,
  rescanning,
  onOpenHelp,
  activeSkills,
  onFocusSkill,
  onOpenMobileSidebar,
  searchInputRef,
}: TopHudProps) {
  const localRef = useRef<HTMLInputElement>(null);
  const inputRef = searchInputRef ?? localRef;
  const wsMeta = WS_STATUS_META[connectionStatus];
  const primaryActive = activeSkills[0] ?? null;

  const desktopHub = typeof window !== 'undefined' ? window.desktopHub : undefined;
  const isDesktop = Boolean(desktopHub?.isDesktop);

  const [alwaysOnTop, setAlwaysOnTop] = useState(false);
  const [isCompact, setIsCompact] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgress | null>(null);
  const [isInstallingUpdate, setIsInstallingUpdate] = useState(false);

  useEffect(() => {
    if (!desktopHub) return;
    let mounted = true;

    desktopHub
      .getAlwaysOnTop()
      .then((val) => {
        if (mounted) setAlwaysOnTop(val);
      })
      .catch(() => {});

    const unsubPin = desktopHub.onAlwaysOnTopChanged((val) => {
      if (mounted) setAlwaysOnTop(val);
    });
    const unsubCompact = desktopHub.onCompactModeChanged((val) => {
      if (mounted) setIsCompact(val);
    });
    const unsubProgress = desktopHub.onUpdateProgress((prog) => {
      if (mounted) setUpdateProgress(prog);
    });

    const checkTimer = window.setTimeout(() => {
      desktopHub
        .checkForUpdates()
        .then((res) => {
          if (mounted && res.hasUpdate) setUpdateInfo(res);
        })
        .catch(() => {});
    }, 3000);

    return () => {
      mounted = false;
      window.clearTimeout(checkTimer);
      unsubPin();
      unsubCompact();
      unsubProgress();
    };
  }, [desktopHub]);

  const handleInstallUpdate = async () => {
    if (!desktopHub || !updateInfo?.downloadUrl || !updateInfo.assetName || isInstallingUpdate) {
      return;
    }
    setIsInstallingUpdate(true);
    try {
      await desktopHub.downloadAndInstallUpdate(updateInfo.downloadUrl, updateInfo.assetName);
    } catch {
      setIsInstallingUpdate(false);
    }
  };

  const handleTogglePin = async () => {
    if (!desktopHub) return;
    const next = await desktopHub.setAlwaysOnTop(!alwaysOnTop);
    setAlwaysOnTop(next);
  };

  const handleToggleCompact = async () => {
    if (!desktopHub) return;
    const next = await desktopHub.toggleCompactMode();
    setIsCompact(next);
  };

  const handleMinimizeToTray = async () => {
    if (!desktopHub) return;
    await desktopHub.minimizeToTray();
  };

  return (
    <header
      className={`pointer-events-none fixed inset-x-0 top-0 z-30 flex flex-col items-stretch gap-2 md:left-60 ${
        isDesktop ? 'px-0 pt-0' : 'px-3 pt-3 md:px-4 md:pt-3.5'
      }`}
    >
      <div
        style={isDesktop ? DRAG_STYLE : undefined}
        className={`pointer-events-auto flex w-full flex-wrap items-center justify-between gap-2 py-2 sm:flex-nowrap sm:gap-3 ${
          isDesktop
            ? 'min-h-[48px] rounded-none border-b border-[#F6FFEA]/10 bg-[#19171F] pl-3.5 pr-[156px]'
            : 'rounded-2xl border border-[#F6FFEA]/10 bg-[#19171F]/88 px-3 shadow-[0_8px_28px_rgba(0,0,0,0.28)] backdrop-blur-md sm:px-3.5'
        }`}
      >
        {/* Left: mobile menu + WS status + live execution pill */}
        <div
          style={isDesktop ? NO_DRAG_STYLE : undefined}
          className="flex shrink-0 items-center gap-2.5"
        >
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            title="Abrir categorias"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#F6FFEA]/10 bg-[#F6FFEA]/[0.04] text-[#F6FFEA]/80 transition hover:border-[#F6FFEA]/25 hover:text-[#F6FFEA] md:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-2 md:gap-2.5">
            <span className="text-xs font-semibold tracking-tight text-[#F6FFEA] md:hidden">
              Skills Solar
            </span>
            <div className="flex items-center gap-1.5 rounded-full border border-[#F6FFEA]/10 bg-[#F6FFEA]/[0.03] px-2.5 py-1 text-[11px]">
              <span className={`h-1.5 w-1.5 rounded-full ${wsMeta.dotClass}`} />
              <span className={`font-medium ${wsMeta.textClass}`}>{wsMeta.label}</span>
              <span className="text-[#F6FFEA]/25 md:hidden">·</span>
              <span className="font-mono text-[10px] tabular-nums text-[#F6FFEA]/60 md:hidden">
                {totalSkills}
              </span>
            </div>
          </div>

          {primaryActive && (
            <button
              type="button"
              onClick={() => onFocusSkill(primaryActive.id)}
              title="Clique para focar na skill em execução"
              className="hidden items-center gap-1.5 rounded-full border border-[#FA855A]/40 bg-[#FA855A]/12 px-2.5 py-1 text-[11px] font-medium text-[#FFDE96] transition hover:border-[#FA855A]/65 hover:bg-[#FA855A]/18 lg:inline-flex"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#FA855A] animate-pulse" />
              <span className="max-w-[180px] truncate">
                Em execução:{' '}
                <strong className="font-semibold text-[#F6FFEA]">
                  {primaryActive.name}
                </strong>
              </span>
              {activeSkills.length > 1 && (
                <span className="rounded-full bg-[#FA855A]/22 px-1.5 font-mono text-[10px] tabular-nums text-[#F6FFEA]">
                  +{activeSkills.length - 1}
                </span>
              )}
            </button>
          )}
        </div>

        {/* Center: Search */}
        <div
          style={isDesktop ? NO_DRAG_STYLE : undefined}
          className="relative order-3 w-full min-w-[150px] sm:order-2 sm:max-w-md sm:flex-1"
        >
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#F6FFEA]/45" />
          <input
            ref={inputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onSearchEnter();
              }
            }}
            placeholder="Buscar skills, descrição ou plugin..."
            className="w-full rounded-xl border border-[#F6FFEA]/10 bg-[#141318]/85 py-1.5 pl-9 pr-14 text-xs text-[#F6FFEA] placeholder-[#F6FFEA]/38 outline-none transition focus:border-[#FFDE96]/45 focus:bg-[#141318]"
          />
          <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
            {hasActiveFilter && (
              <span className="rounded-md bg-[#F6FFEA]/10 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[#F6FFEA]/75">
                {matchCount}
              </span>
            )}
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                title="Limpar busca"
                className="rounded-md p-0.5 text-[#F6FFEA]/50 transition hover:bg-[#F6FFEA]/10 hover:text-[#F6FFEA]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Right: Controls (+ desktop Mini-Hub controls) */}
        <div
          style={isDesktop ? NO_DRAG_STYLE : undefined}
          className="order-2 flex shrink-0 items-center gap-1.5 sm:order-3"
        >
          {isDesktop && updateInfo?.hasUpdate && updateInfo.downloadUrl && (
            <button
              type="button"
              onClick={handleInstallUpdate}
              disabled={isInstallingUpdate}
              title={`Atualizar para v${updateInfo.latestVersion} com 1 clique`}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[#9CC4A8]/50 bg-[#9CC4A8]/16 px-2.5 text-[11px] font-semibold text-[#9CC4A8] transition hover:border-[#9CC4A8]/80 hover:bg-[#9CC4A8]/24 hover:text-[#F6FFEA] disabled:opacity-80"
            >
              {isInstallingUpdate ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span className="tabular-nums">
                    {updateProgress?.status === 'installing'
                      ? 'Instalando...'
                      : `${updateProgress?.percent ?? 0}%`}
                  </span>
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden xl:inline">Atualizar v{updateInfo.latestVersion}</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenHelp}
            title="Ajuda: caminhos, formatos e segurança"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#F6FFEA]/10 bg-[#F6FFEA]/[0.04] text-[#F6FFEA]/75 transition hover:border-[#F6FFEA]/22 hover:text-[#F6FFEA]"
          >
            <HelpCircle className="h-3.5 w-3.5 text-[#62C4DA]" />
          </button>

          <button
            type="button"
            onClick={onRescan}
            disabled={rescanning}
            title="Reescanear fontes locais"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#F6FFEA]/10 bg-[#F6FFEA]/[0.04] text-[#F6FFEA]/75 transition hover:border-[#F6FFEA]/22 hover:text-[#F6FFEA] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${rescanning ? 'animate-spin text-[#FFDE96]' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onTogglePause}
            title={isPaused ? 'Retomar órbitas (Espaço)' : 'Pausar órbitas (Espaço)'}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-xl border transition ${
              isPaused
                ? 'border-[#FFDE96]/45 bg-[#FFDE96]/12 text-[#FFDE96] hover:bg-[#FFDE96]/20'
                : 'border-[#F6FFEA]/10 bg-[#F6FFEA]/[0.04] text-[#F6FFEA]/75 hover:border-[#F6FFEA]/22 hover:text-[#F6FFEA]'
            }`}
          >
            {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          </button>

          <div className="hidden items-center rounded-xl border border-[#F6FFEA]/10 bg-[#F6FFEA]/[0.04] p-0.5 sm:flex">
            <button
              type="button"
              onClick={onZoomOut}
              title="Afastar zoom"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[#F6FFEA]/70 transition hover:bg-[#F6FFEA]/10 hover:text-[#F6FFEA]"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onZoomIn}
              title="Aproximar zoom"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[#F6FFEA]/70 transition hover:bg-[#F6FFEA]/10 hover:text-[#F6FFEA]"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onResetView}
              title="Centralizar visualização"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[#F6FFEA]/70 transition hover:bg-[#F6FFEA]/10 hover:text-[#F6FFEA]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onSimulate}
            title="Simular execução em uma skill"
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[#FA855A]/40 bg-[#FA855A]/15 px-2.5 text-xs font-medium text-[#FFDE96] transition hover:border-[#FA855A]/70 hover:bg-[#FA855A]/22 hover:text-[#F6FFEA] active:scale-[0.98] sm:px-3"
          >
            <Zap className="h-3.5 w-3.5 text-[#FA855A]" />
            <span className="hidden lg:inline">Simular Execução</span>
          </button>

          {isDesktop && (
            <div className="flex items-center rounded-xl border border-[#F6FFEA]/10 bg-[#F6FFEA]/[0.04] p-0.5">
              <button
                type="button"
                onClick={handleTogglePin}
                title={alwaysOnTop ? 'Soltar janela do topo' : 'Fixar sempre no topo'}
                aria-pressed={alwaysOnTop}
                className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
                  alwaysOnTop
                    ? 'bg-[#FFDE96]/18 text-[#FFDE96]'
                    : 'text-[#F6FFEA]/70 hover:bg-[#F6FFEA]/10 hover:text-[#F6FFEA]'
                }`}
              >
                {alwaysOnTop ? (
                  <Pin className="h-3.5 w-3.5" />
                ) : (
                  <PinOff className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={handleToggleCompact}
                title={isCompact ? 'Expandir janela' : 'Modo Mini-Hub compacto'}
                aria-pressed={isCompact}
                className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
                  isCompact
                    ? 'bg-[#62C4DA]/18 text-[#62C4DA]'
                    : 'text-[#F6FFEA]/70 hover:bg-[#F6FFEA]/10 hover:text-[#F6FFEA]'
                }`}
              >
                {isCompact ? (
                  <Maximize2 className="h-3.5 w-3.5" />
                ) : (
                  <Minimize2 className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={handleMinimizeToTray}
                title="Minimizar para a bandeja"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[#F6FFEA]/70 transition hover:bg-[#F6FFEA]/10 hover:text-[#F6FFEA]"
              >
                <PanelBottomClose className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Compact live execution badge for narrower viewports */}
      {primaryActive && (
        <div className="flex justify-center lg:hidden">
          <button
            type="button"
            onClick={() => onFocusSkill(primaryActive.id)}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-[#FA855A]/40 bg-[#19171F]/92 px-3 py-1 text-[11px] font-medium text-[#FFDE96] shadow-[0_6px_18px_rgba(0,0,0,0.35)] backdrop-blur-md"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#FA855A] animate-pulse" />
            <span className="max-w-[240px] truncate">
              Em execução: <strong className="text-[#F6FFEA]">{primaryActive.name}</strong>
            </span>
            {activeSkills.length > 1 && (
              <span className="font-mono text-[10px] tabular-nums">+{activeSkills.length - 1}</span>
            )}
          </button>
        </div>
      )}
    </header>
  );
}
