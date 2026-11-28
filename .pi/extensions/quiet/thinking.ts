// Thinking auf einen Satz.
//
// Läuft als Markdown-Transformer auf der Fläche "assistant-thinking", also bei
// jedem Streaming-Delta. Deshalb billig und ohne Zustand: derselbe Eingabetext
// ergibt denselben Ausgabetext, und wächst der Text, wächst der Satz mit.
//
// Voraussetzung: hideThinkingBlock: false in den pi-Settings. Mit true rendert
// pi gar nichts, dann hat dieser Transformer nichts zu tun.

import { THINKING_ICON } from "./icons.ts";

const LIMIT = 120;

export function trimThinking(markdown: string): string {
	// Codeblöcke raus, sonst landet ein Fence als "Satz" in der Zeile.
	const flat = markdown
		.replace(/```[\s\S]*?```/g, " ")
		.replace(/\s+/g, " ")
		.trim();

	if (!flat) return "";

	const sentence = flat.match(/^(.{1,}?[.!?…])(?:\s|$)/);
	let first = sentence ? sentence[1] : flat;
	const rest = sentence ? flat.slice(sentence[0].length) : "";

	let truncated = rest.trim().length > 0;
	if (first.length > LIMIT) {
		const cut = first.slice(0, LIMIT);
		const lastSpace = cut.lastIndexOf(" ");
		first = (lastSpace > LIMIT * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd();
		truncated = true;
	}

	return `${THINKING_ICON} ${first}${truncated ? "…" : ""}`;
}
