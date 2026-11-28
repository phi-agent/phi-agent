// Tool → Zeichen. Frei editierbar — das hier ist Geschmack, keine Logik.
//
// COLLAPSIBLE ist eine Allowlist: nur diese Tools werden zu einer gemeinsamen
// Icon-Zeile zusammengefasst. Alles andere (MCP-Tools, Fremd-Extensions, und
// vor allem die Content-Tools ask_user_question/todo/intercom/codemode)
// rendert unverändert. Ein Symbol ist für Rauschen da, nicht für Inhalte —
// eine Frage hinter einem "?" zu verstecken wäre ein Rückschritt.

export const ICONS: Record<string, string> = {
  bash: "⚡",
  shell_session: "⚡",
  read: "☰",
  ls: "☰",
  edit: "✎",
  write: "✚",
  grep: "⌕",
  find: "⌕",
  glob: "⌕",
  webfetch: "↓",
  websearch: "⌕",
  tool_search: "⌕",
};

/** Für Tools ohne eigenen Eintrag — nur relevant, wenn COLLAPSE_UNKNOWN an ist. */
export const FALLBACK_ICON = "·";

/** Nie zusammenfassen, selbst wenn jemand sie oben einträgt. */
const NEVER_COLLAPSE = new Set([
  "ask_user_question",
  "question",
  "questionnaire",
  "todo",
  "intercom",
  "codemode",
]);

/**
 * Unbekannte Tools mitnehmen? Standard: nein. Lieber eine Box zu viel als
 * eine Antwort zu wenig — und MCP-Tools bringen ihre eigene Darstellung mit.
 */
export const COLLAPSE_UNKNOWN = false;

export function iconFor(toolName: string): string {
  return ICONS[toolName] ?? FALLBACK_ICON;
}

export function isCollapsible(toolName: string): boolean {
  if (NEVER_COLLAPSE.has(toolName)) return false;
  if (toolName in ICONS) return true;
  return COLLAPSE_UNKNOWN;
}

/** Präfix der Thinking-Zeile. */
export const THINKING_ICON = "⋯";
