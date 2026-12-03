
import { useEffect, useState, useRef } from 'react';

import {
  edition,
  loadCatalog,
  startBallot,
  saveAnswer,
  finalizeBallot,
  type Member,
  type Question,
  type Answers,
} from './api';

const message = (e: unknown) =>
  typeof e === 'object' &&
  e !== null &&
  'message' in e
    ? String(e.message)
    : 'Error de conexión';

type SaveStatus =
  | 'idle'
  | 'saving'
  | 'saved'
  | 'unsaved'
  | 'error';

type QuestionFilter =
  | 'all'
  | 'pending'
  | 'done';

export default function App() {
  const [step, go] = useState(-2);
  const [members, M] = useState<Member[]>([]);
  const [questions, Q] = useState<Question[]>([]);
  const [me, I] = useState<Member | null>(null);
  const [email, E] = useState('');
  const [votes, V] = useState<Answers>({});
  const [savedVotes, setSavedVotes] = useState<Answers>({});
  const [busy, B] = useState(false);
  const [error, X] = useState('');
  const [selected, S] = useState('');
  const [ready, R] = useState(false);

  // ESTADO DE GUARDADO

  const [saveStatus, setSaveStatus] =
    useState<SaveStatus>('idle');

  const [lastSaved, setLastSaved] = useState('');
  const [resumed, setResumed] = useState(false);
  const [sessionEmail, setSessionEmail] = useState('');

  // PANEL DE PREGUNTAS

  const [panelOpen, setPanelOpen] = useState(false);

  const [questionFilter, setQuestionFilter] =
    useState<QuestionFilter>('all');

  const [navigationTarget, setNavigationTarget] =
    useState<number | null>(null);

  // CONTROL DE AUDIO

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [muted, setMuted] = useState(false);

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

    audio.play().catch((error) => {
      if (error.name !== 'AbortError') {
        console.warn(
          'No se pudo reproducir el audio:',
          error
        );
      }
    });
  }

  function toggleSound() {
    if (!muted) stopAudio();
    setMuted(!muted);
  }

  // CARGAR CATÁLOGO

  useEffect(() => {
    let alive = true;

    loadCatalog()
      .then((d) => {
        if (alive) {
          M(d.members);
          Q(d.questions);
          R(true);
        }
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

    return () => {
      stopAudio();
    };
  }, [step]);

  const total = questions.length;
  const q = questions[step];

  // VALIDACIÓN DE CANDIDATOS

  function validOptions(
    question: Question,
    memberId?: number
  ) {
    return members.filter(
      (m) =>
        (question.candidatos_permitidos === null ||
          question.candidatos_permitidos.includes(m.id)) &&
        (question.permite_autovoto ||
          m.id !== memberId)
    );
  }

  const options = (question: Question) =>
    validOptions(question, me?.id);

  function validAnswer(
    question: Question,
    answers: Answers,
    memberId?: number
  ) {
    return validOptions(question, memberId).some(
      (m) => m.id === answers[question.id]
    );
  }

  const count = questions.filter((question) =>
    validAnswer(question, savedVotes, me?.id)
  ).length;

  const pendingCount = total - count;

  const hasUnsavedChanges = questions.some(
    (question) =>
      votes[question.id] !== savedVotes[question.id]
  );

  const currentUnsaved = Boolean(
    q && votes[q.id] !== savedVotes[q.id]
  );

  // ADVERTENCIA AL CERRAR CON CAMBIOS PENDIENTES

  useEffect(() => {
    if (!hasUnsavedChanges && !busy) return;

    function handleBeforeUnload(
      event: BeforeUnloadEvent
    ) {
      event.preventDefault();
      event.returnValue = '';
    }

    window.addEventListener(
      'beforeunload',
      handleBeforeUnload
    );

    return () => {
      window.removeEventListener(
        'beforeunload',
        handleBeforeUnload
      );
    };
  }, [hasUnsavedChanges, busy]);

  // CERRAR PANEL CON ESCAPE

  useEffect(() => {
    if (!panelOpen && navigationTarget === null) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) {
        if (navigationTarget !== null) {
          setNavigationTarget(null);
        } else {
          setPanelOpen(false);
        }
      }
    }

    window.addEventListener(
      'keydown',
      handleKeyDown
    );

    return () => {
      window.removeEventListener(
        'keydown',
        handleKeyDown
      );
    };
  }, [panelOpen, navigationTarget, busy]);

  // SELECCIONAR CANDIDATO

  function selectCandidate(
    questionId: number,
    member: Member
  ) {
    if (busy) return;

    V((previous) => ({
      ...previous,
      [questionId]: member.id,
    }));

    X('');

    setSaveStatus(
      savedVotes[questionId] === member.id
        ? 'saved'
        : 'unsaved'
    );

    playMemberAudio(member);
  }

  // INICIAR O RECUPERAR VOTACIÓN

  async function enter() {
    if (busy) return;

    const member = members.find(
      (m) => String(m.id) === selected
    );

    if (!member) {
      X('Selecciona tu nombre');
      return;
    }

    if (!email.trim()) {
      X('Introduce tu correo electrónico');
      return;
    }

    B(true);
    X('');

    try {
      const normalizedEmail =
        email.trim().toLowerCase();

      const draft = await startBallot(
        member.id,
        normalizedEmail
      );

      const recoveredAnswers =
        draft.respuestas || {};

      I(member);
      setSessionEmail(normalizedEmail);

      V(recoveredAnswers);
      setSavedVotes(recoveredAnswers);

      setLastSaved(draft.updated_at);
      setSaveStatus('saved');

      setPanelOpen(false);
      setNavigationTarget(null);
      setQuestionFilter('all');

      const answeredCount = questions.filter(
        (question) =>
          validAnswer(
            question,
            recoveredAnswers,
            member.id
          )
      ).length;

      setResumed(answeredCount > 0);

      const firstUnanswered = questions.findIndex(
        (question) =>
          !validAnswer(
            question,
            recoveredAnswers,
            member.id
          )
      );

      go(
        firstUnanswered === -1
          ? total
          : firstUnanswered
      );
    } catch (e) {
      X(message(e));
    } finally {
      B(false);
    }
  }

  // GUARDAR RESPUESTA EN SUPABASE

  async function persistCurrentAnswer():
    Promise<boolean> {

    if (!me || !q || busy) return false;

    const candidateId = votes[q.id];

    if (
      !options(q).some(
        (m) => m.id === candidateId
      )
    ) {
      X('Selecciona un candidato válido');
      return false;
    }

    B(true);
    X('');
    setSaveStatus('saving');
    stopAudio();

    try {
      const draft = await saveAnswer(
        me.id,
        sessionEmail,
        q.id,
        candidateId
      );

      const confirmedAnswers =
        draft.respuestas || {};

      setSavedVotes(confirmedAnswers);
      V(confirmedAnswers);

      setLastSaved(draft.updated_at);
      setSaveStatus('saved');
      setResumed(false);

      return true;
    } catch (e) {
      setSaveStatus('error');

      X(
        'No se pudo guardar la respuesta. ' +
          message(e) +
          '. Intenta nuevamente.'
      );

      return false;
    } finally {
      B(false);
    }
  }

  // NAVEGACIÓN DIRECTA

  function completeNavigation(target: number) {
    stopAudio();

    X('');
    setResumed(false);
    setPanelOpen(false);
    setNavigationTarget(null);
    setSaveStatus('idle');

    go(target);
  }

  // NAVEGACIÓN CON PROTECCIÓN DE CAMBIOS

  function navigateTo(target: number) {
    if (busy) return;

    if (target === step) {
      setPanelOpen(false);
      return;
    }

    if (currentUnsaved) {
      stopAudio();
      setNavigationTarget(target);
      return;
    }

    completeNavigation(target);
  }

  // GUARDAR Y SALTAR A OTRA PREGUNTA

  async function saveAndNavigate() {
    if (navigationTarget === null || busy) return;

    const target = navigationTarget;
    const success = await persistCurrentAnswer();

    if (success) {
      completeNavigation(target);
    }
  }

  // DESCARTAR CAMBIO LOCAL Y NAVEGAR

  function discardAndNavigate() {
    if (navigationTarget === null || busy) return;

    V({ ...savedVotes });

    completeNavigation(navigationTarget);
  }

  // SIGUIENTE O SALTAR PREGUNTA

  async function nextQuestion() {
    if (!me || !q || busy) return;

    const hasSelection = validAnswer(
      q,
      votes,
      me.id
    );

    // Sin candidato: saltar sin guardar.

    if (!hasSelection) {
      navigateTo(step + 1);
      return;
    }

    // Con candidato: guardar antes de avanzar.

    const success = await persistCurrentAnswer();

    if (success) {
      completeNavigation(step + 1);
    }
  }

  // IR A LA PRIMERA PREGUNTA PENDIENTE

  function goToFirstPending() {
    const firstPending = questions.findIndex(
      (question) =>
        !validAnswer(
          question,
          savedVotes,
          me?.id
        )
    );

    navigateTo(
      firstPending === -1
        ? total
        : firstPending
    );
  }

  // SALIR AL INICIO

  function exitToHome() {
    if (busy) return;

    if (hasUnsavedChanges) {
      const confirmed = window.confirm(
        'Tienes cambios sin guardar. ' +
          'Solo se conservarán las respuestas ' +
          'guardadas. ¿Quieres salir?'
      );

      if (!confirmed) return;
    }

    stopAudio();

    V({});
    setSavedVotes({});
    I(null);

    setSessionEmail('');
    setResumed(false);
    setSaveStatus('idle');
    setLastSaved('');

    setPanelOpen(false);
    setNavigationTarget(null);
    setQuestionFilter('all');

    X('');
    go(-2);
  }

  // FINALIZAR VOTACIÓN

  async function finish() {
    if (
      !me ||
      count !== total ||
      hasUnsavedChanges ||
      busy
    ) {
      return;
    }

    const confirmed = window.confirm(
      '¿Confirmas tu votación? ' +
        'Después de enviarla no podrás modificar ' +
        'ninguna respuesta.'
    );

    if (!confirmed) return;

    B(true);
    X('');
    stopAudio();

    try {
      await finalizeBallot(
        me.id,
        sessionEmail
      );

      setSaveStatus('idle');
      setResumed(false);
      setPanelOpen(false);

      go(total + 1);
    } catch (e) {
      X(message(e));
    } finally {
      B(false);
    }
  }

  // INDICADOR DE GUARDADO

  function renderSaveStatus() {
    let label = 'Progreso guardado';
    let status: SaveStatus = 'saved';

    if (saveStatus === 'saving') {
      label = 'Guardando respuesta...';
      status = 'saving';
    } else if (saveStatus === 'error') {
      label = 'Error al guardar. Intenta nuevamente.';
      status = 'error';
    } else if (hasUnsavedChanges) {
      label = 'Cambios pendientes de guardar';
      status = 'unsaved';
    }

    return (
      <div
        className={`save-status ${status}`}
        role="status"
      >
        <span className="save-dot" />

        <span>{label}</span>

        {lastSaved && status === 'saved' && (
          <span className="save-time">
            {new Date(lastSaved).toLocaleTimeString(
              'es',
              {
                hour: '2-digit',
                minute: '2-digit',
              }
            )}
          </span>
        )}
      </div>
    );
  }

  // FILTRAR PREGUNTAS DEL PANEL

  const filteredQuestions = questions
    .map((question, index) => ({
      question,
      index,
      answered: validAnswer(
        question,
        savedVotes,
        me?.id
      ),
    }))
    .filter(({ answered }) => {
      if (questionFilter === 'done') {
        return answered;
      }

      if (questionFilter === 'pending') {
        return !answered;
      }

      return true;
    });

  // PANEL GENERAL DE PREGUNTAS

  function renderQuestionPanel() {
    return (
      <div className="question-panel">

        <div className="question-panel-heading">
          <div>
            <p className="eyebrow">
              NAVEGACIÓN LIBRE
            </p>

            <h3>Todas las preguntas</h3>
          </div>

          <button
            type="button"
            className="panel-close"
            disabled={busy}
            aria-label="Cerrar panel"
            onClick={() => setPanelOpen(false)}
          >
            ×
          </button>
        </div>

        <div className="panel-stats">
          <div className="panel-stat completed">
            <strong>{count}</strong>
            <span>Respondidas</span>
          </div>

          <div className="panel-stat">
            <strong>{pendingCount}</strong>
            <span>Pendientes</span>
          </div>
        </div>

        {/* CUADRÍCULA NUMÉRICA */}

        <div className="question-grid">
          {questions.map((question, index) => {
            const answered = validAnswer(
              question,
              savedVotes,
              me?.id
            );

            const isCurrent = index === step;

            const dirty =
              votes[question.id] !==
              savedVotes[question.id];

            return (
              <button
                key={question.id}
                type="button"
                disabled={busy}
                title={question.texto}
                aria-label={
                  `Pregunta ${question.orden}: ` +
                  question.texto
                }
                aria-current={
                  isCurrent ? 'step' : undefined
                }
                className={
                  'question-number ' +
                  (answered ? 'answered ' : '') +
                  (isCurrent ? 'current ' : '') +
                  (dirty ? 'dirty' : '')
                }
                onClick={() => navigateTo(index)}
              >
                <span>
                  {String(question.orden).padStart(2, '0')}
                </span>

                {dirty ? (
                  <small>•</small>
                ) : answered ? (
                  <small>✓</small>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="panel-legend">
          <span>
            <i className="legend-dot answered" />
            Guardada
          </span>

          <span>
            <i className="legend-dot pending" />
            Pendiente
          </span>

          <span>
            <i className="legend-dot current" />
            Actual
          </span>
        </div>

        {/* FILTROS */}

        <div className="question-filters">
          <button
            type="button"
            className={
              questionFilter === 'all'
                ? 'active'
                : ''
            }
            onClick={() => setQuestionFilter('all')}
          >
            Todas ({total})
          </button>

          <button
            type="button"
            className={
              questionFilter === 'pending'
                ? 'active'
                : ''
            }
            onClick={() =>
              setQuestionFilter('pending')
            }
          >
            Pendientes ({pendingCount})
          </button>

          <button
            type="button"
            className={
              questionFilter === 'done'
                ? 'active'
                : ''
            }
            onClick={() => setQuestionFilter('done')}
          >
            Respondidas ({count})
          </button>
        </div>

        {/* LISTADO DE ENUNCIADOS COMPLETOS */}

        <div className="question-list">
          {filteredQuestions.map(
            ({ question, index, answered }) => {
              const candidate = members.find(
                (m) =>
                  m.id === savedVotes[question.id]
              );

              const isCurrent = index === step;

              const dirty =
                votes[question.id] !==
                savedVotes[question.id];

              return (
                <button
                  key={question.id}
                  type="button"
                  disabled={busy}
                  className={
                    'question-list-item ' +
                    (answered ? 'answered ' : '') +
                    (isCurrent ? 'current' : '')
                  }
                  onClick={() => navigateTo(index)}
                >
                  <span className="question-list-number">
                    {String(question.orden).padStart(2, '0')}
                  </span>

                  <span className="question-list-content">
                    <strong>{question.texto}</strong>

                    <small>
                      {dirty
                        ? 'Cambio sin guardar'
                        : answered
                          ? `Voto: ${candidate?.nombre}`
                          : 'Sin responder'}
                    </small>
                  </span>

                  <span className="question-list-icon">
                    {dirty
                      ? '•'
                      : answered
                        ? '✓'
                        : '→'}
                  </span>
                </button>
              );
            }
          )}

          {filteredQuestions.length === 0 && (
            <p className="panel-empty">
              {questionFilter === 'pending'
                ? 'No tienes preguntas pendientes.'
                : 'Todavía no hay respuestas guardadas.'}
            </p>
          )}
        </div>

        {/* ACCIONES DEL PANEL */}

        <div className="panel-actions">
          {pendingCount > 0 ? (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={goToFirstPending}
            >
              Ir a la primera pendiente →
            </button>
          ) : (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => navigateTo(total)}
            >
              Revisar votación →
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="shell">

      {/* HEADER */}

      <header>
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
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
            muted
              ? 'Activar sonido'
              : 'Silenciar sonido'
          }
          aria-pressed={muted}
        >
          {muted ? '🔇' : '🔊'}
        </button>
      </header>

      <main key={step} className="screen">

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        {/* INICIO */}

        {step === -2 ? (
          <section className="hero">
            <div className="orbit">
              <svg viewBox="0 0 120 120">
                <path
                  d="M35 20h50v35a25 25 0 0 1-50 0z M35 29H17v15a22 22 0 0 0 22 22 M85 29h18v15a22 22 0 0 1-22 22 M60 80v20 M38 103h44"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="4"
                />
              </svg>
            </div>

            <p className="eyebrow">
              LA VOTACIÓN OFICIAL
            </p>

            <h1>
              EL CENSO
              <br />
              <em>PCHS.</em>
            </h1>

            <p className="lead">
              Cero diplomacia.
            </p>

            <div className="stats">
              <span>
                <strong>{total}</strong>
                Categorías
              </span>

              <span>
                <strong>{members.length}</strong>
                Nominados
              </span>

              <span>
                <strong>01</strong>
                Voto por persona
              </span>
            </div>

            <button
              className="primary"
              disabled={!ready || !total}
              onClick={() => go(-1)}
            >
              {ready
                ? 'Empezar o continuar votación'
                : 'Cargando censo…'}{' '}
              →
            </button>

            <p className="resume-hint">
              Tu progreso se guarda automáticamente
              al avanzar.
            </p>
          </section>

        ) : step === -1 ? (

          /* IDENTIFICACIÓN */

          <section className="identity">
            <p className="eyebrow">
              ANTES DE EMPEZAR
            </p>

            <h2>Identifícate.</h2>

            <p className="lead">
              Empieza una nueva votación o recupera
              tu progreso.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void enter();
              }}
            >
              <label>
                Tu nombre

                <select
                  required
                  value={selected}
                  disabled={busy}
                  onChange={(e) => {
                    S(e.target.value);
                    X('');
                  }}
                >
                  <option value="">
                    Selecciona tu nombre
                  </option>

                  {members.map((m) => (
                    <option
                      key={m.id}
                      value={String(m.id)}
                    >
                      {m.nombre}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Correo electrónico

                <input
                  type="email"
                  required
                  disabled={busy}
                  value={email}
                  placeholder="Tu correo electrónico"
                  onChange={(e) => E(e.target.value)}
                />
              </label>

              <p className="resume-hint">
                Si ya comenzaste, utiliza el mismo
                correo para recuperar tus respuestas.
              </p>

              <button
                className="primary"
                disabled={
                  busy || !selected || !email.trim()
                }
              >
                {busy
                  ? 'Recuperando votación…'
                  : 'Entrar al censo →'}
              </button>
            </form>

            <button
              className="back"
              disabled={busy}
              onClick={exitToHome}
            >
              ← Volver
            </button>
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

        ) : q ? (

          /* PANTALLA PRINCIPAL DE VOTACIÓN */

          <section
            className={
              q.categoria === 'MVP' ||
              q.categoria === 'LVP'
                ? 'final-round'
                : ''
            }
          >
            {resumed && (
              <div className="resume-banner">
                <strong>
                  Bienvenido de nuevo, {me.nombre}.
                </strong>

                <span>
                  Recuperamos {count} de {total}{' '}
                  respuestas guardadas.
                </span>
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
                  width: `${(count / total) * 100}%`,
                }}
              />
            </div>

            {renderSaveStatus()}

            {/* BOTÓN PARA ABRIR EL PANEL */}

            <div className="question-toolbar">
              <span>
                {count}/{total} respondidas
              </span>

              <button
                type="button"
                className="panel-toggle"
                disabled={busy}
                aria-expanded={panelOpen}
                onClick={() => {
                  stopAudio();
                  setPanelOpen(!panelOpen);
                }}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <rect x="3" y="3" width="7" height="7" rx="1" />
                  <rect x="14" y="3" width="7" height="7" rx="1" />
                  <rect x="3" y="14" width="7" height="7" rx="1" />
                  <rect x="14" y="14" width="7" height="7" rx="1" />
                </svg>

                {panelOpen
                  ? 'Cerrar panel'
                  : 'Ver todas las preguntas'}
              </button>
            </div>

            {panelOpen && renderQuestionPanel()}

            <p className="eyebrow">
              CATEGORÍA {q.orden}
            </p>

            <h2>{q.texto}</h2>

            <p className="muted">
              Selecciona a un candidato
            </p>

            {/* TARJETAS DE CANDIDATOS */}

            <div className="candidates">
              {options(q).map((m) => {
                const isSelected =
                  votes[q.id] === m.id;

                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={busy}
                    aria-pressed={isSelected}
                    className={
                      'candidate character-card ' +
                      (isSelected ? 'selected' : '')
                    }
                    onClick={() =>
                      selectCandidate(q.id, m)
                    }
                  >
                    <div className="character-image">

                      <span className="character-placeholder">
                        {m.nombre
                          .slice(0, 2)
                          .toUpperCase()}
                      </span>

                      {m.foto_url && (
                        <img
                          src={m.foto_url}
                          alt={m.nombre}
                          loading="eager"
                          draggable={false}
                          onError={(e) => {
                            e.currentTarget.style.display =
                              'none';
                          }}
                        />
                      )}

                      <div className="character-gradient" />

                      {isSelected && (
                        <div className="character-selected">
                          ✓
                        </div>
                      )}

                      {m.audio_url && !muted && (
                        <span className="character-audio">
                          ♫
                        </span>
                      )}
                    </div>

                    <div className="character-info">
                      <strong>{m.nombre}</strong>

                      <span className="character-status">
                        {isSelected
                          ? 'SELECCIONADO'
                          : 'VOTAR'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* NAVEGACIÓN */}

            <nav>
              <button
                className="back"
                disabled={busy}
                onClick={() => {
                  if (step === 0) {
                    exitToHome();
                  } else {
                    navigateTo(step - 1);
                  }
                }}
              >
                {step === 0
                  ? '← Salir'
                  : '← Anterior'}
              </button>

              <button
                className={
                  validAnswer(q, votes, me.id)
                    ? 'primary'
                    : 'skip-button'
                }
                disabled={busy}
                onClick={() => void nextQuestion()}
              >
                {busy
                  ? 'Guardando…'
                  : validAnswer(q, votes, me.id)
                    ? step === total - 1
                      ? 'Guardar y revisar →'
                      : 'Siguiente →'
                    : 'Saltar pregunta →'}
              </button>
            </nav>

            {count === total && (
              <button
                className="review-shortcut"
                disabled={busy}
                onClick={() => navigateTo(total)}
              >
                Todas las preguntas respondidas.
                Revisar votación →
              </button>
            )}

            <button
              className="exit-button"
              disabled={busy}
              onClick={exitToHome}
            >
              Salir y continuar después
            </button>
          </section>

        ) : step === total ? (

          /* REVISIÓN GENERAL */

          <section>
            <p className="eyebrow">
              REVISIÓN DE VOTACIÓN
            </p>

            <h2>
              {pendingCount > 0
                ? 'Aún quedan preguntas.'
                : 'Revisa tus votos.'}
            </h2>

            <p className="lead">
              {me.nombre} · {count}/{total} guardados
            </p>

            {renderSaveStatus()}

            {pendingCount > 0 && (
              <div className="pending-banner">
                <strong>
                  {pendingCount} preguntas pendientes
                </strong>

                <p>
                  Debes responder todas las preguntas
                  antes de finalizar tu votación.
                </p>

                <button
                  className="primary"
                  disabled={busy}
                  onClick={goToFirstPending}
                >
                  Continuar preguntas pendientes →
                </button>
              </div>
            )}

            <div className="question-toolbar">
              <span>
                {count}/{total} respondidas
              </span>

              <button
                type="button"
                className="panel-toggle"
                disabled={busy}
                aria-expanded={panelOpen}
                onClick={() =>
                  setPanelOpen(!panelOpen)
                }
              >
                {panelOpen
                  ? 'Cerrar panel'
                  : 'Ver todas las preguntas'}
              </button>
            </div>

            {panelOpen && renderQuestionPanel()}

            <div className="review">
              {questions.map((question, i) => {
                const candidate = members.find(
                  (m) =>
                    m.id === savedVotes[question.id]
                );

                const answered = validAnswer(
                  question,
                  savedVotes,
                  me.id
                );

                return (
                  <div key={question.id}>
                    <span>
                      <small>
                        {question.orden}.{' '}
                        {question.texto}
                      </small>

                      <strong
                        className={
                          answered
                            ? ''
                            : 'pending-answer'
                        }
                      >
                        {answered
                          ? candidate?.nombre
                          : 'Sin responder'}
                      </strong>
                    </span>

                    <button
                      className="back"
                      disabled={busy}
                      onClick={() => navigateTo(i)}
                    >
                      {answered
                        ? 'Editar'
                        : 'Responder'}
                    </button>
                  </div>
                );
              })}
            </div>

            <button
              className="primary"
              disabled={
                busy ||
                count !== total ||
                hasUnsavedChanges
              }
              onClick={() => void finish()}
            >
              {busy
                ? 'Enviando votación…'
                : pendingCount > 0
                  ? `Faltan ${pendingCount} preguntas`
                  : 'Confirmar y enviar voto'}
            </button>

            <button
              className="exit-button"
              disabled={busy}
              onClick={exitToHome}
            >
              Salir y continuar después
            </button>
          </section>

        ) : (

          /* CONFIRMACIÓN FINAL */

          <section className="hero">
            <div className="success">✓</div>

            <p className="eyebrow">
              PARTICIPACIÓN COMPLETADA
            </p>

            <h2>Voto registrado.</h2>

            <p className="lead">
              Tus respuestas fueron enviadas.
              Los resultados son privados.
            </p>

            <p className="resume-hint">
              Tu votación ha sido cerrada
              definitivamente.
            </p>

            <button
              className="back"
              onClick={exitToHome}
            >
              Volver al inicio
            </button>
          </section>
        )}
      </main>

      {/* CONFIRMACIÓN DE CAMBIOS SIN GUARDAR */}

      {navigationTarget !== null && (
        <div className="navigation-overlay">
          <div
            className="navigation-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="navigation-title"
          >
            <p className="eyebrow">
              CAMBIOS PENDIENTES
            </p>

            <h3 id="navigation-title">
              ¿Guardar tu respuesta?
            </h3>

            <p>
              Has seleccionado un candidato,
              pero todavía no has guardado
              esta respuesta.
            </p>

            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}

            <button
              className="primary"
              disabled={busy}
              onClick={() => void saveAndNavigate()}
            >
              {busy
                ? 'Guardando…'
                : 'Guardar y continuar'}
            </button>

            <button
              className="discard-button"
              disabled={busy}
              onClick={discardAndNavigate}
            >
              Descartar cambio y continuar
            </button>

            <button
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
      )}

      <footer>
        <span>PCHS AWARDS</span>
        <span>VOTACIÓN PRIVADA</span>
      </footer>
    </div>
  );
}
