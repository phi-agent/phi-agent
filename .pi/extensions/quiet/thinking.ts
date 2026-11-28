// Thinking auf eine kurze Vorschau.
//
// Läuft als Markdown-Transformer auf der Fläche "assistant-thinking", also bei
// jedem Streaming-Delta. Deshalb billig und ohne Zustand: derselbe Eingabetext
// ergibt denselben Ausgabetext, und wächst der Text, wächst die Vorschau mit.
//
// Voraussetzung: hideThinkingBlock: false in den pi-Settings. Mit true rendert
// pi gar nichts, dann hat dieser Transformer nichts zu tun.

import { THINKING_ICON } from "./icons.ts";

/** Wie viele Zeilen Vorschau stehen bleiben. */
export const PREVIEW_LINES = 2;
const LINES = PREVIEW_LINES;

/**
 * Kürzt Thinking auf etwa `LINES` Zeilen.
 *
 * Gerechnet wird in Zeichen, nicht in Zeilen: der Transformer bekommt die
 * verfügbare Breite, pi bricht den zurückgegebenen Text selbst um. Deshalb
 * `LINES * availableWidth` Zeichen als Budget, gekappt an der letzten
 * Wortgrenze — so landet die Vorschau bei der gewünschten Zeilenzahl.
 */
export function trimThinking(markdown: string, availableWidth = 100): string {
	// Codeblöcke raus, sonst frisst ein Fence die halbe Vorschau.
	const flat = markdown
		.replace(/```[\s\S]*?```/g, " ")
		.replace(/\s+/g, " ")
		.trim();

	if (!flat) return "";

	const prefix = `${THINKING_ICON} `;
	const width = Math.max(20, availableWidth);
	const budget = Math.max(width, LINES * width - prefix.length);

	if (flat.length <= budget) return prefix + flat;

	const cut = flat.slice(0, budget);
	const lastSpace = cut.lastIndexOf(" ");
	const body = (lastSpace > budget * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd();
	return `${prefix}${body}…`;
}
