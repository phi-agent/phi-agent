import { describe, expect, it, beforeEach } from "vitest";
import {
	groupSize,
	iconRow,
	join,
	markError,
	endAssistantMessage,
	mergeCurrentIntoPrevious,
	startGroup,
	startTurn,
} from "./grouping.ts";
import { isCollapsible, iconFor, THINKING_ICON } from "./icons.ts";
import { trimThinking } from "./thinking.ts";
import { createFooter, folderName, formatContext, formatCost, formatTokens, thinkingBars } from "./footer.ts";

const noop = () => {};

describe("grouping", () => {
	beforeEach(() => startTurn()); // voller Reset, auch das Merge-Ziel

	it("macht das erste Tool zum Leader, alle weiteren zu Mitläufern", () => {
		expect(join("a", "⚡", noop).isLeader).toBe(true);
		expect(join("b", "☰", noop).isLeader).toBe(false);
		expect(join("c", "✎", noop).isLeader).toBe(false);
		expect(groupSize()).toBe(3);
	});

	it("malt die Zeile in Anmeldereihenfolge", () => {
		const a = join("a", "⚡", noop).group;
		join("b", "☰", noop);
		join("c", "✎", noop);
		expect(iconRow(a)).toBe("⚡ ☰ ✎");
	});

	it("ist idempotent: dieselbe toolCallId zählt nicht doppelt", () => {
		const a = join("a", "⚡", noop).group;
		join("a", "⚡", noop);
		join("a", "⚡", noop);
		expect(groupSize()).toBe(1);
		expect(iconRow(a)).toBe("⚡");
	});

	it("hält Gruppen auseinander (Repaint darf keine Geister erzeugen)", () => {
		const g1 = join("a", "⚡", noop).group;
		join("a2", "⚡", noop);
		startGroup();
		const g2 = join("b", "☰", noop).group;

		expect(iconRow(g1)).toBe("⚡ ⚡");
		expect(iconRow(g2)).toBe("☰");
		expect(g1).not.toBe(g2);
	});

	it("vermerkt Fehler als ✗ in der Zeile", () => {
		const a = join("a", "⚡", noop).group;
		join("b", "☰", noop);
		markError(a, "b");
		expect(iconRow(a)).toBe("⚡ ☰ ✗");
	});

	it("verträgt markError ohne Gruppe (Repaint vor renderCall)", () => {
		expect(() => markError(undefined, "x")).not.toThrow();
	});
});

describe("grouping: Tool-only-Nachrichten verschmelzen", () => {
	beforeEach(() => startTurn()); // voller Reset, auch das Merge-Ziel

	it("hängt eine reine Tool-Nachricht an die vorige Zeile", () => {
		const a = join("a", "⚡", noop).group;

		startGroup(); // nächste Assistant-Nachricht
		const b = join("b", "☰", noop).group;
		expect(mergeCurrentIntoPrevious()).toBe(true);

		expect(iconRow(a)).toBe("⚡ ☰");
		expect(iconRow(b)).toBe(""); // eingeschmolzen: rendert nichts mehr
		expect(b.mergedInto).toBe(a);
	});

	it("verschmilzt auch drei Nachrichten hintereinander flach", () => {
		const a = join("a", "⚡", noop).group;

		startGroup();
		join("b", "☰", noop);
		mergeCurrentIntoPrevious();

		startGroup();
		const c = join("c", "✎", noop).group;
		mergeCurrentIntoPrevious();

		expect(iconRow(a)).toBe("⚡ ☰ ✎");
		expect(iconRow(c)).toBe("");
		expect(c.mergedInto).toBe(a);
	});

	it("verschmilzt nicht über eine Turn-Grenze", () => {
		join("a", "⚡", noop);
		startTurn(); // turn_start
		startGroup(); // message_start der neuen Nachricht
		const b = join("b", "☰", noop).group;
		expect(mergeCurrentIntoPrevious()).toBe(false);
		expect(groupSize()).toBe(1);
		expect(iconRow(b)).toBe("☰");
	});

	it("verschmilzt nicht, wenn es keine vorige Gruppe gibt", () => {
		join("a", "⚡", noop);
		startGroup();
		expect(mergeCurrentIntoPrevious()).toBe(false);
	});

	it("verschmilzt nicht, wenn die aktuelle Gruppe leer ist", () => {
		join("a", "⚡", noop);
		startGroup();
		expect(mergeCurrentIntoPrevious()).toBe(false);
	});
});

