import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { Selection } from "@tiptap/pm/state";
import {
  Download,
  Upload,
  Trash2,
  Check,
  Loader2,
  MoreHorizontal,
  BookOpen,
  Tag,
  ListChecks,
  Share2,
  Mic,
  Sparkles,
} from "lucide-react";
import Editor from "../components/Editor";
import Spinner from "../components/Spinner";
import LinkDialog from "../components/LinkDialog";
import ConfirmDialog from "../components/ConfirmDialog";
import FindInNote from "../components/FindInNote";
import SpaceMode from "../components/SpaceMode";
import AiAsk from "../components/AiAsk";
import { aiSlot, setAiSlot, slotRect } from "../components/AiSlot";
import Menu from "../components/Menu";
import EmojiPicker from "../components/EmojiPicker";
import ShareDialog from "../components/ShareDialog";
import ReminderDialog from "../components/ReminderDialog";
import { computeSchedule } from "../components/Reminder";
import { generateNote, getClaudeKey } from "../lib/ai";
import { runAgent, notePrompt, needsWeb, agentErrorMessage } from "../lib/agent";
import { stepLabel } from "../lib/agentSteps";
import { spaceMode } from "../lib/spaceMode";
import { revealBlocks } from "../lib/aiMotion";
import { aiTarget, rangeMarkdown, replaceRange, placeAnswer } from "../lib/blockMarkdown";
import { heldRange, holdRange } from "../components/HeldRange";
import { notesApi, remindersApi } from "../lib/store";
import { isSupabaseConfigured } from "../lib/supabase";
import { isAncestor } from "../lib/tree";
import { newDiary, visibleTags } from "../lib/diary";
import { useLang } from "../context/LanguageContext";
import { toast } from "../lib/toast";

// 5 presets de tamanho de fonte (fator de escala)
const FONT_SCALES = [0.85, 0.93, 1, 1.12, 1.28];

// o agente trabalhando num pedido falado: o que ele está fazendo e como parar (botão ou Esc)
function AgentProgress({ label, onCancel }) {
  const { t } = useLang();
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); onCancel(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onCancel]);
  // no body: dentro da nota, a animação de entrada (transform) prenderia o position: fixed
  // ao fim do conteúdo, e numa nota longa o aviso ficaria fora da tela
  return createPortal(
    <div className="ai-progress" role="status">
      <Sparkles size={15} />
      <span>{label}…</span>
      <button type="button" onClick={onCancel}>{t("common.cancel")}</button>
    </div>,
    document.body,
  );
}

