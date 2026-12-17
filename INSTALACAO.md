# Instalação, KORA FORGE

> Documento escrito antes do código, na convenção document-first. Serve como
> contrato do que a Fase 1 precisa entregar.

## Requisitos

| Item | Versão | Por quê |
|---|---|---|
| Node.js | 22.22.2 ou superior na linha 22, ou 24.15 ou superior | backend local, runner, build do front. `better-sqlite3` 13 exige N-API 10 (Node 22+) e `jsdom`/`undici` exigem 22.22.2+ ou 24.15+ |
| npm | 11+ | gerenciador padrão; os presets builtin exigem npm 11 (o Node 22 traz npm 10: `npm install --global npm@11`) |
| Git | 2.40+ | `git init` no projeto materializado |
| Sistema | Windows 10/11 com PowerShell 7 | ambiente primário do Matheus |

Opcionais, exigidos só por alguns presets: Supabase CLI, Docker, GitHub CLI.
O Forge detecta o que falta na etapa de materialização e avisa antes de executar,
nunca no meio da execução.

## Instalar

```powershell
git clone <repo> kora-forge
cd kora-forge
npm ci
```

`npm run forge` prepara o banco e aplica as migrations na primeira execução. `npm run forge:init`
continua disponível para quem quiser inicializar a pasta de dados antes de abrir o Forge, mas não é
um passo obrigatório.

Use `npm ci`, **não** `npm install`. Um `install` do zero falha em npm 10.9.7 com
`Cannot read properties of null (reading 'edgesOut')`, e o repositório só instala porque o
`package-lock.json` está versionado (R-07 em `memory/bugs.md`).

Se o `npm ci` parar em `Could not find any Visual Studio installation`, ele está tentando
compilar o `better-sqlite3` sem precisar. Rode `npm ci --ignore-scripts`: o pacote traz o binário
pré-compilado para Windows e funciona sem toolchain C++ (R-02).

O primeiro boot cria `~/.kora-forge/` (com `presets/` e `logs/`), gera o banco SQLite e aplica as
migrations. O cofre de segredos é criado na página **IA**, com uma senha mestre (ADR-006). A chave
de sessão é recriada a cada boot, não no init.

## IA grátis (opcional, ADR-013)

Chat, copiloto e IA de código usam um motor de IA local que fala com provedores gratuitos (Groq,
Gemini, OpenRouter e outros). Sem ele, o resto do Forge funciona normalmente.

```powershell
npm run ia:instalar
```

Instala em `~/.kora-forge/runtime/` um Python portátil com o LiteLLM e o OpenCode. Precisa do
[`uv`](https://docs.astral.sh/uv/) (`powershell -c "irm https://astral.sh/uv/install.ps1 | iex"`).
Para reaproveitar um runtime já pronto, por exemplo o do antigo IA Grátis:
`npm run ia:instalar -- --copiar-de D:\projetos\iagratisuntime`.

Depois, no Forge:

1. Página **IA**: crie o cofre (senha mestre, sem recuperação).
2. Cole as chaves dos provedores. Dá para colar várias de uma vez, ou o conteúdo de um `.env` antigo.
3. **Ligar o motor**. A cada reinício do Forge o cofre volta trancado: destranque e ligue de novo.
4. Use o **Chat**, ligue o **copiloto** e, num projeto materializado, **Abrir IA de código**.

Para a IA de código gravar as lições no Obsidian, defina `FORGE_IA_VAULT` no `.env.local`
(por exemplo `FORGE_IA_VAULT=D:\Vault\kora`).

## Rodar

```powershell
npm run forge
```

É o único comando do dia a dia. Sobe dois processos, API local em `http://127.0.0.1:7337` e front
em `http://127.0.0.1:5173`, espera o dev server responder e **abre o browser sozinho** na URL já
com o token de sessão no fragmento (`#token=`).

Se executar novamente enquanto o Forge já estiver ativo, o comando reconhece a instância existente,
não inicia uma cópia nova e abre o link autenticado. Se uma porta estiver ocupada por outro processo,
o comando para antes de subir processos parciais e informa a porta e o próximo passo.

Se preferir abrir à mão, o terminal continua imprimindo a mesma URL. O que não funciona é
`localhost:5173` seco: sem o token, a UI avisa que precisa do link do terminal. Para subir sem
abrir janela nova, `FORGE_ABRIR_BROWSER=off`.

> O bind é sempre `127.0.0.1`, nunca `0.0.0.0`. Ver `docs/11_SEGURANCA/README.md`.

Para rodar o front compilado sem o Vite: `npm run build` e depois `npm start`, que serve `dist/`
na própria API em `http://127.0.0.1:7337`. O `npm run forge` ignora `dist/` de propósito.

## Estrutura em disco

```
~/.kora-forge/
├── forge.db            # SQLite: projetos, blueprints, presets, eventos, logs
├── vault.bin           # cofre de segredos, AES-256-GCM
├── session.key         # token de sessão local, recriado a cada boot
├── presets/            # presets customizados do usuário
└── logs/               # log dos comandos executados pelo runner
```

O workspace onde os projetos nascem é configurável e vem vazio de propósito.
Definir em Configurações antes do primeiro projeto, por exemplo `D:\dev\kora`.
Qualquer escrita fora do workspace é bloqueada pelo erro `FORGE_PATH_FORBIDDEN`.

## Variáveis de ambiente

Nenhuma é obrigatória. As reconhecidas ficam em `.env.local`:

| Variável | Default | Uso |
|---|---|---|
| `FORGE_PORT` | `7337` | porta da API local. O host é sempre `127.0.0.1` e não é configurável |
| `FORGE_HOME` | `~/.kora-forge` | pasta de dados: banco, chave de sessão, presets custom e logs |
| `FORGE_WORKSPACE` | vazio | raiz permitida para materializar projetos |
| `FORGE_COPILOT` | `off` | liga o copiloto Claude |
| `FORGE_COPILOT_BUDGET_USD` | `5` | teto mensal do copiloto |
| `FORGE_ABRIR_BROWSER` | `on` | abrir o browser no fim do boot, com o link que carrega o token |

Chaves de API nunca vão para `.env`, vão para o cofre. Ver **ADR-006**.

## Desinstalar

Apagar a pasta do repositório e `~/.kora-forge/`. Os projetos já materializados
ficam no workspace, são independentes do Forge.
