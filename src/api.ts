import type { GameState } from "./vendor/learn-game/types";
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "/api";

export type Role = "dual" | "solo" | "pic";
export type Category = "MAF" | "DCG" | "AG" | "H" | "HD";

export type WBStation = { name: string; arm_m: number; max_kg: number | null; kind: "seat" | "baggage" | "fuel" };

export type Aircraft = {
  id: number;
  registration: string;
  model: string;
  category: Category;
  engine: string;
  notes: string;
  active: boolean;
  cruise_kt: number | null;
  fuel_burn_lph: number | null;
  fuel_capacity_l: number | null;
  mtow_kg: number | null;
  empty_weight_kg: number | null;
  empty_arm_m: number | null;
  cg_min_m: number | null;
  cg_max_m: number | null;
  wb_stations: WBStation[];
  hours_offset_min: number;
  engine_limits: EngineLimit[];
  wing_position: "high" | "low";
  gear_type: "tricycle" | "taildragger";
  /** Lo que cobra la escuela por hora: cada vuelo crea su gasto solo. */
  hourly_rate_eur: number | null;
};
/** Límite del manual: texto a la vista y, opcionalmente, parámetro y mín/máx numéricos. */
export type EngineLimit = { name: string; value: string; param?: string | null; min?: number | null; max?: number | null };
export type EngineAlert = { param: string; value: number; min: number | null; max: number | null; text: string };
export type AircraftIn = Omit<Aircraft, "id">;

export type Aerodrome = {
  id: number;
  code: string | null;
  name: string;
  lat: number | null;
  lon: number | null;
  elevation_ft: number | null;
  runways: string;
  frequency: string;
  metar_station: string | null;
  is_home: boolean;
  notes: string;
};
export type AerodromeIn = Omit<Aerodrome, "id">;

export type AerodromeLookup = {
  code: string;
  name: string;
  lat: number;
  lon: number;
  elevation_ft: number | null;
  country: string;
  type: string;
};

export type FlightExercise = { item_id: number; level: number };

export type Flight = {
  id: number;
  date: string;
  aircraft_id: number | null;
  departure_id: number | null;
  arrival_id: number | null;
  off_block: string | null;
  takeoff: string | null;
  landing: string | null;
  on_block: string | null;
  duration_min: number;
  role: Role;
  cross_country: boolean;
  landings: number;
  instructor: string;
  instructor_signed: boolean;
  remarks: string;
  lesson_notes: string;
  exercises: FlightExercise[];
  has_track: boolean;
  engine_data: Record<string, number> | null;
  engine_alerts: EngineAlert[];
  has_signature: boolean;
  signed_at: string | null;
  instructor_signature: string | null;
  track_distance_km: number | null;
  track_max_alt_m: number | null;
  /** null = precio/hora del avión × duración; un importe = ese; 0 = sin gasto (bono). */
  cost_eur: number | null;
  /** Lo apuntado en Gastos por este vuelo (solo lectura). */
  charged_eur: number | null;
  expense_id: number | null;
};
export type FlightIn = Omit<
  Flight,
  "id" | "has_track" | "has_signature" | "signed_at" | "instructor_signature" | "track_distance_km" | "track_max_alt_m" | "engine_alerts" | "charged_eur" | "expense_id" | "cost_eur"
> & {
  /** Sin poner = precio/hora del avión × duración. */
  cost_eur?: number | null;
  /** undefined = no tocar la firma guardada; "" = borrarla; data URL PNG = firmar. */
  instructor_signature?: string;
};

export type TrackPoint = [number, number, number | null];

export type Requirement = {
  id: number;
  group: "license" | "recency";
  label: string;
  metric: string;
  target: number;
  done_manual: boolean;
  source: string;
  position: number;
  current: number;
  done: boolean;
};
export type RequirementIn = Pick<Requirement, "group" | "label" | "metric" | "target" | "done_manual" | "source">;

export type SyllabusItem = {
  id: number;
  code: string;
  phase: string;
  title: string;
  description: string;
  position: number;
  best_level: number;
  times: number;
  last_date: string | null;
};
export type SyllabusItemIn = Pick<SyllabusItem, "code" | "phase" | "title" | "description">;

