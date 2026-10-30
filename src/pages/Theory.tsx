import { useEffect, useMemo, useRef, useState } from "react";
import { api, downloadUrl, type AnswerResult, type LearnGame, type Question, type QuestionIn, type TheorySubject, type Topic, type TopicImportItem, type TopicSummary } from "../api";
import { Markdown } from "../components/Markdown";
import { fmtDate } from "../format";
import { applyAnswerKey, parseAnswerKey, parseQuestionText } from "../lib/questionText";
import { Card, ConfirmDelete, Empty, ErrorBox, Field, FormStatus, Loading, Modal, PageHeader, useLoad, useSubmit, useUiMode } from "../ui";
import { BookOpen, Check, CircleCheck, Flame, GraduationCap, Icon, NotebookPen, Repeat, Target, Upload, X, Zap } from "../vendor/icons";
import {
  ComboFlash,
  EndScreen,
  GameBar,
  Mascot,
  MixedReviewCard,
  PathView,
  play,
  PlayerFoot,
  PlayerTop,
  PRAISE,
  QuestionBubble,
  Quests,
  Shop,
  StreakCard,
  StreakScreen,
  vibrate,
  type PathUnit,
} from "../vendor/learn-game";


const IMPORT_EXAMPLE = `[
  {
    "subject": "MET",
    "text": "¿Qué indica el QNH?",
    "options": ["Presión a nivel del aeródromo", "Presión reducida al nivel del mar", "Temperatura de rocío"],
    "correct_index": 1,
    "explanation": "Con QNH el altímetro marca altitud sobre el nivel medio del mar.",
    "source": "Apuntes escuela, tema 3"
  }
]`;

type Kind = "lesson" | "due" | "exam" | "subject" | "mixed";
// `groups`: en el repaso mixto, el nombre de la materia de cada pregunta (salta de una a otra).
type Session = { kind: Kind; title: string; subjectId?: number; block?: number; questions: Question[]; groups?: Record<number, string> };
type Row = { q: Question; answer: AnswerResult | null; chosen: number | null };

const QUEST_ICON: Record<string, string> = { xp: Zap, questions: NotebookPen, combo: Flame, exam: GraduationCap, checklist: CircleCheck, perfect: Target };

