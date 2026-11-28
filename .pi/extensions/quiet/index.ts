// quiet-mode — pi ruhiger machen.
//
// Tool-Boxen werden zu einer gemeinsamen Icon-Zeile pro Assistant-Nachricht,
// Thinking schrumpft auf den ersten Satz. Der tragende Hebel ist
// renderShell: "self": ein Tool, das sich selbst rahmt, darf die Höhe null
// zurückgeben — dann rendert ToolExecutionComponent nichts, auch nicht den
// Spacer, den es sonst vor jeden Tool-Block hängt.
//
// Was NICHT passiert: keine Ausführung wird angefasst, nichts wird gepatcht,
// und Content-Tools (ask_user_question, todo, intercom, codemode) bleiben
// unverändert sichtbar. ctrl+e zeigt weiterhin die volle Ausgabe.

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Box, Container, Text } from "@earendil-works/pi-tui";
import { iconFor, isCollapsible } from "./icons.ts";
import { iconRow, join, markError, mergeCurrentIntoPrevious, startGroup, startTurn, type Group } from "./grouping.ts";
import { trimThinking } from "./thinking.ts";

let enabled = true;

/** Erste nicht-leere Textzeile eines Tool-Ergebnisses, gekappt. */
function firstLine(result: any, limit = 100): string {
	for (const part of result?.content ?? []) {
		if (part?.type !== "text" || typeof part.text !== "string") continue;
		const line = part.text.split("\n").find((l: string) => l.trim().length > 0);
		if (line) return line.trim().slice(0, limit);
	}
	return "(kein Text)";
}

/**
 * Der Standard-Kasten, den renderShell "self" wegnimmt, für ctrl+e nachgebaut.
 * renderShell ist statisch und lässt sich nicht pro expanded umschalten — also
 * bauen wir die Umrahmung selbst, mit demselben Hintergrund wie vorher.
 */
function framed(theme: any, child: any, isPartial: boolean, isError: boolean) {
	const bg = isPartial ? "toolPendingBg" : isError ? "toolErrorBg" : "toolSuccessBg";
	const box = new Box(1, 1, (text: string) => theme.bg(bg, text));
	if (child) box.addChild(child);
	return box;
}

export default function (pi: ExtensionAPI) {
	/** Enthält die Nachricht sichtbaren Text oder Thinking? */
	const hasProse = (message: any): boolean =>
		(message?.content ?? []).some((p: any) => p?.type === "text" || p?.type === "thinking");

	// Eine neue Assistant-Nachricht beginnt eine Zeile. Der Rhythmus ist damit:
	// denken -> Symbole -> denken -> Symbole -> Antwort.
	pi.on("message_start", (event: any) => {
		if (event?.message?.role === "assistant") startGroup();
	});

	// Hat die Nachricht nur Tool-Aufrufe (kein Thinking, kein Text), ist sie
	// optisch Teil der Zeile darüber und wird eingeschmolzen. Sonst stünden die
	// Symbole untereinander, sobald ein Modell Tool für Tool abarbeitet.
	pi.on("message_end", (event: any) => {
		if (event?.message?.role !== "assistant") return;
		if (!hasProse(event.message)) mergeCurrentIntoPrevious();
	});

	// Sicherheitsnetz: über Turn-Grenzen hinweg wird nie verschmolzen.
	pi.on("turn_start", () => startTurn());

	pi.registerCommand("quiet", {
		description: "quiet-mode an/aus — Tool-Icons statt Boxen, Thinking auf einen Satz",
		handler: async (_args: string, ctx: any) => {
			enabled = !enabled;
			ctx.ui.notify(
				`quiet-mode ${enabled ? "an" : "aus"} — gilt ab dem nächsten Tool-Aufruf`,
				"info",
			);
		},
	});

	pi.registerToolRenderer((toolName, next) => {
		const original = next();
		if (!enabled || !isCollapsible(toolName)) return original;

		return {
			renderShell: "self" as const,

			renderCall(args: any, theme: any, ctx: any) {
				if (ctx.expanded) {
					const child =
						original?.renderCall?.(args, theme, ctx) ??
						new Text(`${toolName} ${JSON.stringify(args ?? {})}`, 0, 0);
					return framed(theme, child, true, false);
				}
				// Nur beim ersten Mal anmelden. renderCall läuft bei jedem Repaint erneut
				// (Resize, Scrollen, invalidate) — würde sich die Zeile dabei neu in die
				// *aktuelle* Gruppe eintragen, verschwänden ältere Gruppen und die neue
				// bekäme Geister-Mitglieder. Mitgliedschaft ist deshalb an die
				// Komponente gebunden, nicht an den Zeitpunkt des Renderns.
				if (!ctx.state.quietGroup) {
					const { group, isLeader } = join(ctx.toolCallId, iconFor(toolName), ctx.invalidate);
					ctx.state.quietGroup = group;
					ctx.state.quietLeader = isLeader;
				}
				const group = ctx.state.quietGroup as Group;
				// Eingeschmolzen: diese Zeile gehört jetzt zur Zeile darüber.
				if (group.mergedInto || !ctx.state.quietLeader) return new Container();
				return new Text(theme.fg("dim", iconRow(group)), 0, 0);
			},

			renderResult(result: any, opts: any, theme: any, ctx: any) {
				if (ctx.expanded) {
					const child =
						original?.renderResult?.(result, opts, theme, ctx) ??
						new Text(firstLine(result, 2000), 0, 0);
					return framed(theme, child, false, ctx.isError);
				}
				// Fehler bleiben sichtbar, als eigene rote Zeile.
				const group: Group | undefined = ctx.state.quietGroup;
				if (ctx.isError) {
					markError(group, ctx.toolCallId);
					return new Text(theme.fg("error", `✗ ${toolName}: ${firstLine(result)}`), 0, 0);
				}
				return new Container();
			},
		};
	});

	pi.registerMarkdownTransformer(
		(markdown, context) =>
			enabled ? trimThinking(markdown, context.availableWidth) : markdown,
		{ messageTypes: ["assistant-thinking"] },
	);
}
