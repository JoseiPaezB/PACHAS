
import { useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";

import { loadAdminDashboard } from "./adminApi";
import type {
  CensusSummary,
  QuestionConfig,
  QuestionResult,
} from "./adminApi";

type Tab =
  | "overview"
  | "questions"
  | "participants"
  | "ranking"
  | "awards";

type QuestionGroup = {
  id: number;
  order: number;
  text: string;
  category: string;
  selections: number;
  total: number;
  rows: QuestionResult[];
};

const COLORS = [
  "#ff875c",
  "#ff4fa3",
  "#b86bdc",
  "#7765c7",
  "#e6b566",
  "#54c9b5",
  "#7199df",
  "#e77d91",
];

const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Resumen" },
  { id: "questions", label: "Por pregunta" },
  { id: "participants", label: "Participantes" },
  { id: "ranking", label: "Ranking" },
  { id: "awards", label: "Premiación" },
];

function percent(value: number, total: number) {
  return total > 0 ? (value / total) * 100 : 0;
}

function Avatar({
  name,
  url,
  large = false,
}: {
  name: string;
  url: string | null;
  large?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => setFailed(false), [url]);

  return (
    <div className={`ad-avatar ${large ? "ad-avatar-large" : ""}`}>
      {url && !failed ? (
        <img
          src={url}
          alt={name}
          onError={() => setFailed(true)}
        />
      ) : (
        <span>{name.slice(0, 2).toUpperCase()}</span>
      )}
    </div>
  );
}

function Metric({
  label,
  value,
  detail,
}: {
  label: string;
  value: string | number;
  detail?: string;
}) {
  return (
    <div className="ad-card ad-metric">
      <span>{label}</span>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </div>
  );
}

function Progress({ value }: { value: number }) {
  return (
    <div className="ad-progress">
      <div
        style={{
          width: `${Math.max(0, Math.min(value, 100))}%`,
        }}
      />
    </div>
  );
}

