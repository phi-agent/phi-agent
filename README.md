# φ phi

**Eine local-model-first Pi-Distribution — optimiert für llama.cpp.
Persönlicher KI-Assistent, General-Purpose, Deutsch.**

phi ist eine persönliche Distribution des [pi]-Coding-Agenten, gebaut auf den
Schultern von [little-coder]. phi ist kein Fork — pi ist eine npm-Abhängigkeit,
und der gesamte phi-Mehrwert lebt in Extensions, Skills und Konfiguration.

> ⚠️ **phi ist ein persönliches Projekt.** Der Fokus liegt auf dem, was für mich
> funktioniert. Du darfst gerne forken und anpassen — aber erwarte keinen
> Community-Support wie bei little-coder oder pi.

## Motivation

Warum noch eine Pi-Distribution? Weil:

1. **Local-First, aber mit Schwerpunkt auf llama.cpp.** Ollama ist philosophisch
   und technisch zu weit entfernt von phi's Zielen. Der Fokus liegt auf llama.cpp
   und llamafile — und auf den erweiterten Funktionen, die diese Backends bieten
   (Context-Caching, LoRA-Adapter, Control Vectors, GBNF, Logit-Biases).
2. **General Purpose, nicht nur Coding.** phi soll ein arme-Leute-KI-Assistent
   sein — Dateien organisieren, Hardware überwachen, Desktop-Automatisierung,
   System-Admin, Notizen verwalten, wiederkehrende Aufgaben automatisieren.
3. **Deutsch als Hauptsprache.** Skills, Dokumentation und Interaktion sind
   auf Deutsch — weniger mentaler Load für deutschsprachige Nutzer.
4. **Baustein für phi's DNA: little-coder-Ideen + eigene Experimente.** 
   little-coder's Extension-Architektur (Write-Guard, Read-Guard, Skill-Inject,
   Output-Parser, Quality-Monitor, Thinking-Budget, Permission-Gate, etc.) wird
   übernommen und erweitert.

## Installation

**Voraussetzung:** Node.js ≥ 22.19.0

```bash
npm install -g @phi-agent/phi-agent
```

