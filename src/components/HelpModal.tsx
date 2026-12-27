import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  EyeOff,
  FolderOpen,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
}

type HelpTab = 'brands' | 'generic' | 'safety';

const YAML_EXAMPLE = `---
name: minha-skill
description: Resume PRs e aponta riscos de regressão antes do merge.
---

# Minha Skill

Instruções claras que o agente deve seguir ao executar esta tarefa.`;

const BRAND_CARDS = [
  {
    name: 'Antigravity',
    color: '#FFDE96',
    paths: [
      '~/.gemini/config/skills',
      '~/.gemini/config/plugins',
      '~/.gemini/antigravity/builtin/skills',
    ],
    formats: 'Pastas com SKILL.md (variantes builtin duplicadas como swarm são consolidadas automaticamente).',
  },
  {
    name: 'Claude Code',
    color: '#FA855A',
    paths: ['~/.claude/skills', '~/.claude/commands/*.md', '~/.claude/CLAUDE.md'],
    formats: 'Pastas com SKILL.md, comandos Markdown em commands/ e arquivo CLAUDE.md.',
  },
  {
    name: 'ChatGPT / Codex',
    color: '#9CC4A8',
    paths: ['~/.codex/skills', '~/.codex/AGENTS.md'],
    formats: 'Pastas com SKILL.md e arquivo de instruções AGENTS.md.',
  },
  {
    name: 'Cursor',
    color: '#62C4DA',
    paths: ['~/.cursor/skills', '~/.cursor/rules/*.mdc', '.cursorrules'],
    formats: 'Pastas com SKILL.md, regras .mdc/.md em rules/ e arquivo .cursorrules.',
  },
  {
    name: 'Windsurf & Copilot',
    color: '#7CA5B8',
    paths: ['.windsurfrules', 'copilot-instructions.md', '*.instructions.md'],
    formats: 'Arquivos isolados de instrução são reconhecidos automaticamente como fileKind: "file".',
  },
] as const;

