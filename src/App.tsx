
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";

import {
  edition,
  supabase,
  loadCatalog,
  startBallot,
  saveAnswer,
  finalizeBallot,
  type Member,
  type Question,
  type Answers,
} from "./api";

const muralUrl = "https://zghufrypduaiedahlqjw.supabase.co/storage/v1/object/public/mural/BOYZ.png";
const introAudioUrl = "https://zghufrypduaiedahlqjw.supabase.co/storage/v1/object/public/audios/WhatsApp%20Audio%202026-12-04%20at%202.06.58%20PM.mp4";
const signinImageUrl = "https://zghufrypduaiedahlqjw.supabase.co/storage/v1/object/public/mural/Mujer%20rubia%20estilo%20GTA%20con%20gafas.png";

type SaveStatus = "idle" | "saving" | "saved" | "error";
type QuestionFilter = "all" | "answered" | "pending";

const message = (e: unknown) =>
  typeof e === "object" && e !== null && "message" in e
    ? String(e.message)
    : "Error de conexión";

const memberOrder = [13, 2, 15, 5, 6, 1, 10, 12, 11, 8, 14, 3, 16, 9, 7, 4];
const memberColors: Record<number, string> = {13: "#FDE8D7", 2: "#F8DCC5", 15: "#F3D4BB", 5: "#EFCBAF", 6: "#EBC2A0", 1: "#E6BA96", 10: "#E0B18B", 12: "#DAA981", 11: "#D5A078", 8: "#CF986E", 14: "#A36B43", 3: "#905735", 16: "#7D482D", 9: "#693B25", 7: "#502B1B", 4: "#321B12"};

function MemberDropdown({ members, selected, disabled, onChange }: {
  members: Member[]; selected: string; disabled: boolean; onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const ordered = [...members].sort((a, b) => {
    const rank = (id: number) => { const i = memberOrder.indexOf(id); return i < 0 ? 999 : i; };
    return rank(a.id) - rank(b.id);
  });
  const current = ordered.find(m => String(m.id) === selected);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
  return <div className="member-dropdown" ref={root} onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false);
  }} onKeyDown={e => {
    if (e.key === "Escape" && open) { e.preventDefault(); setOpen(false); trigger.current?.focus(); }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) { setOpen(true); return; }
      const options = Array.from(root.current?.querySelectorAll<HTMLButtonElement>(".member-option") ?? []);
      const index = options.indexOf(document.activeElement as HTMLButtonElement);
      const next = index < 0 ? (e.key === "ArrowDown" ? 0 : options.length - 1) : (index + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
      options[next]?.focus();
    }
  }}>
    <span id="member-label" className="member-label">Tu nombre</span>
    <button ref={trigger} type="button" className="member-trigger" disabled={disabled} aria-expanded={open} aria-controls="member-options" aria-labelledby="member-label member-value" onClick={() => setOpen(v => !v)}>
      {current && <span className="member-swatch" aria-hidden="true" style={{backgroundColor: memberColors[current.id] ?? "#777"}} />}
      <span id="member-value">{current?.nombre ?? "Selecciona tu nombre"}</span>
      <span className="member-chevron" aria-hidden="true">⌄</span>
    </button>
    {open && <div id="member-options" className="member-options" role="group" aria-labelledby="member-label">
      {ordered.map(member => <button type="button" key={member.id} className="member-option" aria-pressed={String(member.id) === selected} onClick={() => { onChange(String(member.id)); setOpen(false); trigger.current?.focus(); }}>
        <span className="member-swatch" aria-hidden="true" style={{backgroundColor: memberColors[member.id] ?? "#777"}} />
        <span>{member.nombre}</span>
        {String(member.id) === selected && <span className="member-check" aria-hidden="true">✓</span>}
      </button>)}
    </div>}
  </div>;
}