export type DocKind = "medical" | "license" | "radio" | "theory_exam" | "insurance" | "aircraft" | "school" | "other";
export type Doc = {
  id: number;
  kind: DocKind;
  title: string;
  number: string;
  issued_on: string | null;
  expires_on: string | null;
  notes: string;
  days_left: number | null;
  status: "ok" | "warning" | "expired" | "none";
  aircraft_id: number | null;
};
export type DocIn = Pick<Doc, "kind" | "title" | "number" | "issued_on" | "expires_on" | "notes" | "aircraft_id">;

export type TheorySubject = {
  id: number;
  code: string;
  name: string;
  exam_passed_on: string | null;
  badge_claimed: boolean;
  question_count: number;
  due_count: number;
  accuracy: number | null;
  topic_count: number;
  topics_read: number;
};

/** Tema del temario de una materia (Markdown), para leer antes del test. */
export type TopicSummary = {
  id: number;
  subject_id: number;
  position: number;
  title: string;
  source: string;
  read_on: string | null;
  words: number;
};
export type Topic = TopicSummary & { body: string };
export type TopicIn = { subject_id: number; title: string; body: string; source?: string; position?: number | null };
export type TopicImportItem = { subject: string; title: string; body: string; source?: string };

export type Question = {
  id: number;
  subject_id: number;
  text: string;
  options: string[];
  correct_index: number;
  explanation: string;
  source: string;
  due_on: string;
  interval_days: number;
  times_seen: number;
  times_correct: number;
};
export type QuestionIn = Pick<Question, "subject_id" | "text" | "options" | "correct_index" | "explanation" | "source">;

export type AnswerResult = { correct: boolean; correct_index: number; explanation: string; next_due_on: string; xp: number };

export type LearnGame = GameState & { flown_today: boolean };
export type PathLessonData = {
  id: string;
  subject_id: number;
  block: number;
  title: string;
  questions: number;
  done: boolean;
  locked: boolean;
  current: boolean;
  level: number;
  best_ratio: number | null;
};
export type PathUnitData = { id: number; code: string; title: string; badge_claimed: boolean; done: boolean; lessons: PathLessonData[] };

export type ChecklistSection = { title: string; items: { label: string; check: string }[] };
export type ChecklistPhase =
  | "preflight"
  | "before_start"
  | "start"
  | "taxi"
  | "before_takeoff"
  | "takeoff"
  | "cruise"
  | "approach"
  | "after_landing"
  | "shutdown"
  | "emergency"
  | "other";
export type Checklist = {
  id: number;
  aircraft_id: number | null;
  name: string;
  phase: ChecklistPhase;
  sections: ChecklistSection[];
  position: number;
};
export type ChecklistIn = Pick<Checklist, "aircraft_id" | "name" | "phase" | "sections">;

export type MaintenanceStatus = "ok" | "soon" | "overdue" | "unknown";
export type MaintenanceItem = {
  id: number;
  aircraft_id: number;
  title: string;
  interval_hours: number | null;
  interval_months: number | null;
  last_done_hours: number | null;
  last_done_on: string | null;
  notes: string;
  due_hours: number | null;
  due_on: string | null;
  hours_left: number | null;
  days_left: number | null;
  status: MaintenanceStatus;
  component: string | null;
  kind: "recurring" | "life";
};
export type MaintenanceIn = Pick<
  MaintenanceItem,
  "aircraft_id" | "title" | "interval_hours" | "interval_months" | "last_done_hours" | "last_done_on" | "notes" | "component" | "kind"
>;
export type SquawkSeverity = "info" | "limiting" | "grounding";
export type Squawk = {
  id: number;
  aircraft_id: number;
  reported_on: string;
  description: string;
  severity: SquawkSeverity;
  resolved_on: string | null;
  resolution: string;
  /** Pieza elegida a mano ("gear", "engine.oil"…); null = automática por el texto. */
  component: string | null;
  service_id?: number | null;
};
export type SquawkIn = Omit<Squawk, "id" | "service_id">;

export type ServiceRecord = {
  id: number;
  aircraft_id: number;
  date: string;
  hours: number | null;
  component: string | null;
  title: string;
  description: string;
  parts: string;
  performed_by: string;
  cost_eur: number | null;
  maintenance_id: number | null;
  expense_id: number | null;
};
export type ServiceIn = Omit<ServiceRecord, "id" | "expense_id"> & { add_expense?: boolean };
export type ServiceExtra = { parts: string; performed_by: string; cost_eur: number | null; notes: string; add_expense: boolean };

