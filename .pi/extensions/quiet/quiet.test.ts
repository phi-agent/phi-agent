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

	it("kürzt auf das Budget aus drei Zeilen", () => {
		const width = 60;
		const out = trimThinking(long, width);
		const body = out.slice(`${THINKING_ICON} `.length);
		expect(body.length).toBeLessThanOrEqual(3 * width - `${THINKING_ICON} `.length);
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
