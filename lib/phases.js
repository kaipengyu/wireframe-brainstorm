export const PHASES = [
  { id: "intake", label: "Intake" },
  { id: "clarify", label: "Clarify" },
  { id: "approaches", label: "Approaches" },
  { id: "refine", label: "Refine" },
  { id: "locked", label: "Locked" },
];

const ORDER = PHASES.map((p) => p.id);

export function buildChecklist(phase) {
  const idx = ORDER.indexOf(phase);
  const activeIdx = idx < 0 ? 0 : idx;
  return PHASES.map((p, i) => ({
    id: p.id,
    label: p.label,
    status: i < activeIdx ? "done" : i === activeIdx ? "active" : "pending",
  }));
}

export function isValidPhase(phase) {
  return ORDER.includes(phase);
}