export default function AdminDashboard() {

  const [theme, setTheme] = useState<"dark" | "light">(
    () => localStorage.getItem("pchs-admin-theme") === "light"
      ? "light"
      : "dark"
  );

  useEffect(() => {
    localStorage.setItem("pchs-admin-theme", theme);

    const root = document.querySelector(".admin-root");
    root?.setAttribute("data-theme", theme);

    return () => {
      root?.removeAttribute("data-theme");
    };
  }, [theme]);

  const [tab, setTab] = useState<Tab>("overview");
  const [summary, setSummary] = useState<CensusSummary | null>(null);
  const [questionConfig, setQuestionConfig] = useState<QuestionConfig[]>([]);
  const [results, setResults] = useState<QuestionResult[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState("");
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [search, setSearch] = useState("");
  const [participantFilter, setParticipantFilter] = useState("all");
  const [reveal, setReveal] = useState(false);
  const [awardIndex, setAwardIndex] = useState(0);

  const awardRef = useRef<HTMLDivElement>(null);
  const fetching = useRef(false);
  const mounted = useRef(false);

  async function refresh() {
    if (fetching.current) return;

    fetching.current = true;
    setLoading(true);

    try {
      const data = await loadAdminDashboard();

      if (!mounted.current) return;

      setSummary(data.summary);
      setResults(data.results);
      setQuestionConfig(data.questionConfig);
      setUpdatedAt(data.updatedAt);
      setError("");
    } catch (err) {
      if (!mounted.current) return;

      setError(
        err instanceof Error
          ? err.message
          : "No se pudieron cargar los resultados."
      );
    } finally {
      fetching.current = false;

      if (mounted.current) setLoading(false);
    }
  }

  useEffect(() => {
    mounted.current = true;
    void refresh();

    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!autoRefresh || tab === "awards") return;

    const timer = window.setInterval(() => {
      void refresh();
    }, 15000);

    return () => window.clearInterval(timer);
  }, [autoRefresh, tab]);

  const questions = useMemo(() => {
    const groups = new Map<number, QuestionGroup>();

    for (const row of results) {
      if (!groups.has(row.pregunta_id)) {
        groups.set(row.pregunta_id, {
          id: row.pregunta_id,
          order: row.orden,
          text: row.pregunta,
          category: row.categoria,
          selections: questionConfig.find(q => q.id === row.pregunta_id)?.cantidad_selecciones ?? 1,
          total: Number(row.total_votos),
          rows: [],
        });
      }

      groups.get(row.pregunta_id)!.rows.push({
        ...row,
        votos: Number(row.votos),
        porcentaje: Number(row.porcentaje),
        posicion:
          row.posicion === null
            ? null
            : Number(row.posicion),
      });
    }

    return Array.from(groups.values())
      .map((question) => ({
        ...question,
        rows: question.rows.sort(
          (a, b) =>
            b.votos - a.votos ||
            a.candidato.localeCompare(b.candidato)
        ),
      }))
      .sort((a, b) => a.order - b.order);
  }, [results, questionConfig]);

  const selected =
    questions.find((q) => q.id === selectedId) ||
    questions[0];

  const selectedIndex = questions.findIndex(
    (q) => q.id === selected?.id
  );

  const winners =
    selected?.rows.filter((r) => r.ganador) || [];

  const margin =
    selected && selected.rows.length > selected.selections && selected.total > 0
      ? selected.rows[selected.selections - 1].votos - selected.rows[selected.selections].votos
      : 0;

  const ranking = useMemo(() => {
    const members = new Map<
      number,
      {
        id: number;
        name: string;
        photo: string | null;
        first: number;
        second: number;
        third: number;
        votes: number;
      }
    >();

    for (const row of results) {
      if (!members.has(row.candidato_id)) {
        members.set(row.candidato_id, {
          id: row.candidato_id,
          name: row.candidato,
          photo: row.foto_url,
          first: 0,
          second: 0,
          third: 0,
          votes: 0,
        });
      }

      const member = members.get(row.candidato_id)!;
      const votes = Number(row.votos);

      member.votes += votes;

      if (votes > 0) {
        if (row.ganador) member.first++;
        else {
          const ranks = [...new Set(results.filter(r => r.pregunta_id === row.pregunta_id && !r.ganador && Number(r.votos) > 0).map(r => Number(r.posicion)))].sort((a,b) => a-b);
          const place = ranks.indexOf(Number(row.posicion));
          if (place === 0) member.second++;
          else if (place === 1) member.third++;
        }
      }
    }

    return Array.from(members.values()).sort(
      (a, b) =>
        b.first - a.first ||
        b.second - a.second ||
        b.third - a.third ||
        b.votes - a.votes ||
        a.name.localeCompare(b.name)
    );
  }, [results]);

  const filteredQuestions = questions.filter((q) =>
    `${q.order} ${q.text} ${q.category}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  const filteredParticipants =
    summary?.participantes.filter(
      (p) =>
        participantFilter === "all" ||
        p.estado === participantFilter
    ) || [];

  const awardQuestion = questions[awardIndex];

  const awardWinners =
    awardQuestion?.rows.filter((r) => r.ganador) || [];

  function openQuestion(id: number) {
    setSelectedId(id);
    setTab("questions");
  }

  function moveQuestion(direction: number) {
    const next = questions[selectedIndex + direction];

    if (next) setSelectedId(next.id);
  }

  function moveAward(direction: number) {
    setAwardIndex((index) =>
      Math.max(
        0,
        Math.min(questions.length - 1, index + direction)
      )
    );

    setReveal(false);
  }

  async function fullscreen() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await awardRef.current?.requestFullscreen();
      }
    } catch {
      setError("No se pudo activar la pantalla completa.");
    }
  }

  function exportCSV(onlySelected = false) {
    const rows = onlySelected
      ? selected?.rows || []
      : results;

    const escape = (value: unknown) => {
      let text = String(value ?? "");

      if (/^[=+\-@\t\r\n]/.test(text)) {
        text = "'" + text;
      }

      return `"${text.replace(/"/g, '""')}"`;
    };

    const csv = [
      [
        "Pregunta",
        "Enunciado",
        "Categoria",
        "Candidato",
        "Votos",
        "Total",
        "Porcentaje de votos",
        "Porcentaje de participantes",
        "Selecciones por participante",
        "Posicion",
        "Ganador",
      ],
      ...rows.map((r) => [
        r.orden,
        r.pregunta,
        r.categoria,
        r.candidato,
        r.votos,
        r.total_votos,
        r.porcentaje,
        percent(Number(r.votos), Number(r.total_votos) / (questionConfig.find(q => q.id === r.pregunta_id)?.cantidad_selecciones ?? 1)).toFixed(2),
        questionConfig.find(q => q.id === r.pregunta_id)?.cantidad_selecciones ?? 1,
        r.posicion,
        r.ganador ? "Si" : "No",
      ]),
    ]
      .map((row) => row.map(escape).join(","))
      .join("\r\n");

    const blob = new Blob(["\uFEFF", csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = onlySelected
      ? `PCHS-2026-pregunta-${selected?.order}.csv`
      : "PCHS-2026-resultados.csv";

    document.body.appendChild(link);
    link.click();
    link.remove();

    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (!summary) {
    return (
      <div className="ad-container">
        <p className="admin-eyebrow">PCHS AWARDS 2026</p>
        <h1>Control Center.</h1>

        {error ? (
          <>
            <p className="admin-error">{error}</p>
            <button
              className="ad-button"
              onClick={refresh}
              disabled={loading}
            >
              Reintentar
            </button>
          </>
        ) : (
          <p>Cargando resultados del censo...</p>
        )}
      </div>
    );
  }

  const completed = summary.votaciones_completadas;
  const inProgress = summary.votaciones_en_progreso;

  const pending = Math.max(
    0,
    summary.total_integrantes - completed - inProgress
  );

  const participation = percent(
    completed,
    summary.total_integrantes
  );

  const votesPerBallot = questionConfig.reduce((sum, q) => sum + q.cantidad_selecciones, 0);
  const doubles = questionConfig.filter(q => q.cantidad_selecciones === 2).length;
  const hasTie = (q: QuestionGroup) => {
    const leaders = q.rows.filter(r => r.ganador);
    return leaders.some((r, i) => leaders.slice(i + 1).some(other => other.votos === r.votos));
  };
  const ties = questions.filter(hasTie).length;

  return (
    <div className="ad-container">

      <div className="ad-heading">
        <div>
          <p className="admin-eyebrow">
            PCHS AWARDS · {summary.edicion}
          </p>
          <h1>Control <em>Center.</em></h1>
          <p className="ad-muted">
            Centro de resultados del censo anual.
          </p>
        </div>

        <div className="ad-actions">
        
        <button
            className="ad-button ad-theme-toggle"
            onClick={() =>
                setTheme((current) =>
                current === "dark" ? "light" : "dark"
                )
            }
            aria-label="Cambiar tema del dashboard"
            >
            {theme === "dark" ? "☀ Light" : "☾ Dark"}
            </button>
          <button
            className="ad-button"
            onClick={refresh}
            disabled={loading}
          >
            {loading ? "Actualizando..." : "Actualizar"}
          </button>

          <button
            className="ad-button ad-accent"
            onClick={() => exportCSV()}
          >
            Exportar CSV
          </button>
        </div>
      </div>

      <div className="ad-status">
        <label>
          <input
            type="checkbox"
            checked={autoRefresh}
            onChange={(e) => setAutoRefresh(e.target.checked)}
          />
          Actualización automática
        </label>

        <span>
          Última actualización:{" "}
          {updatedAt
            ? new Date(updatedAt).toLocaleTimeString("es-MX")
            : "—"}
        </span>
      </div>

      {error && <p className="admin-error">{error}</p>}

      <nav className="ad-tabs">
        {TABS.map((item) => (
          <button
            key={item.id}
            className={tab === item.id ? "active" : ""}
            onClick={() => {
              setTab(item.id);
              setReveal(false);
            }}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {/* RESUMEN GENERAL */}

      {tab === "overview" && (
        <>
          <div className="ad-metrics">
            <Metric
              label="Votaciones completadas"
              value={`${completed}/${summary.total_integrantes}`}
              detail={`${participation.toFixed(1)}% de participación`}
            />

            <Metric
              label="Votos registrados"
              value={`${summary.total_votos}/${summary.total_integrantes * votesPerBallot}`}
              detail={`${votesPerBallot} votos por participante · Solo finalizadas`}
            />

            <Metric
              label="Preguntas"
              value={summary.total_preguntas}
              detail={`${summary.total_preguntas - doubles} individuales · ${doubles} dobles`}
            />

            <Metric
              label="Preguntas con empate"
              value={ties}
              detail="Empates entre ganadores"
            />
          </div>

          <div className="ad-card">
            <h2>Participación general</h2>

            <div className="ad-stacked">
              {[
                [completed, "#ff4fa3"],
                [inProgress, "#ff875c"],
                [pending, "#554660"],
              ].map(([value, color], index) => (
                <div
                  key={index}
                  style={{
                    width: `${percent(
                      Number(value),
                      summary.total_integrantes
                    )}%`,
                    background: String(color),
                  }}
                />
              ))}
            </div>

            <div className="ad-legend">
              <span>Completadas: {completed}</span>
              <span>En progreso: {inProgress}</span>
              <span>Sin iniciar: {pending}</span>
            </div>
          </div>

          <div className="ad-card">
            <div className="ad-section-heading">
              <h2>Resultados generales</h2>

              <input
                className="ad-input"
                placeholder="Buscar pregunta..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="ad-table-wrap">
              <table className="ad-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Pregunta</th>
                    <th>Ganadores</th>
                    <th>Votos</th>
                    <th>%</th>
                    <th></th>
                  </tr>
                </thead>

                <tbody>
                  {filteredQuestions.map((q) => {
                    const leaders = q.rows.filter(
                      (r) => r.ganador
                    );

                    return (
                      <tr key={q.id}>
                        <td>{q.order}</td>
                        <td>{q.text}{q.selections > 1 && <small className="ad-tag">Doble</small>}</td>
                        <td className="ad-highlight">
                          {leaders.map((r) => r.candidato).join(", ") ||
                            "Sin votos"}

                          {hasTie(q) && (
                            <small className="ad-tag">Empate</small>
                          )}
                        </td>
                        <td>{leaders.map(r => r.votos).join(" / ") || "0"}</td>
                        <td>
                          {leaders.map(r => `${r.porcentaje.toFixed(1)}%`).join(" / ") || "0%"}
                        </td>
                        <td>
                          <button
                            className="ad-button"
                            onClick={() => openQuestion(q.id)}
                          >
                            Ver detalle
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* RESULTADOS POR PREGUNTA */}

      {tab === "questions" && selected && (
        <>
          <div className="ad-card">
            <div className="ad-question-nav">
              <button
                className="ad-button"
                disabled={selectedIndex === 0}
                onClick={() => moveQuestion(-1)}
              >
                ←
              </button>

              <select
                className="ad-input"
                value={selected.id}
                onChange={(e) =>
                  setSelectedId(Number(e.target.value))
                }
              >
                {questions.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.order}. {q.text}
                  </option>
                ))}
              </select>

              <button
                className="ad-button"
                disabled={selectedIndex === questions.length - 1}
                onClick={() => moveQuestion(1)}
              >
                →
              </button>
            </div>

            <p className="admin-eyebrow">
              PREGUNTA {selected.order} DE {summary.total_preguntas}
              {" · "}
              {selected.category} · {selected.selections === 2 ? "SELECCIÓN DOBLE" : "SELECCIÓN INDIVIDUAL"}
            </p>

            <h2 className="ad-question-title">
              {selected.text}
            </h2>

            <button
              className="ad-button"
              onClick={() => exportCSV(true)}
            >
              Exportar esta pregunta
            </button>
          </div>

          <div className="ad-winners">
            {winners.length > 0 ? (
              winners.map((winner) => (
                <div
                  className="ad-card ad-winner"
                  key={winner.candidato_id}
                >
                  <p className="admin-eyebrow">
                    {selected.selections > 1 ? "GANADOR" : winners.length > 1 ? "PRIMER LUGAR COMPARTIDO" : "PRIMER LUGAR"}
                  </p>

                  <Avatar
                    name={winner.candidato}
                    url={winner.foto_url}
                    large
                  />

                  <h2>{winner.candidato}</h2>

                  <strong>
                    {winner.votos} votos
                  </strong>

                  <span>
                    {winner.porcentaje.toFixed(1)}% de votos · {percent(winner.votos, selected.total / selected.selections).toFixed(1)}% de participantes
                  </span>
                </div>
              ))
            ) : (
              <div className="ad-card">
                Todavía no hay votos finalizados.
              </div>
            )}
          </div>

          <div className="ad-metrics ad-three">
            <Metric
              label="Votos de la pregunta"
              value={selected.total}
              detail={`${selected.total / selected.selections} participantes · ${selected.selections} selecciones por persona`}
            />

            <Metric
              label="Candidatos elegibles"
              value={selected.rows.length}
            />

            <Metric
              label={selected.selections === 2 ? "Ventaja del segundo sobre tercero" : "Ventaja sobre segundo"}
              value={
                selected.total === 0 ||
                selected.rows.length <= selected.selections
                  ? "—"
                  : `${margin} votos`
              }
              detail={hasTie(selected) ? "Empate entre ganadores" : undefined}
            />
          </div>

          <div className="ad-charts">
            <div className="ad-card">
              <h2>Distribución de votos</h2>

              <ResponsiveContainer
                width="100%"
                height={Math.max(300, selected.rows.length * 36)}
              >
                <BarChart
                  data={selected.rows}
                  layout="vertical"
                  margin={{ top: 10, right: 20, bottom: 10, left: 10 }}
                >
                  <CartesianGrid
                    stroke="var(--admin-border)"
                    strokeDasharray="3 3"
                    horizontal={false}
                  />

                  <XAxis
                    type="number"
                    allowDecimals={false}
                    stroke="var(--admin-muted)"
                  />

                  <YAxis
                    type="category"
                    dataKey="candidato"
                    width={85}
                    stroke="var(--admin-muted)"
                    interval={0}
                    tick={{ fontSize: 12 }}
                  />

                  <Tooltip
                    cursor={{ fill: "#ffffff08" }}
                    contentStyle={{
                      background: "var(--admin-card)",
                      color: "var(--admin-text)",
                      border: "1px solid var(--admin-border)",
                      borderRadius: 10,
                    }}
                  />

                  <Bar
                    dataKey="votos"
                    name="Votos"
                    radius={[0, 6, 6, 0]}
                  >
                    {selected.rows.map((row) => (
                      <Cell
                        key={row.candidato_id}
                        fill={row.ganador ? "#ff875c" : "#ff4fa3"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="ad-card">
              <h2>Porcentaje del total de votos</h2>

              {selected.total > 0 ? (
                <>
                  <ResponsiveContainer width="100%" height={300}>
                    <PieChart>
                      <Pie
                        data={selected.rows.filter((r) => r.votos > 0)}
                        dataKey="votos"
                        nameKey="candidato"
                        innerRadius={65}
                        outerRadius={110}
                        paddingAngle={2}
                        stroke="none"
                      >
                        {selected.rows
                          .filter((r) => r.votos > 0)
                          .map((row, index) => (
                            <Cell
                              key={row.candidato_id}
                              fill={COLORS[index % COLORS.length]}
                            />
                          ))}
                      </Pie>

                      <Tooltip
                        contentStyle={{
                          background: "var(--admin-card)",
                          color: "var(--admin-text)",
                          border: "1px solid var(--admin-border)",
                          borderRadius: 10,
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>

                  <div className="ad-pie-legend">
                    {selected.rows
                      .filter((r) => r.votos > 0)
                      .map((row, index) => (
                        <div key={row.candidato_id}>
                          <i
                            style={{
                              background: COLORS[index % COLORS.length],
                            }}
                          />
                          <span>{row.candidato}</span>
                          <strong>
                            {row.porcentaje.toFixed(1)}%
                          </strong>
                        </div>
                      ))}
                  </div>
                </>
              ) : (
                <p className="ad-muted">
                  Sin votos registrados.
                </p>
              )}
            </div>
          </div>

          <div className="ad-card">
            <h2>Resultados detallados</h2>

            <div className="ad-table-wrap">
              <table className="ad-table">
                <thead>
                  <tr>
                    <th>Posición</th>
                    <th>Candidato</th>
                    <th>Votos</th>
                    <th>% de votos</th>
                    <th>% de participantes</th>
                    <th>Distribución</th>
                  </tr>
                </thead>

                <tbody>
                  {selected.rows.map((row) => (
                    <tr
                      key={row.candidato_id}
                      className={row.ganador ? "ad-winning-row" : ""}
                    >
                      <td>{row.posicion ?? "—"}</td>

                      <td>
                        <div className="ad-person">
                          <Avatar
                            name={row.candidato}
                            url={row.foto_url}
                          />

                          <strong>{row.candidato}</strong>
                        </div>
                      </td>

                      <td>{row.votos}</td>
                      <td>{row.porcentaje.toFixed(2)}%</td>
                      <td>{percent(row.votos, selected.total / selected.selections).toFixed(2)}%</td>
                      <td>
                        <Progress value={row.porcentaje} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* PARTICIPANTES */}

      {tab === "participants" && (
        <>
          <div className="ad-metrics ad-three">
            <Metric label="Completadas" value={completed} />
            <Metric label="En progreso" value={inProgress} />
            <Metric label="Sin iniciar" value={pending} />
          </div>

          <div className="ad-card">
            <div className="ad-section-heading">
              <h2>Estado de participantes</h2>

              <select
                className="ad-input"
                value={participantFilter}
                onChange={(e) => setParticipantFilter(e.target.value)}
              >
                <option value="all">Todos</option>
                <option value="completada">Completadas</option>
                <option value="en_progreso">En progreso</option>
                <option value="sin_iniciar">Sin iniciar</option>
              </select>
            </div>

            <div className="ad-table-wrap">
              <table className="ad-table">
                <thead>
                  <tr>
                    <th>Integrante</th>
                    <th>Estado</th>
                    <th>Respondidas</th>
                    <th>Progreso</th>
                    <th>Última actividad</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredParticipants.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <div className="ad-person">
                          <Avatar name={p.nombre} url={p.foto_url} />
                          <strong>{p.nombre}</strong>
                        </div>
                      </td>

                      <td>
                        <span className={`ad-state ${p.estado}`}>
                          {p.estado === "completada"
                            ? "Completada"
                            : p.estado === "en_progreso"
                            ? "En progreso"
                            : "Sin iniciar"}
                        </span>
                      </td>

                      <td>
                        {p.respondidas}/{summary.total_preguntas}
                      </td>

                      <td>
                        <Progress
                          value={percent(
                            p.respondidas,
                            summary.total_preguntas
                          )}
                        />
                      </td>

                      <td>
                        {p.ultima_actividad
                          ? new Date(p.ultima_actividad)
                              .toLocaleString("es-MX")
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* RANKING GENERAL */}

      {tab === "ranking" && (
        <>
          <div className="ad-card">
            <h2>Categorías ganadas por integrante</h2>

            <ResponsiveContainer
              width="100%"
              height={Math.max(350, ranking.length * 38)}
            >
              <BarChart data={ranking} layout="vertical">
                <CartesianGrid
                  stroke="var(--admin-border)"
                  strokeDasharray="3 3"
                  horizontal={false}
                />

                <XAxis
                  type="number"
                  allowDecimals={false}
                  stroke="var(--admin-muted)"
                />

                <YAxis
                  type="category"
                  dataKey="name"
                  width={90}
                  interval={0}
                  stroke="var(--admin-muted)"
                />

                <Tooltip
                  contentStyle={{
                    background: "var(--admin-card)",
                    color: "var(--admin-text)",
                    border: "1px solid var(--admin-border)",
                  }}
                />

                <Bar
                  dataKey="first"
                  name="Primeros lugares"
                  fill="#ff875c"
                  radius={[0, 6, 6, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="ad-card">
            <h2>Medallero general</h2>

            <p className="ad-muted">
              Cada ganador oficial suma un primer lugar, incluidos los dos ganadores de preguntas dobles.
            </p>

            <div className="ad-table-wrap">
              <table className="ad-table">
                <thead>
                  <tr>
                    <th>Integrante</th>
                    <th>Primeros</th>
                    <th>Segundos</th>
                    <th>Terceros</th>
                    <th>Votos recibidos</th>
                  </tr>
                </thead>

                <tbody>
                  {ranking.map((member) => (
                    <tr key={member.id}>
                      <td>
                        <div className="ad-person">
                          <Avatar
                            name={member.name}
                            url={member.photo}
                          />
                          <strong>{member.name}</strong>
                        </div>
                      </td>

                      <td className="ad-highlight">{member.first}</td>
                      <td>{member.second}</td>
                      <td>{member.third}</td>
                      <td>{member.votes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* MODO PREMIACIÓN */}

      {tab === "awards" && awardQuestion && (
        <div className="ad-award-stage" ref={awardRef}>

          <div className="ad-award-controls">
            <button
              className="ad-button"
              disabled={awardIndex === 0}
              onClick={() => moveAward(-1)}
            >
              ← Anterior
            </button>

            <button className="ad-button" onClick={fullscreen}>
              Pantalla completa
            </button>

            <button
              className="ad-button"
              disabled={awardIndex === questions.length - 1}
              onClick={() => moveAward(1)}
            >
              Siguiente →
            </button>
          </div>

          <div className="ad-award-content">
            <p className="admin-eyebrow">PCHS AWARDS 2026</p>

            <span className="ad-muted">
              CATEGORÍA {awardQuestion.order} DE {summary.total_preguntas}
            </span>

            <h2>{awardQuestion.text}</h2>

            {reveal ? (
              awardWinners.length > 0 ? (
                <div className="ad-award-winners">
                  {awardWinners.map((winner) => (
                    <div key={winner.candidato_id}>
                      <Avatar
                        name={winner.candidato}
                        url={winner.foto_url}
                        large
                      />

                      <h3>{winner.candidato}</h3>

                      <strong>
                        {winner.votos} votos ·{" "}
                        {winner.porcentaje.toFixed(1)}%
                      </strong>
                    </div>
                  ))}
                </div>
              ) : (
                <h3>Sin votos registrados</h3>
              )
            ) : (
              <div className="ad-award-hidden">?</div>
            )}

            <button
              className="ad-button ad-accent ad-reveal"
              onClick={() => setReveal(!reveal)}
            >
              {reveal ? "Ocultar resultado" : "Revelar resultado"}
            </button>

            {completed < summary.total_integrantes && (
              <p className="ad-muted">
                Resultados provisionales · {completed} votaciones finalizadas
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
