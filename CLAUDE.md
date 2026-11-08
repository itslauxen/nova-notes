# NOVA (nova-notes)

"Segundo cérebro" pessoal: notas estilo Notion, metas e hábitos, com chat de IA
que lê/cria notas, controle por voz e lembretes por push. Multiusuário
(Supabase + RLS), uso diário do Gabriel e peça de portfólio. No ar em
https://novanotes.lauxen.dev. Detalhes de features no `README.md` (em inglês).

## Stack
- React 18 + Vite 5 + React Router 6, JS (sem TypeScript), CSS puro com variáveis HSL (sem framework de UI).
- Editor Tiptap (+ tiptap-markdown; notas persistidas em Markdown), dnd-kit, GSAP, canvas 2D.
- Supabase: Postgres, Auth (email/senha), RLS, Storage, Edge Functions (Deno) + `pg_cron`.
- IA: `@anthropic-ai/sdk` no navegador; Groq, Cerebras, Gemini, OpenAI via fetch.
- Vercel (SPA + funções serverless em `api/`). PWA com service worker (`public/sw.js`).

## Estrutura
- `src/lib/ai.js` — camada multi-provedor (Claude/Groq/Cerebras/Gemini/OpenAI) com fallback; listas de modelos `CLAUDE_MODELS`/`OPENAI_MODELS`.
- `src/lib/agent.js` — agente do chat da Home: loop de tool calling com streaming (busca/lê/cria notas, metas, hábitos).
- `src/lib/store.js` — camada de dados única (`notesApi`, `habitsApi`…) para Supabase **ou** armazenamento local.
- `src/lib/supabase.js` — cliente; sem env válida o app roda 100% local.
- `src/lib/recorder.js`, `push.js`, `tree.js`, `i18n.js` — voz, Web Push, árvore de subpáginas, PT/EN.
- `src/components/` (Editor, slashCommands, JarvisCore, AiChat, Sidebar…), `src/pages/` (Home, NotePage, Goals, Habits, Agents, Settings), `src/styles/*.css`, `src/theme/palette.js`.
- `api/transcribe.js` — proxy Groq Whisper; `api/generate.js` — proxy de texto (Groq, fallback Gemini).
- `supabase_schema.sql` — schema + RLS + storage (idempotente); `supabase/functions/send-reminders/` — Edge Function de push.
- `mcp/` — servidor MCP (Node) para o Claude criar/editar notas; ver `mcp/README.md`.
- `ios/` — app SwiftUI nativo (XcodeGen), **ainda não versionado**; ver `ios/README.md`.
- `scripts/limpar-recentes.mjs` — apaga notas criadas nos últimos N min da sua conta (`--dry` só lista).
- `NOTIFICACOES.md` — passo a passo do push (VAPID, Edge Function, cron).
- `_treetest.mjs`, `_ult.mjs` — scripts de teste avulsos versionados na raiz (verificar se ainda servem).

## Comandos
- `npm run dev` (Vite, porta 5173) · `npm run build` · `npm run preview`. Sem testes nem lint configurados.
- MCP: `cd mcp && npm start`.
- iOS: `cd ios && xcodegen generate && open NovaNotes.xcodeproj` (precisa de `Config/Secrets.xcconfig`).

## Deploy e onde roda
- Vercel, projeto `nova-notes` (pasta `.vercel/` linkada), domínio `novanotes.lauxen.dev` (DNS na Cloudflare). `vercel.json` só faz rewrite SPA.
- Repo `github.com/itslauxen/nova-notes`. Deploy via Vercel CLI ou integração Git (verificar qual está em uso). Env do front precisa estar na Vercel e exige redeploy ao mudar.
- Edge Function `send-reminders` vai pelo Supabase CLI (`supabase functions deploy`), agendada com `pg_cron` — ver `NOTIFICACOES.md`.

## Integrações e serviços externos
- Front (Vite): `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (fallback `VITE_SUPABASE_ANON_KEY`), `VITE_VAPID_PUBLIC_KEY`.
- Funções Vercel: `GROQ_API_KEY`, `GROQ_MODEL`, `GROQ_WHISPER`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `CEREBRAS_API_KEY`, `CEREBRAS_MODEL`.
- Edge Function: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET`.
- MCP: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `NOVA_EMAIL`, `NOVA_PASSWORD` (login do usuário; RLS limita às notas dele). Está conectado ao Claude Code como `nova-notes` (tools `mcp__nova-notes__*`).
- Script de limpeza: `SUPABASE_EMAIL`/`SUPABASE_PASSWORD` ou `NOVA_EMAIL`/`NOVA_PASSWORD`.
- Chaves de IA (Claude, OpenAI etc.) **não** ficam em env: o usuário cola em Configurações; vão para o user metadata do Supabase (logado) ou só para o navegador (modo local).

## Convenções
- Código e comentários em pt-BR (`// modelos do Claude oferecidos em Configurações`); README em inglês; UI bilíngue PT/EN via `src/lib/i18n.js` (texto novo precisa entrar nos dois dicionários).
- Um CSS por área em `src/styles/`; cores sempre via variáveis do tema (`palette.js`), nada fixo.
- Commits curtos `feat:`/`fix:`/`style:`, misturando PT e EN.

## Armadilhas e decisões
- Claude roda **no navegador** com `dangerouslyAllowBrowser: true` (`ai.js`, `agent.js`) — de propósito: a chave é do próprio usuário. Não mover para env do servidor sem alinhar.
- Claude: thinking conta no `max_tokens` → `CLAUDE_MAX_TOKENS = 16000`. Há fallback de recusa no lado do servidor (ver README).
- `npm:web-push` não roda no edge runtime do Supabase: VAPID (JWT ES256, ECDH+HKDF+aes128gcm) foi implementado à mão com Web Crypto.
- `.env*` inteiro está no `.gitignore`; o `.env.example` continua versionado porque entrou antes da regra (editar com `git add -f`).
- iOS: altura com `100vh` em vez de `100%` (gap no queixo); app `position: fixed; inset: 0`.
- Erro de cota da IA tem mensagem amigável; fallback automático entre provedores quando um bate no rate limit.
- README lista Claude/Groq/Cerebras/Gemini, mas OpenAI (GPT-6) também foi adicionado depois.
- `supabase/.temp/` está versionado e o Supabase CLI o altera (`cli-latest`); não commitar essas mudanças por engano.

## Projetos relacionados
- `ios/` (app nativo, mesmo Supabase e mesmo agente).