export type RunResult = {
  section: string;
  label: string;
  check: string;
  ok: boolean | null;
  note: string;
  severity: SquawkSeverity;
};
export type ChecklistRun = {
  id: number;
  aircraft_id: number | null;
  checklist_id: number | null;
  flight_id: number | null;
  checklist_name: string;
  phase: string;
  run_at: string;
  results: RunResult[];
  failed: number;
  squawks_created: number;
};
export type PlanSuggestion = {
  title: string;
  interval_hours: number | null;
  interval_months: number | null;
  component: string | null;
  note: string;
  kind: "recurring" | "life";
  present: boolean;
};
export type EngineTrends = {
  series: { param: string; label: string; unit: string; min: number | null; max: number | null; points: { flight_id: number; date: string; value: number }[] }[];
  alerts: (EngineAlert & { flight_id: number; date: string })[];
  flights: number;
};
export type ComponentOption = { id: string; label: string; group: string };
export type MechanicsSummary = {
  aircraft_id: number;
  minutes: number;
  maintenance: MaintenanceItem[];
  squawks: Squawk[];
  services: ServiceRecord[];
  runs: ChecklistRun[];
  check: { key: string; label: string; status: GoStatus; detail: string } | null;
};

export type TwinItem = { kind: "squawk" | "maintenance"; level: "ok" | "info" | "warn" | "danger"; text: string };
export type TwinPart = { id: string; name: string; topic: string; status: "ok" | "info" | "warn" | "danger"; items: TwinItem[] };
export type AircraftTwin = { components: TwinPart[]; unassigned: TwinItem[] };

export type Weather = {
  station: string;
  name: string | null;
  metar: string | null;
  metar_time: string | null;
  flight_category: string | null;
  wind_dir: number | string | null;
  wind_kt: number | null;
  gust_kt: number | null;
  temp_c: number | null;
  dewpoint_c: number | null;
  qnh_hpa: number | null;
  taf: string | null;
};

export type Minimums = {
  max_wind_kt: number | null;
  max_gust_kt: number | null;
  max_gust_spread_kt: number | null;
  max_crosswind_kt: number | null;
  max_tailwind_kt: number | null;
  min_visibility_m: number | null;
  min_ceiling_ft: number | null;
};

/** server: tu servidor ntfy; vacío = el de la instalación (BITACORA_NTFY_URL), si lo hay. */
export type NotificationSettings = { enabled: boolean; server: string; topic: string; hour: number; inactivity_days: number };
/** El servidor de la instalación no se enseña: solo si lo hay. El token nunca vuelve del servidor. */
export type NotificationStatus = { configured: boolean; server: string | null; installation_default: boolean; has_token: boolean };

export type Settings = {
  pilot_name: string;
  category: Category;
  carry_over: { dual_minutes: number; solo_minutes: number; pic_minutes: number; landings: number };
  license_issued_on: string | null;
  expiry_warning_days: number;
  minimums: Minimums;
  notifications: NotificationSettings;
  learn_daily_xp: number;
  learn_sounds: boolean;
};

export type GoStatus = "go" | "marginal" | "nogo" | "unknown";
export type GoNoGo = {
  status: GoStatus;
  checks: { key: string; label: string; status: GoStatus; detail: string }[];
  runway: number | null;
  aerodrome: { id: number; name: string; code: string | null };
  weather: Weather;
};

export type ForecastSlot = { key: string; label: string; status: GoStatus; reason: string; from: string; to: string };
export type ForecastHour = {
  time: string;
  status: GoStatus;
  reason: string;
  runway: number | null;
  /** Frontal (negativo = cola) y cruzado en la mejor pista, en kt. */
  head_kt: number | null;
  cross_kt: number | null;
  wind_kt: number | null;
  wind_dir: number | null;
  gust_kt: number | null;
  wind_1000_kt: number | null;
  wind_2500_kt: number | null;
  wind_2500_dir: number | null;
  visibility_m: number | null;
  ceiling_ft: number | null;
  precip_mm: number | null;
  temp_c: number | null;
  dew_c: number | null;
};
export type ForecastDay = {
  date: string;
  sunrise: string;
  sunset: string;
  status: GoStatus;
  reason: string;
  slots: ForecastSlot[];
  hours: ForecastHour[];
};
export type Forecast = {
  aerodrome: { id: number; name: string; code: string | null };
  days: ForecastDay[];
  /** Días marcados como «vuelo previsto» (desde hoy). */
  flight_days: string[];
};