export default function App() {
  const [step, go] = useState(-2);
  const [members, M] = useState<Member[]>([]);
  const [questions, Q] = useState<Question[]>([]);
  const [me, I] = useState<Member | null>(null);
  const [email, E] = useState("");
  const [votes, V] = useState<Answers>({});
  const [savedVotes, setSavedVotes] = useState<Answers>({});
  const [busy, B] = useState(false);
  const [error, X] = useState("");
  const [selected, S] = useState("");
  const [ready, R] = useState(false);
  const [opening, setOpening] = useState<{ at: number; offset: number } | null>(null);
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    let active = true;
    async function syncOpening() {
      try {
        if (!supabase) return;
        const { data, error } = await supabase.rpc("estado_apertura_censo", { p_edicion: edition });
        if (error || !data) throw error || new Error("Sin configuración");
        const at = Date.parse(data.apertura);
        const server = Date.parse(data.ahora);
        if (!Number.isFinite(at) || !Number.isFinite(server)) throw new Error("Fecha inválida");
        if (active) { setOpening({ at, offset: server - Date.now() }); setClock(Date.now()); }
      } catch { if (active) setOpening(null); }
    }
    void syncOpening();
    const poll = window.setInterval(syncOpening, 15000);
    const tick = window.setInterval(() => setClock(Date.now()), 1000);
    return () => { active = false; window.clearInterval(poll); window.clearInterval(tick); };
  }, []);
  const remaining = opening ? Math.max(0, Math.ceil((opening.at - clock - opening.offset) / 1000)) : 0;
  const votingOpen = opening !== null && remaining === 0;
  const countdown = [Math.floor(remaining / 86400), Math.floor(remaining / 3600) % 24, Math.floor(remaining / 60) % 60, remaining % 60];


  const [saveStatus, setSaveStatus] =
    useState<SaveStatus>("idle");

  const [lastSaved, setLastSaved] = useState("");
  const [resumed, setResumed] = useState(false);
  const [sessionEmail, setSessionEmail] = useState("");
  const [panelOpen, setPanelOpen] = useState(false);

  const [questionFilter, setQuestionFilter] =
    useState<QuestionFilter>("all");

  const [navigationTarget, setNavigationTarget] =
    useState<number | null>(null);

  const [muted, setMuted] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  const introAudioRef =
    useRef<HTMLAudioElement | null>(null);

  // ==========================================
  // AUDIO DE INTRODUCCIÓN
  // ==========================================

  useEffect(() => {
    if (step !== -2 || !introAudioUrl || muted) return;

    const audio = new Audio(introAudioUrl);

    audio.volume = 0.65;
    audio.loop = false;
    audio.preload = "auto";

    introAudioRef.current = audio;

    let started = false;
    let cancelled = false;
    let attempting = false;

    const removeListeners = () => {
      window.removeEventListener("click", playIntro);
      window.removeEventListener("touchend", playIntro);
      window.removeEventListener("keydown", playIntro);
    };

    const playIntro = async () => {
      if (started || cancelled || attempting) return;

      attempting = true;

      try {
        await audio.play();

        if (cancelled) {
          audio.pause();
          return;
        }

        started = true;
        removeListeners();
      } catch {
        // El navegador puede bloquear el autoplay.
      } finally {
        attempting = false;
      }
    };

    window.addEventListener("click", playIntro);
    window.addEventListener("touchend", playIntro);
    window.addEventListener("keydown", playIntro);

    void playIntro();

    return () => {
      cancelled = true;
      removeListeners();
      audio.pause();
      audio.currentTime = 0;
      introAudioRef.current = null;
    };
  }, [step, muted]);

  // ==========================================
  // AUDIOS DE LOS CANDIDATOS
  // ==========================================

  function stopAudio() {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
  }

  function playMemberAudio(member: Member) {
    stopAudio();

    if (muted || !member.audio_url) return;

    const audio = new Audio(member.audio_url);

    audio.volume = 0.8;
    audioRef.current = audio;

    void audio.play().catch(() => {});
  }

  function toggleSound() {
    if (!muted) {
      stopAudio();
      introAudioRef.current?.pause();
    }

    setMuted((value) => !value);
  }

  // ==========================================
  // CARGAR CATÁLOGO
  // ==========================================

  useEffect(() => {
    let alive = true;

    loadCatalog()
      .then((data) => {
        if (!alive) return;

        M(data.members);
        Q(data.questions);
        R(true);
      })
      .catch((e) => {
        if (alive) X(message(e));
      });

    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
    stopAudio();

    return () => stopAudio();
  }, [step]);

  // ==========================================
  // PREGUNTAS Y VALIDACIONES
  // ==========================================

  const total = questions.length;
  const q = questions[step];
  const awardTheme = me && q
    ? /^MVP\b/i.test(q.texto) ? "mvp"
    : /^LVP\b/i.test(q.texto) ? "lvp"
    : /^(MVD|LVD|MIP|BLACKIE|WHITIE)\b/i.test(q.texto) || q.categoria.toLowerCase() === "awards" ? "special"
    : null
    : null;

  function validOptions(question: Question) {
    return members.filter(
      (member) =>
        (
          question.candidatos_permitidos === null ||
          question.candidatos_permitidos.includes(member.id)
        ) &&
        (
          question.permite_autovoto ||
          member.id !== me?.id
        )
    );
  }

  function validAnswer(
    question: Question,
    answers: Answers
  ) {
    const ids = answers[question.id] ?? [];
    const required = question.cantidad_selecciones;
    const allowed = validOptions(question).map(member => member.id);
    return ids.length === required && new Set(ids).size === required &&
      ids.every(id => allowed.includes(id));
  }

  const count = questions.filter((question) =>
    validAnswer(question, savedVotes)
  ).length;

  const pendingCount = total - count;

  function sameAnswer(a: number[] = [], b: number[] = []) {
    return a.length === b.length && a.every(id => b.includes(id));
  }

  const currentUnsaved = Boolean(
    q && !sameAnswer(votes[q.id], savedVotes[q.id])
  );

  const hasUnsavedChanges = questions.some(
    (question) =>
      !sameAnswer(votes[question.id], savedVotes[question.id])
  );

  useEffect(() => {
    if (!hasUnsavedChanges) return;

    const handleBeforeUnload = (
      event: BeforeUnloadEvent
    ) => {
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener(
      "beforeunload",
      handleBeforeUnload
    );

    return () => {
      window.removeEventListener(
        "beforeunload",
        handleBeforeUnload
      );
    };
  }, [hasUnsavedChanges]);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        setNavigationTarget(null);
        setPanelOpen(false);
      }
    };

    window.addEventListener("keydown", handleEscape);

    return () => {
      window.removeEventListener(
        "keydown",
        handleEscape
      );
    };
  }, [busy]);

  // ==========================================
  // SELECCIONAR CANDIDATO
  // ==========================================

  function selectCandidate(member: Member) {
    if (!q || busy) return;

    const current = votes[q.id] ?? [];
    let next: number[];
    if (q.cantidad_selecciones === 1) next = [member.id];
    else if (current.includes(member.id)) next = current.filter(id => id !== member.id);
    else if (current.length < q.cantidad_selecciones) next = [...current, member.id];
    else { X("Deselecciona un integrante antes de elegir otro."); return; }
    V(previous => ({ ...previous, [q.id]: next }));
    X("");
    setSaveStatus("idle");
    if (next.includes(member.id)) playMemberAudio(member);
    else stopAudio();
  }

  // ==========================================
  // INICIAR O RECUPERAR VOTACIÓN
  // ==========================================

  async function enter() {
    if (!votingOpen) { X("La votación aún no está disponible."); return; }
    if (busy) return;

    const member = members.find(
      (item) => String(item.id) === selected
    );

    if (!member) {
      X("Selecciona tu nombre.");
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail) {
      X("Introduce tu correo electrónico.");
      return;
    }

    B(true);
    X("");

    try {
      const draft = await startBallot(
        member.id,
        normalizedEmail
      );

      const answers = draft.respuestas || {};

      I(member);
      setSessionEmail(normalizedEmail);

      V(answers);
      setSavedVotes(answers);

      setLastSaved(draft.updated_at || "");
      setSaveStatus("idle");

      setResumed(Object.keys(answers).length > 0);

      const firstPending = questions.findIndex(
        (question) => {
          const ids = answers[question.id] ?? [];
          return ids.length !== question.cantidad_selecciones ||
            new Set(ids).size !== ids.length || ids.some(id =>
              !members.some(m => m.id === id) ||
              (question.candidatos_permitidos !== null && !question.candidatos_permitidos.includes(id)) ||
              (!question.permite_autovoto && id === member.id));
        }
      );

      go(firstPending === -1 ? total : firstPending);
    } catch (e) {
      X(message(e));
    } finally {
      B(false);
    }
  }

  // ==========================================
  // GUARDAR RESPUESTA EN SUPABASE
  // ==========================================

  async function persistCurrentAnswer() {
    if (!me || !q) return false;

    const candidateIds = votes[q.id] ?? [];

    if (!validAnswer(q, votes)) {
      X(`Debes seleccionar exactamente ${q.cantidad_selecciones} integrante(s).`);
      return false;
    }

    if (!currentUnsaved) return true;

    B(true);
    X("");
    setSaveStatus("saving");

    try {
      const draft = await saveAnswer(
        me.id,
        sessionEmail,
        q.id,
        candidateIds
      );

      const answers = draft.respuestas || {};

      V(answers);
      setSavedVotes(answers);

      setLastSaved(draft.updated_at || "");
      setSaveStatus("saved");

      return true;
    } catch (e) {
      X(message(e));
      setSaveStatus("error");

      return false;
    } finally {
      B(false);
    }
  }

  // ==========================================
  // NAVEGACIÓN
  // ==========================================

  function completeNavigation(target: number) {
    stopAudio();

    setPanelOpen(false);
    setNavigationTarget(null);
    setSaveStatus("idle");
    setResumed(false);

    X("");
    go(target);
  }

  function navigateTo(target: number) {
    if (busy || target === step) return;

    if (currentUnsaved) {
      setNavigationTarget(target);
      return;
    }

    completeNavigation(target);
  }

  async function saveAndNavigate() {
    if (navigationTarget === null || busy) return;

    const target = navigationTarget;
    const success = await persistCurrentAnswer();

    if (success) {
      completeNavigation(target);
    }
  }

  function discardAndNavigate() {
    if (navigationTarget === null || busy) return;

    V({ ...savedVotes });

    completeNavigation(navigationTarget);
  }

  async function nextQuestion() {
    if (busy || !q) return;

    if ((votes[q.id] ?? []).length > 0 || currentUnsaved) {
      const success = await persistCurrentAnswer();

      if (!success) return;
    }

    completeNavigation(
      step === total - 1 ? total : step + 1
    );
  }

  function goToFirstPending() {
    const index = questions.findIndex(
      (question) => !validAnswer(question, savedVotes)
    );

    navigateTo(index === -1 ? total : index);
  }

  function exitToHome() {
    if (busy) return;

    if (hasUnsavedChanges) {
      const confirmed = window.confirm(
        "Tienes una respuesta sin guardar. " +
        "¿Quieres salir de todos modos?"
      );

      if (!confirmed) return;
    }

    stopAudio();

    I(null);
    E("");
    S("");
    V({});
    setSavedVotes({});
    setSessionEmail("");
    setLastSaved("");
    setResumed(false);
    setPanelOpen(false);
    setNavigationTarget(null);
    setSaveStatus("idle");

    X("");
    go(-2);
  }

  // ==========================================
  // FINALIZAR VOTACIÓN
  // ==========================================

  async function finish() {
    if (
      !me ||
      busy ||
      count !== total ||
      hasUnsavedChanges
    ) {
      return;
    }

    B(true);
    X("");

    try {
      await finalizeBallot(me.id, sessionEmail);

      stopAudio();
      go(total + 1);
    } catch (e) {
      X(message(e));
    } finally {
      B(false);
    }
  }

  // ==========================================
  // ESTADO DE GUARDADO
  // ==========================================

  function renderSaveStatus() {
    if (saveStatus === "saving") {
      return (
        <span className="save-status saving">
          Guardando respuesta…
        </span>
      );
    }

    if (saveStatus === "error") {
      return (
        <span className="save-status error">
          No se pudo guardar
        </span>
      );
    }

    if (currentUnsaved) {
      return (
        <span className="save-status unsaved">
          Respuesta sin guardar
        </span>
      );
    }

    if (saveStatus === "saved" || lastSaved) {
      return (
        <span className="save-status saved">
          ✓ Progreso guardado
        </span>
      );
    }

    return (
      <span className="save-status">
        Guardado automático al avanzar
      </span>
    );
  }

  // ==========================================
  // PANEL DE PREGUNTAS
  // ==========================================

  const filteredQuestions = questions
    .map((question, index) => ({
      question,
      index,
      answered: validAnswer(question, savedVotes),
    }))
    .filter(({ answered }) => {
      if (questionFilter === "answered") return answered;
      if (questionFilter === "pending") return !answered;

      return true;
    });

  function answerNames(question: Question, answers: Answers) {
    return (answers[question.id] ?? []).map(id => members.find(m => m.id === id)?.nombre).filter(Boolean).join(" y ");
  }

  function renderQuestionPanel() {
    return (
      <div className="question-panel">
        <div className="question-panel-header">
          <div>
            <p className="eyebrow">TU PROGRESO</p>
            <h3>Todas las preguntas</h3>
          </div>

          <button
            type="button"
            className="back"
            onClick={() => setPanelOpen(false)}
          >
            Cerrar ×
          </button>
        </div>

        <div className="panel-stats" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8, margin: "20px 0 24px" }}>
          {[
            { value: count, label: "Respondidas" },
            { value: pendingCount, label: "Pendientes" },
            { value: `${total ? Math.round((count / total) * 100) : 0}%`, label: "Completado" },
          ].map(({ value, label }) => (
            <div key={label} style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, padding: "14px 4px", minWidth: 0, background: "rgba(255,255,255,.035)", border: "1px solid rgba(255,255,255,.08)", borderRadius: 12 }}>
              <strong style={{ fontSize: 24, lineHeight: 1, color: "#fff5ed" }}>{value}</strong>
              <span style={{ fontSize: 11, color: "#ad9dbd", textAlign: "center" }}>{label}</span>
            </div>
          ))}
        </div>

        <div className="question-grid">
          {questions.map((question, index) => {
            const answered = validAnswer(
              question,
              savedVotes
            );

            return (
              <button
                type="button"
                key={question.id}
                disabled={busy}
                className={[
                  "question-number",
                  answered ? "answered" : "pending",
                  index === step ? "current" : "",
                ].join(" ")}
                onClick={() => navigateTo(index)}
              >
                {question.orden}
              </button>
            );
          })}
        </div>

        <div className="question-filters">
          <button
            type="button"
            className={
              questionFilter === "all" ? "active" : ""
            }
            onClick={() => setQuestionFilter("all")}
          >
            Todas
          </button>

          <button
            type="button"
            className={
              questionFilter === "answered" ? "active" : ""
            }
            onClick={() => setQuestionFilter("answered")}
          >
            Respondidas
          </button>

          <button
            type="button"
            className={
              questionFilter === "pending" ? "active" : ""
            }
            onClick={() => setQuestionFilter("pending")}
          >
            Pendientes
          </button>
        </div>

        <div className="question-list">
          {filteredQuestions.map(
            ({ question, index, answered }) => {
              const candidateNames = answerNames(question, savedVotes);

              return (
                <button
                  type="button"
                  key={question.id}
                  disabled={busy}
                  className={[
                    "question-list-item",
                    answered ? "answered" : "pending",
                    index === step ? "current" : "",
                  ].join(" ")}
                  onClick={() => navigateTo(index)}
                >
                  <span className="question-list-number">
                    {question.orden}
                  </span>

                  <span className="question-list-content">
                    <strong>{question.texto}</strong>

                    <small>
                      {answered
                        ? candidateNames
                        : "Sin responder"}
                    </small>
                  </span>

                  <span>{answered ? "✓" : "→"}</span>
                </button>
              );
            }
          )}

          {!filteredQuestions.length && (
            <p className="muted">
              No hay preguntas en este filtro.
            </p>
          )}
        </div>

        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={goToFirstPending}
        >
          {pendingCount
            ? "Ir a la primera pendiente"
            : "Revisar votación"}{" "}
          →
        </button>
      </div>
    );
  }

  // ==========================================
  // INTERFAZ PRINCIPAL
  // ==========================================

  return (
    <div className={`shell${awardTheme ? ` award-theme award-${awardTheme}` : ""}`}>
      {awardTheme && (
        <div key={awardTheme} className="award-ambient" aria-hidden="true">
          {awardTheme === "mvp" && Array.from({ length: 18 }, (_, i) => (
            <i key={i} style={{ left: `${(i * 37 + 7) % 100}%`, top: `${(i * 23 + 11) % 100}%`, animationDelay: `${-(i % 7)}s`, animationDuration: `${6 + i % 5}s` }} />
          ))}
        </div>
      )}

      {/* HEADER: OCULTO EN LA PORTADA */}

      {step !== -2 && (
        <header>
          <a
            className="brand"
            href="#"
            onClick={(event) => {
              event.preventDefault();
              exitToHome();
            }}
          >
            PCHS<span> / AWARDS</span>
          </a>

          <span className="edition">
            EDICIÓN · {edition}
          </span>

          <button
            type="button"
            className="sound-toggle"
            onClick={toggleSound}
            aria-label={
              muted ? "Activar sonido" : "Silenciar sonido"
            }
            title={
              muted ? "Activar sonido" : "Silenciar sonido"
            }
          >
            {muted ? "🔇" : "🔊"}
          </button>
        </header>
      )}

      <main key={step} className="screen">

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        {/* =====================================
            PORTADA GTA VI
        ===================================== */}

        {step === -2 ? (
          <section
            className="hero hero-with-mural"
            style={{
              "--mural-image": muralUrl
                ? `url("${muralUrl}")`
                : "none",

              backgroundImage: muralUrl
                ? `linear-gradient(
                    180deg,
                    rgba(16, 11, 32, 0.30) 0%,
                    rgba(16, 11, 32, 0.48) 50%,
                    rgba(16, 11, 32, 0.95) 100%
                  ), url("${muralUrl}")`
                : undefined,
            } as CSSProperties}
          >
            <div className="orbit">
              <svg viewBox="0 0 120 120">
                <path
                  d="M35 20h50v35a25 25 0 0 1-50 0z
                     M35 29H17v15a22 22 0 0 0 22 22
                     M85 29h18v15a22 22 0 0 1-22 22
                     M60 80v20
                     M38 103h44"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="4"
                />
              </svg>
            </div>

            <p className="eyebrow">
              LA VOTACIÓN OFICIAL
            </p>

            <h1>EL CENSO<br/><em>PACHAS 2026</em></h1>

            <button
              className="primary"
              disabled={!ready || !total || !votingOpen}
              onClick={() => {
                X("");
                go(-1);
              }}
            >
              {ready
                ? "Empezar o continuar votación"
                : "Cargando censo…"}{" "}
              →
            </button>

            {!votingOpen && (
              <div style={{ textAlign: "center", margin: "12px auto", color: "#fff5ed", width: "100%", maxWidth: 340 }}>
                <p style={{ fontSize: 12, margin: "0 0 8px" }}>{opening ? "La votación comienza en" : "Consultando hora de apertura…"}</p>
                {opening && <>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 }}>
                    {countdown.map((value, index) => <div key={index} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <strong style={{ fontSize: 26, color: "#ff875c", fontVariantNumeric: "tabular-nums" }}>{String(value).padStart(2, "0")}</strong>
                      <span style={{ fontSize: 10 }}>{["DÍAS", "HORAS", "MIN", "SEG"][index]}</span>
                    </div>)}
                  </div>
                </>}
              </div>
            )}
            <p className="resume-hint">
              Tu progreso se guarda automáticamente al avanzar.
            </p>
          </section>

        /* =====================================
           IDENTIFICACIÓN
        ===================================== */

        ) : step === -1 ? (
          <section className="identity identity-with-art">
                        {signinImageUrl && (
                <img
                className="signin-character"
                src={signinImageUrl}
                alt=""
                aria-hidden="true"
                />
            )}
             <div className="identity-content">
            <p className="eyebrow">
              ANTES DE EMPEZAR
            </p>

            <h2>Identifícate.</h2>

            <p className="lead">
              Selecciona tu nombre e introduce tu correo
              para empezar o recuperar tu votación.
            </p>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                void enter();
              }}
            >
              <MemberDropdown members={members} selected={selected} disabled={busy} onChange={value => { S(value); X(""); }} />

              <label>
                Correo electrónico

                <input
                  type="email"
                  required
                  disabled={busy}
                  value={email}
                  autoComplete="email"
                  placeholder="tu@email.com"
                  onChange={(event) => {
                    E(event.target.value);
                    X("");
                  }}
                />
              </label>

              <button
                type="submit"
                className="primary"
                disabled={
                  busy || !selected || !email.trim()
                }
              >
                {busy
                  ? "Recuperando votación…"
                  : "Entrar al censo →"}
              </button>
            </form>

            <button
              className="back"
              disabled={busy}
              onClick={exitToHome}
            >
              ← Volver
            </button>
            </div>
          </section>

        ) : !me ? (
          <section>
            <h2>Identifícate para continuar.</h2>

            <button
              className="primary"
              onClick={() => go(-1)}
            >
              Identificarme
            </button>
          </section>

        /* =====================================
           PANTALLA DE PREGUNTAS
        ===================================== */

        ) : q ? (
          <section
            className={
              q.texto.startsWith("MVP —") ||
              q.texto.startsWith("LVP —")
                ? "final-round"
                : ""
            }
          >
            {resumed && (
              <div className="resume-banner">
                ✓ Votación recuperada.
                Tienes {count} respuestas guardadas.
              </div>
            )}

            <div className="progress-label">
              <span>{q.categoria}</span>

              <strong>
                {step + 1} / {total}
              </strong>
            </div>

            <div className="track">
              <div
                style={{
                  width: `${
                    total ? (count / total) * 100 : 0
                  }%`,
                }}
              />
            </div>

            <div className="question-toolbar">
              {renderSaveStatus()}

              <button
                type="button"
                className="back question-panel-toggle"
                disabled={busy}
                onClick={() =>
                  setPanelOpen((value) => !value)
                }
              >
                {panelOpen
                  ? "Ocultar preguntas"
                  : "Ver todas las preguntas"}
              </button>
            </div>

            {panelOpen && renderQuestionPanel()}

            <p className="eyebrow">
              PREGUNTA {q.orden}
            </p>

            <h2>{q.texto}</h2>

            <p className="muted">
              {q.cantidad_selecciones === 2 ? "Selecciona a dos integrantes" : "Selecciona a un candidato"}
              {" · "}{count} de {total} respondidas
            </p>
            {q.cantidad_selecciones === 2 && (
              <div style={{ margin: "12px 0 20px", padding: "12px 16px", borderRadius: 12, background: "rgba(255,135,92,.08)", border: "1px solid rgba(255,135,92,.3)", color: "#ff875c", fontWeight: 600, textAlign: "center" }}>
                {(votes[q.id] ?? []).length} / 2 seleccionados
              </div>
            )}

            <div className="candidates">
              {validOptions(q).map((member) => (
                <button
                  type="button"
                  key={member.id}
                  disabled={busy}
                  aria-pressed={
                    (votes[q.id] ?? []).includes(member.id)
                  }
                  className={
                    "candidate " +
                    (
                      (votes[q.id] ?? []).includes(member.id)
                        ? "selected"
                        : ""
                    )
                  }
                  onClick={() => selectCandidate(member)}
                >
                  {member.foto_url ? (
                    <img
                      className="avatar"
                      src={member.foto_url}
                      alt={member.nombre}
                      loading="lazy"
                    />
                  ) : (
                    <span className="avatar">
                      {member.nombre
                        .slice(0, 2)
                        .toUpperCase()}
                    </span>
                  )}

                  <strong>{member.nombre}</strong>

                  <span className="check">
                    {(votes[q.id] ?? []).includes(member.id)
                      ? "✓"
                      : "○"}
                  </span>
                </button>
              ))}
            </div>

            <nav>
              <button
                type="button"
                className="back"
                disabled={busy}
                onClick={() =>
                  navigateTo(step === 0 ? -1 : step - 1)
                }
              >
                ← Anterior
              </button>

              <button
                type="button"
                className="primary"
                disabled={busy || (currentUnsaved && !validAnswer(q, votes))}
                onClick={() => void nextQuestion()}
              >
                {busy
                  ? "Guardando…"
                  : step === total - 1
                    ? "Revisar votos →"
                    : (votes[q.id] ?? []).length > 0
                      ? "Siguiente →"
                      : "Saltar pregunta →"}
              </button>
            </nav>

            {count === total && (
              <button
                type="button"
                className="back review-shortcut"
                disabled={busy}
                onClick={() => navigateTo(total)}
              >
                Revisar todas mis respuestas →
              </button>
            )}

            <button
              type="button"
              className="back exit-button"
              disabled={busy}
              onClick={exitToHome}
            >
              Salir y continuar después
            </button>
          </section>

        /* =====================================
           REVISIÓN FINAL
        ===================================== */

        ) : step === total ? (
          <section className="review-screen">
            <p className="eyebrow">
              ÚLTIMO PASO
            </p>

            <h2>Revisa tus votos.</h2>

            <p className="lead">
              {me.nombre} · {count}/{total} respondidas
            </p>

            <div className="track">
              <div
                style={{
                  width: `${
                    total ? (count / total) * 100 : 0
                  }%`,
                }}
              />
            </div>

            {pendingCount > 0 && (
              <div className="pending-banner">
                <strong>
                  Tienes {pendingCount} preguntas pendientes.
                </strong>

                <p>
                  Debes responderlas antes de enviar
                  tu votación.
                </p>

                <button
                  type="button"
                  className="back"
                  onClick={goToFirstPending}
                >
                  Ir a las preguntas pendientes →
                </button>
              </div>
            )}

            <div className="review">
              {questions.map((question, index) => {
                const candidateNames = answerNames(question, savedVotes);

                return (
                  <div key={question.id}>
                    <span>
                      <small>
                        {question.orden}. {question.texto}
                      </small>

                      <strong>
                        {candidateNames ||
                          "Sin respuesta"}
                      </strong>
                    </span>

                    <button
                      type="button"
                      className="back"
                      disabled={busy}
                      onClick={() => navigateTo(index)}
                    >
                      {candidateNames ? "Editar" : "Responder"}
                    </button>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              className="primary"
              disabled={
                busy ||
                count !== total ||
                hasUnsavedChanges
              }
              onClick={() => void finish()}
            >
              {busy
                ? "Enviando votación…"
                : "Confirmar y enviar votación →"}
            </button>

            <button
              type="button"
              className="back"
              disabled={busy}
              onClick={exitToHome}
            >
              Salir y continuar después
            </button>
          </section>

        /* =====================================
           VOTACIÓN COMPLETADA
        ===================================== */

        ) : (
          <section className="hero">
            <img src={muralUrl} alt="PCHS 2026" className="completion-mural" style={{ width: "100%", maxWidth: 1000, height: "auto" }} />
            <div className="success">✓</div>

            <p className="eyebrow">
              VOTACIÓN COMPLETADA
            </p>

            <h2>Voto registrado.</h2>

            <p className="lead">
              Tus respuestas fueron enviadas correctamente.
              Los resultados son privados.
            </p>

            <button
              type="button"
              className="primary"
              onClick={exitToHome}
            >
              Volver al inicio →
            </button>
          </section>
        )}
      </main>

      {/* FOOTER: OCULTO EN LA PORTADA */}

      {step !== -2 && (
        <footer>
          <span>PCHS AWARDS</span>
          <span>VOTACIÓN PRIVADA</span>
        </footer>
      )}

      {/* =====================================
          MODAL DE RESPUESTA SIN GUARDAR
      ===================================== */}

      {navigationTarget !== null && (
        <div className="navigation-overlay">
          <div
            className="navigation-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Respuesta sin guardar"
          >
            <p className="eyebrow">
              ANTES DE CONTINUAR
            </p>

            <h3>Tienes una respuesta sin guardar.</h3>

            <p>
              Puedes guardarla antes de cambiar de pregunta
              o continuar sin conservar el último cambio.
            </p>

            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}

            <div className="navigation-actions">
              <button
                type="button"
                className="primary"
                disabled={busy || !q || !validAnswer(q, votes)}
                onClick={() => void saveAndNavigate()}
              >
                {busy
                  ? "Guardando…"
                  : "Guardar y continuar"}
              </button>

              <button
                type="button"
                className="back"
                disabled={busy}
                onClick={discardAndNavigate}
              >
                Continuar sin guardar
              </button>

              <button
                type="button"
                className="back"
                disabled={busy}
                onClick={() =>
                  setNavigationTarget(null)
                }
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
