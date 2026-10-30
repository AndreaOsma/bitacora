import { useState } from "react";
import { api, type Expense, type ExpenseCategory, type ExpenseIn } from "../api";
import { fmtDate, hhmm, parseDuration, todayISO } from "../format";
import { Card, ConfirmDelete, Empty, ErrorBox, Field, FormStatus, Loading, Modal, PageHeader, useLoad, useSubmit } from "../ui";
import { Euro, Icon, Plane } from "../vendor/icons";

export const EXPENSE_LABEL: Record<ExpenseCategory, string> = {
  flight: "Horas de vuelo",
  block: "Bono de horas",
  aesa: "Tasas AESA",
  medical: "Médico",
  exam: "Exámenes",
  school: "Matrícula / teórico",
  material: "Material",
  other: "Otros",
};

const EUR = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });
export const eur = (n: number) => EUR.format(n);

export function Expenses() {
  const list = useLoad(() => api.expenses.list(), []);
  const summary = useLoad(() => api.expenses.summary(), []);
  const [editing, setEditing] = useState<Expense | "new" | null>(null);
  const reload = () => {
    void list.reload();
    void summary.reload();
  };

  const s = summary.data;
  return (
    <div className="page">
      <PageHeader
        title="Gastos"
        subtitle="Lo que te está costando el curso, y a cuánto te sale cada hora."
        actions={
          <button type="button" className="btn btn--primary" onClick={() => setEditing("new")}>
            + Gasto
          </button>
        }
      />
      {s && (
        <div className="stat-row">
          <div className="stat">
            <span className="stat__label">Total</span>
            <span className="stat__value">{eur(s.total_eur)}</span>
          </div>
          <div className="stat">
            <span className="stat__label">Coste por hora volada</span>
            <span className="stat__value">{s.cost_per_hour_eur !== null ? eur(s.cost_per_hour_eur) : "—"}</span>
          </div>
          {s.prepaid_remaining_minutes !== null && (
            <div className="stat">
              <span className="stat__label">Saldo de bonos</span>
              <span className={`stat__value${s.prepaid_remaining_minutes < 60 ? " text-warn" : ""}`}>{hhmm(s.prepaid_remaining_minutes)} h</span>
            </div>
          )}
        </div>
      )}
      {list.loading && !list.data && <Loading />}
      {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
      {list.data?.length === 0 && (
        <Empty icon={Euro} title="Sin gastos aún">
          Apunta la matrícula, los bonos de horas (con las horas que incluyen), el médico y las tasas. El coste por hora sale solo.
        </Empty>
      )}
      {list.data && list.data.length > 0 && (
        <Card>
          <ul className="plain-list">
            {list.data.map((e) => (
              <li key={e.id}>
                <button type="button" className="list-row expense-row" onClick={() => setEditing(e)}>
                  <span>
                    <strong>{e.concept || EXPENSE_LABEL[e.category]}</strong>
                    {e.flight_id ? <span className="tag" title="Lo crea el vuelo: cámbialo desde el vuelo"> <Icon svg={Plane} /> del vuelo</span> : null}
                    <span className="muted small">
                      {" "}
                      · {EXPENSE_LABEL[e.category]} · {fmtDate(e.date)}
                      {e.minutes ? ` · ${hhmm(e.minutes)} h` : ""}
                    </span>
                  </span>
                  <span className="num expense-row__amount">{eur(e.amount_eur)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {s && Object.keys(s.by_category).length > 1 && (
        <Card title="Por categoría">
          <ul className="plain-list">
            {(Object.entries(s.by_category) as [ExpenseCategory, number][])
              .sort((a, b) => b[1] - a[1])
              .map(([cat, total]) => (
                <li key={cat} className="req-list__row">
                  <span>{EXPENSE_LABEL[cat]}</span>
                  <span className="num">{eur(total)}</span>
                </li>
              ))}
          </ul>
        </Card>
      )}
      <Modal open={editing !== null} title={editing === "new" ? "Nuevo gasto" : "Editar gasto"} onClose={() => setEditing(null)}>
        {editing !== null && (
          <ExpenseForm
            expense={editing === "new" ? null : editing}
            onDone={() => {
              setEditing(null);
              reload();
            }}
          />
        )}
      </Modal>
    </div>
  );
}

function ExpenseForm({ expense, onDone }: { expense: Expense | null; onDone: () => void }) {
  const [form, setForm] = useState<ExpenseIn>(
    expense ?? { date: todayISO(), category: "flight", concept: "", amount_eur: 0, minutes: null, notes: "" }
  );
  const [amount, setAmount] = useState(expense ? String(expense.amount_eur).replace(".", ",") : "");
  const [hours, setHours] = useState(expense?.minutes ? hhmm(expense.minutes) : "");
  const { state, run } = useSubmit();
  const amountNum = Number(amount.replace(",", "."));
  const minutes = hours ? parseDuration(hours) : null;
  const invalid = !amount || Number.isNaN(amountNum) || (hours !== "" && minutes === null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (invalid) return;
    const payload = { ...form, amount_eur: amountNum, minutes };
    const ok = await run(() => (expense ? api.expenses.update(expense.id, payload) : api.expenses.create(payload)));
    if (ok) onDone();
  };

  return (
    <form className="form" onSubmit={submit}>
      {expense?.flight_id ? (
        <p className="muted small" role="note"><Icon svg={Plane} /> Este gasto lo crea un vuelo con el precio por hora del avión: si lo cambias aquí, se volverá a calcular la próxima vez que edites el vuelo. Para un importe distinto, ponlo en el campo «Coste» del vuelo.</p>
      ) : null}
      <div className="form-grid">
        <Field label="Fecha">{(id) => <input id={id} type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />}</Field>
        <Field label="Categoría">
          {(id) => (
            <select id={id} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as ExpenseCategory })}>
              {(Object.keys(EXPENSE_LABEL) as ExpenseCategory[]).map((c) => (
                <option key={c} value={c}>
                  {EXPENSE_LABEL[c]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Importe (€)">{(id) => <input id={id} required inputMode="decimal" value={amount} aria-invalid={amount !== "" && Number.isNaN(amountNum)} onChange={(e) => setAmount(e.target.value)} />}</Field>
        {(form.category === "flight" || form.category === "block") && (
          <Field label="Horas que cubre (h:mm)" hint={form.category === "block" ? "Horas del bono" : "Para el saldo de bonos"}>
            {(id) => <input id={id} inputMode="decimal" placeholder="10:00" aria-invalid={hours !== "" && minutes === null} value={hours} onChange={(e) => setHours(e.target.value)} />}
          </Field>
        )}
      </div>
      <Field label="Concepto">{(id) => <input id={id} value={form.concept} onChange={(e) => setForm({ ...form, concept: e.target.value })} />}</Field>
      <div className="form-actions">
        {expense && <ConfirmDelete onConfirm={() => run(() => api.expenses.remove(expense.id), "Borrado").then(onDone)} />}
        <button type="submit" className="btn btn--primary" disabled={invalid || state.status === "loading"}>
          Guardar
        </button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}