export type ExpenseCategory = "flight" | "block" | "aesa" | "medical" | "exam" | "school" | "material" | "other";
export type Expense = {
  id: number;
  date: string;
  category: ExpenseCategory;
  concept: string;
  amount_eur: number;
  minutes: number | null;
  notes: string;
  /** Gasto creado por un vuelo (coste de la hora): se edita desde el vuelo. */
  flight_id?: number | null;
};
export type ExpenseIn = Omit<Expense, "id" | "flight_id">;
export type ExpenseSummary = {
  total_eur: number;
  by_category: Partial<Record<ExpenseCategory, number>>;
  flight_cost_eur: number;
  cost_per_hour_eur: number | null;
  prepaid_minutes: number;
  prepaid_remaining_minutes: number | null;
};

export type Stats = {
  metrics: Record<string, number>;
  flight_count: number;
  last_flight_date: string | null;
  days_since_last_flight: number | null;
  by_month: { month: string; dual: number; solo: number; pic: number }[];
  by_aircraft: { registration: string; minutes: number }[];
  aerodromes_visited: number;
  longest_flight: { id: number; date: string; minutes: number } | null;
  forecast: { target_minutes: number; remaining_minutes: number; pace_minutes_per_week: number; eta_date: string | null } | null;
};

export type Metric = { id: string; label: string };

/** Fallo de red (sin cobertura) o sesión de Authelia caducada: la redirección al login
 * es a otro origen y fetch la convierte en un TypeError de CORS. */
