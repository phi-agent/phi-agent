// Eigener Footer: zwei Zeilen statt der drei von pi.
//
//   deepseek/deepseek-flash ▁▄█ • 310k/1M • ↻87.3% $0.01
//   ~/projects/phi-agent
//
// pi liefert dem Footer nur Git-Branch und die setStatus-Texte. Modell,
// Thinking-Level, Kontext und Kosten kommen aus dem Extension-Context, der
// über getCtx() hereingereicht wird — so bleibt dieses Modul frei von pi-
// Interna und ist ohne laufende Session testbar.

// Eigenes Breiten-Messen statt Import aus @earendil-works/pi-tui.
//
// Grund: das Paket liegt nur in pi's Installation, nicht in diesem Repo — ein
// Import macht das Modul untestbar. Für den Footer reicht eine eigene Rechnung,
// denn seine Zeile besteht aus eigenen Glyphen (▁▄█ ↻ • ~ / k M %) und dem
// Modellnamen; alle sind eine Zelle breit. CJK und Emoji zählen doppelt, damit
// ein Pfad in Zeile 2 nicht überläuft.

const ANSI_PATTERN = /\x1b\[[0-9;?]*[ -/]*[@-~]/g;

/** Breite eines Zeichens: 2 für CJK und Emoji, sonst 1. */
function charWidth(code: number): number {
	if (code < 0x1100) return 1;
	if (
		(code >= 0x1100 && code <= 0x115f) ||
		(code >= 0x2e80 && code <= 0xa4cf) ||
		(code >= 0xac00 && code <= 0xd7a3) ||
		(code >= 0xf900 && code <= 0xfaff) ||
		(code >= 0xfe30 && code <= 0xfe6f) ||
		(code >= 0xff00 && code <= 0xff60) ||
		(code >= 0xffe0 && code <= 0xffe6) ||
		(code >= 0x1f300 && code <= 0x1f64f) ||
		(code >= 0x1f900 && code <= 0x1f9ff) ||
		(code >= 0x20000 && code <= 0x3fffd)
	) {
		return 2;
	}
	return 1;
}

/** Sichtbare Breite ohne Steuersequenzen. */
export function displayWidth(text: string): number {
	let width = 0;
	for (const char of text.replace(ANSI_PATTERN, "")) width += charWidth(char.codePointAt(0) ?? 0);
	return width;
}

/**
 * Kürzt auf `width` Zellen. Steuersequenzen werden durchgereicht, nie
 * zerschnitten; am Ende wird zurückgesetzt, damit keine Farbe ausläuft.
 */
export function fitWidth(text: string, width: number, suffix = ""): string {
	if (displayWidth(text) <= width) return text;
	const budget = Math.max(0, width - displayWidth(suffix));
	const reset = "\x1b[0m";
	let out = "";
	let used = 0;
	let index = 0;
	while (index < text.length) {
		const ansi = new RegExp(`^${ANSI_PATTERN.source}`).exec(text.slice(index));
		if (ansi) {
			out += ansi[0];
			index += ansi[0].length;
			continue;
		}
		const code = text.codePointAt(index) ?? 0;
		const char = String.fromCodePoint(code);
		const w = charWidth(code);
		if (used + w > budget) break;
		out += char;
		used += w;
		index += char.length;
	}
	return `${out}${reset}${suffix}`;
}

/**
 * Cache-Trefferquote. Ein Zeichen, hier zentral änderbar.
 * Das Leerzeichen gehört ins Präfix: das Glyph sitzt sonst direkt an der Zahl
 * und wirkt wie ein einziges Zeichen (`↻99.8%`).
 */
export const CACHE_ICON = "↻ ";

/** Trennzeichen zwischen den Gruppen. */
const SEP = " • ";

/**
 * Drei Balken als Thinking-Anzeige.
 * minimal zählt wie low (pi kennt beides, der Unterschied ist im Footer keine
 * eigene Zeile wert). off und unbekannt ergeben nichts — dann steht dort kein
 * Platzhalter, sondern gar nichts.
 */
export function thinkingBars(level: string | undefined): string {
	switch (level) {
		case "minimal":
		case "low":
			return "▁";
		case "medium":
			return "▁▄";
		case "high":
		case "xhigh":
		case "max":
			return "▁▄█";
		default:
			return "";
	}
}

/**
 * Kompakte Token-Zahl, Staffelung wie pi — nur ohne überflüssiges ".0":
 * pi zeigt "1.0M", hier soll "1M" stehen.
 */
export function formatTokens(count: number): string {
	const trim = (s: string) => s.replace(/\.0([kM])$/, "$1");
	if (count < 1000) return String(Math.round(count));
	if (count < 10000) return trim(`${(count / 1000).toFixed(1)}k`);
	if (count < 1000000) return `${Math.round(count / 1000)}k`;
	if (count < 10000000) return trim(`${(count / 1000000).toFixed(1)}M`);
	return `${Math.round(count / 1000000)}M`;
}

/**
 * Kosten auf zwei Stellen, schlicht gerundet. Kein "<" davor: bei diesem
 * Betrag ist die dritte Stelle ohnehin die unwichtigste Zahl im Fenster.
 */
export function formatCost(cost: number): string {
	if (!Number.isFinite(cost) || cost <= 0) return "$0.00";
	return `$${cost.toFixed(2)}`;
}

/** `310k/1M`, oder `?/1M` wenn pi die Token-Zahl noch nicht kennt. */
export function formatContext(tokens: number | null | undefined, window: number): string {
	const max = formatTokens(window);
	return `${tokens === null || tokens === undefined ? "?" : formatTokens(tokens)}/${max}`;
}

/**
 * Nur der Ordnername, nicht der ganze Pfad. Zu Hause steht dort "~" — der
 * eigene Benutzername sagt weniger als das Zeichen für "hier bin ich".
 */
export function folderName(cwd: string, home = process.env.HOME): string {
	const clean = cwd.replace(/[\\/]+$/, "");
	if (home && (clean === home || clean === "")) return "~";
	const parts = clean.split(/[\\/]/);
	return parts[parts.length - 1] || "~";
}

/** Mehrfach-Spaces und Steuerzeichen raus, damit die Zeile nicht umbricht. */
function oneLine(text: string): string {
	return text.replace(/[\r\n\t]/g, " ").replace(/ +/g, " ").trim();
}

export interface FooterSources {
	/** Aktueller Extension-Context; kann zwischen Renders wechseln. */
	getCtx: () => any;
	/** Wie pi es dem Footer gibt: Git-Branch und setStatus-Texte. */
	footerData?: any;
}

export function createFooter(theme: any, sources: FooterSources) {
	const dim = (s: string) => theme.fg("dim", s);

	// Kosten und Trefferquote laufen über alle Session-Einträge. Das ist pro
	// Frame zu teuer, ändert sich aber nur, wenn Einträge dazukommen — also
	// cachen, wie pi es im eingebauten Footer auch tut.
	let cache: { key: string; cost: number; hit: number | undefined } | undefined;

	const usage = (ctx: any) => {
		const sm = ctx.sessionManager ?? {};
		// Im Print-Modus ist der Context eine Momentaufnahme ohne Methoden.
		// Der Footer existiert dort nicht, aber abstürzen darf er trotzdem nicht.
		if (typeof sm.getEntries !== "function") return { key: "", cost: 0, hit: undefined };

		const entries = sm.getEntries();
		const leaf = sm.getLeafId?.() ?? "";
		const key = `${sm.getSessionId?.() ?? ""}|${entries.length}|${leaf}`;
		if (cache && cache.key === key) return cache;

		let cost = 0;
		let hit: number | undefined;
		for (const entry of entries) {
			const u = entry?.type === "message" ? entry.message?.usage : entry?.usage;
			if (!u || typeof u !== "object") continue;
			cost += u.cost?.total ?? 0;
			if (entry?.type === "message" && entry.message?.role === "assistant") {
				const prompt = (u.input ?? 0) + (u.cacheRead ?? 0) + (u.cacheWrite ?? 0);
				hit = prompt > 0 ? ((u.cacheRead ?? 0) / prompt) * 100 : undefined;
			}
		}
		cache = { key, cost, hit };
		return cache;
	};

	return {
		render(width: number): string[] {
			const ctx = sources.getCtx?.();
			if (!ctx) return [];

			const model = ctx.model;
			const name = model ? `${model.provider}/${model.id}` : "no-model";
			// thinkingLevel ist eine Property am Context, keine Methode — im
			// Print-Modus fehlen Methoden, dieser Wert ist auch dort da.
			const bars = thinkingBars(typeof ctx.thinkingLevel === "string" ? ctx.thinkingLevel : undefined);

			// Kontext: Prozent färbt, sobald es eng wird. Das ist die einzige
			// Information hier, bei der Farbe wirklich etwas bedeutet.
			const usageInfo = ctx.getContextUsage?.() ?? { tokens: null, contextWindow: model?.contextWindow ?? 0, percent: null };
			let contextPart = formatContext(usageInfo.tokens, usageInfo.contextWindow ?? 0);
			const percent = usageInfo.percent;
			if (percent !== null && percent !== undefined) {
				if (percent > 90) contextPart = theme.fg("error", contextPart);
				else if (percent > 70) contextPart = theme.fg("warning", contextPart);
				else contextPart = dim(contextPart);
			} else {
				contextPart = dim(contextPart);
			}

			const total = usage(ctx);
			// Die Balken hängen am Modell, ohne Trenner: "deepseek-flash ▁▄█".
			// Alles danach wird mit • getrennt — auch dann, wenn es keine Balken
			// gibt, sonst klebte der Kontext direkt am Namen.
			const group: string[] = [contextPart];
			if (total.hit !== undefined) group.push(dim(`${CACHE_ICON}${total.hit.toFixed(1)}%`));
			group.push(dim(formatCost(total.cost)));

			const sm = ctx.sessionManager ?? {};
			const cwd = String(sm.getCwd?.() ?? sm.cwd ?? process.cwd());

			const left = `${dim(oneLine(name))}${bars ? ` ${dim(bars)}` : ""}${SEP}${group.join(SEP)}`;
			const right = dim(folderName(cwd));

			// Eine Zeile. Der Ordnername sitzt rechts; passt er nicht mehr hin,
			// fällt er weg, bevor die Zeile umbricht.
			let gap = Math.max(1, width - displayWidth(left) - displayWidth(right));
			let line = left + " ".repeat(gap) + right;
			if (displayWidth(line) > width) line = fitWidth(left, width);
			return [line];
		},
		dispose() {},
	};
}
