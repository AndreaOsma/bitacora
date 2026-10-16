import type { ChecklistSection } from "../api";

/** Formato de texto editable: "# Sección" y una línea por punto "Elemento — Comprobación". */
export function checklistToText(sections: ChecklistSection[]): string {
  return sections
    .map((s) => [`# ${s.title}`, ...s.items.map((i) => (i.check ? `${i.label} — ${i.check}` : i.label))].join("\n"))
    .join("\n\n");
}

export function checklistFromText(text: string): ChecklistSection[] {
  const sections: ChecklistSection[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#")) {
      sections.push({ title: line.replace(/^#+\s*/, "") || "Sección", items: [] });
      continue;
    }
    if (!sections.length) sections.push({ title: "General", items: [] });
    const [label, ...rest] = line.split(/\s+[—-]\s+/);
    sections[sections.length - 1].items.push({ label: label.slice(0, 120), check: rest.join(" — ").slice(0, 160) });
  }
  return sections.filter((s) => s.items.length);
}
