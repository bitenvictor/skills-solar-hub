import { useEffect, useState } from 'react';
import type { Skill, SkillSource } from '../../shared/types';
import { AlertTriangle, CheckCircle2, EyeOff, Orbit, Package } from 'lucide-react';

interface PlanetTooltipProps {
  skill: Skill;
  x: number;
  y: number;
  isRunning: boolean;
  isRecentlyCompleted: boolean;
}

const SOURCE_LABELS: Record<SkillSource, string> = {
  config: 'Config',
  plugin: 'Plugin',
  builtin: 'Nativa',
  local: 'Local',
  custom: 'Custom',
};

const SOURCE_STYLES: Record<SkillSource, string> = {
  config: 'bg-[#FFDE96]/12 text-[#FFDE96] border-[#FFDE96]/25',
  plugin: 'bg-[#62C4DA]/12 text-[#62C4DA] border-[#62C4DA]/25',
  builtin: 'bg-[#9CC4A8]/12 text-[#9CC4A8] border-[#9CC4A8]/25',
  local: 'bg-[#FA855A]/12 text-[#FA855A] border-[#FA855A]/25',
  custom: 'bg-[#D8C7A6]/12 text-[#D8C7A6] border-[#D8C7A6]/25',
};

export function PlanetTooltip({
  skill,
  x,
  y,
  isRunning,
  isRecentlyCompleted,
}: PlanetTooltipProps) {
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const hasIssues = Boolean(skill.issues && skill.issues.length > 0);
  const cardWidth = 296;
  const cardHeight = hasIssues ? 204 : 172;
  const offset = 18;

  let left = x + offset;
  let top = y + offset;

  if (left + cardWidth + 12 > viewport.w) {
    left = Math.max(12, x - cardWidth - offset);
  }
  if (top + cardHeight + 12 > viewport.h) {
    top = Math.max(12, y - cardHeight - offset);
  }

  const trimmedDescription =
    skill.description.length > 140
      ? `${skill.description.slice(0, 137).trimEnd()}...`
      : skill.description;

  return (
    <div
      className="pointer-events-none fixed z-40 w-[296px] rounded-2xl border border-[#F6FFEA]/12 bg-[#19171F]/95 p-3.5 shadow-[0_14px_36px_rgba(0,0,0,0.48)] backdrop-blur-md animate-tooltip-in"
      style={{ left, top }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full border border-[#F6FFEA]/20"
            style={{
              backgroundColor: skill.color,
              opacity: skill.disabled ? 0.45 : 1,
            }}
          />
          <h3 className="truncate text-sm font-semibold text-[#F6FFEA]">{skill.name}</h3>
        </div>
        <span
          className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${SOURCE_STYLES[skill.source]}`}
        >
          {SOURCE_LABELS[skill.source]}
        </span>
      </div>

      {/* Category & Status */}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-full border border-[#F6FFEA]/10 bg-[#F6FFEA]/[0.04] px-2 py-0.5 text-[10px] font-medium text-[#F6FFEA]/80">
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: skill.color }}
          />
          {skill.categoryName}
        </span>

        {skill.pluginName && (
          <span className="inline-flex items-center gap-1 rounded-full border border-[#62C4DA]/20 bg-[#62C4DA]/10 px-2 py-0.5 text-[10px] font-medium text-[#62C4DA]">
            <Package className="h-2.5 w-2.5" />
            {skill.pluginName}
          </span>
        )}

        {skill.disabled ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-[#F6FFEA]/18 bg-[#F6FFEA]/[0.06] px-2 py-0.5 text-[10px] font-medium text-[#F6FFEA]/62">
            <EyeOff className="h-2.5 w-2.5" />
            Desativada
          </span>
        ) : isRunning ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-[#FA855A]/40 bg-[#FA855A]/15 px-2 py-0.5 text-[10px] font-semibold text-[#FFDE96]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#FA855A] animate-pulse" />
            Em execução
          </span>
        ) : isRecentlyCompleted ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-[#9CC4A8]/35 bg-[#9CC4A8]/15 px-2 py-0.5 text-[10px] font-semibold text-[#9CC4A8]">
            <CheckCircle2 className="h-2.5 w-2.5" />
            Concluída
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-[#F6FFEA]/10 bg-[#141318]/70 px-2 py-0.5 text-[10px] font-medium text-[#F6FFEA]/58">
            <Orbit className="h-2.5 w-2.5" />
            Orbital
          </span>
        )}
      </div>

      {/* Issue warning line */}
      {hasIssues && skill.issues && (
        <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-[#C93638]/40 bg-[#C93638]/12 px-2 py-1.5 text-[10.5px] leading-snug text-[#F6FFEA]/90">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-[#C93638]" />
          <span className="line-clamp-2">{skill.issues[0].message}</span>
        </div>
      )}

      {/* Description */}
      <p className="mt-2.5 line-clamp-3 text-xs leading-relaxed text-[#F6FFEA]/75">
        {trimmedDescription || 'Sem descrição disponível.'}
      </p>

      {/* Footer cue */}
      <div className="mt-2.5 flex items-center justify-between border-t border-[#F6FFEA]/10 pt-2 text-[10px] text-[#F6FFEA]/52">
        <span>Clique para ver detalhes</span>
        {skill.useCount > 0 && (
          <span className="font-mono tabular-nums text-[#F6FFEA]/72">
            {skill.useCount} {skill.useCount === 1 ? 'uso' : 'usos'}
          </span>
        )}
      </div>
    </div>
  );
}
