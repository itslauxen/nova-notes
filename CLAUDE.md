# NOVA (nova-notes)

"Segundo cérebro" pessoal: notas estilo Notion e hábitos, com chat de IA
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
- `src/lib/agent.js` — o agente único da IA (chat da Home, campo "Pedir à IA" da nota, voz no modo IA, "Testar" de Agentes): loop de tool calling com streaming; busca/lê/cria/edita notas, cria hábitos e pesquisa na web (`web_search`/`web_fetch` do próprio Claude). `agentSteps.js` dá o texto do progresso.
- `src/lib/youtube.js` + `src/components/YouTube.jsx` — cartão de vídeo do YouTube (nó `youtube`, oEmbed, colar, `/vídeo`).
- `src/lib/store.js` — camada de dados única (`notesApi`, `habitsApi`…) para Supabase **ou** armazenamento local.
- `src/lib/supabase.js` — cliente; sem env válida o app roda 100% local.
- `src/lib/recorder.js`, `push.js`, `tree.js`, `i18n.js` — voz, Web Push, árvore de subpáginas, PT/EN.
- `src/components/` (Editor, slashCommands, JarvisCore, AiChat, Sidebar…), `src/pages/` (Home, NotePage, Habits, Agents, Settings), `src/styles/*.css`, `src/theme/palette.js`.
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
- Com chave do Claude, nota/voz/chat vão sempre pelo agente (`runAgent`), sem cair calado em outro provedor se o Claude falhar; sem chave, a nota usa `generateNote` como antes e pedido que precisa de internet avisa (`needsWeb`). Reescrever trecho (barra/menu do bloco) e transcrição continuam no provedor escolhido.
- Pesquisa na web custa por busca (US$ 10/1.000): `WEB_SEARCHES` em `agent.js` limita por pedido. Links externos da resposta só ficam se vieram dos resultados, do pedido ou das notas; vídeo só vira cartão se o oEmbed confirma.
- `edit_note` só escreve se a nota tem o mesmo `updated_at` de quando o agente a leu; o desfazer do chat também confere isso.
- Vídeo do YouTube é salvo como link Markdown `[▶ Título · Canal](https://www.youtube.com/watch?v=ID)` (legível no iOS e no MCP); o parser do editor transforma de volta em cartão.
- `npm:web-push` não roda no edge runtime do Supabase: VAPID (JWT ES256, ECDH+HKDF+aes128gcm) foi implementado à mão com Web Crypto.
- `.env*` inteiro está no `.gitignore`; o `.env.example` continua versionado porque entrou antes da regra (editar com `git add -f`).
- iOS: altura com `100vh` em vez de `100%` (gap no queixo); app `position: fixed; inset: 0`.
- Erro de cota da IA tem mensagem amigável; fallback automático entre provedores quando um bate no rate limit.
- README lista Claude/Groq/Cerebras/Gemini, mas OpenAI (GPT-6) também foi adicionado depois.
- `supabase/.temp/` está versionado e o Supabase CLI o altera (`cli-latest`); não commitar essas mudanças por engano.

- Objetivos saíram do web em 17/12/2026. As colunas `is_goal`, `progress` e `done` de `notes` continuam no banco (o app iOS e o MCP ainda usam); notas que eram objetivo aparecem como notas comuns.

- Diário: cada dia é uma nota comum marcada com a tag `diary:AAAA-MM-DD`, escondida na interface (`src/lib/diary.js`). Sem coluna nova no banco; a nota só é criada quando se escreve (`/diary/:dia` abre um rascunho). Trocar as tags por fora (MCP) tira a nota do diário.
- Google Agenda: só leitura, pelo endereço secreto iCal (guardado no user metadata, como as chaves de IA). `api/calendar.js` lê e expande as repetições; no `npm run dev` quem atende é o plugin do `vite.config.js`. Sem OAuth de propósito: o app é multiusuário e o escopo do Google exige verificação.
- O Supabase mudou de projeto: o atual é o do `.env`. O link do CLI em `supabase/.temp/` ainda aponta para o antigo: rodar `supabase link` antes de qualquer `functions deploy`.

## Projetos relacionados
- `ios/` (app nativo, mesmo Supabase e mesmo agente).