/** Página de Teoría: camino de lecciones por materia + racha, misiones, práctica y canje. */
export function Theory() {
  const mode = useUiMode();
  const subjects = useLoad(() => api.theory.subjects(), []);
  const pathQ = useLoad(() => api.learn.path(), []);
  const gameQ = useLoad(() => api.learn.game(), []);
  const mixedGroups = useLoad(() => api.theory.mixedGroups(), []);
  const settingsQ = useLoad(() => api.settings.get(), []);
  const [session, setSession] = useState<Session | null>(null);
  const [managing, setManaging] = useState<TheorySubject | null>(null);
  const [reading, setReading] = useState<TheorySubject | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [reward, setReward] = useState<string | null>(null);
  const starting = useSubmit();
  const sounds = settingsQ.data?.learn_sounds !== false;
  const game = gameQ.data;

  useEffect(() => {
    if (!reward) return;
    const id = window.setTimeout(() => setReward(null), 2600);
    return () => window.clearTimeout(id);
  }, [reward]);

  // Durante una sesión, pantalla completa (sin cabecera ni barra de abajo).
  useEffect(() => {
    const shell = document.querySelector(".app-shell");
    shell?.classList.toggle("is-focus", Boolean(session));
    return () => shell?.classList.remove("is-focus");
  }, [session]);

  const startMixed = async (ids: number[]) => {
    const qs = await starting.run(
      () =>
        api.theory.mixed(ids).then((list) => {
          if (!list.length) throw new Error("Aún no has visto preguntas de esas materias");
          return list;
        }),
      ""
    );
    if (!qs) return;
    starting.reset();
    const groups = Object.fromEntries((mixedGroups.data ?? []).map((g) => [g.id, g.title]));
    setSession({ kind: "mixed", title: "Repaso mixto", questions: qs, groups });
  };

  const start = async (kind: Kind, opts: { subjectId?: number; block?: number; title?: string } = {}) => {
    const qs = await starting.run(
      () =>
        (kind === "lesson"
          ? api.learn.lesson(opts.subjectId!, opts.block!)
          : api.theory.review(kind === "due" ? "due" : "exam", opts.subjectId, kind === "exam" ? 20 : 30)
        ).then((list) => {
          if (!list.length) throw new Error(kind === "due" ? "Nada pendiente de repaso hoy" : "No hay preguntas todavía");
          return list;
        }),
      ""
    );
    if (!qs) return;
    starting.reset();
    const title = opts.title ?? (kind === "due" ? "Repaso de hoy" : kind === "exam" ? "Simulacro" : "Test");
    setSession({ kind, title, subjectId: opts.subjectId, block: opts.block, questions: qs });
  };

  if (session) {
    return (
      <QuizSession
        session={session}
        sounds={sounds}
        gameBefore={game ?? null}
        onExit={() => {
          setSession(null);
          void subjects.reload();
          void mixedGroups.reload();
          void pathQ.reload();
          void gameQ.reload();
        }}
      />
    );
  }

  const list = subjects.data ?? [];
  const totalDue = list.reduce((a, s) => a + s.due_count, 0);
  const totalQ = list.reduce((a, s) => a + s.question_count, 0);
  const passed = list.filter((s) => s.exam_passed_on).length;

  const claim = async (id: string) => {
    const r = await api.learn.claimQuest(id).catch(() => null);
    if (r) {
      play("chest", sounds);
      gameQ.setData(r.game);
      setReward(`+${r.gems} chispas`);
    }
  };
  const badge = async (subjectId: number) => {
    const r = await api.learn.claimBadge(subjectId).catch(() => null);
    if (r) {
      play("chest", sounds);
      gameQ.setData(r.game);
      setReward(`¡Insignia de materia! +${r.gems} chispas`);
      void pathQ.reload();
    }
  };
  const buy = async () => {
    const g = await api.learn.buyFreeze().catch(() => null);
    if (g) {
      play("chest", sounds);
      gameQ.setData(g);
      setReward("Día libre guardado");
    }
  };

  const units: PathUnit[] = (pathQ.data ?? [])
    .filter((u) => u.lessons.length > 0)
    .map((u) => ({
      id: u.id,
      title: u.title,
      done: u.done,
      badgeClaimed: u.badge_claimed,
      lessons: u.lessons.map((l) => ({
        id: l.id,
        title: l.title,
        done: l.done,
        locked: l.locked,
        current: l.current,
        level: l.level,
        href: "#",
        detail: `${l.questions} preguntas${l.done ? ` · nivel ${l.level}/5` : ""}${l.best_ratio !== null ? ` · mejor ${Math.round(l.best_ratio * 100)} %` : ""}`,
      })),
    }));
  const codeOf = new Map((pathQ.data ?? []).map((u) => [u.id, u.code]));

  return (
    <div className="page learn-page">
      <GameBar game={game ?? null}>
        <span className="learn-bar__course">
          Teoría <span className="muted small">· {totalQ} preguntas · {passed}/{list.length} materias aprobadas</span>
        </span>
      </GameBar>
      {reward && (
        <div className="toast toast--reward" role="status">
          {reward}
        </div>
      )}
      <FormStatus state={starting.state} />
      {(subjects.loading || pathQ.loading) && !pathQ.data && <Loading />}
      {subjects.error && <ErrorBox message={subjects.error} onRetry={subjects.reload} />}

      <div className="learn-layout">
        <div className="learn-main">
          {subjects.data && totalQ === 0 ? (
            <Card>
              <div className="learn-empty">
                <Mascot kind="oso" mood="think" size={120} />
                <Empty icon="" title="Construye tu banco de preguntas">
                  Añade preguntas en cada materia según estudias, o impórtalas (por ejemplo, las de los test de tu escuela). Cada 8 preguntas de una
                  materia forman una lección del camino, y el repaso espaciado te las irá trayendo justo antes de olvidarlas.
                </Empty>
                <button type="button" className="btn btn--primary" onClick={() => setImportOpen(true)}>
                  Importar preguntas
                </button>
              </div>
            </Card>
          ) : (
            <>
              <div className="learn-hello">
                <Mascot kind="oso" mood={totalDue ? "happy" : "cheer"} size={64} />
                <p>
                  {totalDue ? "¡A por la siguiente lección!" : "¡Al día con el repaso! Sigue con el camino."}
                  <span className="muted small"> · {totalDue} para repasar hoy</span>
                </p>
              </div>
              <PathView
                units={units}
                unitLabel={(u) => `Materia · ${codeOf.get(Number(u.id)) ?? ""}`}
                onGo={(l, e) => {
                  e.preventDefault();
                  const raw = (pathQ.data ?? []).flatMap((u) => u.lessons).find((x) => x.id === l.id);
                  const unit = (pathQ.data ?? []).find((u) => u.id === raw?.subject_id);
                  if (raw) void start("lesson", { subjectId: raw.subject_id, block: raw.block, title: `${unit?.code ?? ""} · ${raw.title}` });
                }}
                onBadge={(id) => void badge(Number(id))}
              />
            </>
          )}
        </div>

        <aside className="learn-side">
          {game && <StreakCard game={game} />}
          {mixedGroups.data && (
            <MixedReviewCard
              groups={mixedGroups.data}
              storageKey="bitacora:mixed-off"
              groupLabel="materias"
              onStart={(ids) => void startMixed(ids.length === mixedGroups.data!.length ? [] : ids)}
            />
          )}
          {game && mode === "detailed" && <Quests game={game} icons={QUEST_ICON} onClaim={(id) => void claim(id)} />}
          <Card title="Practicar">
            <div className="practice-grid">
              <button type="button" className="practice-btn" disabled={!totalDue} onClick={() => void start("due")}>
                <span aria-hidden><Icon svg={Repeat} /></span> Repasar ({totalDue})
              </button>
              <button type="button" className="practice-btn" disabled={!totalQ} onClick={() => void start("exam")}>
                <span aria-hidden><Icon svg={GraduationCap} /></span> Simulacro
              </button>
              <button type="button" className="practice-btn" onClick={() => setImportOpen(true)}>
                <span aria-hidden><Icon svg={Upload} /></span> Importar
              </button>
            </div>
          </Card>
          {game && mode === "detailed" && <Shop game={game} onBuy={() => void buy()} />}
        </aside>
      </div>

      <Card title="Materias">
        <ul className="subject-grid">
          {list.map((s) => (
            <li key={s.id} className="card subject-card">
              <div className="subject-card__head">
                <span className="subject-card__code">{s.code}</span>
                {s.exam_passed_on && <span className="tag tag--ok"><Icon svg={Check} /> Aprobada</span>}
              </div>
              <h3>{s.name}</h3>
              <p className="muted small">
                {s.question_count} preguntas
                {s.due_count > 0 && <> · <strong>{s.due_count} hoy</strong></>}
                {s.accuracy !== null && <> · {Math.round(s.accuracy * 100)}% aciertos</>}
              </p>
              {s.accuracy !== null && (
                <div className="progress" aria-hidden>
                  <div className={`progress__fill${s.accuracy >= 0.75 ? " is-done" : ""}`} style={{ width: `${s.accuracy * 100}%` }} />
                </div>
              )}
              {s.exam_passed_on && <p className="muted small">Aprobada el {fmtDate(s.exam_passed_on)}</p>}
              <div className="subject-card__actions">
                <button type="button" className="btn btn--sm" onClick={() => setReading(s)}>
                  <Icon svg={BookOpen} /> Temario{s.topic_count ? ` ${s.topics_read}/${s.topic_count}` : ""}
                </button>
                <button type="button" className="btn btn--ghost btn--sm" disabled={!s.due_count} onClick={() => void start("due", { subjectId: s.id, title: `${s.code} · Repaso` })}>
                  Repasar
                </button>
                <button type="button" className="btn btn--ghost btn--sm" disabled={!s.question_count} onClick={() => void start("subject", { subjectId: s.id, title: `${s.code} · Test` })}>
                  Test
                </button>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setManaging(s)}>
                  Preguntas
                </button>
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Modal open={reading !== null} wide title={reading ? `${reading.code} · ${reading.name}` : ""} onClose={() => { setReading(null); void subjects.reload(); }}>
        {reading && (
          <TopicsPanel
            subject={reading}
            onTest={() => {
              const s = reading;
              setReading(null);
              void start("subject", { subjectId: s.id, title: `${s.code} · Test` });
            }}
          />
        )}
      </Modal>
      <Modal open={managing !== null} title={managing ? `${managing.code} · ${managing.name}` : ""} onClose={() => { setManaging(null); void subjects.reload(); void pathQ.reload(); }}>
        {managing && <SubjectManager subject={managing} onChanged={() => { void subjects.reload(); void pathQ.reload(); }} />}
      </Modal>
      <Modal open={importOpen} title="Importar preguntas" onClose={() => setImportOpen(false)}>
        {importOpen && (
          <ImportForm
            subjects={list}
            onDone={() => {
              void subjects.reload();
              void pathQ.reload();
            }}
          />
        )}
      </Modal>
    </div>
  );
}

/** Una sesión (lección, repaso, test o simulacro) con el reproductor compartido.
 * En el simulacro no se ve si aciertas hasta el final, como en el examen de verdad. */
function QuizSession({ session, sounds: soundsInit, gameBefore, onExit }: { session: Session; sounds: boolean; gameBefore: LearnGame | null; onExit: () => void }) {
  const isExam = session.kind === "exam";
  const [queue, setQueue] = useState<{ q: Question; retry: boolean }[]>(() => session.questions.map((q) => ({ q, retry: false })));
  const [rows, setRows] = useState<Row[]>([]);
  const [chosen, setChosen] = useState<number | null>(null);
  const [answer, setAnswer] = useState<AnswerResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [combo, setCombo] = useState(0);
  const [comboFlash, setComboFlash] = useState<number | null>(null);
  const [xp, setXp] = useState(0);
  const [firstOk, setFirstOk] = useState(0);
  const [sounds, setSounds] = useState(soundsInit);
  const [phase, setPhase] = useState<"play" | "done" | "streak">("play");
  const [gameAfter, setGameAfter] = useState<LearnGame | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const startedAt = useRef(Date.now());
  const [elapsed, setElapsed] = useState(0);
  const total = session.questions.length;
  const current = queue[0];
  const done = rows.filter((r) => r.answer).length;

  useEffect(() => {
    if (!comboFlash) return;
    const id = window.setTimeout(() => setComboFlash(null), 1400);
    return () => window.clearTimeout(id);
  }, [comboFlash]);

  const finish = async (allRows: Row[]) => {
    setElapsed(Math.round((Date.now() - startedAt.current) / 1000));
    const correct = allRows.filter((r, i) => r.answer?.correct && allRows.findIndex((x) => x.q.id === r.q.id) === i).length;
    try {
      if (session.kind === "lesson" && session.subjectId !== undefined && session.block !== undefined) {
        const r = await api.learn.completeLesson(session.subjectId, session.block, firstOkRef.current, total, Math.round((Date.now() - startedAt.current) / 1000));
        setXp((x) => x + r.xp);
        setGameAfter(r.game);
        if (r.badge_available) setNote("¡Materia terminada! Recoge su insignia en el camino.");
      } else if (isExam) {
        const r = await api.learn.completeExam(correct, total);
        setXp((x) => x + r.xp);
        setGameAfter(r.game);
        setNote(r.passed ? "Buen nivel para el examen." : "Sigue repasando las que fallaste.");
      } else {
        setGameAfter(await api.learn.game());
      }
    } catch {
      /* el resultado se ve igual; el juego se actualiza al volver */
    }
    play("complete", sounds);
    setPhase("done");
  };

  const firstOkRef = useRef(0);

  const submit = async (idx: number) => {
    if (!current || checking) return;
    setChecking(true);
    setError(null);
    try {
      const res = await api.theory.answer(current.q.id, idx, combo + 1);
      const nextCombo = res.correct ? combo + 1 : 0;
      setCombo(nextCombo);
      setXp((x) => x + res.xp);
      if (res.correct && !current.retry) {
        firstOkRef.current += 1;
        setFirstOk((n) => n + 1);
      }
      if (isExam) {
        // Sin pistas en el simulacro: se apunta y se sigue.
        const nextRows = [...rows, { q: current.q, answer: res, chosen: idx }];
        setRows(nextRows);
        setQueue(queue.slice(1));
        setChosen(null);
        if (queue.length === 1) void finish(nextRows);
        return;
      }
      setAnswer(res);
      play(res.correct ? (nextCombo >= 3 && nextCombo % 5 === 0 ? "combo" : "correct") : "wrong", sounds);
      if (!res.correct) vibrate(80);
      if (res.correct && (nextCombo === 3 || (nextCombo > 3 && nextCombo % 5 === 0))) setComboFlash(nextCombo);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setChecking(false);
    }
  };

  const advance = () => {
    if (!current || !answer) return;
    const nextRows = [...rows, { q: current.q, answer, chosen }];
    let nextQueue = queue.slice(1);
    // En lecciones, lo fallado vuelve al final una vez.
    if (!answer.correct && !current.retry && session.kind === "lesson") nextQueue = [...nextQueue, { q: current.q, retry: true }];
    setRows(nextRows);
    setQueue(nextQueue);
    setAnswer(null);
    setChosen(null);
    if (!nextQueue.length) void finish(nextRows);
  };

  // Teclado: 1-6 elige, Enter comprueba o sigue.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (phase !== "play" || !current) return;
      const n = Number(e.key);
      if (!answer && n >= 1 && n <= current.q.options.length) setChosen(n - 1);
      if (e.key === "Enter") {
        if (answer) advance();
        else if (chosen !== null) void submit(chosen);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (phase === "streak" && gameAfter) {
    return <StreakScreen game={gameAfter} message="¡Has estudiado hoy! Vuelve mañana para que siga creciendo." onContinue={onExit} />;
  }

  if (phase === "done") {
    const accuracy = total ? Math.round(((isExam ? rows.filter((r) => r.answer?.correct).length : firstOk) / total) * 100) : 0;
    const celebrate = Boolean(gameBefore && gameBefore.today_xp === 0 && !gameBefore.flown_today && gameAfter && gameAfter.today_xp > 0);
    return (
      <EndScreen
        mascot="oso"
        title={isExam ? "¡Simulacro terminado!" : session.kind === "lesson" ? (firstOk === total ? "¡Lección perfecta!" : "¡Lección completada!") : "¡Repaso terminado!"}
        stats={{ xp, accuracy, seconds: elapsed }}
        note={note}
        actions={
          <button type="button" className="lp-btn lp-btn--go" autoFocus onClick={() => (celebrate ? setPhase("streak") : onExit())}>
            Seguir
          </button>
        }
      >
        {isExam && (
          <ol className="exam-results">
            {rows.map((r, i) => (
              <li key={i} className={r.answer?.correct ? "is-ok" : "is-ko"}>
                <div className="exam-results__q">
                  <Icon svg={r.answer?.correct ? Check : X} /> {r.q.text}
                </div>
                {!r.answer?.correct && r.answer && (
                  <div className="small">
                    Correcta: <strong>{r.q.options[r.answer.correct_index]}</strong>
                    {r.answer.explanation && <> — {r.answer.explanation}</>}
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </EndScreen>
    );
  }

  if (!current) return <Loading />;
  const q = current.q;
  const result = answer ? (answer.correct ? "ok" : "ko") : null;
  const praise = PRAISE[(done + xp) % PRAISE.length];

  return (
    <div className={`lp${result ? ` is-${result}` : ""}`}>
      <PlayerTop exitHref="/teoria" onExit={(e) => (e.preventDefault(), onExit())} progress={total ? Math.min(1, done / total) : 0} hot={combo >= 3}
        xp={xp} sounds={sounds} onToggleSounds={() => setSounds((v) => !v)} />
      <p className="lp-title muted small">{session.title}</p>
      <ComboFlash n={comboFlash} />
      <main className="lp-body">
        <section className="lp-card">
          {current.retry && <p className="lp-kicker lp-kicker--again">Otra vez: esta se te resistió</p>}
          {session.groups?.[q.subject_id] && <p className="lp-kicker">{session.groups[q.subject_id]}</p>}
          <h1 className="lp-instruction">Selecciona la respuesta correcta</h1>
          <QuestionBubble mascot="oso" mood={answer ? (answer.correct ? "cheer" : "sad") : "think"}>
            <p className="lp-prompt">{q.text}</p>
          </QuestionBubble>
          <div className="lp-choices" role="radiogroup" aria-label="Opciones">
            {q.options.map((opt, idx) => {
              const on = chosen === idx;
              const state = answer ? (idx === answer.correct_index ? " is-correct" : on ? " is-wrong" : " is-faded") : on ? " is-on" : "";
              return (
                <button key={idx} type="button" role="radio" aria-checked={on} className={`lp-tile${state}`} disabled={Boolean(answer) || checking}
                  onClick={() => (setChosen(idx), play("tap", sounds))}>
                  <span className="lp-tile__key" aria-hidden>
                    {idx + 1}
                  </span>
                  <span className="lp-tile__text">{opt}</span>
                </button>
              );
            })}
          </div>
          {error && <ErrorBox message={error} />}
          {q.source && <p className="lp-source detail-only"><Icon svg={BookOpen} /> {q.source}</p>}
        </section>
      </main>
      <PlayerFoot result={result}>
        {answer ? (
          <>
            <div className="lp-verdict" role="status" aria-live="polite">
              <p className="lp-verdict__title">
                <Icon svg={answer.correct ? Check : X} /> {answer.correct ? praise : "Respuesta correcta:"}
              </p>
              {!answer.correct && <p className="lp-verdict__solution">{q.options[answer.correct_index]}</p>}
              {answer.explanation && <p className="lp-verdict__fb">{answer.explanation}</p>}
              <p className="lp-verdict__fb small detail-only">Próximo repaso: {fmtDate(answer.next_due_on)}</p>
            </div>
            <button type="button" className={`lp-btn ${answer.correct ? "lp-btn--go" : "lp-btn--bad"}`} autoFocus onClick={advance}>
              Seguir
            </button>
          </>
        ) : (
          <>
            <span />
            <button type="button" className="lp-btn lp-btn--go" disabled={chosen === null || checking} onClick={() => chosen !== null && void submit(chosen)}>
              {checking ? "…" : isExam ? "Responder" : "Comprobar"}
            </button>
          </>
        )}
      </PlayerFoot>
    </div>
  );
}

function SubjectManager({ subject, onChanged }: { subject: TheorySubject; onChanged: () => void }) {
  const questions = useLoad(() => api.theory.questions(subject.id), [subject.id]);
  const [editing, setEditing] = useState<Question | "new" | null>(null);
  const [passedOn, setPassedOn] = useState(subject.exam_passed_on ?? "");
  const exam = useSubmit();

  const savePassed = () =>
    exam.run(() => api.theory.patchSubject(subject.id, passedOn || null).then(onChanged), passedOn ? "Materia marcada como aprobada" : "Guardado");

  if (editing) {
    return (
      <QuestionForm
        subjectId={subject.id}
        question={editing === "new" ? null : editing}
        onDone={() => {
          setEditing(null);
          void questions.reload();
          onChanged();
        }}
        onCancel={() => setEditing(null)}
      />
    );
  }

  return (
    <div className="stack">
      <div className="inline-form">
        <Field label="Aprobada en el examen oficial el">{(id) => <input id={id} type="date" value={passedOn} onChange={(e) => setPassedOn(e.target.value)} />}</Field>
        <button type="button" className="btn btn--ghost btn--sm" onClick={savePassed}>
          Guardar
        </button>
      </div>
      <FormStatus state={exam.state} />
      <button type="button" className="btn btn--primary btn--sm" onClick={() => setEditing("new")}>
        + Pregunta
      </button>
      {questions.loading && !questions.data && <Loading />}
      {questions.data?.length === 0 && <p className="muted">Sin preguntas en esta materia.</p>}
      <ul className="question-list">
        {questions.data?.map((q) => (
          <li key={q.id}>
            <button type="button" className="question-list__item" onClick={() => setEditing(q)}>
              <span>{q.text}</span>
              <span className="muted small">
                {q.times_seen ? `${q.times_correct}/${q.times_seen} · ` : ""}repaso {fmtDate(q.due_on)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function QuestionForm({ subjectId, question, onDone, onCancel }: { subjectId: number; question: Question | null; onDone: () => void; onCancel: () => void }) {
  const [form, setForm] = useState<QuestionIn>(
    question ?? { subject_id: subjectId, text: "", options: ["", "", ""], correct_index: 0, explanation: "", source: "" }
  );
  const { state, run } = useSubmit();
  const setOption = (i: number, v: string) => setForm({ ...form, options: form.options.map((o, k) => (k === i ? v : o)) });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(() => (question ? api.theory.updateQuestion(question.id, form) : api.theory.createQuestion(form)));
    if (ok) onDone();
  };

  return (
    <form className="form" onSubmit={submit}>
      <Field label="Pregunta">{(id) => <textarea id={id} required rows={3} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />}</Field>
      <fieldset className="options-editor">
        <legend>Opciones (marca la correcta)</legend>
        {form.options.map((opt, i) => (
          <div key={i} className="options-editor__row">
            <input
              type="radio"
              name="correct"
              aria-label={`Opción ${String.fromCharCode(65 + i)} es la correcta`}
              checked={form.correct_index === i}
              onChange={() => setForm({ ...form, correct_index: i })}
            />
            <input required aria-label={`Opción ${String.fromCharCode(65 + i)}`} value={opt} onChange={(e) => setOption(i, e.target.value)} />
            {form.options.length > 2 && (
              <button
                type="button"
                className="icon-btn"
                aria-label="Quitar opción"
                onClick={() =>
                  setForm({
                    ...form,
                    options: form.options.filter((_, k) => k !== i),
                    correct_index: form.correct_index >= i && form.correct_index > 0 ? form.correct_index - 1 : form.correct_index,
                  })
                }
              >
                <Icon svg={X} />
              </button>
            )}
          </div>
        ))}
        {form.options.length < 6 && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setForm({ ...form, options: [...form.options, ""] })}>
            + Opción
          </button>
        )}
      </fieldset>
      <Field label="Explicación">{(id) => <textarea id={id} rows={2} value={form.explanation} onChange={(e) => setForm({ ...form, explanation: e.target.value })} />}</Field>
      <Field label="Fuente">{(id) => <input id={id} value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} />}</Field>
      <div className="form-actions">
        <button type="button" className="btn btn--ghost" onClick={onCancel}>
          Volver
        </button>
        {question && <ConfirmDelete onConfirm={() => run(() => api.theory.deleteQuestion(question.id), "Borrada").then(onDone)} />}
        <button type="submit" className="btn btn--primary" disabled={state.status === "loading"}>
          Guardar
        </button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

function ImportForm({ subjects, onDone }: { subjects: TheorySubject[]; onDone: () => void }) {
  const [mode, setMode] = useState<"text" | "json">("text");
  return (
    <div className="stack">
      <div className="segmented" role="group" aria-label="Formato de importación">
        <button type="button" className={mode === "text" ? "is-active" : ""} aria-pressed={mode === "text"} onClick={() => setMode("text")}>
          Texto de un test (PDF)
        </button>
        <button type="button" className={mode === "json" ? "is-active" : ""} aria-pressed={mode === "json"} onClick={() => setMode("json")}>
          JSON
        </button>
      </div>
      {mode === "text" ? <TextImport subjects={subjects} onDone={onDone} /> : <JsonImport onDone={onDone} />}
    </div>
  );
}

function TextImport({ subjects, onDone }: { subjects: TheorySubject[]; onDone: () => void }) {
  const [text, setText] = useState("");
  const [key, setKey] = useState("");
  const [subject, setSubject] = useState(subjects[0]?.code ?? "LAW");
  const [source, setSource] = useState("");
  const { state, run } = useSubmit();

  const parsed = useMemo(() => {
    const qs = parseQuestionText(text);
    return key.trim() ? applyAnswerKey(qs, parseAnswerKey(key)) : qs;
  }, [text, key]);
  const ready = parsed.filter((q) => q.correct_index !== null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const items = ready.map((q) => ({ subject, text: q.text, options: q.options, correct_index: q.correct_index, source }));
    const result = await run(() => api.theory.importQuestions(items));
    if (result) {
      await run(async () => result, `${result.created} preguntas importadas en ${subject}`);
      setText("");
      setKey("");
      onDone();
    }
  };

  return (
    <form className="form" onSubmit={submit}>
      <p className="muted small">
        Copia el test del PDF (o del .md de pdf2md-tool) y pégalo. Preguntas numeradas (<code>1.</code>) y opciones con letra (<code>a)</code>). Marca la
        correcta con <code>*</code> al final o pega la clave de respuestas abajo.
      </p>
      <div className="form-grid">
        <Field label="Materia">
          {(id) => (
            <select id={id} value={subject} onChange={(e) => setSubject(e.target.value)}>
              {subjects.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} · {s.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Fuente">{(id) => <input id={id} placeholder="Test escuela, tema 3" value={source} onChange={(e) => setSource(e.target.value)} />}</Field>
      </div>
      <Field label="Preguntas">{(id) => <textarea id={id} rows={10} className="mono" value={text} onChange={(e) => setText(e.target.value)} placeholder={"1. ¿Qué indica el QNH?\na) Presión en el aeródromo\nb) Presión reducida al nivel del mar *\nc) Temperatura de rocío"} />}</Field>
      <Field label="Clave de respuestas (opcional)" hint='Por ejemplo "1-b, 2-c, 3-a"'>
        {(id) => <textarea id={id} rows={2} className="mono" value={key} onChange={(e) => setKey(e.target.value)} />}
      </Field>
      {text.trim() && (
        <p className={ready.length ? "doc-alert doc-alert--ok" : "doc-alert doc-alert--warning"}>
          {parsed.length} preguntas reconocidas · {ready.length} con respuesta correcta
          {parsed.length > ready.length && ` · ${parsed.length - ready.length} sin respuesta (no se importan)`}
        </p>
      )}
      {ready.length > 0 && (
        <details className="details">
          <summary>Ver la primera</summary>
          <p>
            <strong>{ready[0].text}</strong>
          </p>
          <ol type="A">
            {ready[0].options.map((o, i) => (
              <li key={i} className={i === ready[0].correct_index ? "text-ok" : ""}>
                {o} {i === ready[0].correct_index && <Icon svg={Check} label="Correcta" />}
              </li>
            ))}
          </ol>
        </details>
      )}
      <div className="form-actions">
        <button type="submit" className="btn btn--primary" disabled={!ready.length || state.status === "loading"}>
          Importar {ready.length || ""}
        </button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

function JsonImport({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState("");
  const { state, run } = useSubmit();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      await run(() => Promise.reject(new Error("El texto no es JSON válido")));
      return;
    }
    const result = await run(() => api.theory.importQuestions(parsed));
    if (result) {
      await run(
        async () => result,
        `${result.created} preguntas importadas${result.skipped.length ? ` · ${result.skipped.length} descartadas (materia desconocida)` : ""}`
      );
      setText("");
      onDone();
    }
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) setText(await file.text());
  };

  return (
    <form className="form" onSubmit={submit}>
      <p className="muted small">
        Lista JSON. <code>subject</code> es el código de la materia: LAW, AGK, PERF, HPL, MET, NAV, OPS, POF, COM.
      </p>
      <Field label="Archivo .json">{(id) => <input id={id} type="file" accept=".json,application/json" onChange={onFile} />}</Field>
      <Field label="…o pega aquí">{(id) => <textarea id={id} rows={10} className="mono" placeholder={IMPORT_EXAMPLE} value={text} onChange={(e) => setText(e.target.value)} />}</Field>
      <div className="form-actions">
        <a className="btn btn--ghost btn--sm" href={downloadUrl("/theory/questions/export")} download="bitacora-preguntas.json">
          Exportar las mías
        </a>
        <button type="submit" className="btn btn--primary" disabled={!text.trim() || state.status === "loading"}>
          Importar
        </button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}


// ---------- Temario: temas para leer antes del test ----------

const readMinutes = (words: number) => Math.max(1, Math.round(words / 200));

/** Temario de una materia: lista de temas, lector, editor e importación (cada piloto sube el suyo). */
function TopicsPanel({ subject, onTest }: { subject: TheorySubject; onTest: () => void }) {
  const list = useLoad(() => api.theory.topics(subject.id), [subject.id]);
  const [open, setOpen] = useState<Topic | null>(null);
  const [editing, setEditing] = useState<Topic | "new" | null>(null);
  const [importing, setImporting] = useState(false);
  const { state, run } = useSubmit();
  const topics = list.data ?? [];

  const read = async (t: TopicSummary) => {
    const full = await run(() => api.theory.topic(t.id), "");
    if (full) setOpen(full);
  };
  const toggleRead = async (t: Topic) => {
    const res = await run(() => api.theory.markTopicRead(t.id, !t.read_on), t.read_on ? "Marcado como no leído" : "¡Tema leído!");
    if (res) { setOpen({ ...t, read_on: res.read_on }); void list.reload(); }
  };

  if (editing) {
    return <TopicForm subjectId={subject.id} topic={editing === "new" ? null : editing}
      onCancel={() => setEditing(null)}
      onDone={(t) => { setEditing(null); void list.reload(); if (t) setOpen(t); }} />;
  }
  if (importing) return <TopicImport onDone={() => { setImporting(false); void list.reload(); }} />;

  if (open) {
    const idx = topics.findIndex((t) => t.id === open.id);
    const next = idx >= 0 ? topics[idx + 1] : undefined;
    return (
      <article className="topic-reader" aria-labelledby="topic-title">
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setOpen(null)}>‹ Temas</button>
        <h3 id="topic-title" className="topic-reader__title">{open.title}</h3>
        <p className="muted small">{readMinutes(open.words)} min de lectura{open.source ? ` · ${open.source}` : ""}</p>
        <Markdown text={open.body} />
        <div className="form-actions topic-reader__actions">
          <button type="button" className={`btn${open.read_on ? " btn--ghost" : " btn--primary"}`} onClick={() => void toggleRead(open)}>
            {open.read_on ? <><Icon svg={Check} /> Leído</> : "Marcar como leído"}
          </button>
          {next ? (
            <button type="button" className="btn" onClick={() => void read(next)}>Siguiente: {next.title} ›</button>
          ) : (
            <button type="button" className="btn" onClick={onTest} disabled={!subject.question_count}><Icon svg={Target} /> Hacer el test de {subject.code}</button>
          )}
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditing(open)}>Editar</button>
        </div>
        <FormStatus state={state} />
      </article>
    );
  }

  return (
    <div className="topics">
      {list.loading && !list.data ? <Loading /> : list.error ? <ErrorBox message={list.error} onRetry={list.reload} /> : topics.length === 0 ? (
        <Empty icon={BookOpen} title="Esta materia aún no tiene temario">
          Escribe tus apuntes o importa un temario (JSON) para leerlo antes de los tests.
        </Empty>
      ) : (
        <>
          <p className="muted small">{topics.filter((t) => t.read_on).length} de {topics.length} leídos · léelos en orden y luego haz el test.</p>
          <ol className="topic-list">
            {topics.map((t) => (
              <li key={t.id}>
                <button type="button" className="list-row topic-row" onClick={() => void read(t)}>
                  <span className={`topic-row__check${t.read_on ? " is-done" : ""}`} aria-hidden>{t.read_on ? <Icon svg={Check} /> : ""}</span>
                  <span className="topic-row__title">{t.title}</span>
                  <span className="muted small">{readMinutes(t.words)} min{t.read_on ? " · leído" : ""}</span>
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
      <div className="form-actions">
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditing("new")}>＋ Nuevo tema</button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setImporting(true)}><Icon svg={Upload} /> Importar temario</button>
        <button type="button" className="btn btn--primary" onClick={onTest} disabled={!subject.question_count}><Icon svg={Target} /> Test de {subject.code}</button>
      </div>
      <FormStatus state={state} />
    </div>
  );
}

function TopicForm({ subjectId, topic, onDone, onCancel }: { subjectId: number; topic: Topic | null; onDone: (t: Topic | null) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(topic?.title ?? "");
  const [body, setBody] = useState(topic?.body ?? "");
  const { state, run } = useSubmit();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const data = { subject_id: subjectId, title, body, source: topic?.source ?? "" };
    const saved = await run(() => (topic ? api.theory.updateTopic(topic.id, data) : api.theory.createTopic(data)), "Tema guardado");
    if (saved) onDone(saved);
  };
  const remove = async () => {
    if (!topic) return;
    const ok = await run(() => api.theory.deleteTopic(topic.id), "Tema borrado");
    if (ok !== undefined) onDone(null);
  };
  return (
    <form className="form" onSubmit={submit}>
      <Field label="Título">{(id) => <input id={id} required maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
      <Field label="Texto" hint="Markdown: # Título, **negrita**, - listas, | tablas |" wide>
        {(id) => <textarea id={id} rows={14} maxLength={60000} value={body} onChange={(e) => setBody(e.target.value)} />}
      </Field>
      <div className="form-actions">
        {topic && <ConfirmDelete onConfirm={() => void remove()} />}
        <button type="button" className="btn btn--ghost" onClick={onCancel}>Cancelar</button>
        <button type="submit" className="btn btn--primary" disabled={state.status === "loading" || !title.trim()}>
          {state.status === "loading" ? "Guardando…" : "Guardar"}
        </button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

const TOPIC_EXAMPLE = `[
  { "subject": "MET", "title": "La atmósfera", "body": "# Capas\n\nLa **troposfera** llega hasta…", "source": "Mis apuntes" }
]`;

function TopicImport({ onDone }: { onDone: () => void }) {
  const [raw, setRaw] = useState("");
  const { state, run } = useSubmit();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    let items: TopicImportItem[];
    try {
      items = JSON.parse(raw);
      if (!Array.isArray(items)) throw new Error();
    } catch {
      await run(() => Promise.reject(new Error("No es un JSON válido: debe ser una lista de temas como el ejemplo")));
      return;
    }
    const res = await run(() => api.theory.importTopics(items));
    if (res) {
      await run(async () => res, `${res.created} temas importados${res.skipped.length ? ` · ${res.skipped.length} con materia desconocida` : ""}`);
      if (res.created) onDone();
    }
  };
  return (
    <form className="form" onSubmit={submit}>
      <Field label="Temario en JSON" hint="subject = código de la materia (LAW, MET, NAV…)" wide>
        {(id) => <textarea id={id} rows={10} placeholder={TOPIC_EXAMPLE} value={raw} onChange={(e) => setRaw(e.target.value)} />}
      </Field>
      <div className="form-actions">
        <button type="button" className="btn btn--ghost" onClick={onDone}>Cancelar</button>
        <button type="submit" className="btn btn--primary" disabled={state.status === "loading" || !raw.trim()}>Importar</button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}
