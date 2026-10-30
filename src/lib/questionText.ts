/**
 * Convierte el texto copiado de un test en PDF (o su .md de pdf2md-tool) en preguntas.
 *
 * Formato tolerado, el habitual en los test de escuela:
 *
 *   12. ¿Qué indica el QNH?
 *   a) Presión en el aeródromo
 *   b) Presión reducida al nivel del mar *
 *   c) …
 *
 * La correcta se marca con "*" o "(x)" al final de la opción, o con una clave aparte:
 * "1-b, 2-c, 3 a" / "1b 2c" / una línea por respuesta.
 */
export type ParsedQuestion = {
  number: number | null;
  text: string;
  options: string[];
  correct_index: number | null;
};

const Q_START = /^\s*(?:pregunta\s*)?(\d{1,4})\s*[.)\-:]\s+(.+)$/i;
const OPTION = /^\s*([a-fA-F])\s*[).\-:]\s*(.+)$/;
const MARK = /\s*(?:\*|\(x\)|\[x\]|\u2713|\u2714)\s*$/i; // ✓ y ✔ que traen los temarios importados

export function parseQuestionText(text: string): ParsedQuestion[] {
  const out: ParsedQuestion[] = [];
  let current: ParsedQuestion | null = null;
  let lastWasOption = false;

  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const q = line.match(Q_START);
    const opt = line.match(OPTION);
    if (opt && current) {
      let body = opt[2].trim();
      if (MARK.test(body)) {
        body = body.replace(MARK, "").trim();
        current.correct_index = current.options.length;
      }
      current.options.push(body);
      lastWasOption = true;
    } else if (q) {
      current = { number: Number(q[1]), text: q[2].trim(), options: [], correct_index: null };
      out.push(current);
      lastWasOption = false;
    } else if (current) {
      // Línea partida por el PDF: continúa el enunciado o la última opción.
      if (lastWasOption && current.options.length) {
        current.options[current.options.length - 1] += ` ${line}`;
      } else {
        current.text += ` ${line}`;
      }
    }
  }
  return out.filter((q) => q.options.length >= 2);
}

/** "1-b, 2-c" / "1b 2c" / "1. B" → {1: 1, 2: 2}. */
export function parseAnswerKey(text: string): Map<number, number> {
  const key = new Map<number, number>();
  for (const m of text.matchAll(/(\d{1,4})\s*[-.):=]?\s*([a-fA-F])\b/g)) {
    key.set(Number(m[1]), m[2].toLowerCase().charCodeAt(0) - 97);
  }
  return key;
}

export function applyAnswerKey(questions: ParsedQuestion[], key: Map<number, number>): ParsedQuestion[] {
  return questions.map((q) => {
    const idx = q.number !== null ? key.get(q.number) : undefined;
    return idx !== undefined && idx < q.options.length ? { ...q, correct_index: idx } : q;
  });
}