describe("endAssistantMessage", () => {
	beforeEach(() => startTurn()); // voller Reset, auch das Merge-Ziel

	it("schmilzt eine reine Tool-Nachricht in die Zeile darüber", () => {
		const a = join("a", "⚡", noop).group;
		startGroup();
		const b = join("b", "☰", noop).group;

		expect(endAssistantMessage(false)).toBe(true);
		expect(iconRow(a)).toBe("⚡ ☰");
		expect(iconRow(b)).toBe("");
	});

	it("lässt eine Nachricht mit Thinking getrennt stehen", () => {
		const a = join("a", "⚡", noop).group;
		startGroup();
		const b = join("b", "☰", noop).group;

		expect(endAssistantMessage(true)).toBe(false);
		expect(iconRow(a)).toBe("⚡");
		expect(iconRow(b)).toBe("☰");
	});

	it("macht aus einer reinen Thinking-Nachricht eine Trennlinie", () => {
		join("a", "⚡", noop);
		startGroup(); // Nachricht mit Thinking, ohne Tools
		endAssistantMessage(true);
		startGroup();

		const c = join("c", "✎", noop).group;
		expect(endAssistantMessage(false)).toBe(false);
		expect(iconRow(c)).toBe("✎");
	});

	it("verträgt toolCall-only ohne vorige Gruppe", () => {
		join("a", "⚡", noop);
		expect(endAssistantMessage(false)).toBe(false);
		expect(groupSize()).toBe(1);
	});
});

describe("icons", () => {
	it("lässt Content-Tools in Ruhe", () => {
		for (const name of ["ask_user_question", "todo", "intercom", "codemode"]) {
			expect(isCollapsible(name), name).toBe(false);
		}
	});

	it("fasst die lauten Tools zusammen", () => {
		for (const name of ["bash", "read", "edit", "write", "grep", "tool_search"]) {
			expect(isCollapsible(name), name).toBe(true);
		}
	});

	it("lässt unbekannte Tools unangetastet", () => {
		expect(isCollapsible("mcp__irgendwas")).toBe(false);
		expect(iconFor("bash")).toBe("⚡");
		expect(iconFor("unbekannt")).toBe("·");
	});
});

describe("thinking", () => {
	const long =
		"Der Nutzer will die Todos wissen. Dann schaue ich in die Liste, zähle die offenen Einträge und melde mich mit dem Ergebnis. Vorher prüfe ich noch, ob die Datei überhaupt existiert.";

	it("nimmt das Symbol statt eines Präfixes", () => {
		const out = trimThinking("Kurz.", 100);
		expect(out).toBe(`${THINKING_ICON} Kurz.`);
		expect(out).not.toContain("denkt:");
	});

	it("lässt kurzes Thinking vollständig stehen", () => {
		expect(trimThinking("Ein Satz.", 100)).toBe(`${THINKING_ICON} Ein Satz.`);
	});

	it("kürzt auf das Budget aus zwei Zeilen", () => {
		const width = 60;
		const out = trimThinking(long, width);
		const body = out.slice(`${THINKING_ICON} `.length);
		expect(body.length).toBeLessThanOrEqual(2 * width - `${THINKING_ICON} `.length);
		expect(out.endsWith("…")).toBe(true);
	});

	it("schneidet an der Wortgrenze, nicht mitten im Wort", () => {
		const out = trimThinking(long, 40);
		const body = out.slice(`${THINKING_ICON} `.length).replace(/…$/, "");
		const lastWord = body.split(" ").pop() ?? "";
		// Jedes Wort der Vorschau muss im Original als ganzes Wort vorkommen.
		expect(long.split(" ")).toContain(lastWord);
	});

	it("reagiert auf die Breite: schmaler heißt kürzer", () => {
		const wide = trimThinking(long, 120).length;
		const narrow = trimThinking(long, 40).length;
		expect(narrow).toBeLessThan(wide);
	});

	it("macht aus leerem Thinking nichts", () => {
		expect(trimThinking("", 100)).toBe("");
		expect(trimThinking("   \n  ", 100)).toBe("");
	});

	it("wirft Codeblöcke weg", () => {
		expect(trimThinking("```js\nconst x = 1;\n``` Danach geht es weiter.", 100)).toBe(
			`${THINKING_ICON} Danach geht es weiter.`,
		);
	});
});

