# Skills Solar Hub

Painel visual interativo em formato de sistema solar para visualizar, organizar e monitorar **skills de agentes de IA** em tempo real — disponível como app web local e aplicativo desktop **Windows (Electron)** com ícone na bandeja do sistema e modo Mini-Hub.

## Principais recursos

- **Sistema Solar Orbital (Editorial, sem neon):** paleta quente (`#141318`, `#19171F`, `#F6FFEA`, `#FFDE96`, `#FA855A`, `#C93638`, `#62C4DA`), esferas em acabamento cerâmica fosca, rótulos curvos entre órbitas e Sol central representando o agente ativo.
- **Múltiplos Agentes:** crie, renomeie, personalize cor/ícone (cor sólida pura ou degradê livre de 2 cores com escolha do ponto focal na esfera) e alterne entre perfis independentes pela barra lateral esquerda.
- **Sidebar de Categorias + Fila Horizontal:** selecione uma categoria para ocultar as demais órbitas e alinhar suavemente as skills em uma única fila horizontal à direita do Sol — os nomes aparecem em cascata assim que o alinhamento termina.
- **Configuração Inicial Zerada (Local):** na primeira execução o app inicia limpo com uma tela de **Boas-Vindas** oferecendo importação em 1 clique dos agentes detectados no PC (`Antigravity`, `Claude Code`, `ChatGPT / Codex`, `Cursor`), criação manual ou acesso à aba **Ajuda**. Tudo é salvo localmente em `~/.skills-solar-hub/config.json`.
- **Descoberta Multi-Formato & Live Sync:** reconhece automaticamente `SKILL.md` (incluindo subpastas `skills/`, `.claude/skills/`, `.codex/skills/`, `.cursor/skills/`), `CLAUDE.md`, `AGENTS.md`, `commands/*.md`, `rules/*.mdc`/`.md`, `.cursorrules`, `.windsurfrules` e `copilot-instructions.md`, com deduplicação inteligente de variantes `builtin` (`swarm`).
- **Aba de Ajuda Integrada:** guia completo em português explicando caminhos padrão de grandes marcas, configuração de agentes genéricos, exemplo copiável de frontmatter YAML e recursos de segurança.
- **Execução em Tempo Real:** monitora execuções via transcripts, eventos HTTP (`POST /api/events`) ou simulação pela interface, conectando o Sol à skill ativa por um feixe animado que permanece nítido em qualquer nível de zoom.
- **Gerenciamento Seguro de Skills:**
  - Visualização completa do conteúdo, metadados e histórico recente no painel lateral.
  - Exclusão segura para Lixeira (`~/.skills-solar-hub/trash`) com confirmação e **Desfazer (Undo)** por 10s — arquivos isolados (`CLAUDE.md`, `AGENTS.md`, `*.mdc`) são movidos individualmente sem afetar arquivos irmãos.
  - Ativar/desativar sem apagar (`_disabled/`).
  - Clonar ou mover skills entre agentes.
  - Abrir diretório diretamente no Explorer.
  - Indicadores visuais para conflitos e erros de frontmatter/nome duplicado.
- **App Desktop Mini-Hub (Windows):** barra de título escura integrada, **Sempre no Topo (Pin)**, modo compacto (`480×520`), bandeja do sistema (*System Tray*), **atualização in-app com 1 clique** via GitHub Releases e instalador NSIS.

## Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Lucide Icons, `react-markdown`
- **Backend:** Node.js, Express, WebSocket (`ws`), Chokidar
- **Desktop:** Electron, `electron-builder` (NSIS), `esbuild`

## Como rodar em desenvolvimento

```bash
npm install
npm run dev
```

No Windows PowerShell (se a política bloquear `npm.ps1`):

```powershell
npm.cmd install
npm.cmd run dev
```

O painel abre em `http://localhost:5173` (backend + WebSocket em `http://localhost:3001`).

## Build e instalador Windows (.exe)

```bash
npm run typecheck
npm run build:electron
npm run dist:win
```

O instalador NSIS é gerado em `release/`.

## Estrutura do projeto

```text
electron/     # Processo principal, preload e estado de janela do Electron
server/       # Scanner de skills, categorizador, agentes, watchers e API/WS
shared/       # Tipos TypeScript compartilhados
src/          # Interface React (canvas orbital, sidebar, modal, drawer, HUD)
scripts/      # Scripts de ícone e empacotamento do Electron
build/        # Ícones da aplicação (.png / .ico)
```
