#!/usr/bin/env node
// phi — Launcher.
// Startet das gebündelte pi mit phi-spezifischen Extensions, AGENTS.md und Skills.
// Funktioniert von jedem Arbeitsverzeichnis aus.

import { spawn } from "node:child_process";
import net from "node:net";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// ---- 1. Node-Version prüfen (>= 22.19.0) ----
const MIN_NODE = [22, 19, 0];
const cur = process.versions.node.split(".").map((n) => parseInt(n, 10));
const tooOld =
  cur[0] < MIN_NODE[0] ||
  (cur[0] === MIN_NODE[0] && cur[1] < MIN_NODE[1]) ||
  (cur[0] === MIN_NODE[0] && cur[1] === MIN_NODE[1] && cur[2] < MIN_NODE[2]);
if (tooOld) {
  console.error(
    `phi benötigt Node.js >= ${MIN_NODE.join(".")} (aktuell: ${process.versions.node}).\n` +
      `Installiere eine neuere Version via https://nodejs.org oder nvm: 'nvm install 22'.`,
  );
  process.exit(1);
}

// ---- 2. Paket-Wurzelverzeichnis auflösen ----
const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(here, "..");

// ---- 3. pi-CLI-Einstiegspunkt auflösen ----
// Nicht fest auf <pkgRoot>/node_modules zeigen: npm hoistet Dependencies nach
// oben (bei globalen Installs nach lib/node_modules), pnpm legt sie ganz anders
// ab. Deshalb node_modules von der Paketwurzel aufwärts absuchen — das deckt
// verschachtelt, hoisted, global und verlinkt gleichermaßen ab.
function findPiPackage() {
  let dir = pkgRoot;
  for (;;) {
    const candidate = join(dir, "node_modules", "@earendil-works", "pi-coding-agent");
    if (existsSync(join(candidate, "package.json"))) return candidate;
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

const piPkgRoot = findPiPackage();
let piEntry;
try {
  if (!piPkgRoot) throw new Error("kein node_modules/@earendil-works/pi-coding-agent gefunden");
  const piPkgJson = JSON.parse(readFileSync(join(piPkgRoot, "package.json"), "utf-8"));
  const binRel = typeof piPkgJson?.bin === "string" ? piPkgJson.bin : piPkgJson?.bin?.pi;
  if (typeof binRel !== "string") throw new Error("pi package.json hat keinen bin.pi-Eintrag");
  piEntry = resolve(piPkgRoot, binRel);
} catch (err) {
  console.error(
    `phi: pi-CLI nicht gefunden (gesucht ab ${pkgRoot}).\n` +
      `Fehler: ${err?.message ?? err}\n` +
      `Versuch: npm install -g @phi-agent/phi-agent`,
  );
  process.exit(1);
}
if (!existsSync(piEntry)) {
  console.error(
    `phi: pi nicht gefunden an ${piEntry}.\n` +
      `Versuch: npm install -g @phi-agent/phi-agent`,
  );
  process.exit(1);
}

// ---- 4. Phi-Extensions automatisch erkennen ----
const extDir = join(pkgRoot, ".pi", "extensions");
const extArgs = [];
if (existsSync(extDir)) {
  // _shared ist eine Hilfsbibliothek, keine Extension — überspringen
  for (const name of readdirSync(extDir).sort()) {
    if (name === "_shared") continue;
    const subdir = join(extDir, name);
    const idx = join(subdir, "index.ts");
    try {
      if (statSync(subdir).isDirectory() && existsSync(idx)) {
        extArgs.push("--extension", idx);
      }
    } catch {
      // nicht lesbare Einträge überspringen
    }
  }
}

// ---- 5a. Modell-Scope: phis Provider-Haltung ----
// phi ist local-first UND opinionated. Diese Liste ist der Default-Scope:
// sie bestimmt, was im Modell-Picker und beim Cycling auftaucht.
//
// Sie steht *vor* userArgs, weil pi `--models` als Zuweisung parst (nicht als
// Ergaenzung): ein eigenes `--models` des Nutzers ersetzt sie damit komplett.
//
// Reihenfolge zaehlt: ohne `--model` und ohne gespeicherten Default nimmt pi
// das erste Modell im Scope. Steht der llama-server, beginnt die Liste lokal;
// laeuft er nicht, beginnt sie remote — sonst scheitert der erste Start an
// einem Server, den es nicht gibt.
const SCOPE_REMOTE_FIRST = [
  "deepseek/*",
  "moonshotai/*",
  "moonshotai-cn/*",
  "kimi-coding/*",
  "zai/*",
  "zai-coding-cn/*",
  "minimax/*",
  "minimax-cn/*",
  "ant-ling/*",
  "qwen-token-plan*/*",
  "xiaomi*/*",
  "openrouter/*",
];
const SCOPE_LOCAL = ["llamacpp/*", "lmstudio/*"];

// Welche Env-Variable ein Provider braucht. Wird nur benutzt, um zu entscheiden,
// ob ein Provider ueberhaupt in den Scope gehoert: ein Muster ohne Treffer
// laesst pi "No models match pattern" warnen, und sieben solche Zeilen bei
// jedem Start sind das Gegenteil von dem, was diese Distribution will.
const PROVIDER_ENV = {
  llamacpp: "LLAMACPP_API_KEY",
  lmstudio: "LMSTUDIO_API_KEY",
  deepseek: "DEEPSEEK_API_KEY",
  moonshotai: "MOONSHOT_API_KEY",
  "moonshotai-cn": "MOONSHOT_API_KEY",
  "kimi-coding": "KIMI_API_KEY",
  zai: "ZAI_API_KEY",
  "zai-coding-cn": "ZAI_CODING_CN_API_KEY",
  minimax: "MINIMAX_API_KEY",
  "minimax-cn": "MINIMAX_CN_API_KEY",
  "ant-ling": "ANT_LING_API_KEY",
  "qwen-token-plan": "QWEN_TOKEN_PLAN_API_KEY",
  xiaomi: "XIAOMI_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
};

/** Kurzer TCP-Test, ob am lokalen llama-server etwas lauscht. */
function portOpen(host, port, timeoutMs = 250) {
  return new Promise((resolvePort) => {
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolvePort(value);
    };
    const socket = net.connect({ host, port });
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
  });
}

/** Port aus LLAMACPP_BASE_URL, sonst llama.cpps Default (9931 seit 1.0). */
function localPort() {
  const raw = process.env.LLAMACPP_BASE_URL;
  if (raw) {
    try {
      return Number(new URL(raw).port) || 9931;
    } catch {
      // unbrauchbare URL — Default nehmen
    }
  }
  return 9931;
}

/** Agent-Verzeichnis wie pi es aufloest (--agent-dir / PI_CODING_AGENT_DIR). */
function resolveAgentDir() {
  const raw = process.env.PI_CODING_AGENT_DIR;
  if (raw && raw.trim().length > 0) {
    if (raw === "~") return homedir();
    if (raw.startsWith("~/")) return homedir() + raw.slice(1);
    return raw;
  }
  return join(homedir(), ".pi", "agent");
}

/**
 * Provider, die tatsaechlich nutzbar sind: entweder steht ein Key in pi's
 * auth.json (deckt auch Logins ab, die keinen Env-Var setzen) oder die
 * zugehoerige Env-Variable ist gesetzt. pi behandelt einen Provider ohne
 * aufloesbaren Key als nicht konfiguriert — deshalb ist das dieselbe Menge.
 */
function configuredProviders() {
  const ids = new Set();
  try {
    const auth = JSON.parse(readFileSync(join(resolveAgentDir(), "auth.json"), "utf-8"));
    for (const [id, entry] of Object.entries(auth ?? {})) {
      if (entry && (entry.key || entry.type === "api_key" || entry.type === "oauth")) ids.add(id);
    }
  } catch {
    // keine auth.json — Env-Vars entscheiden
  }
  for (const [id, envVar] of Object.entries(PROVIDER_ENV)) {
    if (process.env[envVar]) ids.add(id);
  }
  return ids;
}

/** Erlaubte Muster, in Wunschreihenfolge, gefiltert aufs Konfigurierte. */
function scopePatterns(localUp) {
  const configured = configuredProviders();
  const order = localUp ? [...SCOPE_LOCAL, ...SCOPE_REMOTE_FIRST] : [...SCOPE_REMOTE_FIRST, ...SCOPE_LOCAL];
  const patterns = [];
  for (const pattern of order) {
    const provider = pattern.slice(0, pattern.indexOf("/"));
    const base = provider.startsWith("qwen-token-plan") ? "qwen-token-plan" : provider;
    if (!(base in PROVIDER_ENV)) continue;
    if (!configured.has(base)) continue;
    patterns.push(pattern);
  }
  return patterns;
}

async function modelScopeArgs() {
  const override = process.env.PHI_MODEL_SCOPE;
  if (override && override.trim().toLowerCase() === "off") return [];
  if (override && override.trim().length > 0) return ["--models", override.trim()];

  const localUp = await portOpen("127.0.0.1", localPort());
  const patterns = scopePatterns(localUp);
  // Nichts konfiguriert: lieber gar kein Scope als eine Wand aus Warnungen.
  // pi meldet sich dann selbst mit seinem Einrichtungs-Hinweis.
  if (patterns.length === 0) return [];
  return ["--models", patterns.join(",")];
}

/**
 * Weder lokaler Server noch Provider-Schlüssel. pi erklärt das mit Pfaden in
 * node_modules — hier steht vorher, was phi erwartet.
 *
 * Auf stderr: `phi -p ...` in einem Skript soll auf stdout sauber bleiben.
 */
function printNoModelHint() {
  const remoteExamples = ["DEEPSEEK_API_KEY", "MOONSHOT_API_KEY", "ZAI_API_KEY", "MINIMAX_API_KEY"];
  process.stderr.write(
    "\n" +
      "phi: noch kein Modell eingerichtet.\n" +
      "\n" +
      "  lokal    llama-server auf 127.0.0.1:" + localPort() + " starten, dann reicht phi das allein\n" +
      "  remote   export DEEPSEEK_API_KEY=sk-…\n" +
      "           weitere: " + remoteExamples.slice(1).join(", ") + "\n" +
      "\n" +
      "Danach phi neu starten. In der Oberfläche führt /login durch die Anbieter.\n" +
      "\n",
  );
}

// ---- 5b. pi-Argumente zusammensetzen ----
// --no-context-files : lokales AGENTS.md/CLAUDE.md ignorieren
// --no-extensions    : pi's Auto-Discovery ausschalten; nur unsere -e Flags laden
// --models           : Default-Scope aus 5a
// --system-prompt    : <pkgRoot>/AGENTS.md laden
//
// Eigene Flags entfernen bevor wir an pi weiterleiten.
const userArgs = process.argv.slice(2).filter((a) => a !== "--no-update-check");
const agentsMd = join(pkgRoot, "AGENTS.md");
const scopeArgs = await modelScopeArgs();
const piArgs = [
  "--no-context-files",
  "--no-extensions",
  ...scopeArgs,
  ...(existsSync(agentsMd) ? ["--system-prompt", agentsMd] : []),
  ...extArgs,
  ...userArgs,
];

// Kein Scope und kein PHI_MODEL_SCOPE: nichts konfiguriert. Wer den Scope
// bewusst abschaltet, will den Hinweis nicht.
if (scopeArgs.length === 0 && !process.env.PHI_MODEL_SCOPE) printNoModelHint();

// ---- 6. pi-Version-Check-Banner unterdrücken ----
// pi ist eine interne Abhängigkeit; phi-Nutzer sollen keine pi-Update-Nags sehen.
if (process.env.PI_SKIP_VERSION_CHECK === undefined) {
  process.env.PI_SKIP_VERSION_CHECK = "1";
}

// ---- 7. quietStartup + lastChangelogVersion in pi's globalen Settings setzen ----
try {
  const agentDir = resolveAgentDir();
  mkdirSync(agentDir, { recursive: true });
  const globalSettingsPath = join(agentDir, "settings.json");
  let globalSettings = {};
  if (existsSync(globalSettingsPath)) {
    try {
      const parsed = JSON.parse(readFileSync(globalSettingsPath, "utf-8"));
      if (parsed && typeof parsed === "object") globalSettings = parsed;
    } catch {
      globalSettings = {};
    }
  }

  let bundledPiVersion;
  try {
    const piPkgJson = JSON.parse(
      readFileSync(join(piPkgRoot, "package.json"), "utf-8"),
    );
    if (typeof piPkgJson?.version === "string") bundledPiVersion = piPkgJson.version;
  } catch {
    // ignorieren
  }

  // Themes mitliefern. Nur kopieren, was noch nicht da ist — eine eigene
  // Anpassung des Nutzers soll ein phi-Update überleben.
  const themeSrc = join(pkgRoot, ".pi", "themes");
  const themeDest = join(agentDir, "themes");
  let seededThemes = 0;
  if (existsSync(themeSrc)) {
    mkdirSync(themeDest, { recursive: true });
    for (const name of readdirSync(themeSrc)) {
      if (!name.endsWith(".json")) continue;
      const target = join(themeDest, name);
      if (existsSync(target)) continue;
      try {
        writeFileSync(target, readFileSync(join(themeSrc, name)));
        seededThemes++;
      } catch {
        // Best-Effort; ohne Theme startet pi auch
      }
    }
  }

  let mutated = false;
  // Theme nur setzen, wenn noch keins gewählt wurde. Eine bewusste Wahl
  // (etwa "system" für Terminal-Farben) wird nicht überschrieben.
  if (globalSettings.theme === undefined && seededThemes > 0) {
    globalSettings.theme = "phi-light/phi-dark";
    mutated = true;
  }
  if (globalSettings.quietStartup !== true) {
    globalSettings.quietStartup = true;
    mutated = true;
  }
  if (bundledPiVersion && globalSettings.lastChangelogVersion !== bundledPiVersion) {
    globalSettings.lastChangelogVersion = bundledPiVersion;
    mutated = true;
  }
  if (mutated) {
    writeFileSync(globalSettingsPath, JSON.stringify(globalSettings, null, 2));
  }
} catch {
  // Best-Effort; falls Schreibrechte fehlen, läuft pi trotzdem
}

// ---- 8. pi starten ----
const child = spawn(process.execPath, [piEntry, ...piArgs], {
  stdio: "inherit",
  cwd: process.cwd(),
  env: process.env,
});

const forward = (sig) => () => {
  try { child.kill(sig); } catch { /* Kind bereits tot */ }
};
process.on("SIGINT", forward("SIGINT"));
process.on("SIGTERM", forward("SIGTERM"));
process.on("SIGHUP", forward("SIGHUP"));

child.on("error", (err) => {
  console.error("phi: Fehler beim Start von pi:", err.message);
  process.exit(1);
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
  } else {
    process.exit(code ?? 0);
  }
});
