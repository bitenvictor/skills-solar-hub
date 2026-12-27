import { useEffect, useMemo, useState } from 'react';
import type {
  AgentProfile,
  AgentSource,
  AgentSunStyle,
  SunFillMode,
  SunGradientOrigin,
} from '../../shared/types';
import {
  X,
  Plus,
  Trash2,
  FolderPlus,
  FolderCheck,
  FolderX,
  Check,
  Sparkles,
  Bot,
  Cpu,
  Compass,
  Orbit,
  Layers,
  Terminal,
  Wand2,
  Save,
  HelpCircle,
  type LucideIcon,
} from 'lucide-react';

export const EDITORIAL_SWATCHES = [
  { hex: '#FFDE96', label: 'Soft Peach' },
  { hex: '#FA855A', label: 'Coral Glow' },
  { hex: '#C93638', label: 'Tomato Jam' },
  { hex: '#62C4DA', label: 'Sky Blue' },
  { hex: '#9CC4A8', label: 'Sage Mist' },
  { hex: '#E8A87C', label: 'Warm Apricot' },
  { hex: '#D47272', label: 'Dusty Clay' },
  { hex: '#D8C7A6', label: 'Warm Sand' },
  { hex: '#7CA5B8', label: 'Slate Cerulean' },
] as const;

export const AGENT_ICON_OPTIONS = [
  'Sparkles',
  'Bot',
  'Cpu',
  'Compass',
  'Orbit',
  'Layers',
  'Terminal',
  'Wand2',
] as const;

export const AGENT_ICON_MAP: Record<string, LucideIcon> = {
  Sparkles,
  Bot,
  Cpu,
  Compass,
  Orbit,
  Layers,
  Terminal,
  Wand2,
};

export function AgentIcon({
  name,
  className = 'h-4 w-4',
  style,
}: {
  name?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const Icon = (name && AGENT_ICON_MAP[name]) || Sparkles;
  return <Icon className={className} style={style} />;
}

interface AgentManagerModalProps {
  open: boolean;
  agents: AgentProfile[];
  activeAgentId: string;
  detectedSources: AgentSource[];
  initialSelectedAgentId?: string | null;
  initialCreateMode?: boolean;
  onClose: () => void;
  onActivateAgent: (id: string) => Promise<void>;
  onCreateAgent: (payload: {
    name: string;
    accentColor: string;
    icon: string;
    sunStyle?: AgentSunStyle;
    sources?: AgentSource[];
  }) => Promise<AgentProfile>;
  onUpdateAgent: (
    id: string,
    patch: Partial<Pick<AgentProfile, 'name' | 'accentColor' | 'icon' | 'sunStyle' | 'sources'>>
  ) => Promise<void>;
  onDeleteAgent: (id: string) => Promise<void>;
  onOpenHelp?: () => void;
  onError: (message: string) => void;
  onSuccess: (message: string) => void;
}

const GRADIENT_ORIGIN_OPTIONS: Array<{
  id: SunGradientOrigin;
  label: string;
  css: string;
}> = [
  { id: 'top-left', label: 'Topo-Esq', css: '26% 26%' },
  { id: 'top', label: 'Topo', css: '50% 18%' },
  { id: 'top-right', label: 'Topo-Dir', css: '74% 26%' },
  { id: 'center', label: 'Centro', css: '50% 50%' },
  { id: 'bottom-left', label: 'Base-Esq', css: '26% 74%' },
  { id: 'bottom-right', label: 'Base-Dir', css: '74% 74%' },
];

function getContrastIconHex(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6 && clean.length !== 3) return '#141318';
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5 ? '#141318' : '#F6FFEA';
}

function normalizePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