export default function NotePage({ onChanged, onDeleted }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t, lang } = useLang();
  const { state } = useLocation();
  const draft = useRef(null); // dia do diário ainda vazio: vira nota no primeiro salvamento
  const creating = useRef(null);
  const known = useRef({}); // último conteúdo salvo ou carregado
  const [note, setNote] = useState(null);
  const [allNotes, setAllNotes] = useState([]);
  const [status, setStatus] = useState("idle"); // idle | saving | saved
  const [tagInput, setTagInput] = useState("");
  const [linkOpen, setLinkOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [headMenu, setHeadMenu] = useState(null); // null | { x, y }
  const [shareOpen, setShareOpen] = useState(false);
  const [stage, setStage] = useState(null); // null | writing (a IA está trabalhando)
  const [ask, setAsk] = useState(null); // campo da IA aberto: { voice }
  const [askAt, setAskAt] = useState({ top: 0, left: 0, width: 0 });
  const asking = useRef(null); // o pedido em andamento; trocar cancela
  const [step, setStep] = useState(""); // o que o agente está fazendo agora ("Pesquisando…")
  const halt = useRef(null); // AbortController da chamada ao agente em andamento
  const openAskRef = useRef(null);
  const [editor, setEditor] = useState(null);
  const [dictating, setDictating] = useState(false);
  const [readMode, setReadMode] = useState(false);
  const [tagAdding, setTagAdding] = useState(false);
  const [reminderCfg, setReminderCfg] = useState(null); // null | { id, initial }
  const reminderCache = useRef({});
  const remSyncTimer = useRef(null);

  // só mostra o loader se demorar mais de 500ms
  const [showLoader, setShowLoader] = useState(false);
  useEffect(() => {
    setShowLoader(false);
    const t = setTimeout(() => setShowLoader(true), 500);
    return () => clearTimeout(t);
  }, [id]);

  // modo leitura é salvo por nota (independente)
  useEffect(() => {
    let on = false;
    try {
      on = localStorage.getItem(`nova-read-${id}`) === "1";
    } catch {}
    setReadMode(on);
  }, [id]);
  const toggleRead = () =>
    setReadMode((v) => {
      const nv = !v;
      try {
        localStorage.setItem(`nova-read-${id}`, nv ? "1" : "0");
      } catch {}
      return nv;
    });
  const [fontIdx, setFontIdx] = useState(() => {
    const v = parseInt(localStorage.getItem("nova-note-font") || "2", 10);
    return Number.isFinite(v) && v >= 0 && v < FONT_SCALES.length ? v : 2;
  });
  const runSpokenRef = useRef(null);
  // saiu da nota: não escreve em um editor que já não existe
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      halt.current?.abort(); // saiu da nota: o agente para
    };
  }, []);
  const touched = useRef(false); // o cursor já esteve na nota?
  useEffect(() => {
    touched.current = false;
    if (!editor) return;
    const onFocus = () => (touched.current = true);
    editor.on("focus", onFocus);
    return () => editor.off("focus", onFocus);
  }, [editor, id]);
  useEffect(() => {
    const on = (e) => setDictating(e.detail);
    window.addEventListener("nova:dictating", on);
    return () => window.removeEventListener("nova:dictating", on);
  }, []);
  const addReminderRef = useRef(null);
  const openReminderConfigRef = useRef(null);
  const addSubpageRef = useRef(null);

  useEffect(() => {
    localStorage.setItem("nova-note-font", String(fontIdx));
  }, [fontIdx]);

  // no celular o menu vira uma folha que sobe de baixo (.note-menu no responsive)
  const moreBtn = useRef(null);
  const openHeadMenu = () => {
    const r = moreBtn.current.getBoundingClientRect();
    setHeadMenu({ x: r.right + 6, y: r.top - 6, sheet: window.matchMedia("(max-width: 760px)").matches });
  };
  const pending = useRef(null); // { id, patch, timer } do salvamento que ainda vai sair
  const fileInput = useRef(null);
  const editorRef = useRef(null);
  const titleRef = useRef(null);
  const bodyRef = useRef(null);

  useEffect(() => {
    let active = true;
    draft.current = null;
    const blank = state?.diary && newDiary(id, state.diary, lang);
    notesApi.get(id).catch((e) => { if (!blank) throw e; }).then((n) => {
      if (!active) return;
      if (!n && blank) draft.current = blank;
      known.current = { id, content: (n || blank)?.content || "" };
      setNote(n || blank);
    });
    notesApi
      .list()
      .then((ns) => active && setAllNotes(ns.filter((n) => n.id !== id)))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [id]);

  // abre o diálogo de link (disparado pelo menu "/")
  useEffect(() => {
    const openLink = () => setLinkOpen(true);
    const openAsk = (e) => openAskRef.current?.(!!e.detail?.voice);
    const addRem = () => addReminderRef.current?.();
    const cfgRem = (e) => openReminderConfigRef.current?.(e.detail?.id);
    const doneRem = (e) => setReminderDone(e.detail?.id, e.detail?.done);
    const addSub = () => addSubpageRef.current?.();
    window.addEventListener("nova:add-link", openLink);
    window.addEventListener("nova:ai-ask", openAsk);
    const spoken = (e) => runSpokenRef.current?.(e.detail);
    window.addEventListener("nova:spoken", spoken);
    window.addEventListener("nova:add-reminder", addRem);
    window.addEventListener("nova:reminder-config", cfgRem);
    window.addEventListener("nova:reminder-done", doneRem);
    window.addEventListener("nova:add-subpage", addSub);
    return () => {
      window.removeEventListener("nova:add-link", openLink);
      window.removeEventListener("nova:ai-ask", openAsk);
      window.removeEventListener("nova:spoken", spoken);
      window.removeEventListener("nova:add-reminder", addRem);
      window.removeEventListener("nova:reminder-config", cfgRem);
      window.removeEventListener("nova:reminder-done", doneRem);
      window.removeEventListener("nova:add-subpage", addSub);
    };
  }, []);

  // interruptor do cabeçalho: sem cursor na nota ainda, o texto entra no fim
  const ready = () => {
    const ed = editorRef.current;
    if (!touched.current) ed?.commands.focus("end");
    else ed?.commands.focus();
  };
  const talk = () => {
    if (!dictating) ready();
    window.dispatchEvent(new CustomEvent("nova:dictate", { detail: { ai: spaceMode() === "ai" } }));
  };

  // ---------- campo da IA ("/" Pedir à IA, ⌘J) ----------
  const openAsk = (voice) => {
    const ed = editorRef.current;
    if (!ed || readMode || stage || ask || dictating) return;
    if (!touched.current) ed.commands.focus("end");
    const pos = Selection.near(ed.state.doc.resolve(ed.state.selection.to), -1).to;
    setAiSlot(ed, { pos, h: 44 });
    if (!slotRect(ed)) return setAiSlot(ed, null);
    setAsk({ voice });
    placeAsk();
  };
  openAskRef.current = openAsk;
  const placeAsk = () => {
    const ed = editorRef.current;
    const r = ed && !ed.isDestroyed && aiSlot(ed) && slotRect(ed);
    if (!r || !bodyRef.current) return;
    const b = bodyRef.current.getBoundingClientRect();
    const narrow = r.width < 300; // célula de tabela, item muito recuado
    const at = { top: r.top - b.top, left: narrow ? -8 : r.left - b.left - 8, width: (narrow ? b.width : r.width) + 16 };
    setAskAt((p) => (p.top === at.top && p.left === at.left && p.width === at.width ? p : at));
  };
  const sizeAsk = (h) => {
    const ed = editorRef.current;
    const slot = ed && !ed.isDestroyed && aiSlot(ed);
    if (slot && slot.h !== h) setAiSlot(ed, { ...slot, h });
    placeAsk();
  };
  // cancela de verdade a chamada ao agente em andamento
  const stopAgent = () => {
    halt.current?.abort();
    halt.current = null;
  };
  const closeAsk = (refocus) => {
    const ed = editorRef.current;
    if (asking.current) { setStage(null); stopAgent(); }
    asking.current = null;
    setAsk(null);
    if (!ed || ed.isDestroyed) return;
    setAiSlot(ed, null);
    if (refocus) ed.view.focus();
  };
  // a nota mudou de largura ou de altura: o campo acompanha a linha dele
  useEffect(() => {
    if (!ask) return;
    const ro = new ResizeObserver(placeAsk);
    ro.observe(bodyRef.current);
    return () => ro.disconnect();
  }, [ask]);
  // trocou de nota ou entrou no modo leitura com o campo aberto
  useEffect(() => () => closeAsk(false), [id, readMode]);

  const WHOLE = /^\s*\[\[NOTA_INTEIRA\]\]\s*/;
  const askPrompt = (ed, text, agents = []) => {
    const md = ed.storage.markdown.getMarkdown();
    const fits = md.length < 40000; // cortada, a nota não pode ser devolvida inteira
    const persona = agents.map((a) => (a.content || "").trim()).filter(Boolean).join("\n\n---\n\n");
    return (
      (persona ? persona + "\n\n---\n\n" : "") +
      "O usuário está escrevendo numa nota e fez o pedido abaixo, por texto ou por voz. Atenda usando a nota como " +
      "contexto quando ajudar. Se não houver pedido, e sim conteúdo, organize esse conteúdo sem inventar nada. A sua " +
      "resposta entra na nota no lugar do pedido: devolva só o conteúdo novo em Markdown, sem repetir o pedido nem o " +
      "resto da nota, sem comentários." +
      (md.trim() && fits
        ? " Exceção: se o pedido for para mudar a nota que já existe como um todo (reescrever, resumir, traduzir, corrigir, " +
          "reorganizar a nota), devolva a nota COMPLETA já alterada, sem o texto do pedido, e faça a primeira linha da " +
          "resposta ser exatamente [[NOTA_INTEIRA]]. Na dúvida, devolva só o conteúdo novo."
        : "") +
      "\n\n--- Pedido ---\n" +
      (text || "Siga as suas instruções.") +
      "\n\n--- Nota atual ---\n" +
      (md.slice(0, 40000).trim() || "(vazia)")
    );
  };
  // põe a resposta no lugar do pedido, ou troca a nota toda se foi isso que se pediu; devolve onde ela termina
  const putAnswer = (asked) => (ed, range, md) => {
    if (!WHOLE.test(md)) {
      const end = placeAnswer(ed, range, md.trim());
      const { doc, tr } = ed.state;
      ed.view.dispatch(tr.setSelection(Selection.near(doc.resolve(Math.min(end, doc.content.size)), -1))); // segue escrevendo depois
      return end;
    }
    const all = md.replace(WHOLE, "").trim();
    if (!all) throw new Error(t("note.genFail"));
    if (!ed.state.doc.eq(asked)) throw new Error(t("block.aiGone"));
    ed.commands.setContent(all);
    handleContent(ed.storage.markdown.getMarkdown()); // setContent não dispara onUpdate
    revealBlocks(ed.view, 0, ed.state.doc.content.size);
    return 0;
  };
  // o pedido na nota: com a chave do Claude vai para o agente (notas, internet, vídeos);
  // sem ela, os outros provedores escrevem o texto, mas pesquisa na internet não dá
  const META = /^\s*\[\[META\]\]\s*([^\n|]*)\|([^\n]*)\n?/;
  const askAi = async (ed, text, agents = [], meta = false) => {
    if (!getClaudeKey()) {
      if (needsWeb(text)) throw new Error(t("ai.webNeedsClaude"));
      return generateNote(askPrompt(ed, text, agents), meta);
    }
    const markdown = ed.storage.markdown.getMarkdown();
    const persona = agents.map((a) => (a.content || "").trim()).filter(Boolean).join("\n\n---\n\n");
    const ctl = (halt.current = new AbortController());
    const steps = {};
    setStep("");
    try {
      const { answer, created, edited } = await runAgent({
        history: [],
        userText: notePrompt({ text, persona, markdown }),
        lang,
        mode: "note",
        note: { id, markdown },
        untitled: meta,
        signal: ctl.signal,
        on: {
          toolStart: ({ id: k, name, input }) => { steps[k] = { name, input }; setStep(stepLabel(t, name, input)); },
          toolEnd: ({ id: k, result }) => { const s = steps[k]; if (s && result?.error === "max_uses_exceeded") setStep(stepLabel(t, s.name, s.input, result)); },
        },
      });
      if (created.length || edited.length) onChanged?.();
      const m = META.exec(answer);
      if (!m) return { content: answer };
      return { content: answer.slice(m[0].length), emoji: m[1].trim(), title: m[2].trim() };
    } catch (e) {
      throw e?.code === "ABORTED" ? e : new Error(agentErrorMessage(e, t));
    } finally {
      if (halt.current === ctl) halt.current = null;
      setStep("");
    }
  };
  const sendAsk = async ({ text, agents }) => {
    const ed = editorRef.current;
    const me = (asking.current = {});
    const asked = ed.state.doc;
    const meta = untitled && !agents.length;
    setStage("writing");
    try {
      const { content, title, emoji } = await askAi(ed, text, agents, meta);
      if (asking.current !== me || gone.current || ed.isDestroyed) return;
      if (!content?.trim()) throw new Error(t("note.genFail"));
      const { pos } = aiSlot(ed);
      const end = putAnswer(asked)(ed, { from: pos, to: pos }, content);
      closeAsk(true);
      if (end) revealBlocks(ed.view, pos, end);
      const patch = {};
      if (meta && title) patch.title = title;
      if (meta && emoji) patch.emoji = Array.from(emoji.trim())[0] || emoji.trim();
      if (Object.keys(patch).length) queueSave(patch);
    } catch (e) {
      if (asking.current !== me || e?.code === "ABORTED") return;
      asking.current = null;
      setStage(null); // o campo segue aberto com o pedido, para tentar de novo
      toast(e.message || t("note.genFail"));
    }
  };

  // a IA trabalha num trecho da nota e o resultado entra no lugar dele, via put()
  const rewrite = async (ed, target, prompt, put, gen = () => generateNote(prompt, false)) => {
    const original = ed.state.doc.slice(target.from, target.to).content;
    holdRange(ed, { ...target, cls: "ai-busy" });
    setStage("writing");
    try {
      const { content } = await gen();
      if (gone.current || ed.isDestroyed) return;
      if (!content?.trim()) throw new Error(t("note.genFail"));
      // a nota pode ter sido editada enquanto a IA respondia: o trecho anda junto,
      // mas se ele mesmo mudou não dá para escrever por cima
      const now = heldRange(ed);
      if (!now || !ed.state.doc.slice(now.from, now.to).content.eq(original))
        throw new Error(t("block.aiGone"));
      const end = put(ed, now, content);
      ed.view.focus(); // ⌘Z já desfaz
      if (now.inline) {
        holdRange(ed, { from: now.from, to: end, cls: "ai-new" });
        setTimeout(() => !ed.isDestroyed && heldRange(ed)?.cls === "ai-new" && holdRange(ed, null), 700);
      } else if (end) revealBlocks(ed.view, now.from, end);
    } catch (e) {
      if (e?.code !== "ABORTED") toast(e.message || t("note.genFail"));
    } finally {
      if (!ed.isDestroyed && heldRange(ed)?.cls === "ai-busy") holdRange(ed, null);
      setStage(null);
    }
  };

  // painel de edição: a IA reescreve só aquele bloco ou a seleção
  const editRange = async ({ from, to, sel }, request) => {
    const ed = editorRef.current;
    const target = ed && aiTarget(ed.state.doc, from, to, !sel);
    if (!target || stage) return;
    if (sel) ed.commands.setTextSelection(target.to); // a barra sai da frente
    const prompt =
      (target.inline
        ? "Abaixo está um pedaço de texto tirado do meio de uma nota. Reescreva SOMENTE esse pedaço conforme o pedido, " +
          "no mesmo idioma e de forma que ele continue encaixando na frase de onde saiu. Devolva só o texto, " +
          "sem título, lista, aspas nem comentários. Pedido: "
        : "Abaixo está um trecho de uma nota em Markdown. Reescreva SOMENTE esse trecho conforme o pedido, " +
          "no mesmo idioma e mantendo o tipo de cada bloco (título continua título, item continua item), a menos que " +
          "o pedido diga o contrário. Devolva só o trecho em Markdown, sem comentários. Pedido: ") +
      request +
      "\n\n--- Trecho ---\n" +
      rangeMarkdown(ed, target);
    await rewrite(ed, target, prompt, replaceRange);
  };

  // espaço no modo IA: o que foi falado já está escrito na nota; a IA troca pelo resultado
  const runSpoken = async ({ from, to, text }) => {
    const ed = editorRef.current;
    if (!ed || stage) return;
    await rewrite(ed, { from, to }, askPrompt(ed, text), putAnswer(ed.state.doc), () => askAi(ed, text));
  };
  runSpokenRef.current = runSpoken;

  // ---------- lembretes ----------
  const findReminderNode = (rid) => {
    const ed = editorRef.current;
    if (!ed) return null;
    let found = null;
    ed.state.doc.descendants((node, pos) => {
      if (node.type.name === "reminder" && node.attrs.id === rid) {
        found = { node, pos };
        return false;
      }
    });
    return found;
  };
  const updateReminderNode = (rid, attrs) => {
    const ed = editorRef.current;
    const f = findReminderNode(rid);
    if (ed && f) ed.view.dispatch(ed.state.tr.setNodeMarkup(f.pos, undefined, { ...f.node.attrs, ...attrs }));
  };

  const addReminder = async () => {
    const ed = editorRef.current;
    if (!ed) return;
    let row;
    try {
      row = await remindersApi.create({ note_id: id, text: "", kind: "once" });
    } catch {
      return;
    }
    reminderCache.current[row.id] = "";
    ed.chain().focus().insertContent({ type: "reminder", attrs: { id: row.id, done: false, kind: "once" } }).run();
    setReminderCfg({ id: row.id, initial: { kind: "once" } });
  };

  const openReminderConfig = (rid) => {
    const f = findReminderNode(rid);
    const a = f?.node.attrs;
    setReminderCfg({
      id: rid,
      initial: a ? { kind: a.kind, fireAt: a.fireAt, time: a.time, intervalHours: a.intervalHours } : { kind: "once" },
    });
  };

  const saveReminderConfig = async (cfg) => {
    const rid = reminderCfg?.id;
    setReminderCfg(null);
    if (!rid) return;
    const { next_fire_at, summary } = computeSchedule(cfg, t);
    updateReminderNode(rid, {
      kind: cfg.kind,
      fireAt: cfg.fireAt || null,
      time: cfg.time || null,
      intervalHours: cfg.intervalHours || null,
      summary,
    });
    try {
      await remindersApi.update(rid, {
        kind: cfg.kind,
        fire_at: cfg.kind === "once" ? next_fire_at : null,
        time_of_day: cfg.time || null,
        interval_hours: cfg.intervalHours || null,
        next_fire_at,
        active: true,
        done: false,
      });
    } catch {}
    editorRef.current?.chain().focus().run();
  };

  const setReminderDone = (rid, done) => {
    remindersApi.update(rid, { done, active: !done }).catch(() => {});
  };
  addReminderRef.current = addReminder;
  openReminderConfigRef.current = openReminderConfig;

  // ---------- subpáginas / hierarquia ----------
  const addSubpage = async () => {
    const ed = editorRef.current;
    if (!ed) return;
    let child;
    try {
      child = await notesApi.create({ parent_id: id, title: t("note.newSubpage") });
    } catch {
      return;
    }
    ed.chain().focus().insertContent(`<a href="/note/${child.id}">${child.title}</a> `).run();
    try {
      await notesApi.update(id, { content: ed.storage.markdown.getMarkdown() });
    } catch {}
    onChanged?.();
    navigate(`/note/${child.id}`);
  };
  addSubpageRef.current = addSubpage;

  // aninha uma nota existente (mencionada) como filha da atual, evitando ciclo
  const linkNoteAsChild = async (childId) => {
    if (!childId || childId === id) return;
    const map = new Map(allNotes.map((n) => [n.id, n]));
    if (note) map.set(id, note);
    if (isAncestor(map, id, childId)) return; // child é ancestral -> evita ciclo
    try {
      await notesApi.update(childId, { parent_id: id });
      onChanged?.();
    } catch {}
  };

  // sincroniza texto dos lembretes e apaga do banco os removidos da nota
  const syncReminders = async () => {
    const ed = editorRef.current;
    if (!ed || !isSupabaseConfigured) return;
    const present = new Map();
    ed.state.doc.descendants((node) => {
      if (node.type.name === "reminder" && node.attrs.id) present.set(node.attrs.id, node.textContent || "");
    });
    for (const [rid, text] of present) {
      if (reminderCache.current[rid] !== text) {
        reminderCache.current[rid] = text;
        remindersApi.update(rid, { text }).catch(() => {});
      }
    }
    try {
      const rows = await remindersApi.listForNote(id);
      for (const r of rows)
        if (!present.has(r.id)) {
          remindersApi.remove(r.id).catch(() => {});
          delete reminderCache.current[r.id];
        }
    } catch {}
  };

  // junta as mudanças feitas antes do salvamento sair (senão a última apagava as outras)
  const queueSave = (patch) => {
    setNote((n) => ({ ...n, ...patch }));
    setStatus("saving");
    const prev = pending.current?.id === id ? pending.current : null;
    clearTimeout(prev?.timer);
    const job = { id, patch: { ...prev?.patch, ...patch } };
    pending.current = job;
    job.timer = setTimeout(async () => {
      if (pending.current === job) pending.current = null;
      if (draft.current?.id === id) {
        const first = draft.current;
        draft.current = null;
        creating.current = notesApi.create({ ...first, ...job.patch });
        try {
          await creating.current;
        } catch (e) {
          draft.current = first;
          toast(e.message || String(e));
          return;
        }
      } else {
        await creating.current; // a nota do dia ainda está sendo criada
        await notesApi.update(id, job.patch);
      }
      if (pending.current) return; // já tem mudança nova na fila: segue "salvando"
      setStatus("saved");
      onChanged?.();
      setTimeout(() => setStatus((s) => (s === "saved" ? "idle" : s)), 1500);
    }, 600);
  };

  const handleContent = (content) => {
    if (known.current.id === id && content === known.current.content) return; // nada mudou: não mostra "salvando"
    known.current = { id, content };
    if (draft.current?.id === id && !content.trim()) return; // o editor avisa ao abrir: dia vazio não vira nota
    queueSave({ content });
    clearTimeout(remSyncTimer.current);
    remSyncTimer.current = setTimeout(syncReminders, 900);
  };

  const exportMd = () => {
    const blob = new Blob([note.content || ""], { type: "text/markdown" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${(note.title || "nota").replace(/\s+/g, "-").toLowerCase()}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importMd = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    queueSave({ content: text, title: file.name.replace(/\.md$/i, "") });
    e.target.value = "";
  };

  const confirmDelete = async () => {
    setConfirmOpen(false);
    await notesApi.remove(id);
    onDeleted?.(id);
  };

  const insertLink = ({ text, href }) => {
    setLinkOpen(false);
    const ed = editorRef.current;
    if (ed)
      ed.chain().focus().insertContent(`<a href="${href}">${text}</a> `).run();
    // mencionar uma nota interna aninha ela como subpágina desta
    const m = /\/note\/([\w-]+)/.exec(href || "");
    if (m) linkNoteAsChild(m[1]);
  };

  // clique em link: nota interna navega no app, externo abre em nova aba
  const onBodyClick = (e) => {
    const a = e.target.closest && e.target.closest("a");
    if (a) {
      const href = a.getAttribute("href");
      if (!href) return;
      e.preventDefault();
      if (href.startsWith("/note/")) navigate(href);
      else window.open(href, "_blank", "noopener");
      return;
    }
  };

  // área clicável abaixo do editor -> garante uma linha no fim e foca nela
  // (sem rolar pro topo: seta a seleção e foca o DOM com preventScroll)
  const addLineAtEnd = () => {
    if (readMode) return;
    const ed = editorRef.current;
    if (!ed) return;
    const last = ed.state.doc.lastChild;
    const emptyPara =
      last && last.type.name === "paragraph" && last.content.size === 0;
    if (!emptyPara) {
      ed.chain()
        .insertContentAt(ed.state.doc.content.size, { type: "paragraph" })
        .run();
    }
    ed.commands.setTextSelection(ed.state.doc.content.size);
    try {
      ed.view.dom.focus({ preventScroll: true });
    } catch {
      ed.view.dom.focus();
    }
  };

  // marca/desmarca todas as checkboxes (to-dos) da página
  const toggleAllChecks = () => {
    const ed = editorRef.current;
    if (!ed) return;
    let total = 0,
      checked = 0;
    ed.state.doc.descendants((n) => {
      if (n.type.name === "taskItem") {
        total++;
        if (n.attrs.checked) checked++;
      }
    });
    if (!total) return;
    const target = checked < total; // se nem todas marcadas -> marca todas
    ed.chain()
      .focus()
      .command(({ tr }) => {
        tr.doc.descendants((n, pos) => {
          if (n.type.name === "taskItem" && n.attrs.checked !== target)
            tr.setNodeMarkup(pos, undefined, { ...n.attrs, checked: target });
        });
        return true;
      })
      .run();
  };

  // Enter adiciona e espera a próxima; o botão adiciona e fecha
  const addTag = (more = false) => {
    const tag = tagInput.trim().replace(/^#/, "");
    if (tag && !(note.tags || []).includes(tag)) queueSave({ tags: [...(note.tags || []), tag] });
    setTagInput("");
    setTagAdding(more);
  };
  const focusBody = () => editorRef.current?.commands.focus("start");


  // sincroniza o título (carregar nota / título gerado pela IA) sem mover o cursor
  useEffect(() => {
    const el = titleRef.current;
    if (el && el.textContent !== (note?.title || ""))
      el.textContent = note?.title || "";
  }, [note?.title]);

  if (!note) return showLoader ? <Spinner /> : null;
  // ainda sem título nem emoji: a IA pode sugerir os dois
  const untitled =
    (!note.title || note.title === "Sem título") &&
    (!note.emoji || note.emoji === "📄");

  return (
    <div className="editor-page" style={{ "--note-fs": FONT_SCALES[fontIdx] }}>
      <input
        ref={fileInput}
        type="file"
        accept=".md,text/markdown"
        hidden
        onChange={importMd}
      />
      <div className="editor-body fade-in">
        <FindInNote editor={editor} />
        <div className="title-meta">
          <div className="emoji-wrap">
            <button
              className="emoji-input"
              onClick={() => setEmojiOpen((o) => !o)}
              title={t("note.pickEmoji")}
            >
              {note.emoji || "📄"}
            </button>
            {emojiOpen && (
              <EmojiPicker
                onPick={(e) => {
                  queueSave({ emoji: e });
                  setEmojiOpen(false);
                }}
                onClose={() => setEmojiOpen(false)}
              />
            )}
          </div>
          <div className="title-controls">
            {tagAdding && (
              <input
                className="tag-input"
                autoFocus
                placeholder="tag"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onBlur={() => setTagAdding(false)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && tagInput.trim()) {
                    e.preventDefault();
                    addTag(true);
                  } else if (e.key === "Escape") setTagAdding(false);
                }}
              />
            )}
            {!readMode && (
              <SpaceMode dictating={dictating} disabled={!!stage} onTalk={talk} />
            )}
            <button
              className={"meta-btn" + (tagAdding ? " active" : "")}
              onMouseDown={(e) => e.preventDefault()} /* o campo não perde o foco antes do clique */
              onClick={() => (tagAdding ? addTag() : setTagAdding(true))}
              title={t("note.addTag")}
              aria-label={t("note.addTag")}
              aria-expanded={tagAdding}
            >
              <Tag size={16} />
            </button>
            <button
              className={"meta-btn" + (readMode ? " active" : "")}
              onClick={toggleRead}
              title={t("note.readMode")}
              aria-label={t("note.readMode")}
              aria-pressed={readMode}
            >
              <BookOpen size={17} />
            </button>
            <button
              ref={moreBtn}
              className="meta-btn head-more"
              title={t("common.more")}
              aria-label={t("common.more")}
              aria-haspopup="true"
              aria-expanded={!!headMenu}
              onClick={openHeadMenu}
            >
              <MoreHorizontal size={18} />
            </button>
          </div>
        </div>
        {/* a linha inteira leva o cursor ao título, como quando ele ocupava tudo */}
        <div
          className="title-row"
          onMouseDown={(e) => {
            if (readMode || e.target !== e.currentTarget) return;
            e.preventDefault();
            titleRef.current.focus();
            window.getSelection().selectAllChildren(titleRef.current);
            window.getSelection().collapseToEnd();
          }}
        >
          <div
            ref={titleRef}
            className="title-input"
            contentEditable={!readMode}
            suppressContentEditableWarning
            data-placeholder={t("common.untitled")}
            onInput={(e) => queueSave({ title: e.currentTarget.textContent })}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === "ArrowDown") {
                e.preventDefault();
                focusBody();
              }
            }}
          />
          <span className="save-tag" role="status">
            {status === "saving" && (
              <span key="saving">
                <Loader2 size={14} className="spin" /> {t("common.savingEllipsis")}
              </span>
            )}
            {status === "saved" && (
              <span key="saved" className="ok">
                <Check size={14} /> {t("common.saved")}
              </span>
            )}
          </span>
        </div>
        {visibleTags(note.tags).length > 0 && (
          <div className="tags-row">
            {visibleTags(note.tags).map((t) => (
              <span className="tag-chip" key={t}>
                <span className="tag-text">{t}</span>
                <button
                  onClick={() =>
                    queueSave({
                      tags: (note.tags || []).filter((x) => x !== t),
                    })
                  }
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        <div
          ref={bodyRef}
          onClick={onBodyClick}
          className={"note-body" + (stage ? " generating" : "")}
          style={{ position: "relative" }}
        >
          {stage && !ask && halt.current && (
            <AgentProgress label={step || t("note.generating")} onCancel={stopAgent} />
          )}
          {ask && (
            <AiAsk at={askAt} voice={ask.voice} busy={!!stage} status={step} onSize={sizeAsk} onSend={sendAsk} onClose={closeAsk} />
          )}
          <Editor
            content={note.content}
            onChange={handleContent}
            onEditor={(ed) => {
              editorRef.current = ed;
              setEditor(ed);
            }}
            editable={!readMode}
            onAskAi={editRange}
          />
          {!readMode && (
            <div className="editor-pad" onClick={addLineAtEnd} />
          )}
        </div>
      </div>

      {headMenu && (
        <Menu
          x={headMenu.x}
          y={headMenu.y}
          align="right"
          className="note-menu"
          morphFrom={headMenu.sheet ? undefined : moreBtn}
          closeX={!headMenu.sheet}
          onClose={() => setHeadMenu(null)}
        >
          <div className="menu-fontsize">
            <span>{t("note.font")}</span>
            <div className="fs-options">
              {FONT_SCALES.map((s, i) => (
                <button
                  key={i}
                  className={i === fontIdx ? "active" : ""}
                  style={{ fontSize: 11 + i * 2.5 }}
                  onClick={() => setFontIdx(i)}
                  title={t("note.fontSize", { n: i + 1 })}
                >
                  A
                </button>
              ))}
            </div>
          </div>
          <button
            onClick={() => {
              setHeadMenu(null);
              toggleAllChecks();
            }}
          >
            <ListChecks size={14} /> {t("note.toggleAllTasks")}
          </button>
          <button
            onClick={() => {
              setHeadMenu(null);
              setShareOpen(true);
            }}
          >
            <Share2 size={14} /> {t("common.share")}
          </button>

          <button
            onClick={() => {
              setHeadMenu(null);
              fileInput.current?.click();
            }}
          >
            <Upload size={14} /> {t("note.importMd")}
          </button>
          <button
            onClick={() => {
              setHeadMenu(null);
              exportMd();
            }}
          >
            <Download size={14} /> {t("note.exportMd")}
          </button>
          <button
            className="danger"
            onClick={() => {
              setHeadMenu(null);
              setConfirmOpen(true);
            }}
          >
            <Trash2 size={14} /> {t("common.delete")}
          </button>
        </Menu>
      )}

      {confirmOpen && (
        <ConfirmDialog
          title={t("note.deleteAsk")}
          message={t("note.deleteUndo")}
          onConfirm={confirmDelete}
          onCancel={() => setConfirmOpen(false)}
        />
      )}
      {shareOpen && (
        <ShareDialog
          noteId={id}
          title={note.title}
          onClose={() => setShareOpen(false)}
        />
      )}
      {reminderCfg && (
        <ReminderDialog
          initial={reminderCfg.initial}
          onSave={saveReminderConfig}
          onCancel={() => setReminderCfg(null)}
        />
      )}
      {linkOpen && (
        <LinkDialog
          notes={allNotes}
          onConfirm={insertLink}
          onCancel={() => setLinkOpen(false)}
        />
      )}
    </div>
  );
}
