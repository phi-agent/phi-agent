import { describe, expect, it, beforeEach } from "vitest";
import { groupSize, iconRow, join, markError, startGroup } from "./grouping.ts";
import { isCollapsible, iconFor } from "./icons.ts";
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
	it("nimmt den ersten Satz", () => {
		const md = "Der Nutzer will die Todos wissen. Dann schaue ich weiter.";
		expect(trimThinking(md)).toBe("denkt: Der Nutzer will die Todos wissen.…");
	});

	it("lässt einen einzelnen Satz ohne Auslassung", () => {
		expect(trimThinking("Kurz.")).toBe("denkt: Kurz.");
	});

	it("kappt lange Sätze an der Wortgrenze", () => {
		const out = trimThinking(`${"wort ".repeat(40)}.`);
		expect(out.length).toBeLessThanOrEqual("denkt: ".length + 120 + 1);
		expect(out.endsWith("…")).toBe(true);
	});

	it("macht aus leerem Thinking nichts", () => {
		expect(trimThinking("")).toBe("");
		expect(trimThinking("   \n  ")).toBe("");
	});

	it("wirft Codeblöcke weg", () => {
		expect(trimThinking("```js\nconst x = 1;\n``` Danach geht es weiter.")).toBe(
			"denkt: Danach geht es weiter.",
		);
	});
});
