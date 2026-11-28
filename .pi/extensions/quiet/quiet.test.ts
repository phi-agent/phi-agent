import { describe, expect, it, beforeEach } from "vitest";
import {
	groupSize,
	iconRow,
	join,
	markError,
	mergeCurrentIntoPrevious,
	startGroup,
	startTurn,
} from "./grouping.ts";
import { isCollapsible, iconFor, THINKING_ICON } from "./icons.ts";
import { trimThinking } from "./thinking.ts";

const noop = () => {};

describe("grouping", () => {
	beforeEach(() => startGroup());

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
	beforeEach(() => startGroup());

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
	it("nimmt den ersten Satz, mit Symbol statt Präfix", () => {
		const md = "Der Nutzer will die Todos wissen. Dann schaue ich weiter.";
		expect(trimThinking(md)).toBe(`${THINKING_ICON} Der Nutzer will die Todos wissen.…`);
		expect(trimThinking(md)).not.toContain("denkt:");
	});

	it("lässt einen einzelnen Satz ohne Auslassung", () => {
		expect(trimThinking("Kurz.")).toBe(`${THINKING_ICON} Kurz.`);
	});

	it("kappt lange Sätze an der Wortgrenze", () => {
		const out = trimThinking(`${"wort ".repeat(40)}.`);
		expect(out.length).toBeLessThanOrEqual(THINKING_ICON.length + 1 + 120 + 1);
		expect(out.endsWith("…")).toBe(true);
	});

	it("macht aus leerem Thinking nichts", () => {
		expect(trimThinking("")).toBe("");
		expect(trimThinking("   \n  ")).toBe("");
	});

	it("wirft Codeblöcke weg", () => {
		expect(trimThinking("```js\nconst x = 1;\n``` Danach geht es weiter.")).toBe(
			`${THINKING_ICON} Danach geht es weiter.`,
		);
	});
});