Mit [mise](https://mise.jdx.dev) — empfohlen, wenn du deine Node-Versionen
damit verwaltest:

```bash
mise use -g npm:@phi-agent/phi-agent
```

Der Unterschied ist nicht kosmetisch: `npm -g` legt das Binary in den `bin`-Ordner
*der aktiven Node-Version* (`…/mise/installs/node/24.21.0/bin/phi`). Wechselst du
mit mise auf eine andere Node-Version, ist `phi` weg. Über den npm-Backend von
mise hängt phi an der Version, nicht an der Node-Installation.

Oder mit bun:

```bash
bun add -g @phi-agent/phi-agent
```

## Verwendung

```bash
cd ~/dein-projekt
phi --model llamacpp/qwen3.6-35b-a3b
```

Beim allerersten Start ohne eingerichtetes Modell sagt phi selbst, was fehlt:

```
phi: noch kein Modell eingerichtet.

  lokal    llama-server auf 127.0.0.1:9931 starten, dann reicht phi das allein
  remote   export DEEPSEEK_API_KEY=sk-…
           weitere: MOONSHOT_API_KEY, ZAI_API_KEY, MINIMAX_API_KEY

Danach phi neu starten. In der Oberfläche führt /login durch die Anbieter.
```

Oder mit einem der kuratierten Remote-Provider:

```bash
export DEEPSEEK_API_KEY=sk-...
phi --model deepseek/deepseek-chat

phi --model moonshotai/kimi-k2
phi --list-models
```

### Lokales Modell (llama.cpp)

```bash
# llama.cpp Server starten (siehe little-coder-Doku für Details)
build/bin/llama-server -m ~/models/Qwen3.6-35B-A3B-UD-Q4_K_M.gguf \
   --host 127.0.0.1 --port 9931 --jinja \
   -c 16384 -ngl 99 --n-cpu-moe 999 --flash-attn on

# phi starten
export LLAMACPP_API_KEY=noop
phi --model llamacpp/qwen3.6-35b-a3b
```

## Provider

phi ist **local-first**. Der Referenzweg ist ein llama.cpp `llama-server` auf
`127.0.0.1:9931` (llama.cpps Default seit 1.0), eingetragen in `models.json`. Ollama wird bewusst nicht
unterstützt — zu weit weg von dem, was llama.cpp an Kontrolle hergibt
(Context-Caching, LoRA-Adapter, GBNF-Grammatik, Logit-Biases).

Remote ist erlaubt und vorgesehen. Aber phi ist eine **opinionated**
Distribution: „alles, was pi kann" gilt hier nicht. Die Auswahl ist Absicht.

| | Provider | Status |
|---|---|---|
| Lokal | `llamacpp` (llama-server) | **Referenz** |
| Lokal | `lmstudio` | geduldet, zweite Wahl |
| Remote | `deepseek` | **bevorzugt** |
| Remote | `moonshotai`, `moonshotai-cn`, `kimi-coding` | **bevorzugt** |
| Remote | `zai` (GLM), `minimax`, `minimax-cn`, `ant-ling`, `qwen-token-plan`, `xiaomi` | okay |
| Remote | `openrouter` | Notausgang für alles andere |
| — | `openai`, `anthropic` | **nicht dabei** |

Keys kommen über die üblichen Umgebungsvariablen (`DEEPSEEK_API_KEY`,
`MOONSHOT_API_KEY`, `KIMI_API_KEY`, `ZAI_API_KEY`, `MINIMAX_API_KEY`,
`OPENROUTER_API_KEY`, …). Ohne Key ist ein Provider einfach unsichtbar.

Warum diese Auswahl? Nicht als Urteil über Modellqualität — als Geschmack. Und
Geschmack ist der ganze Sinn einer Distribution: eine Meinung, die schon
entschieden ist, wenn du das Terminal öffnest. Wer sie nicht teilt, nimmt pi
direkt. Das ist ausdrücklich in Ordnung.

### Was der Launcher daraus macht

`bin/phi.mjs` setzt diese Auswahl als Default-Scope für pi (`--models`). Ein
Effekt: der Modell-Picker und das Cycling zeigen nur, was hier drinsteht.

Zwei Dinge bestimmen, was drin landet:

**Nur was du wirklich hast.** Ein Scope-Muster ohne Treffer lässt pi
`No models match pattern` warnen — sieben solche Zeilen bei jedem Start wären
das Gegenteil von dem, was diese Distribution will. phi liest deshalb beim
Start `auth.json` und die zugehörigen Umgebungsvariablen und nimmt nur
Provider auf, für die ein Key existiert. Ist gar nichts konfiguriert, wird
kein Scope gesetzt und pi meldet sich mit seiner eigenen Einrichtungshilfe.

**Die Reihenfolge.** Ohne `--model` und ohne gespeicherten Default nimmt pi
das **erste** Modell im Scope — phi prüft darum kurz, ob am lokalen
llama-server etwas lauscht:

```
llama-server läuft   →  llamacpp/*, lmstudio/*, deepseek/*, …
llama-server läuft nicht  →  deepseek/*, …, llamacpp/*, lmstudio/*
```

So startet phi lokal, wenn lokal möglich ist, und scheitert nicht an einem
Server, den es gerade nicht gibt. Der Test kostet nichts, wenn der Port
geschlossen ist (~70 ms für den ganzen Start).

Überschreiben geht immer, in drei Stufen:

```bash
phi --model moonshotai/kimi-k2          # ein Modell, egal was im Scope steht
phi --models "deepseek/*,zai/*"         # eigener Scope, ersetzt den Default
PHI_MODEL_SCOPE="mountai/*" phi         # eigener Provider, z.B. ein Gateway
PHI_MODEL_SCOPE=off phi                 # Scope ganz aus, volle Auswahl
```

Eigene Provider, die nicht in phi's Liste stehen, sind über
`PHI_MODEL_SCOPE` oder `--models` erreichbar.

phi versteckt nichts — es hat eine Voreinstellung.

## Ruhiger Verlauf (quiet-mode)

Der Verlauf ist der Grund, warum dieses Projekt existiert. pi zeigt pro
Tool-Aufruf eine eigene Box mit Argumenten, bis zu zehn Zeilen Output und
Dauer — bei acht Schritten rund vierzig Zeilen, von denen drei zählen.
quiet-mode macht daraus pro Assistant-Nachricht eine Zeile:

```
vorher                              nachher
⚡ bash  rg -n TODO *.md      1.2s   ⋯ Ich schaue erst in die Liste …
├ 12 Zeilen
├ … (3 more lines, ctrl+e)          ⚡ ☰ ✎
⚡ bash  wc -l …               0.4s   ⋯ Zwei sind erledigt, also …
⚡ read  ~/todo.md             0.1s   Drei sind offen.
Drei sind offen.
```

Was gilt:

| Situation | Anzeige |
|---|---|
| Tool läuft oder fertig | nichts ändert sich, kein „Running…", kein Timer |
| Tool mit Fehler | eigene rote Zeile, `✗` zusätzlich in der Icon-Zeile |
| `ctrl+e` | volle Original-Ausgabe, in der gewohnten Box |
| Thinking | aufgeklappt, aber auf **zwei Zeilen** gekürzt, `⋯` davor. `ctrl+t` zeigt den vollen Block |
| `ask_user_question`, `todo`, `intercom`, `codemode` | **immer voll sichtbar** — Inhalte gehören nicht hinter ein Symbol |
| Wiederhergestellte Session | eine Icon-Zeile pro Tool, keine falsche Sammelzeile |

Abschalten mit `/quiet`.

Technisch ist das kein Patch und kein Fork: pi lässt ein Tool, das sich selbst
rahmt (`renderShell: "self"`), auf Höhe **null** rendern. Das erste Tool einer
Gruppe malt die Zeile, alle weiteren melden sich dort an und rendern nichts.

Thinking bleibt aufgeklappt (`hideThinkingBlock: false`, pi-Standard), wird aber
auf zwei Zeilen gekürzt: das Budget ist `2 × verfügbare Breite`, geschnitten an
der letzten Wortgrenze, mit `⋯` davor. `ctrl+t` schaltet auf den vollen Block um
— gespeichert und neustartfest.

### Rahmen: kein Indikator, eigener Footer

Während das Modell arbeitet, gibt es **keine** „Working"-Zeile mehr. Dass eine
Antwort unterwegs ist, sieht man am Text selbst. Bei schnellen Tools hat der
Spinner ohnehin nur geflackert.

Der Footer ist eine einzige Zeile:

```
deepseek/deepseek-flash ▁▄█ • 12k/1M • ↻ 98.0% • $0.79                phi-agent
```

| Teil | Bedeutung |
|---|---|
| `provider/model` | wo die letzte Antwort herkam |
| `▁` `▁▄` `▁▄█` | Thinking-Level: low, medium, high/xhigh/max. Bei `off` steht nichts da |
| `12k/1M` | Kontext aus/genutzt. Wird gelb ab 70 %, rot ab 90 % |
| `↻ 98.0%` | Cache-Trefferquote der letzten Antwort |
| `$0.79` | Kosten der Session, auf zwei Stellen gerundet |
| `phi-agent` | aktueller Ordner, rechtsbündig. Zu Hause steht dort `~` |

Git-Branch und Session-Name fallen damit weg. `/quiet` schaltet den Rahmen
komplett zurück: eingebauter Footer, Working-Indikator wieder an.

> **Beim Entwickeln an phi:** wer pi *in diesem Repo* startet, lädt die
> Projekt-Extension `.pi/extensions/quiet` **und** den globalen Symlink auf
> dieselbe Datei. Zwei Registrierungen machen aus `/quiet` ein `/quiet:1`, und
> `/quiet` landet dann als Text beim Modell. quiet-mode erkennt das, lädt sich
> nur einmal und warnt beim Start.

## Was phi anders macht

### Im Vergleich zu pi

| Aspekt | pi | phi |
|--------|----|-----|
| Fokus | Minimales Agent-Substrat | Local-First Distribution |
| Extensions | Keine gebündelt | 20+ aus little-coder + eigene |
| Skills | Keine gebündelt | 30+ Skill-Markdowns (tools, knowledge, protocols) |
| Zielgruppe | Entwickler | Persönlicher Assistent |
| Sprache | Englisch | Deutsch |
| Provider | Alle Cloud + Lokal | local-first + kuratierte Remote-Auswahl |

### Im Vergleich zu little-coder

| Aspekt | little-coder | phi |
|--------|-------------|-----|
| Fokus | Coding mit kleinen lokalen Modellen | General-Purpose persönlicher Assistent |
| Sprache | Englisch | Deutsch |
| Backend | llama.cpp + Ollama + LM Studio | llama.cpp + llamafile (kein Ollama-Support) |
| Zielgruppe | Forschung / Benchmark-Enthusiasten | Persönlicher Alltagsgebrauch |
| Coding | Primärfokus | Wird nicht empfohlen. Nimm lieber little-coder |

## Projektstruktur

```
phi-agent/
├── bin/phi.mjs                # Launcher (startet pi mit phi-Konfiguration)
├── AGENTS.md                  # System-Prompt (Deutsch)
├── .pi/
│   ├── extensions/            # TypeScript-Extensions (von little-coder übernommen)
│   │   ├── branding/          # phi-Startbildschirm
│   │   ├── write-guard/       # Write verweigert bei existierenden Dateien
│   │   ├── read-guard/        # Kappt Lesevorgänge die Context-Window sprengen
│   │   ├── extra-tools/       # Zusätzliche Tools (glob, webfetch, websearch)
│   │   ├── skill-inject/      # Pro-Runde Skill-Auswahl
│   │   ├── output-parser/     # Repariert fehlerhafte Tool-Aufrufe
│   │   ├── quality-monitor/   # Erkennt leere/halluzinierte/schleifende Antworten
│   │   ├── thinking-budget/   # Begrenzt Thinking-Tokens
│   │   ├── quiet/             # Ruhiger Verlauf: Icon-Zeile statt Tool-Boxen
│   │   ├── permission-gate/   # Bash-Whitelist
│   │   ├── checkpoint/        # Snapshots vor Write/Edit
│   │   ├── tool-gating/       # Erzwingt _allowed_tools
│   │   ├── turn-cap/          # Maximale Runden begrenzen
│   │   ├── shell-session/     # ShellSession-Tools
│   │   ├── browser/           # Playwright-Browser-Tools
│   │   ├── evidence/          # Evidenz-Speicher
│   │   └── evidence-compact/  # Evidenz über Kompaktierung hinweg erhalten
│   └── settings.json          # Per-Modell-Profile
├── skills/                    # Skill-Markdowns (in Deutsch)
│   ├── tools/                 # Tool-Usage-Anleitungen
│   ├── knowledge/             # Algorithmus-Spickzettel
│   └── protocols/             # Workflow-Protokolle
├── models.json                # Provider-Registrierung
├── package.json               # npm-Paket (pi als dependency)
└── NOTICE                     # Lizenz-Hinweise
```

## Danksagung

phi steht auf den Schultern von Riesen. Ein tief empfundenes Dankeschön an:

- **[Mario Zechner](https://mariozechner.at)** — für [pi](https://pi.dev), das minimalistische, aber mächtige
  Agent-Substrat. Pi ist das Fundament, auf dem alles gebaut ist.
- **[Itay Inbar](https://github.com/itayinbarr)** — für [little-coder](https://github.com/itayinbarr/little-coder),
  dessen kluge Architektur und Forschung zu Scaffold-Model-Fit die Grundlage
  für die meisten Extensions in phi bilden. Ohne little-coder gäbe es phi nicht.
- **[DeepSeek](https://deepseek.com)** — das Modell DeepSeek-v4-Flash, das
  mir hier als Copilot zur Seite steht. Ich muss nur anleiten, überprüfen
  und koordinieren — den ganzen Code, die Dokumentation und die Architektur
  schreibt der KI-Assistent für mich. Das ist der Traum eines jeden Hobby-Entwicklers.

Beide Hauptprojekte (pi und little-coder) sind unter Apache 2.0 lizenziert.

## Lizenz

Apache 2.0 — siehe [LICENSE](LICENSE) und [NOTICE](NOTICE).

phi baut auf [pi] (MIT) und [little-coder] (Apache 2.0) auf. Beide
Lizenzen sind mit phi's Apache 2.0 verträglich; die vollständigen Texte
liegen in den jeweiligen Paketen.

[pi]: https://pi.dev
[little-coder]: https://github.com/itayinbarr/little-coder
[phi]: https://github.com/phi-agent/phi-agent
