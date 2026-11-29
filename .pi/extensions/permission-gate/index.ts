import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

// Port of tools.py::_SAFE_PREFIXES + agent.py::_check_permission. Bash
// commands not matching the whitelist are blocked in "auto" mode. In
// "accept-all" mode all commands pass (benchmark runs set this explicitly).
// Write/Edit confirmations are deferred to the TUI's own prompt; we simply
// add an extra guardrail on bash here to match little-coder's behavior.
//
// Per-deployment customization (issue #15):
//   PHI_PERMISSION_MODE=auto|accept-all|manual
//   PHI_BASH_ALLOW="cmd1,cmd2 sub,..."  extra allow-prefixes,
//                                                merged with the built-in list.

const BUILTIN_SAFE_PREFIXES: readonly string[] = [
  // Navigation und Kleinkram
  "ls", "cat", "head", "tail", "wc", "pwd", "echo", "printf", "date",
  "which", "type", "env", "printenv", "uname", "whoami", "id", "cd ",
  "test ", "[ ", "cd", "diff ", "shasum ", "md5 ", "base64 ", "genuuid",

  // Textwerkzeuge: das Handwerkszeug eines Agenten
  "find ", "grep ", "rg ", "ag ", "fd ", "sed ", "awk ", "jq ", "sort ",
  "uniq ", "cut ", "tr ", "xargs ", "tee ", "column ",

  // git: ganze Familie. Lese-Unterbefehle allein reichen nicht, sobald der
  // Agent committen, taggen oder einen Branch anlegen soll.
  "git ",

  // Sprachlaufzeiten und Paketmanager
  "python ", "python3 ", "node ", "ruby ", "perl ", "bun ", "npx ",
  "npm ", "pnpm ", "yarn ", "pip ", "uv ", "cargo ", "go ", "make ",
  "vitest ",

  // Umgebung: mise verwaltet hier die Toolchains, gh die CI, tmux die Panes
  "mise ", "gh ", "tmux ", "open ", "pbcopy", "pbpaste",

  // Netz und System
  "df ", "du ", "free ", "top -bn", "ps ", "curl ", "wget ", "ssh ",

  // Dateipflege. rm bleibt bewusst draußen (siehe Kommentar unten).
  "cp ", "mv ", "mkdir ", "touch ", "ln ", "chmod ",
];

// Trailing whitespace is meaningful — it acts as a word boundary in startsWith
// matching ("find " refuses "findbug"). We only strip leading whitespace so
// callers retain control over that boundary.
export function parseExtraPrefixes(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trimStart())
    .map((s) => (s.length > 0 && s !== " ".repeat(s.length) ? s : ""))
    .filter((s) => s.length > 0);
}

export function getSafePrefixes(): string[] {
  return [...BUILTIN_SAFE_PREFIXES, ...parseExtraPrefixes(process.env.PHI_BASH_ALLOW)];
}

/**
 * Zerlegt eine Shell-Zeile in ihre Segmente.
 *
 * Nötig, weil eine Prüfung nur des ersten Wortes nichts wert ist: "ls; rm -rf ~"
 * beginnt mit "ls". Getrennt wird an den Operatoren, die Befehle verketten —
 * `;`, `&&`, `||`, `|`, Zeilenumbruch — und zwar nur außerhalb von
 * Anführungszeichen.
 *
 * Das ist bewusst kein Parser: Befehlsersetzung (`$(…)`, Backticks), Subshells
 * und Shell-Funktionen werden nicht ausgewertet. Dieses Gate ist eine Bremse
 * gegen versehentliche und halluzinierte Kommandos, keine Sandbox.
 */
export function splitSegments(command: string): string[] {
  const out: string[] = [];
  let current = "";
  let quote: '"' | "'" | undefined;
  for (let i = 0; i < command.length; i++) {
    const ch = command[i];
    if (quote) {
      current += ch;
      if (ch === "\\") {
        current += command[i + 1] ?? "";
        i++;
      } else if (ch === quote) {
        quote = undefined;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === ";" || ch === "\n") {
      out.push(current);
      current = "";
      continue;
    }
    if (ch === "&" && command[i + 1] === "&") {
      out.push(current);
      current = "";
      i++;
      continue;
    }
    if (ch === "|") {
      out.push(current);
      current = "";
      if (command[i + 1] === "|") i++;
      continue;
    }
    current += ch;
  }
  out.push(current);
  return out.map((s) => stripLeadingAssignments(s.trim())).filter((s) => s.length > 0);
}

/**
 * "FOO=1 BAR=2 npm test" -> "npm test", und "PHI=/pfad" allein -> "".
 * Ein Segment, das nur Zuweisungen enthält, führt nichts aus und fällt damit
 * durch den Filter — genau wie eine leere Zeile.
 */
function stripLeadingAssignments(segment: string): string {
  return segment.replace(/^(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s*)+/, "").trim();
}

/** Erstes Wort eines Segments, für die Fehlermeldung. */
function firstWord(segment: string): string {
  return segment.split(/\s+/)[0] ?? segment;
}

/**
 * Jedes Segment muss für sich auf der Whitelist stehen. Ein Befehl ist nur so
 * harmlos wie sein ungefährlichster Teil.
 */
export function isSafeBash(command: string, prefixes: readonly string[] = getSafePrefixes()): boolean {
  const segments = splitSegments(command);
  if (segments.length === 0) return true;
  return segments.every((segment) => prefixes.some((p) => segment.startsWith(p)));
}

/** Erstes Segment, das die Whitelist verletzt — für die Begründung. */
export function firstUnsafeSegment(command: string, prefixes: readonly string[] = getSafePrefixes()): string {
  const segment = splitSegments(command).find((s) => !prefixes.some((p) => s.startsWith(p)));
  return segment === undefined ? "" : firstWord(segment);
}

function getPermissionMode(): "auto" | "accept-all" | "manual" {
  const v = process.env.PHI_PERMISSION_MODE;
  if (v === "accept-all" || v === "manual") return v;
  return "auto";
}

export default function (pi: ExtensionAPI) {
  pi.on("tool_call", async (event, _ctx) => {
    const mode = getPermissionMode();
    if (mode === "accept-all") return;

    const toolName = (event as any).toolName;
    const input: any = (event as any).input ?? (event as any).args;

    // Only gate bash-family tools for now; pi has its own confirmation flow
    // for destructive edits via the TUI.
    if (toolName === "bash" || toolName === "Bash") {
      const cmd = input?.command;
      if (typeof cmd === "string" && !isSafeBash(cmd)) {
        if (mode === "manual") {
          return { block: true, reason: "manual permission mode: bash command not pre-approved" };
        }
        // auto: block when not whitelisted
        return { block: true, reason: `bash whitelist: "${firstUnsafeSegment(cmd)}" is not in SAFE_PREFIXES` };
      }
    }
  });
}