export class NetworkError extends Error {
  constructor() {
    super(navigator.onLine ? "Sesión caducada o servidor inaccesible: vuelve a iniciar sesión" : "Sin conexión");
    this.name = "NetworkError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { credentials: "same-origin", ...init });
  } catch {
    throw new NetworkError();
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail = body?.detail;
    const message = Array.isArray(detail)
      ? detail.map((d: { msg?: string }) => (d.msg ?? "").replace(/^Value error, /, "")).join(" · ")
      : detail;
    throw new Error(message || `Error ${response.status}`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

const upload = (file: File): RequestInit => {
  const form = new FormData();
  form.append("file", file);
  return { method: "POST", body: form };
};

function crud<T, TIn>(base: string) {
  return {
    list: () => request<T[]>(base),
    create: (data: TIn) => request<T>(base, json("POST", data)),
    update: (id: number, data: TIn) => request<T>(`${base}/${id}`, json("PUT", data)),
    remove: (id: number) => request<void>(`${base}/${id}`, { method: "DELETE" }),
  };
}

export const downloadUrl = (path: string) => `${API_BASE_URL}${path}`;

export const api = {
  aircraft: crud<Aircraft, AircraftIn>("/aircraft"),
  aerodromes: {
    ...crud<Aerodrome, AerodromeIn>("/aerodromes"),
    lookup: (q: string) => request<AerodromeLookup[]>(`/aerodromes/lookup?q=${encodeURIComponent(q)}`),
  },
  flights: {
    ...crud<Flight, FlightIn>("/flights"),
    listWithSignatures: () => request<Flight[]>("/flights?include_signatures=true"),
    get: (id: number) => request<Flight>(`/flights/${id}`),
    track: (id: number) => request<{ points: TrackPoint[]; distance_km: number; max_alt_m: number | null }>(`/flights/${id}/track`),
    uploadTrack: (id: number, file: File) => request<Flight>(`/flights/${id}/track`, upload(file)),
    deleteTrack: (id: number) => request<Flight>(`/flights/${id}/track`, { method: "DELETE" }),
    allTracks: () => request<{ flight_id: number; date: string; role: Role; points: TrackPoint[] }[]>("/flights/tracks"),
  },
  requirements: crud<Requirement, RequirementIn>("/requirements"),
  metrics: () => request<Metric[]>("/metrics"),
  syllabus: crud<SyllabusItem, SyllabusItemIn>("/syllabus"),
  stats: () => request<Stats>("/stats"),
  documents: crud<Doc, DocIn>("/documents"),
  theory: {
    subjects: () => request<TheorySubject[]>("/theory/subjects"),
    patchSubject: (id: number, exam_passed_on: string | null) =>
      request<TheorySubject>(`/theory/subjects/${id}`, json("PATCH", { exam_passed_on })),
    questions: (subjectId?: number) =>
      request<Question[]>(`/theory/questions${subjectId ? `?subject_id=${subjectId}` : ""}`),
    createQuestion: (data: QuestionIn) => request<Question>("/theory/questions", json("POST", data)),
    updateQuestion: (id: number, data: QuestionIn) => request<Question>(`/theory/questions/${id}`, json("PUT", data)),
    deleteQuestion: (id: number) => request<void>(`/theory/questions/${id}`, { method: "DELETE" }),
    importQuestions: (items: unknown) =>
      request<{ created: number; skipped: number[] }>("/theory/questions/import", json("POST", items)),
    review: (mode: "due" | "exam", subjectId?: number, limit = 20) =>
      request<Question[]>(`/theory/review?mode=${mode}&limit=${limit}${subjectId ? `&subject_id=${subjectId}` : ""}`),
    mixedGroups: () => request<{ id: number; title: string; count: number }[]>("/theory/mixed/groups"),
    mixed: (subjects: number[]) => request<Question[]>(`/theory/review?mode=mixed&limit=10${subjects.length ? `&subjects=${subjects.join(",")}` : ""}`),
    answer: (id: number, chosen_index: number, combo = 0) =>
      request<AnswerResult>(`/theory/questions/${id}/answer`, json("POST", { chosen_index, combo })),
    topics: (subjectId: number) => request<TopicSummary[]>(`/theory/subjects/${subjectId}/topics`),
    topic: (id: number) => request<Topic>(`/theory/topics/${id}`),
    createTopic: (data: TopicIn) => request<Topic>("/theory/topics", json("POST", data)),
    updateTopic: (id: number, data: TopicIn) => request<Topic>(`/theory/topics/${id}`, json("PUT", data)),
    deleteTopic: (id: number) => request<void>(`/theory/topics/${id}`, { method: "DELETE" }),
    markTopicRead: (id: number, read: boolean) => request<TopicSummary>(`/theory/topics/${id}/read`, json("POST", { read })),
    importTopics: (items: TopicImportItem[]) =>
      request<{ created: number; skipped: number[] }>("/theory/topics/import", json("POST", items)),
  },
  learn: {
    game: () => request<LearnGame>("/learn/game"),
    path: () => request<PathUnitData[]>("/learn/path"),
    lesson: (subjectId: number, block: number) => request<Question[]>(`/learn/lesson?subject_id=${subjectId}&block=${block}`),
    completeLesson: (subject_id: number, block: number, correct: number, total: number, seconds: number) =>
      request<{ xp: number; perfect: boolean; level: number; unit_done: boolean; badge_available: boolean; game: LearnGame }>(
        "/learn/lessons/complete",
        json("POST", { subject_id, block, correct, total, seconds })
      ),
    completeExam: (correct: number, total: number) =>
      request<{ xp: number; passed: boolean; game: LearnGame }>("/learn/exams/complete", json("POST", { correct, total })),
    claimQuest: (id: string) => request<{ gems: number; game: LearnGame }>(`/learn/quests/${id}/claim`, { method: "POST" }),
    claimBadge: (subjectId: number) => request<{ gems: number; game: LearnGame }>(`/learn/subjects/${subjectId}/badge`, { method: "POST" }),
    buyFreeze: () => request<LearnGame>("/learn/shop/freeze", { method: "POST" }),
  },
  checklists: {
    ...crud<Checklist, ChecklistIn>("/checklists"),
    fromTemplate: () => request<Checklist>("/checklists/template", { method: "POST" }),
    pack: (aircraftId?: number | null) =>
      request<Checklist[]>(`/checklists/pack${aircraftId ? `?aircraft_id=${aircraftId}` : ""}`, { method: "POST" }),
  },
  weather: (station: string) => request<Weather>(`/weather/${encodeURIComponent(station)}`),
  mechanics: {
    summary: (aircraftId: number) => request<MechanicsSummary>(`/mechanics/summary/${aircraftId}`),
    twin: (aircraftId: number) => request<AircraftTwin>(`/mechanics/twin/${aircraftId}`),
    engineTwin: (aircraftId: number) =>
      request<{ kind: "rotax912"; parts: Record<string, { status: TwinItem["level"]; items: TwinItem[] }> }>(`/mechanics/twin/${aircraftId}/engine`),
    components: () => request<ComponentOption[]>("/mechanics/components"),
    engineTrends: (aircraftId: number) => request<EngineTrends>(`/mechanics/engine-trends/${aircraftId}`),
    suggestions: (aircraftId?: number) =>
      request<{ kind: string; label: string; items: PlanSuggestion[] }>(`/mechanics/suggestions${aircraftId ? `?aircraft_id=${aircraftId}` : ""}`),
    applySuggestions: (aircraftId: number, titles: string[]) =>
      request<MaintenanceItem[]>("/mechanics/maintenance/from-suggestions", json("POST", { aircraft_id: aircraftId, titles })),
    createItem: (data: MaintenanceIn) => request<MaintenanceItem>("/mechanics/maintenance", json("POST", data)),
    updateItem: (id: number, data: MaintenanceIn) => request<MaintenanceItem>(`/mechanics/maintenance/${id}`, json("PUT", data)),
    markDone: (id: number, service?: ServiceExtra) =>
      request<MaintenanceItem>(`/mechanics/maintenance/${id}/done`, json("POST", { record: Boolean(service), service: service ?? {} })),
    resolveSquawk: (id: number, resolved_on: string, resolution: string, service?: ServiceExtra) =>
      request<Squawk>(`/mechanics/squawks/${id}/resolve`, json("POST", { resolved_on, resolution, record: Boolean(service), service: service ?? {} })),
    createService: (data: ServiceIn) => request<ServiceRecord>("/mechanics/services", json("POST", data)),
    updateService: (id: number, data: ServiceIn) => request<ServiceRecord>(`/mechanics/services/${id}`, json("PUT", data)),
    removeService: (id: number) => request<void>(`/mechanics/services/${id}`, { method: "DELETE" }),
    createRun: (data: { checklist_id: number; aircraft_id: number | null; flight_id?: number | null; results: RunResult[] }) =>
      request<ChecklistRun>("/mechanics/checklist-runs", json("POST", data)),
    runs: (params: { aircraftId?: number; flightId?: number }) =>
      request<ChecklistRun[]>(
        `/mechanics/checklist-runs?${params.aircraftId ? `aircraft_id=${params.aircraftId}&` : ""}${params.flightId ? `flight_id=${params.flightId}` : ""}`
      ),
    linkRun: (id: number, flight_id: number | null) => request<ChecklistRun>(`/mechanics/checklist-runs/${id}`, json("PATCH", { flight_id })),
    removeRun: (id: number) => request<void>(`/mechanics/checklist-runs/${id}`, { method: "DELETE" }),
    removeItem: (id: number) => request<void>(`/mechanics/maintenance/${id}`, { method: "DELETE" }),
    createSquawk: (data: SquawkIn) => request<Squawk>("/mechanics/squawks", json("POST", data)),
    updateSquawk: (id: number, data: SquawkIn) => request<Squawk>(`/mechanics/squawks/${id}`, json("PUT", data)),
    removeSquawk: (id: number) => request<void>(`/mechanics/squawks/${id}`, { method: "DELETE" }),
  },
  goNoGo: (aerodromeId?: number) => request<GoNoGo>(`/go-nogo${aerodromeId ? `?aerodrome_id=${aerodromeId}` : ""}`),
  forecast: () => request<Forecast>("/forecast"),
  markFlightDay: (day: string) => request<{ date: string }>(`/flight-days/${day}`, { method: "PUT" }),
  unmarkFlightDay: (day: string) => request<void>(`/flight-days/${day}`, { method: "DELETE" }),
  expenses: {
    ...crud<Expense, ExpenseIn>("/expenses"),
    summary: () => request<ExpenseSummary>("/expenses/summary"),
  },
  notifications: {
    status: () => request<NotificationStatus>("/notifications/status"),
    setToken: (token: string) => request<void>("/notifications/token", json("PUT", { token })),
    preview: () => request<{ lines: string[] }>("/notifications/preview"),
    test: () => request<{ status: string; topic: string }>("/notifications/test", { method: "POST" }),
  },
  settings: {
    get: () => request<Settings>("/settings"),
    put: (data: Settings) => request<Settings>("/settings", json("PUT", data)),
    restore: (file: File) => request<{ status: string }>("/backup/restore", upload(file)),
  },
};