export function AgentManagerModal({
  open,
  agents,
  activeAgentId,
  detectedSources,
  initialSelectedAgentId,
  initialCreateMode = false,
  onClose,
  onActivateAgent,
  onCreateAgent,
  onUpdateAgent,
  onDeleteAgent,
  onOpenHelp,
  onError,
  onSuccess,
}: AgentManagerModalProps) {
  const [selectedId, setSelectedId] = useState<string>('');
  const [isCreating, setIsCreating] = useState(false);

  const [name, setName] = useState('');
  const [accentColor, setAccentColor] = useState<string>('#62C4DA');
  const [sunMode, setSunMode] = useState<SunFillMode>('solid');
  const [secondaryColor, setSecondaryColor] = useState<string>('#9CC4A8');
  const [gradientOrigin, setGradientOrigin] = useState<SunGradientOrigin>('top-left');
  const [icon, setIcon] = useState<string>('Sparkles');
  const [sources, setSources] = useState<AgentSource[]>([]);

  const [manualPath, setManualPath] = useState('');
  const [manualLabel, setManualLabel] = useState('');
  const [showManualInput, setShowManualInput] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const selectedAgent = useMemo(
    () => agents.find((a) => a.id === selectedId) ?? null,
    [agents, selectedId]
  );

  // Sync editor when opening modal or changing mode
  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    setShowManualInput(false);
    setManualPath('');
    setManualLabel('');

    if (initialCreateMode) {
      setIsCreating(true);
      setSelectedId('');
      setName('');
      setAccentColor('#62C4DA');
      setSunMode('solid');
      setSecondaryColor('#9CC4A8');
      setGradientOrigin('top-left');
      setIcon('Bot');
      setSources([]);
      return;
    }

    const targetId =
      (initialSelectedAgentId && agents.some((a) => a.id === initialSelectedAgentId)
        ? initialSelectedAgentId
        : null) ??
      (agents.some((a) => a.id === activeAgentId) ? activeAgentId : agents[0]?.id ?? '');

    setIsCreating(false);
    setSelectedId(targetId);
  }, [open, initialCreateMode, initialSelectedAgentId, activeAgentId, agents]);

  // Populate form fields whenever selected existing agent changes
  useEffect(() => {
    if (!open || isCreating) return;
    if (!selectedAgent) return;
    setName(selectedAgent.name);
    setAccentColor(selectedAgent.sunStyle?.primaryColor ?? selectedAgent.accentColor);
    setSunMode(selectedAgent.sunStyle?.mode ?? 'solid');
    setSecondaryColor(selectedAgent.sunStyle?.secondaryColor ?? selectedAgent.accentColor);
    setGradientOrigin(selectedAgent.sunStyle?.gradientOrigin ?? 'top-left');
    setIcon(selectedAgent.icon);
    setSources(selectedAgent.sources.map((s) => ({ ...s })));
    setConfirmDelete(false);
  }, [open, isCreating, selectedAgent?.id]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  const linkedPathSet = useMemo(() => {
    return new Set(sources.map((s) => normalizePath(s.path)));
  }, [sources]);

  if (!open) return null;

  const startNewAgent = () => {
    setIsCreating(true);
    setSelectedId('');
    setName('');
    setAccentColor('#62C4DA');
    setSunMode('solid');
    setSecondaryColor('#9CC4A8');
    setGradientOrigin('top-left');
    setIcon('Bot');
    setSources([]);
    setConfirmDelete(false);
  };

  const selectExisting = (id: string) => {
    setIsCreating(false);
    setSelectedId(id);
    setConfirmDelete(false);
  };

  const toggleSourceEnabled = (sourceId: string) => {
    setSources((prev) =>
      prev.map((s) => (s.id === sourceId ? { ...s, enabled: !s.enabled } : s))
    );
  };

  const removeSource = (sourceId: string) => {
    setSources((prev) => prev.filter((s) => s.id !== sourceId));
  };

  const linkDetectedSource = (detected: AgentSource) => {
    if (linkedPathSet.has(normalizePath(detected.path))) return;
    setSources((prev) => [
      ...prev,
      {
        ...detected,
        enabled: true,
      },
    ]);
  };

  const addCustomFolderPath = (folderPath: string, customLabel?: string) => {
    const trimmed = folderPath.trim();
    if (!trimmed) return;
    if (linkedPathSet.has(normalizePath(trimmed))) {
      onError('Esta pasta já está vinculada a este agente.');
      return;
    }
    const baseName =
      trimmed.replace(/\\/g, '/').replace(/\/+$/, '').split('/').pop() || 'Pasta';
    const id = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    setSources((prev) => [
      ...prev,
      {
        id,
        label: customLabel?.trim() || baseName,
        path: trimmed,
        kind: 'custom',
        enabled: true,
        exists: true,
      },
    ]);
    setManualPath('');
    setManualLabel('');
    setShowManualInput(false);
  };

  const handlePickFolder = async () => {
    const picker = window.desktopHub?.pickFolder;
    if (picker) {
      try {
        const chosen = await picker();
        if (chosen) {
          addCustomFolderPath(chosen);
        }
      } catch (err) {
        onError(
          err instanceof Error ? err.message : 'Não foi possível abrir o seletor de pastas.'
        );
      }
    } else {
      setShowManualInput((prev) => !prev);
    }
  };

  const handleSave = async () => {
    const cleanName = name.trim();
    if (!cleanName) {
      onError('Informe um nome para o agente.');
      return;
    }
    setIsSaving(true);
    const sunStyle: AgentSunStyle = {
      mode: sunMode,
      primaryColor: accentColor,
      secondaryColor: sunMode === 'gradient' ? secondaryColor : accentColor,
      gradientOrigin,
    };
    try {
      if (isCreating) {
        const created = await onCreateAgent({
          name: cleanName,
          accentColor,
          icon,
          sunStyle,
          sources,
        });
        await onActivateAgent(created.id);
        setIsCreating(false);
        setSelectedId(created.id);
        onSuccess(`Agente "${created.name}" criado e ativado.`);
      } else if (selectedAgent) {
        await onUpdateAgent(selectedAgent.id, {
          name: cleanName,
          accentColor,
          icon,
          sunStyle,
          sources,
        });
        onSuccess(`Agente "${cleanName}" atualizado.`);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao salvar agente.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedAgent) return;
    setIsSaving(true);
    try {
      await onDeleteAgent(selectedAgent.id);
      onSuccess(
        agents.length === 1
          ? `Agente "${selectedAgent.name}" excluído. Retornando à tela inicial.`
          : `Agente "${selectedAgent.name}" excluído.`
      );
      setConfirmDelete(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Erro ao excluir agente.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Gerenciar Agentes e Fontes"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Panel */}
      <div className="relative z-10 flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#F6FFEA]/12 bg-[#19171F] shadow-[0_24px_64px_rgba(0,0,0,0.62)] animate-tooltip-in">
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-[#F6FFEA]/10 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-[#F6FFEA]">
              Gerenciar Agentes &amp; Fontes
            </h2>
            <p className="mt-0.5 text-[11px] text-[#F6FFEA]/52">
              Configure perfis independentes e vincule diretórios locais de skills.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            title="Fechar (Esc)"
            className="rounded-xl border border-[#F6FFEA]/10 bg-[#F6FFEA]/[0.04] p-1.5 text-[#F6FFEA]/62 transition hover:border-[#F6FFEA]/22 hover:text-[#F6FFEA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Left column: Agent list */}
          <div className="flex shrink-0 flex-col border-b border-[#F6FFEA]/10 bg-[#141318]/55 md:w-60 md:border-b-0 md:border-r">
            <div className="custom-scrollbar flex-1 space-y-1 overflow-y-auto p-3">
              {agents.map((agent) => {
                const isSelected = !isCreating && selectedId === agent.id;
                const isActive = agent.id === activeAgentId;
                return (
                  <button
                    key={agent.id}
                    type="button"
                    onClick={() => selectExisting(agent.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                      isSelected
                        ? 'border-[#F6FFEA]/18 bg-[#F6FFEA]/[0.08] text-[#F6FFEA]'
                        : 'border-transparent text-[#F6FFEA]/70 hover:bg-[#F6FFEA]/[0.04] hover:text-[#F6FFEA]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[#F6FFEA]/12 bg-[#141318]"
                        style={{ color: agent.accentColor }}
                      >
                        <AgentIcon name={agent.icon} className="h-3.5 w-3.5" />
                      </span>
                      <span className="truncate font-medium">{agent.name}</span>
                    </span>
                    {isActive && (
                      <span
                        className="shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider"
                        style={{
                          backgroundColor: `${agent.accentColor}22`,
                          color: agent.accentColor,
                        }}
                      >
                        Ativo
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="border-t border-[#F6FFEA]/10 p-3">
              <button
                type="button"
                onClick={startNewAgent}
                className={`flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                  isCreating
                    ? 'border-[#FFDE96]/45 bg-[#FFDE96]/14 text-[#FFDE96]'
                    : 'border-[#F6FFEA]/12 bg-[#F6FFEA]/[0.04] text-[#F6FFEA]/82 hover:border-[#FFDE96]/35 hover:text-[#FFDE96]'
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                Novo Agente
              </button>
            </div>
          </div>

          {/* Right column: Editor */}
          <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto p-5">
            {/* Name & Preview */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#F6FFEA]/15 bg-[#141318]">
                <div
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-[#F6FFEA]/18"
                  style={{
                    background:
                      sunMode === 'gradient'
                        ? `radial-gradient(circle at ${
                            GRADIENT_ORIGIN_OPTIONS.find((o) => o.id === gradientOrigin)?.css ??
                            '26% 26%'
                          }, ${accentColor} 0%, ${secondaryColor} 100%)`
                        : accentColor,
                    color: getContrastIconHex(accentColor),
                  }}
                >
                  <AgentIcon name={icon} className="h-4 w-4" />
                </div>
              </div>
              <div className="flex-1">
                <label className="mb-1 block text-[11px] font-medium text-[#F6FFEA]/62">
                  Nome do agente
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Claude Code, Codex Local, Pesquisador..."
                  className="w-full rounded-xl border border-[#F6FFEA]/12 bg-[#141318] px-3 py-2 text-sm text-[#F6FFEA] placeholder-[#F6FFEA]/35 outline-none transition focus:border-[#FFDE96]/55"
                />
              </div>
              {!isCreating && selectedAgent && selectedAgent.id !== activeAgentId && (
                <button
                  type="button"
                  onClick={() => onActivateAgent(selectedAgent.id)}
                  className="inline-flex h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#9CC4A8]/35 bg-[#9CC4A8]/12 px-3 text-xs font-medium text-[#9CC4A8] transition hover:border-[#9CC4A8]/60 hover:bg-[#9CC4A8]/20"
                >
                  <Check className="h-3.5 w-3.5" />
                  Ativar agora
                </button>
              )}
            </div>

            {/* Sun visual customization: Solid / 2-color Gradient + Free Colors + Focal Origin + Icon */}
            <div className="space-y-3 rounded-xl border border-[#F6FFEA]/10 bg-[#141318]/45 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#F6FFEA]/75">
                  Aparência do Sol central
                </span>
                <div className="inline-flex rounded-lg border border-[#F6FFEA]/10 bg-[#19171F] p-0.5 text-[10.5px]">
                  <button
                    type="button"
                    onClick={() => setSunMode('solid')}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      sunMode === 'solid'
                        ? 'bg-[#F6FFEA]/12 text-[#F6FFEA]'
                        : 'text-[#F6FFEA]/55 hover:text-[#F6FFEA]'
                    }`}
                  >
                    Cor sólida
                  </button>
                  <button
                    type="button"
                    onClick={() => setSunMode('gradient')}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      sunMode === 'gradient'
                        ? 'bg-[#F6FFEA]/12 text-[#F6FFEA]'
                        : 'text-[#F6FFEA]/55 hover:text-[#F6FFEA]'
                    }`}
                  >
                    Degradê (2 cores)
                  </button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {/* Primary color */}
                <div className="space-y-1.5">
                  <span className="block text-[10.5px] font-medium text-[#F6FFEA]/58">
                    {sunMode === 'gradient' ? 'Cor principal (ponto focal)' : 'Cor da esfera'}
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="relative h-8 w-8 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-[#F6FFEA]/20">
                      <input
                        type="color"
                        value={/^#[0-9a-fA-F]{6}$/.test(accentColor) ? accentColor : '#62C4DA'}
                        onChange={(e) => setAccentColor(e.target.value.toUpperCase())}
                        className="absolute -inset-1 h-10 w-10 cursor-pointer border-0 bg-transparent p-0"
                        aria-label="Escolher cor principal"
                      />
                    </label>
                    <input
                      type="text"
                      value={accentColor}
                      onChange={(e) => setAccentColor(e.target.value)}
                      placeholder="#62C4DA"
                      className="w-24 rounded-lg border border-[#F6FFEA]/12 bg-[#19171F] px-2.5 py-1.5 font-mono text-[11px] uppercase text-[#F6FFEA] outline-none focus:border-[#FFDE96]/55"
                    />
                  </div>
                  <div className="grid grid-cols-9 gap-1 pt-0.5">
                    {EDITORIAL_SWATCHES.map((swatch) => {
                      const active = accentColor.toLowerCase() === swatch.hex.toLowerCase();
                      return (
                        <button
                          key={`p-${swatch.hex}`}
                          type="button"
                          onClick={() => setAccentColor(swatch.hex)}
                          title={swatch.label}
                          className={`aspect-square w-full max-w-[24px] rounded-full border transition ${
                            active
                              ? 'scale-110 border-[#F6FFEA] ring-2 ring-[#F6FFEA]/30'
                              : 'border-[#F6FFEA]/18 opacity-85 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: swatch.hex }}
                        />
                      );
                    })}
                  </div>
                </div>

                {/* Secondary color (gradient mode) or Icon selector */}
                {sunMode === 'gradient' ? (
                  <div className="space-y-1.5">
                    <span className="block text-[10.5px] font-medium text-[#F6FFEA]/58">
                      Cor secundária (borda)
                    </span>
                    <div className="flex items-center gap-2">
                      <label className="relative h-8 w-8 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-[#F6FFEA]/20">
                        <input
                          type="color"
                          value={
                            /^#[0-9a-fA-F]{6}$/.test(secondaryColor) ? secondaryColor : '#9CC4A8'
                          }
                          onChange={(e) => setSecondaryColor(e.target.value.toUpperCase())}
                          className="absolute -inset-1 h-10 w-10 cursor-pointer border-0 bg-transparent p-0"
                          aria-label="Escolher cor secundária"
                        />
                      </label>
                      <input
                        type="text"
                        value={secondaryColor}
                        onChange={(e) => setSecondaryColor(e.target.value)}
                        placeholder="#9CC4A8"
                        className="w-24 rounded-lg border border-[#F6FFEA]/12 bg-[#19171F] px-2.5 py-1.5 font-mono text-[11px] uppercase text-[#F6FFEA] outline-none focus:border-[#FFDE96]/55"
                      />
                    </div>
                    <div className="grid grid-cols-9 gap-1 pt-0.5">
                      {EDITORIAL_SWATCHES.map((swatch) => {
                        const active = secondaryColor.toLowerCase() === swatch.hex.toLowerCase();
                        return (
                          <button
                            key={`s-${swatch.hex}`}
                            type="button"
                            onClick={() => setSecondaryColor(swatch.hex)}
                            title={swatch.label}
                            className={`aspect-square w-full max-w-[24px] rounded-full border transition ${
                              active
                                ? 'scale-110 border-[#F6FFEA] ring-2 ring-[#F6FFEA]/30'
                                : 'border-[#F6FFEA]/18 opacity-85 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: swatch.hex }}
                          />
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div>
                    <span className="mb-1.5 block text-[10.5px] font-medium text-[#F6FFEA]/58">
                      Ícone do Sol central
                    </span>
                    <div className="grid grid-cols-8 gap-1">
                      {AGENT_ICON_OPTIONS.map((iconName) => {
                        const active = icon === iconName;
                        return (
                          <button
                            key={iconName}
                            type="button"
                            onClick={() => setIcon(iconName)}
                            title={iconName}
                            className={`flex h-8 w-full items-center justify-center rounded-xl border transition ${
                              active
                                ? 'border-[#F6FFEA]/45 bg-[#F6FFEA]/12 text-[#F6FFEA]'
                                : 'border-[#F6FFEA]/10 bg-[#19171F] text-[#F6FFEA]/55 hover:border-[#F6FFEA]/25 hover:text-[#F6FFEA]'
                            }`}
                          >
                            <AgentIcon name={iconName} className="h-3.5 w-3.5" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Extra row in gradient mode: Focal position + Icon selector */}
              {sunMode === 'gradient' && (
                <div className="grid gap-3 border-t border-[#F6FFEA]/[0.07] pt-3 sm:grid-cols-2">
                  <div>
                    <span className="mb-1.5 block text-[10.5px] font-medium text-[#F6FFEA]/58">
                      Ponto do degradê na esfera
                    </span>
                    <div className="grid grid-cols-3 gap-1">
                      {GRADIENT_ORIGIN_OPTIONS.map((opt) => {
                        const active = gradientOrigin === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setGradientOrigin(opt.id)}
                            className={`rounded-lg border px-2 py-1 text-[10px] font-medium transition ${
                              active
                                ? 'border-[#FFDE96]/45 bg-[#FFDE96]/14 text-[#FFDE96]'
                                : 'border-[#F6FFEA]/10 bg-[#19171F] text-[#F6FFEA]/62 hover:border-[#F6FFEA]/22 hover:text-[#F6FFEA]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <span className="mb-1.5 block text-[10.5px] font-medium text-[#F6FFEA]/58">
                      Ícone do Sol central
                    </span>
                    <div className="grid grid-cols-8 gap-1">
                      {AGENT_ICON_OPTIONS.map((iconName) => {
                        const active = icon === iconName;
                        return (
                          <button
                            key={iconName}
                            type="button"
                            onClick={() => setIcon(iconName)}
                            title={iconName}
                            className={`flex h-8 w-full items-center justify-center rounded-xl border transition ${
                              active
                                ? 'border-[#F6FFEA]/45 bg-[#F6FFEA]/12 text-[#F6FFEA]'
                                : 'border-[#F6FFEA]/10 bg-[#19171F] text-[#F6FFEA]/55 hover:border-[#F6FFEA]/25 hover:text-[#F6FFEA]'
                            }`}
                          >
                            <AgentIcon name={iconName} className="h-3.5 w-3.5" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Linked Sources */}
            <div className="space-y-2.5 border-t border-[#F6FFEA]/10 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-[#F6FFEA]">
                    Fontes &amp; diretórios vinculados
                  </h3>
                  <p className="text-[11px] text-[#F6FFEA]/48">
                    Ative ou desative pastas sem removê-las do agente.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {onOpenHelp && (
                    <button
                      type="button"
                      onClick={onOpenHelp}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#F6FFEA]/12 bg-[#F6FFEA]/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-[#62C4DA] transition hover:border-[#62C4DA]/45 hover:bg-[#62C4DA]/12"
                    >
                      <HelpCircle className="h-3.5 w-3.5" />
                      Ver guia de caminhos
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handlePickFolder}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#FFDE96]/35 bg-[#FFDE96]/12 px-2.5 py-1.5 text-[11px] font-medium text-[#FFDE96] transition hover:border-[#FFDE96]/60 hover:bg-[#FFDE96]/20"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                    Adicionar pasta...
                  </button>
                </div>
              </div>

              {showManualInput && (
                <div className="flex flex-col gap-2 rounded-xl border border-[#F6FFEA]/12 bg-[#141318]/80 p-3 sm:flex-row">
                  <input
                    type="text"
                    value={manualLabel}
                    onChange={(e) => setManualLabel(e.target.value)}
                    placeholder="Rótulo (opcional)"
                    className="rounded-lg border border-[#F6FFEA]/10 bg-[#19171F] px-2.5 py-1.5 text-xs text-[#F6FFEA] placeholder-[#F6FFEA]/35 outline-none focus:border-[#FFDE96]/45 sm:w-36"
                  />
                  <input
                    type="text"
                    value={manualPath}
                    onChange={(e) => setManualPath(e.target.value)}
                    placeholder="C:\caminho\para\skills"
                    className="flex-1 rounded-lg border border-[#F6FFEA]/10 bg-[#19171F] px-2.5 py-1.5 font-mono text-xs text-[#F6FFEA] placeholder-[#F6FFEA]/35 outline-none focus:border-[#FFDE96]/45"
                  />
                  <button
                    type="button"
                    onClick={() => addCustomFolderPath(manualPath, manualLabel)}
                    className="rounded-lg border border-[#9CC4A8]/40 bg-[#9CC4A8]/15 px-3 py-1.5 text-xs font-medium text-[#9CC4A8] transition hover:bg-[#9CC4A8]/25"
                  >
                    Vincular
                  </button>
                </div>
              )}

              {sources.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#F6FFEA]/12 bg-[#141318]/45 px-4 py-4 text-center text-xs text-[#F6FFEA]/48">
                  Nenhuma fonte vinculada ainda. Vincule uma pasta detectada abaixo ou adicione um caminho manual.
                </div>
              ) : (
                <ul className="space-y-1.5">
                  {sources.map((src) => (
                    <li
                      key={src.id}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2 transition ${
                        src.enabled
                          ? 'border-[#F6FFEA]/12 bg-[#141318]/75'
                          : 'border-[#F6FFEA]/[0.06] bg-[#141318]/35 opacity-60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleSourceEnabled(src.id)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        title={src.enabled ? 'Desativar fonte' : 'Ativar fonte'}
                      >
                        <span
                          className={`flex h-4 w-7 shrink-0 items-center rounded-full border p-0.5 transition ${
                            src.enabled
                              ? 'justify-end border-[#9CC4A8]/50 bg-[#9CC4A8]/25'
                              : 'justify-start border-[#F6FFEA]/15 bg-[#19171F]'
                          }`}
                        >
                          <span
                            className={`h-2.5 w-2.5 rounded-full transition ${
                              src.enabled ? 'bg-[#9CC4A8]' : 'bg-[#F6FFEA]/35'
                            }`}
                          />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-medium text-[#F6FFEA]">
                              {src.label}
                            </span>
                            <span className="rounded bg-[#F6FFEA]/[0.06] px-1 py-0.2 text-[9px] uppercase tracking-wider text-[#F6FFEA]/50">
                              {src.kind}
                            </span>
                          </div>
                          <div className="truncate font-mono text-[10px] text-[#F6FFEA]/45">
                            {src.path}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => removeSource(src.id)}
                        title="Remover vínculo"
                        className="rounded-lg p-1.5 text-[#F6FFEA]/42 transition hover:bg-[#C93638]/15 hover:text-[#FA855A]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Detected on PC */}
            {detectedSources.length > 0 && (
              <div className="space-y-2 border-t border-[#F6FFEA]/10 pt-4">
                <h3 className="text-xs font-semibold text-[#F6FFEA]/82">
                  Detectadas no PC
                </h3>
                <ul className="grid gap-1.5 sm:grid-cols-2">
                  {detectedSources.map((det) => {
                    const alreadyLinked = linkedPathSet.has(normalizePath(det.path));
                    return (
                      <li
                        key={det.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#F6FFEA]/10 bg-[#141318]/55 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {det.exists ? (
                              <FolderCheck className="h-3.5 w-3.5 shrink-0 text-[#9CC4A8]" />
                            ) : (
                              <FolderX className="h-3.5 w-3.5 shrink-0 text-[#F6FFEA]/30" />
                            )}
                            <span className="truncate text-[11px] font-medium text-[#F6FFEA]/85">
                              {det.label}
                            </span>
                          </div>
                          <div className="truncate font-mono text-[9.5px] text-[#F6FFEA]/42">
                            {det.path}
                          </div>
                        </div>

                        {alreadyLinked ? (
                          <span className="shrink-0 rounded-md bg-[#F6FFEA]/[0.06] px-2 py-0.5 text-[10px] text-[#F6FFEA]/48">
                            Vinculada
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => linkDetectedSource(det)}
                            className="shrink-0 rounded-lg border border-[#F6FFEA]/14 bg-[#F6FFEA]/[0.05] px-2 py-1 text-[10px] font-medium text-[#FFDE96] transition hover:border-[#FFDE96]/45 hover:bg-[#FFDE96]/14"
                          >
                            + Vincular
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F6FFEA]/10 bg-[#141318]/65 px-5 py-3">
          <div>
            {!isCreating && selectedAgent && (
              confirmDelete ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] text-[#FA855A]">
                    {agents.length === 1
                      ? `Excluir "${selectedAgent.name}" e voltar à tela inicial?`
                      : `Excluir "${selectedAgent.name}"?`}
                  </span>
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={isSaving}
                    className="rounded-lg border border-[#C93638]/55 bg-[#C93638]/25 px-2.5 py-1 text-[11px] font-medium text-[#F6FFEA] transition hover:bg-[#C93638]/40 disabled:opacity-50"
                  >
                    Confirmar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="rounded-lg px-2 py-1 text-[11px] text-[#F6FFEA]/60 hover:text-[#F6FFEA]"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#C93638]/30 px-2.5 py-1.5 text-xs text-[#FA855A] transition hover:border-[#C93638]/60 hover:bg-[#C93638]/14"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Excluir Agente
                </button>
              )
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#F6FFEA]/12 px-3.5 py-1.5 text-xs font-medium text-[#F6FFEA]/72 transition hover:border-[#F6FFEA]/25 hover:text-[#F6FFEA]"
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#FFDE96]/45 bg-[#FFDE96]/16 px-4 py-1.5 text-xs font-semibold text-[#FFDE96] transition hover:border-[#FFDE96]/70 hover:bg-[#FFDE96]/25 hover:text-[#F6FFEA] disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              {isCreating ? 'Criar Agente' : 'Salvar Alterações'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
