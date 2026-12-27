import { useState } from 'react';
import type { AgentPreset } from '../../shared/types';
import { AgentIcon } from './AgentManagerModal';
import {
  ArrowRight,
  FolderCheck,
  FolderX,
  HelpCircle,
  Loader2,
  Plus,
} from 'lucide-react';

interface WelcomeOnboardingProps {
  presets: AgentPreset[];
  onImportPreset: (presetId: string) => Promise<void>;
  onCreateCustom: () => void;
  onOpenHelp: () => void;
}

export function WelcomeOnboarding({
  presets,
  onImportPreset,
  onCreateCustom,
  onOpenHelp,
}: WelcomeOnboardingProps) {
  const [importingId, setImportingId] = useState<string | null>(null);

  const handleImport = async (presetId: string) => {
    setImportingId(presetId);
    try {
      await onImportPreset(presetId);
    } finally {
      setImportingId((prev) => (prev === presetId ? null : prev));
    }
  };

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center overflow-y-auto px-4 pb-8 pt-20 md:left-56">
      <div className="w-full max-w-2xl rounded-2xl border border-[#F6FFEA]/12 bg-[#19171F] p-6 shadow-[0_24px_64px_rgba(0,0,0,0.52)] animate-tooltip-in sm:p-7">
        {/* Emblem & Heading */}
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#FFDE96]/28 bg-[#FFDE96]/10">
            <svg viewBox="0 0 24 24" className="h-7 w-7" aria-hidden="true">
              <circle cx="12" cy="12" r="4.4" fill="#FFDE96" />
              <ellipse
                cx="12"
                cy="12"
                rx="9.5"
                ry="3.8"
                fill="none"
                stroke="#F6FFEA"
                strokeWidth="1.2"
                strokeOpacity="0.6"
                transform="rotate(-22 12 12)"
              />
              <circle cx="19.2" cy="9" r="1.5" fill="#FA855A" />
            </svg>
          </div>
          <div>
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#F6FFEA] sm:text-xl">
              Bem-vindo ao Skills Solar Hub
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#F6FFEA]/66">
              Sua instalação começa zerada. Importe um agente detectado abaixo ou crie o seu — tudo fica salvo localmente em{' '}
              <code className="rounded bg-[#F6FFEA]/[0.07] px-1.5 py-0.5 font-mono text-[10.5px] text-[#FFDE96]">
                ~/.skills-solar-hub/config.json
              </code>
              .
            </p>
          </div>
        </div>

        {/* 2x2 Presets Grid */}
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          {presets.map((preset) => {
            const existingCount = preset.sources.filter((s) => s.exists).length;
            const isBusy = importingId === preset.id;
            return (
              <div
                key={preset.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-[#F6FFEA]/10 bg-[#141318] p-4 transition hover:border-[#F6FFEA]/22"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#F6FFEA]/12 bg-[#19171F]"
                        style={{ color: preset.accentColor }}
                      >
                        <AgentIcon name={preset.icon} className="h-4.5 w-4.5" />
                      </span>
                      <div>
                        <h3 className="text-sm font-semibold text-[#F6FFEA]">
                          {preset.name}
                        </h3>
                        <div className="mt-0.5 flex items-center gap-1 text-[10.5px]">
                          {preset.detected ? (
                            <>
                              <FolderCheck className="h-3 w-3 text-[#9CC4A8]" />
                              <span className="font-medium text-[#9CC4A8]">
                                Detectado no PC ({existingCount}{' '}
                                {existingCount === 1 ? 'pasta' : 'pastas'})
                              </span>
                            </>
                          ) : (
                            <>
                              <FolderX className="h-3 w-3 text-[#F6FFEA]/38" />
                              <span className="text-[#F6FFEA]/48">
                                Pasta não encontrada
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                  <p className="mt-2.5 text-[11.5px] leading-relaxed text-[#F6FFEA]/62">
                    {preset.description}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleImport(preset.id)}
                  disabled={importingId !== null}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-55"
                  style={{
                    borderColor: preset.detected
                      ? `${preset.accentColor}66`
                      : 'rgba(246, 255, 234, 0.14)',
                    backgroundColor: preset.detected
                      ? `${preset.accentColor}1C`
                      : 'rgba(246, 255, 234, 0.04)',
                    color: preset.detected ? preset.accentColor : 'rgba(246, 255, 234, 0.8)',
                  }}
                >
                  {isBusy ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Importando...
                    </>
                  ) : (
                    <>
                      Importar
                      <ArrowRight className="h-3.5 w-3.5" />
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>

        {/* Bottom actions */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#F6FFEA]/10 pt-4">
          <button
            type="button"
            onClick={onCreateCustom}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#FFDE96]/40 bg-[#FFDE96]/14 px-3.5 py-2 text-xs font-semibold text-[#FFDE96] transition hover:border-[#FFDE96]/70 hover:bg-[#FFDE96]/22 hover:text-[#F6FFEA]"
          >
            <Plus className="h-3.5 w-3.5" />
            Criar agente personalizado
          </button>

          <button
            type="button"
            onClick={onOpenHelp}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#F6FFEA]/12 bg-[#F6FFEA]/[0.04] px-3.5 py-2 text-xs font-medium text-[#F6FFEA]/78 transition hover:border-[#F6FFEA]/25 hover:text-[#F6FFEA]"
          >
            <HelpCircle className="h-3.5 w-3.5 text-[#62C4DA]" />
            Ajuda: como adicionar agentes
          </button>
        </div>
      </div>
    </div>
  );
}
