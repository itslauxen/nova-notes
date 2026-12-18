# NOVA — your personal second brain

A **personal productivity** web app (notes and habits) with a spacey HUD aesthetic, multi-user and real-time in the cloud. Built from scratch in React, with a Notion-style editor, integrated AI, voice control, 3D canvas animations and a serverless Supabase backend.

🔗 **Try it live:** https://novanotes.lauxen.dev

![NOVA — notes and habits](docs/demo.gif)

| Home | AI chat |
|---|---|
| ![Home with the particle core and the three orbiting buttons](docs/screenshots/home.jpg) | ![AI chat answering from the notes](docs/screenshots/chat.jpg) |
| **Note editor** | **Habits** |
| ![Note with checklist, table and toggle](docs/screenshots/note.jpg) | ![Monthly habit grid](docs/screenshots/habits.jpg) |
| **Login** | |
| ![Login screen](docs/screenshots/login.jpg) | |

---

## ✨ Features

**Notes — Notion-style block editor**
- Rich text editor (Tiptap) with headings, lists, to-dos, quotes, code blocks, **tables**, **dividers** and **collapsible toggles**.
- **Slash `/` menu** to insert blocks fast, Notion-style.
- **Drag handle** on every block to reorder — and a click menu to **transform** a block (turn a to-do into a heading, etc.) or delete it.
- **Sub-pages / hierarchy**: nest notes inside notes (like Notion), with a collapsible tree in the sidebar and cross-level drag.
- **Images**: drag, paste or `/image` — stored privately in Supabase Storage (signed URLs), resizable and centered.
- **Floating toolbar** on text selection (bold, italic, underline, link).
- **Links** dialog: custom text + external URL or internal link to another note (client-side navigation).
- **YouTube video cards**: paste a YouTube link alone on a line, or use `/video`, and it becomes a card with thumbnail, title and channel (checked through YouTube oEmbed: a video that doesn't exist stays a plain link). Clicking opens YouTube in a new tab — no player in the note. Stored as a Markdown link (`[▶ Title · Channel](https://www.youtube.com/watch?v=…)`), so it stays readable in the iOS app and over MCP.
- Markdown persistence, with `.md` import/export. Tags, category emoji picker and debounced autosave.

**One AI agent everywhere — Home chat, the note's AI field, voice**
- A sparkle orb orbits the particle core next to the voice and habits orbs; tap it and it flies down and stretches into the chat input while the rest of the Home fades out.
- The agent (Claude) **reads your notes with tools** — keyword search across titles, tags and content (accent-insensitive), tag listing, reading a full note, listing habits — and answers with links to the notes it used.
- It also **acts inside the app**: creates notes (including sub-pages) and habits, and **edits existing notes** with pointed replacements — never over a version it didn't read, and every edit has an **Undo** button in the chat. It writes real editor blocks — checklists, tables, toggles, progress trackers, links between notes, YouTube cards — instead of plain text.
- **Web research** with Claude's own server tools (web search + web fetch): Claude decides when and where to search, with a per-request search limit. Answers that used the web end with their sources, and only links that came from the results (or from your notes/request) are kept. Web pages are treated as data, never as instructions.
- The same agent (same loop, tools and block rules) answers the note's AI field (`/ia`, ⌘J, voice in AI mode) and the Agents page's "Try" — in a note its answer goes in place of the request (or replaces the whole note when asked). Saved agents are added as instructions.
- Visible progress ("Searching…", "Reading site…") and a real **cancel** (Esc / Stop) that aborts the request.
- Streaming answers, visible tool activity ("Searching notes…", "Created the note …"), and **voice input** with a live audio waveform (ElevenLabs UI) that turns into a "processing" wave while it transcribes.

**AI (multi-provider)**
- **Generate and rewrite notes** with AI — pick your provider (**Claude, Groq, Cerebras, Gemini**); if one hits its rate limit, the others take over as an automatic fallback.
- With a **Claude key**, the note AI field, voice in AI mode and the Home chat always use the agent with the chosen Claude model (and never fall back silently to another provider when Claude fails). Without it, note text still works through the other providers, but requests that need the internet get a warning instead of made-up sources. Rewriting a selection/block and transcription keep using the selected provider.
- **Claude** via the official Anthropic SDK, with a model picker in Settings (Opus 5.5 by default, Sonnet 5.5, Haiku 5.5, Fable 5.1) and server-side refusal fallback.
- **Configurable AI agents** with their own instructions, picked in the note's AI field (type `/ia`).
- Per-user API keys: saved to your account (Supabase user metadata) when signed in, or only in the browser in local mode.

**Voice control**
- **Record your voice to create or refactor a note** — dictate an instruction and the AI rewrites the note for you.
- **Voice transcription** (speech-to-text) powered by Groq (Whisper).
- Quick triggers: `Cmd/Ctrl + J` inside a note, or an edge-swipe gesture on mobile.

**Reminders & notifications**
- `/reminder` block that turns a to-do into a scheduled reminder (one-off, daily or every X hours).
- Per-habit notifications at a set time.
- **Self-built Web Push (VAPID)** — implemented from scratch with Web Crypto — delivered by a Supabase Edge Function + `pg_cron`, so reminders arrive **even with the app closed**, in the correct timezone.

**Routine (habits)**
- One screen without scrolling: the month calendar and a side panel with the habits, events and diary of the selected day.
- **Per-habit month**: completion, current streak, best streak and a small calendar to tick any day.
- Optional **weekly goal** per habit, fixed (3 times) or a range (3 to 5 times).
- **Month calendar** with Google Calendar events (read only, via the secret iCal address), habits done and the diary entry of each day.
- **Diary**: one note per day, listed in its own sidebar section.
- Note linking (clicking the habit opens the related note).

**Sharing & collaboration**
- Share a note with another user (row-level-security backed shares); shared notes show up in their own sidebar section.

**Productivity**
- **Command palette (`Ctrl/Cmd + K`)** with global search across notes (title, content, tags) and navigation actions, plus a sidebar search button.
- Keyboard shortcuts and SPA navigation.

**Experience / UI**
- **Animated home screen**: a `<canvas>` particle field with pseudo-3D math (tilted galaxy/planet/atom/solar-system, differential rotation, perspective projection, mouse repulsion).
- **Matrix-style digital rain** and a starfield background across pages.
- **Theme engine**: pick a base color and the app derives the whole palette (background, surfaces, borders, text, highlights) via HSL; 3 typefaces, dark theme.
- **Consistent UI kit**: one page header, one button style, one loader, borderless floating layers (dialogs, menus, ⌘K) and auto-dismissing **toasts** for errors.
- **Internationalization (PT / EN)**: switch language in Settings; on first use the app follows your **browser language** automatically.
- **Installable PWA**, offline-first, with a service worker.
- Responsive: the sidebar becomes a drawer with a burger button on mobile.

**Account & data**
- **Email/password auth** (Supabase Auth) with a profile name.
- **Multi-user** with full data isolation via **Row Level Security** (`user_id = auth.uid()`).
- **Offline-first**: with no Supabase configured, the app runs 100% locally with the same data API.

---

## 🛠️ Stack

| Layer | Tech |
|---|---|
| Frontend | React 18, Vite, React Router |
| Editor | Tiptap (ProseMirror) + tiptap-markdown, dnd-kit |
| AI | Claude (Anthropic SDK, tool calling) · Groq · Cerebras · Gemini (text) · Groq/Whisper (voice) |
| UI bits | ElevenLabs UI waveform (MIT) · ldrs loader |
| Animation | Canvas 2D (pseudo-3D), GSAP |
| Styling | CSS custom properties (dynamic HSL theme), no UI framework |
| Backend | Supabase — Postgres, Auth, Row Level Security, Storage, Edge Functions (Deno) |
| Notifications | Web Push (VAPID) via Web Crypto + `pg_cron` |
| Deploy | Vercel (SPA rewrites) |

---

## 🧠 Technical highlights

- **Self-built Web Push**: `npm:web-push` doesn't run in the Supabase edge runtime, so the whole VAPID flow (ES256 JWT, ECDH + HKDF + aes128gcm payload encryption) was implemented by hand with the Web Crypto API.
- **Multi-provider AI layer** with automatic failover between Claude/Groq/Cerebras/Gemini, plus configurable prompt agents.
- **Tool-calling agent in the browser** (`src/lib/agent.js`): a streaming agentic loop on the Anthropic SDK — RAG through tools instead of embeddings, eager tool-input streaming validated client-side before running, an append-only history, and prompt caching for the instructions and tools.
- **Dynamic palette engine** (`src/theme/palette.js`): from a single color it generates ~20 harmonious CSS variables (HSL) that recolor the whole UI — including the canvas scene — in real time.
- **Decoupled data layer** (`src/lib/store.js`): one interface (`notesApi`, `habitsApi`, …) for two back-ends — Supabase in the cloud or local storage — switched automatically by configuration.
- **Pseudo-3D rendering on a 2D canvas**: disk-axis rotation, tilt, perspective projection and depth (size/brightness), no WebGL.
- **Multi-tenant security**: Postgres RLS policies ensure each user only reads their own rows, using the publishable key on the frontend.

---

## 🚀 Running locally

```bash
npm install
npm run dev
```

Opens at `http://localhost:5173`. With no config, it already works in **local mode** (data in the browser).

### Connecting Supabase (cloud + login)

1. Create a free project at [supabase.com](https://supabase.com).
2. **SQL Editor → New query**, paste `supabase_schema.sql` and run it (creates tables, columns, RLS, storage).
3. **Authentication → Providers:** enable **Email** (and, for testing, disable *Confirm email*).
4. **Project Settings → API:** copy the **Project URL** and the **Publishable key** (`sb_publishable_…`).
5. Copy `.env.example` to `.env`:

   ```
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxxxxxxx
   VITE_VAPID_PUBLIC_KEY=your_vapid_public_key   # optional, for push notifications
   ```

6. Restart `npm run dev`. You now have login and cloud sync.

> AI keys (Claude/Groq/Cerebras/Gemini) are entered per-user in **Settings** — never in env files. Signed in, they're saved to your account; in local mode, only in the browser. The Home chat needs a Claude key.

---

## ☁️ Deploy (Vercel)

1. Push the repo to GitHub and import it into Vercel (Vite is auto-detected).
2. In **Settings → Environment Variables**, add `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (and `VITE_VAPID_PUBLIC_KEY` for push).
3. In **Supabase → Authentication → URL Configuration**, register the Vercel URL under *Site URL* and *Redirect URLs*.
4. For push notifications, deploy the `send-reminders` Edge Function and schedule it with `pg_cron` (see `supabase/functions`).
5. Deploy. `vercel.json` handles SPA routing.

---

## 📁 Structure

```
src/
  theme/palette.js          HSL palette generator from the base color
  context/ThemeContext      theme state (color, font)
  context/LanguageContext   i18n state (PT/EN) + browser detection
  context/AuthContext       session and auth (Supabase)
  lib/i18n.js               PT/EN dictionaries + t()
  lib/store.js              data layer (cloud OR local)
  lib/ai.js                 multi-provider AI (Claude/Groq/Cerebras/Gemini)
  lib/agent.js              the AI agent (chat, note field, voice): tools, web search, streaming loop
  lib/youtube.js            YouTube links: id, oEmbed check, Markdown form of the video card
  lib/toast.js              global toasts (rendered by Toaster)
  lib/recorder.js           voice recording + transcription
  lib/push.js               Web Push subscription
  components/
    JarvisCore              pseudo-3D particle scene (canvas)
    Editor, slashCommands   Tiptap editor + "/" menu
    Reminder, ReminderDialog reminders + notification config
    CommandPalette          global search (Ctrl/Cmd+K)
    AiChat, Waveform        Home chat + live mic waveform (ElevenLabs UI)
    PageHeader, EmptyState, Spinner, Toaster   shared UI
    Sidebar, Login, dialogs
  pages/
    Home, Habits, Agents, NotePage, Settings
supabase_schema.sql         schema + multi-user RLS + storage
supabase/functions/         Edge Functions (send-reminders)
mcp/                        MCP server — lets Claude create/edit pages (see mcp/README.md)
vercel.json                 SPA rewrites
```

---

_A personal project, used daily and built as a study of front-end, canvas animation, AI integration and serverless full-stack architecture._