export function HelpModal({ open, onClose }: HelpModalProps) {
  const [tab, setTab] = useState<HelpTab>('brands');
  const [copiedExample, setCopiedExample] = useState(false);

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

  if (!open) return null;

  const handleCopyExample = async () => {
    try {
      await navigator.clipboard.writeText(YAML_EXAMPLE);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = YAML_EXAMPLE;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedExample(true);
    window.setTimeout(() => setCopiedExample(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Ajuda e guia de configuração"
    >
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#F6FFEA]/12 bg-[#19171F] shadow-[0_24px_64px_rgba(0,0,0,0.68)] animate-tooltip-in">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#F6FFEA]/10 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-[#F6FFEA]">
              Ajuda — Agentes, Caminhos &amp; Segurança
            </h2>
            <p className="mt-0.5 text-[11px] text-[#F6FFEA]/54">
              Como conectar qualquer ferramenta de IA e gerenciar suas skills com segurança.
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

        {/* Tabs */}
        <div className="flex items-center gap-1.5 border-b border-[#F6FFEA]/10 bg-[#141318]/65 px-5 py-2">
          {(
            [
              { id: 'brands', label: 'Marcas Grandes' },
              { id: 'generic', label: 'Agentes Genéricos' },
              { id: 'safety', label: 'Recursos & Segurança' },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'border-[#FFDE96]/40 bg-[#FFDE96]/14 text-[#FFDE96]'
                    : 'border-transparent text-[#F6FFEA]/62 hover:bg-[#F6FFEA]/[0.05] hover:text-[#F6FFEA]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="custom-scrollbar flex-1 space-y-4 overflow-y-auto p-5 text-xs leading-relaxed text-[#F6FFEA]/78">
          {tab === 'brands' && (
            <>
              <p className="text-[#F6FFEA]/68">
                Em Windows, <code className="rounded bg-[#F6FFEA]/[0.07] px-1 font-mono text-[11px] text-[#FFDE96]">~</code> corresponde a{' '}
                <code className="rounded bg-[#F6FFEA]/[0.07] px-1 font-mono text-[11px] text-[#FFDE96]">%USERPROFILE%</code>{' '}
                (ex.: <code className="font-mono text-[11px]">C:\Users\seu-usuario</code>). Em macOS/Linux, corresponde a{' '}
                <code className="font-mono text-[11px]">$HOME</code>.
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                {BRAND_CARDS.map((brand) => (
                  <div
                    key={brand.name}
                    className="rounded-2xl border border-[#F6FFEA]/10 bg-[#141318] p-3.5"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: brand.color }}
                      />
                      <h3 className="text-xs font-semibold text-[#F6FFEA]">
                        {brand.name}
                      </h3>
                    </div>

                    <ul className="mt-2.5 space-y-1">
                      {brand.paths.map((p) => (
                        <li
                          key={p}
                          className="rounded-lg bg-[#19171F] px-2 py-1 font-mono text-[10.5px] text-[#FFDE96]/90"
                        >
                          {p}
                        </li>
                      ))}
                    </ul>

                    <p className="mt-2.5 text-[11px] leading-snug text-[#F6FFEA]/58">
                      {brand.formats}
                    </p>
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === 'generic' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[#F6FFEA]/10 bg-[#141318] p-4">
                <h3 className="text-xs font-semibold text-[#F6FFEA]">
                  Passo a passo para qualquer agente local
                </h3>
                <ol className="mt-2.5 list-decimal space-y-1.5 pl-4 text-[#F6FFEA]/75">
                  <li>
                    Abra o seletor de agentes na barra lateral e clique em{' '}
                    <strong className="text-[#F6FFEA]">+ Novo Agente</strong> ou{' '}
                    <strong className="text-[#F6FFEA]">Gerenciar Agentes &amp; Fontes</strong>.
                  </li>
                  <li>Escolha nome, cor de destaque e ícone exibido no Sol central.</li>
                  <li>
                    Clique em <strong className="text-[#FFDE96]">Adicionar pasta...</strong> para vincular qualquer diretório do seu computador.
                  </li>
                  <li>
                    Clique em <strong className="text-[#F6FFEA]">Salvar Alterações</strong> — o Live Sync passa a monitorar a pasta imediatamente.
                  </li>
                </ol>
              </div>

              <div className="rounded-2xl border border-[#F6FFEA]/10 bg-[#141318] p-4">
                <h3 className="text-xs font-semibold text-[#F6FFEA]">
                  Formatos reconhecidos automaticamente
                </h3>
                <ul className="mt-2 space-y-1 text-[11.5px] text-[#F6FFEA]/72">
                  <li>• Pastas com <code className="font-mono text-[#FFDE96]">SKILL.md</code></li>
                  <li>• Arquivos <code className="font-mono text-[#FFDE96]">CLAUDE.md</code>, <code className="font-mono text-[#FFDE96]">AGENTS.md</code>, <code className="font-mono text-[#FFDE96]">.cursorrules</code>, <code className="font-mono text-[#FFDE96]">.windsurfrules</code></li>
                  <li>• Instruções <code className="font-mono text-[#FFDE96]">copilot-instructions.md</code> e <code className="font-mono text-[#FFDE96]">*.instructions.md</code></li>
                  <li>• Qualquer <code className="font-mono text-[#FFDE96]">*.md</code> / <code className="font-mono text-[#FFDE96]">*.mdc</code> dentro de pastas chamadas <code className="font-mono">skills</code>, <code className="font-mono">commands</code>, <code className="font-mono">rules</code> ou <code className="font-mono">prompts</code></li>
                </ul>
              </div>

              <div className="rounded-2xl border border-[#F6FFEA]/10 bg-[#141318] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-[#F6FFEA]">
                    Exemplo de estrutura &amp; frontmatter YAML
                  </h3>
                  <button
                    type="button"
                    onClick={handleCopyExample}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#F6FFEA]/12 bg-[#19171F] px-2 py-1 text-[10.5px] font-medium text-[#FFDE96] transition hover:border-[#FFDE96]/45"
                  >
                    {copiedExample ? (
                      <>
                        <Check className="h-3 w-3 text-[#9CC4A8]" />
                        Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copiar exemplo
                      </>
                    )}
                  </button>
                </div>
                <div className="mt-2 font-mono text-[10.5px] text-[#F6FFEA]/54">
                  minha-pasta/minha-skill/SKILL.md
                </div>
                <pre className="mt-2 overflow-x-auto rounded-xl border border-[#F6FFEA]/10 bg-[#111015] p-3 font-mono text-[11px] leading-relaxed text-[#F6FFEA]/86">
                  {YAML_EXAMPLE}
                </pre>
              </div>
            </div>
          )}

          {tab === 'safety' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-[#F6FFEA]/10 bg-[#141318] p-3.5">
                <div className="flex items-center gap-2 text-[#9CC4A8]">
                  <RefreshCw className="h-4 w-4" />
                  <h3 className="text-xs font-semibold text-[#F6FFEA]">
                    Live Sync &amp; Reescanear
                  </h3>
                </div>
                <p className="mt-2 text-[11.5px] text-[#F6FFEA]/66">
                  Alterações nas pastas vinculadas aparecem automaticamente via WebSocket. Use o botão <strong className="text-[#F6FFEA]">Reescanear</strong> no topo para forçar nova leitura imediata.
                </p>
              </div>

              <div className="rounded-2xl border border-[#F6FFEA]/10 bg-[#141318] p-3.5">
                <div className="flex items-center gap-2 text-[#FFDE96]">
                  <EyeOff className="h-4 w-4" />
                  <h3 className="text-xs font-semibold text-[#F6FFEA]">
                    Desativar via _disabled/
                  </h3>
                </div>
                <p className="mt-2 text-[11.5px] text-[#F6FFEA]/66">
                  Desativar uma skill move apenas a pasta (ou arquivo isolado) para <code className="font-mono text-[#FFDE96]">_disabled/</code>. Ela continua visível esmaecida no mapa e pode ser reativada a qualquer momento.
                </p>
              </div>

              <div className="rounded-2xl border border-[#F6FFEA]/10 bg-[#141318] p-3.5">
                <div className="flex items-center gap-2 text-[#FA855A]">
                  <Trash2 className="h-4 w-4" />
                  <h3 className="text-xs font-semibold text-[#F6FFEA]">
                    Lixeira local &amp; Desfazer (10s)
                  </h3>
                </div>
                <p className="mt-2 text-[11.5px] text-[#F6FFEA]/66">
                  Excluir nunca apaga permanentemente de imediato: move para a Lixeira em <code className="font-mono text-[#FFDE96]">~/.skills-solar-hub/trash</code> e exibe um botão <strong className="text-[#F6FFEA]">Desfazer</strong> por 10 segundos.
                </p>
              </div>

              <div className="rounded-2xl border border-[#F6FFEA]/10 bg-[#141318] p-3.5">
                <div className="flex items-center gap-2 text-[#62C4DA]">
                  <ShieldCheck className="h-4 w-4" />
                  <h3 className="text-xs font-semibold text-[#F6FFEA]">
                    Exclusão segura de arquivo único
                  </h3>
                </div>
                <p className="mt-2 text-[11.5px] text-[#F6FFEA]/66">
                  Para instruções isoladas (ex.: <code className="font-mono text-[#FFDE96]">CLAUDE.md</code>, <code className="font-mono text-[#FFDE96]">AGENTS.md</code>, <code className="font-mono text-[#FFDE96]">commands/*.md</code>), apenas aquele arquivo é movido ou copiado — arquivos irmãos na pasta ficam intocados.
                </p>
              </div>

              <div className="rounded-2xl border border-[#F6FFEA]/10 bg-[#141318] p-3.5 sm:col-span-2">
                <div className="flex items-center gap-2 text-[#D8C7A6]">
                  <FolderOpen className="h-4 w-4" />
                  <h3 className="text-xs font-semibold text-[#F6FFEA]">
                    Onde suas configurações ficam salvas
                  </h3>
                </div>
                <p className="mt-1.5 text-[11.5px] text-[#F6FFEA]/68">
                  Todos os perfis, cores, ícones e vínculos de pasta ficam salvos localmente em{' '}
                  <code className="rounded bg-[#19171F] px-1.5 py-0.5 font-mono text-[11px] text-[#FFDE96]">
                    ~/.skills-solar-hub/config.json
                  </code>
                  . Nada é enviado para a nuvem.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-[#F6FFEA]/10 bg-[#141318]/65 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#FFDE96]/40 bg-[#FFDE96]/14 px-4 py-1.5 text-xs font-semibold text-[#FFDE96] transition hover:border-[#FFDE96]/70 hover:bg-[#FFDE96]/22 hover:text-[#F6FFEA]"
          >
            Entendi
          </button>
        </div>
      </div>
    </div>
  );
}