describe("footer", () => {
	const theme: any = { fg: (_key: string, text: string) => text };
	const flat = (lines: string[]) => lines.map((l) => l.replace(/\s+/g, " ").trim());

	const ctx = (over: any = {}) => ({
		model: { provider: "deepseek", id: "deepseek-flash", contextWindow: 1000000 },
		thinkingLevel: over.level ?? "high",
		getContextUsage: () => ({
			tokens: over.tokens === undefined ? 310000 : over.tokens,
			contextWindow: 1000000,
			percent: over.percent === undefined ? 31 : over.percent,
		}),
		sessionManager: {
			getEntries: () => over.entries ?? [],
			getLeafId: () => "leaf",
			getSessionId: () => "s1",
			getCwd: () => over.cwd ?? "/Users/yazan/projects/phi-agent",
		},
	});

	it("bleibt bei einer Zeile", () => {
		expect(createFooter(theme, { getCtx: () => ctx() }).render(80)).toHaveLength(1);
	});

	it("eine Zeile: Modell, Balken, Kontext, Kosten, Ordnername", () => {
		const [line] = flat(createFooter(theme, { getCtx: () => ctx() }).render(80));
		expect(line).toBe("deepseek/deepseek-flash ▁▄█ • 310k/1M • $0.00 phi-agent");
	});

	it("lässt die Balken weg, wenn Thinking aus ist", () => {
		const [line] = flat(createFooter(theme, { getCtx: () => ctx({ level: "off" }) }).render(80));
		expect(line).toBe("deepseek/deepseek-flash • 310k/1M • $0.00 phi-agent");
	});

	it("Cache-Treffer vor den Kosten, mit Leerzeichen hinter dem Symbol", () => {
		const entries = [
			{ type: "message", message: { role: "assistant", usage: { input: 1000, output: 1, cacheRead: 1000, cacheWrite: 0, cost: { total: 0.004 } } } },
			{ type: "message", message: { role: "assistant", usage: { input: 2000, output: 1, cacheRead: 6000, cacheWrite: 100, cost: { total: 0.0081 } } } },
		];
		const [line] = flat(createFooter(theme, { getCtx: () => ctx({ entries }) }).render(90));
		// letzter Assistant: 6000 / (2000+6000+100) = 74,07 %
		expect(line).toBe("deepseek/deepseek-flash ▁▄█ • 310k/1M • ↻ 74.1% • $0.01 phi-agent");
	});

	it("zeigt ?/ wenn die Token-Zahl unbekannt ist", () => {
		const [line] = flat(createFooter(theme, { getCtx: () => ctx({ tokens: null, percent: null }) }).render(80));
		expect(line).toContain("?/1M");
	});

	it("passt in die Breite, ohne zu werfen", () => {
		const lines = createFooter(theme, { getCtx: () => ctx() }).render(24);
		expect(lines).toHaveLength(1);
		expect(lines[0].replace(/\x1b\[[0-9;]*m/g, "").length).toBeLessThanOrEqual(24);
	});

	it("rendert nichts ohne Context", () => {
		expect(createFooter(theme, { getCtx: () => undefined }).render(80)).toEqual([]);
	});

	it("stürzt nicht ab, wenn der Context nur Daten enthält", () => {
		// Print-Modus: der Context ist eine Momentaufnahme ohne Methoden.
		const snapshot = {
			model: { provider: "deepseek", id: "deepseek-flash", contextWindow: 1000000 },
			thinkingLevel: "medium",
			getContextUsage: () => ({ tokens: 0, contextWindow: 1000000, percent: 0 }),
			sessionManager: { cwd: "/tmp", byId: new Map() },
		};
		const [line] = flat(createFooter(theme, { getCtx: () => snapshot }).render(60));
		expect(line).toContain("▁▄");
		expect(line.endsWith("tmp")).toBe(true);
	});

	it("Balken: low ein, medium zwei, high drei, off keiner", () => {
		expect(thinkingBars("low")).toBe("▁");
		expect(thinkingBars("medium")).toBe("▁▄");
		expect(thinkingBars("high")).toBe("▁▄█");
		expect(thinkingBars("xhigh")).toBe("▁▄█");
		expect(thinkingBars("max")).toBe("▁▄█");
		expect(thinkingBars("off")).toBe("");
		expect(thinkingBars(undefined)).toBe("");
	});

	it("Kosten werden gerundet, kein kleiner-als-Zeichen", () => {
		expect(formatCost(0)).toBe("$0.00");
		expect(formatCost(0.004)).toBe("$0.00");
		expect(formatCost(0.0123)).toBe("$0.01");
		expect(formatCost(1.2399)).toBe("$1.24");
		expect(formatCost(0.004)).not.toContain("<");
	});

	it("Ordnername statt Pfad", () => {
		expect(folderName("/Users/yazan/projects/phi-agent", "/Users/yazan")).toBe("phi-agent");
		expect(folderName("/Users/yazan/", "/Users/yazan")).toBe("~");
		expect(folderName("/tmp", "/Users/yazan")).toBe("tmp");
		expect(folderName("/", "/Users/yazan")).toBe("~");
	});

	it("Token-Zahlen ohne überflüssiges .0", () => {
		expect(formatTokens(1000000)).toBe("1M");
		expect(formatTokens(310000)).toBe("310k");
		expect(formatTokens(4200)).toBe("4.2k");
		expect(formatContext(null, 1000000)).toBe("?/1M");
	});
});
