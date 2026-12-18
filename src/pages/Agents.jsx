import { useEffect, useRef, useState } from "react";
import { ArrowUp, Plus, Trash2, Check, Share2 } from "lucide-react";
import { marked } from "marked";
import { agentsApi } from "../lib/store";
import { useLang } from "../context/LanguageContext";
import ConfirmDialog from "../components/ConfirmDialog";
import ShareDialog from "../components/ShareDialog";
import EmojiPicker from "../components/EmojiPicker";
import PageHeader from "../components/PageHeader";
import EmptyState from "../components/EmptyState";
import Spinner from "../components/Spinner";
import { generateNote, getClaudeKey } from "../lib/ai";
import { runAgent, notePrompt, needsWeb, agentErrorMessage } from "../lib/agent";
import { stepLabel } from "../lib/agentSteps";
import { toast } from "../lib/toast";

// as instruções, num campo que parece campo; os botões começam uma parte que costuma faltar
function Prompt({ agent, mine, onChange }) {
  const { t } = useLang();
  const area = useRef(null);
  const text = agent.content || "";
  const start = (title) => {
    onChange((text.trim() ? text.trimEnd() + "\n\n" : "") + `## ${title}\n`);
    requestAnimationFrame(() => {
      area.current.focus();
      area.current.setSelectionRange(area.current.value.length, area.current.value.length);
    });
  };
  const parts = t("agents.parts").split(",").filter((p) => !text.includes(`## ${p}`));
  return (
    <section className="agent-block">
      <h3><label htmlFor="agent-prompt">{t("agents.prompt")}</label></h3>
      <p>{t("agents.promptHint")}</p>
      <div className="agent-field">
        <textarea
          id="agent-prompt"
          ref={area}
          className="agent-prompt"
          rows={9}
          readOnly={!mine}
          placeholder={t("agents.promptPlaceholder")}
          value={text}
          onChange={(e) => onChange(e.target.value)}
        />
        {mine && parts.length > 0 && (
          <div className="agent-parts">
            {parts.map((p) => (
              <button key={p} onClick={() => start(p)}><Plus size={13} /> {p}</button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

const render = (md) => marked.parse(String(md || "").replace(/</g, "&lt;"), { async: false, gfm: true, breaks: true });

// pede algo ao agente sem sair daqui, com as instruções como estão agora
function TryOut({ agent }) {
  const { t, lang } = useLang();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState("");
  const [step, setStep] = useState("");
  const halt = useRef(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; halt.current?.abort(); };
  }, []);
  const ready = text.trim() && (agent.content || "").trim();
  const run = async (e) => {
    e?.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    try {
      let content;
      if (getClaudeKey()) {
        // o mesmo agente da nota, como se o pedido fosse feito numa nota vazia com este agente
        const ctl = (halt.current = new AbortController());
        ({ answer: content } = await runAgent({
          history: [],
          userText: notePrompt({ text: text.trim(), persona: agent.content.trim(), markdown: "" }),
          lang,
          mode: "note",
          signal: ctl.signal,
          on: { toolStart: ({ name, input }) => alive.current && setStep(stepLabel(t, name, input)) },
        }));
      } else {
        if (needsWeb(text)) throw new Error(t("ai.webNeedsClaude"));
        ({ content } = await generateNote(`${agent.content.trim()}\n\n---\n\nResponda ao pedido abaixo seguindo as instruções acima. Devolva só o resultado, em Markdown.\n\n--- Pedido ---\n${text.trim()}`));
      }
      if (alive.current) setOut(content || "");
    } catch (err) {
      if (alive.current && err?.code !== "ABORTED") toast(agentErrorMessage(err, t) || t("note.genFail"));
    } finally {
      halt.current = null;
      if (alive.current) { setBusy(false); setStep(""); }
    }
  };
  return (
    <section className="agent-block">
      <h3>{t("agents.try")}</h3>
      <p>{t("agents.tryHint")}</p>
      <form className={"agent-field agent-try" + (busy ? " busy" : "")} onSubmit={run}>
        <textarea
          rows={1}
          value={text}
          placeholder={t("agents.tryPlaceholder")}
          aria-label={t("agents.try")}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) run(e);
          }}
        />
        <button className="ai-ask-btn go" disabled={!ready || busy} title={t("agents.try")} aria-label={t("agents.try")}><ArrowUp size={16} /></button>
      </form>
      <div role="status">
        {busy && (
          <p className="agent-wait">
            {step || t("note.generating")}…{" "}
            <button type="button" className="agent-stop" onClick={() => halt.current?.abort()} hidden={!halt.current}>{t("common.cancel")}</button>
          </p>
        )}
        {!busy && out && <div className="ai-md agent-out" dangerouslySetInnerHTML={{ __html: render(out) }} />}
      </div>
    </section>
  );
}

// Página de Agentes: prompts em Markdown reutilizáveis, escolhidos no campo da IA da nota.
// À esquerda quem existe; à direita o escolhido, editado direto no texto.
export default function Agents() {
  const { t } = useLang();
  const [agents, setAgents] = useState([]);
  const [sharedAgents, setSharedAgents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState(null); // sem escolha, o primeiro
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [confirm, setConfirm] = useState(null); // { id, name }
  const [shareFor, setShareFor] = useState(null); // { id, title }
  const [savedId, setSavedId] = useState(null);
  const timers = useRef({});
  const waiting = useRef({}); // o que ainda não foi salvo de cada agente
  const nameRef = useRef(null);

  const load = () => {
    agentsApi
      .list()
      .then(setAgents)
      .catch(() => {})
      .finally(() => setLoading(false));
    agentsApi.listShared().then(setSharedAgents).catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const create = async () => {
    const a = await agentsApi.create({ content: "" });
    setAgents((prev) => [a, ...prev]);
    open(a.id);
    requestAnimationFrame(() => nameRef.current?.focus());
  };
  const open = (id) => {
    setEmojiOpen(false);
    setOpenId(id);
  };

  // salva com debounce por agente, juntando os campos mexidos nesse meio tempo
  const patch = (id, p) => {
    setAgents((prev) => prev.map((a) => (a.id === id ? { ...a, ...p } : a)));
    waiting.current[id] = { ...waiting.current[id], ...p };
    clearTimeout(timers.current[id]);
    timers.current[id] = setTimeout(async () => {
      const all = waiting.current[id];
      delete waiting.current[id];
      try {
        await agentsApi.update(id, all);
      } catch (e) {
        waiting.current[id] = { ...all, ...waiting.current[id] }; // vai junto na próxima
        toast(e.message || String(e));
        return;
      }
      setSavedId(id);
      setTimeout(() => setSavedId((s) => (s === id ? null : s)), 1200);
    }, 500);
  };

  const all = [...agents, ...sharedAgents];
  const cur = all.find((a) => a.id === openId) || all[0];
  const mine = cur && agents.includes(cur);

  const row = (a) => (
    <button key={a.id} className={"agent-row" + (a === cur ? " on" : "")} aria-pressed={a === cur} onClick={() => open(a.id)}>
      <span className="orb">{a.emoji || "🤖"}</span>
      <span className="agent-row-text">
        <b>{a.title || t("agents.newAgent")}</b>
        <span>{(a.content || "").trim().split("\n")[0] || t("agents.noPrompt")}</span>
      </span>
    </button>
  );

  return (
    <div className="panel agents-page">
      <PageHeader title={t("nav.agents")} sub={<>{t("agents.subPre")}<code>/ia</code>{t("agents.subPost")}</>}>
        {/* lista vazia: a ação fica só dentro do EmptyState */}
        {(loading || agents.length > 0) && (
          <button className="btn-primary" onClick={create}>
            <Plus size={15} /> {t("agents.newAgent")}
          </button>
        )}
      </PageHeader>

      {loading ? (
        <Spinner inline />
      ) : (
        <>
          {agents.length === 0 && <EmptyState text={t("agents.empty")} actionLabel={t("agents.create")} onAction={create} />}
          {cur && (
            <div className="agents">
              <div className="agent-list">
                {agents.map(row)}
                {sharedAgents.length > 0 && <div className="agent-list-label">{t("agents.sharedWithMe")}</div>}
                {sharedAgents.map(row)}
              </div>

              <article className="agent-sheet" key={cur.id}>
                <header>
                  <div className="emoji-wrap">
                    <button className="orb big" disabled={!mine} onClick={() => setEmojiOpen((o) => !o)} aria-label={t("habits.changeEmoji")}>
                      {cur.emoji || "🤖"}
                    </button>
                    {emojiOpen && (
                      <EmojiPicker
                        onPick={(e) => {
                          patch(cur.id, { emoji: e });
                          setEmojiOpen(false);
                        }}
                        onClose={() => setEmojiOpen(false)}
                      />
                    )}
                  </div>
                  <input
                    ref={nameRef}
                    className="agent-name"
                    value={cur.title || ""}
                    readOnly={!mine}
                    placeholder={t("agents.agentName")}
                    aria-label={t("agents.agentName")}
                    onChange={(e) => patch(cur.id, { title: e.target.value })}
                  />
                  {savedId === cur.id && (
                    <span className="agent-saved" role="status">
                      <Check size={13} /> {t("common.saved")}
                    </span>
                  )}
                  {mine && (
                    <div className="agent-actions">
                      <button className="icon-btn" title={t("common.share")} aria-label={t("common.share")} onClick={() => setShareFor({ id: cur.id, title: cur.title })}>
                        <Share2 size={16} />
                      </button>
                      <button
                        className="icon-btn agent-del"
                        title={t("common.delete")}
                        aria-label={t("common.delete")}
                        onClick={() => setConfirm({ id: cur.id, name: cur.title || t("agents.agentFallback") })}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  )}
                </header>
                <Prompt agent={cur} mine={mine} onChange={(content) => patch(cur.id, { content })} />
                <TryOut agent={cur} />
              </article>
            </div>
          )}
        </>
      )}

      {confirm && (
        <ConfirmDialog
          title={t("agents.deleteAgent")}
          message={t("agents.deleteConfirm", { name: confirm.name })}
          onConfirm={async () => {
            await agentsApi.remove(confirm.id);
            setConfirm(null);
            load();
          }}
          onCancel={() => setConfirm(null)}
        />
      )}
      {shareFor && (
        <ShareDialog
          noteId={shareFor.id}
          title={shareFor.title}
          onClose={() => setShareFor(null)}
        />
      )}
    </div>
  );
}
