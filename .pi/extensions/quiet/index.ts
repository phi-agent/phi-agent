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
import { endAssistantMessage, iconRow, join, markError, startGroup, startTurn, type Group } from "./grouping.ts";
import { trimThinking } from "./thinking.ts";
import { createFooter } from "./footer.ts";

let enabled = true;

/**
 * Der Extension-Context des laufenden Turns. Der Footer wird einmal gesetzt,
 * rendert aber über die ganze Session — er braucht also einen Weg zum
 * aktuellen Context. Aufgefrischt bei den Events, die Modell, Level oder
 * Kontext ändern.
 */
let currentCtx: any;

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

/**
 * Wird diese Datei zweimal geladen?
 *
 * Passiert, wenn pi in diesem Repo läuft: dann lädt die Projekt-Extension
 * `.pi/extensions/quiet` und zusätzlich der globale Symlink auf dieselbe Datei.
 * pi nummeriert gleichnamige Befehle dann zu `quiet:1` und `quiet:2` — und
 * `/quiet` allein kennt es nicht mehr, also landet der Text beim Modell.
 *
 * Zwei Modulinstanzen teilen sich keinen Zustand, deshalb der Umweg über
 * globalThis. Die zweite Instanz merkt sich nur, dass es sie gibt; die erste
 * meldet es beim Sessionstart.
 */
const INSTANCE = Symbol.for("phi.quiet.instance");
const DUPLICATE = Symbol.for("phi.quiet.duplicate");
const DUPLICATE_OWNER = Symbol.for("phi.quiet.duplicateOwner");

export default function (pi: ExtensionAPI) {
	const globals = globalThis as any;
	if (globals[INSTANCE]) {
		globals[DUPLICATE] = true;
		globals[DUPLICATE_OWNER] = globals[INSTANCE];
		return;
	}
	const token = {};
	globals[INSTANCE] = token;
	let warnedDuplicate = false;

	// /reload lädt diese Datei neu, `globalThis` bleibt aber bestehen. Ohne
	// Freigabe hielte sich die neue Instanz für eine Doppelladung und
	// registrierte nichts — der ganze quiet-mode wäre nach jedem Reload weg.
	// Nur die eigene Instanz darf den Platz räumen.
	pi.on("session_shutdown", () => {
		if (globals[INSTANCE] === token) {
			globals[INSTANCE] = undefined;
			if (globals[DUPLICATE_OWNER] === token) {
				globals[DUPLICATE] = false;
				globals[DUPLICATE_OWNER] = undefined;
			}
		}
	});

	/** Enthält die Nachricht sichtbaren Text oder Thinking? */
	const hasProse = (message: any): boolean =>
		(message?.content ?? []).some((p: any) => p?.type === "text" || p?.type === "thinking");

	// turn_start ist hier der falsche Anker: pi zählt damit jeden LLM-Schritt,
	// feuert also zwischen zwei Tool-Aufrufen. Ein Reset dort löst jede Gruppe
	// sofort wieder auf und die Symbole stapeln sich. Die Grenze ist agent_start
	// (eine Nutzer-Anfrage) plus jede User-Nachricht.
	pi.on("agent_start", () => startTurn());

	pi.on("message_start", (event: any) => {
		const role = event?.message?.role;
		if (role === "user") startTurn();
		else if (role === "assistant") startGroup();
	});

	pi.on("message_end", (event: any) => {
		if (event?.message?.role !== "assistant") return;
		endAssistantMessage(hasProse(event.message));
	});

	// ── Rahmen: Working-Indikator aus, eigener Footer ─────────────────────────
	// Der Indikator flackert bei schnellen Tools nur; dass eine Antwort
	// unterwegs ist, sieht man am Text selbst.
	const installShell = (ctx: any) => {
		if (!ctx?.ui) return;
		currentCtx = ctx;
		ctx.ui.setWorkingVisible(false);
		ctx.ui.setFooter((_tui: any, theme: any, footerData: any) =>
			createFooter(theme, { getCtx: () => currentCtx, footerData }),
		);
	};

	/** Zurück auf pi-Standard: eingebauter Footer, Indikator wieder an. */
	const removeShell = (ctx: any) => {
		if (!ctx?.ui) return;
		ctx.ui.setFooter(undefined);
		ctx.ui.setWorkingVisible(true);
	};

	pi.on("session_start", (_event: any, ctx: any) => {
		if (enabled) installShell(ctx);
		if (globals[DUPLICATE] && !warnedDuplicate) {
			warnedDuplicate = true; // session_start feuert mehrfach, die Warnung nicht
			ctx.ui?.notify?.(
				"quiet-mode ist zweimal geladen (Projekt + global) — /quiet heißt deshalb /quiet:1. Eine der beiden Kopien entfernen.",
				"warning",
			);
		}
	});
	for (const event of ["model_select", "thinking_level_select", "agent_start", "agent_end"]) {
		pi.on(event as any, (_event: any, ctx: any) => {
			currentCtx = ctx;
		});
	}

	pi.registerCommand("quiet", {
		description: "quiet-mode an/aus — Tool-Icons statt Boxen, Thinking auf einen Satz",
		handler: async (_args: string, ctx: any) => {
			enabled = !enabled;
			// Der Rahmen gehört dazu: aus heißt auch eingebauter Footer und
			// sichtbarer Indikator zurück.
			if (enabled) installShell(ctx);
			else removeShell(ctx);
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
