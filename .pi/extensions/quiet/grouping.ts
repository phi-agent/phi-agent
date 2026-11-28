// Gruppengrenzen und die gemeinsame Icon-Zeile.
//
// Eine Gruppe ist eine Zeile mit Symbolen. Das erste Tool der Gruppe wird
// Leader und malt die Zeile; alle weiteren rendern auf Höhe 0 (siehe index.ts:
// renderShell "self" plus leerer Container) und melden sich beim Leader an.
//
// Wann beginnt eine neue Gruppe? Naiv "pro Assistant-Nachricht" reicht nicht:
// ein Modell, das eine Antwort ohne Thinking in Einzel-Tool-Aufrufen abarbeitet,
// erzeugt dann eine Nachricht pro Tool — und die Symbole stehen untereinander
// statt nebeneinander. Deshalb werden Nachrichten, die NUR Tool-Aufrufe
// enthalten, in die vorige Gruppe eingeschmolzen. Sobald Thinking oder Text
// dabei ist, beginnt eine neue Zeile: denken -> Symbole -> denken -> Symbole.
//
// Wichtig: jede Tool-Komponente merkt sich *ihre* Gruppe (im Renderer-State).
// Würde die Zeile beim Rendern die globale "aktuelle" Gruppe lesen, verschwänden
// ältere Gruppen beim nächsten Repaint.

export interface Group {
	order: string[];
	icons: Map<string, string>;
	errored: Set<string>;
	invalidators: Map<string, () => void>;
	/** Gesetzt, wenn diese Gruppe in eine frühere eingeschmolzen wurde. */
	mergedInto?: Group;
}

function emptyGroup(): Group {
	return { order: [], icons: new Map(), errored: new Set(), invalidators: new Map() };
}

let current: Group = emptyGroup();
/** Die letzte Gruppe mit Inhalt — Ziel beim Einschmelzen. */
let lastFilled: Group | undefined;

/** Neue Assistant-Nachricht: die vorige Gruppe bleibt als Merge-Ziel erhalten. */
export function startGroup(): void {
	if (current.order.length > 0) lastFilled = current.mergedInto ?? current;
	current = emptyGroup();
}

/** Neuer Turn: hart zurücksetzen, über Turn-Grenzen wird nie verschmolzen. */
export function startTurn(): void {
	lastFilled = undefined;
	current = emptyGroup();
}

/**
 * Meldet ein Tool in der aktuellen Gruppe an.
 * @returns die Gruppe (für den Renderer-State) und ob dieses Tool der Leader ist.
 */
export function join(
	toolCallId: string,
	icon: string,
	invalidate: () => void,
): { group: Group; isLeader: boolean } {
	if (!current.icons.has(toolCallId)) {
		const isFirst = current.order.length === 0;
		current.order.push(toolCallId);
		current.icons.set(toolCallId, icon);
		current.invalidators.set(toolCallId, invalidate);
		if (!isFirst) refreshLeader(current);
	}
	return { group: current, isLeader: current.order[0] === toolCallId };
}

/**
 * Ende einer Assistant-Nachricht.
 *
 * - Nachricht mit Tool-Aufrufen, ohne Thinking/Text: die Symbole gehören zur
 *   Zeile darüber (Modell arbeitet Tool für Tool ab) -> einschmelzen.
 * - Nachricht mit Thinking/Text und ohne Tools: das ist eine Trennlinie.
 *   Das Merge-Ziel wird verworfen, sonst würden Symbole einer späteren
 *   Nachricht über der Denk-Zeile landen.
 * - Nachricht mit Thinking/Text und Tools: die eigene Gruppe bleibt bestehen
 *   und wird beim nächsten startGroup zum Ziel.
 */
export function endAssistantMessage(hadProse: boolean): boolean {
	if (current.order.length === 0) {
		if (hadProse) lastFilled = undefined;
		return false;
	}
	if (hadProse) return false;
	return mergeCurrentIntoPrevious();
}

/**
 * Schmilzt die aktuelle Gruppe in die vorige ein. Wird gerufen, wenn eine
 * Assistant-Nachricht nur Tool-Aufrufe enthielt — dann gehört sie optisch zur
 * Zeile darüber, statt eine eigene zu öffnen.
 */
export function mergeCurrentIntoPrevious(): boolean {
	const target = lastFilled;
	if (!target || target.mergedInto || current.order.length === 0 || current === target) return false;

	for (const id of current.order) {
		target.order.push(id);
		const icon = current.icons.get(id);
		if (icon) target.icons.set(id, icon);
		const invalidate = current.invalidators.get(id);
		if (invalidate) target.invalidators.set(id, invalidate);
	}
	for (const id of current.errored) target.errored.add(id);

	current.mergedInto = target;
	lastFilled = target;

	// Ziel neu malen (mehr Symbole) und die geschluckte Gruppe leeren.
	refreshLeader(target);
	refreshLeader(current);
	return true;
}

/** Fehler eines Mitglieds vermerken, damit das ✗ in der Zeile erscheint. */
export function markError(group: Group | undefined, toolCallId: string): void {
	if (!group || group.errored.has(toolCallId)) return;
	group.errored.add(toolCallId);
	refreshLeader(group.mergedInto ?? group);
}

/**
 * Leader neu zeichnen lassen. Über queueMicrotask, weil der Aufruf aus dem
 * updateDisplay eines *anderen* Tool-Components kommt: synchron würde er in
 * denselben Durchlauf zurücklaufen.
 */
function refreshLeader(group: Group): void {
	const leader = group.order[0];
	if (!leader) return;
	const invalidate = group.invalidators.get(leader);
	if (invalidate) queueMicrotask(invalidate);
}

/** Die Zeile, wie der Leader sie malt. Leer, wenn die Gruppe eingeschmolzen wurde. */
export function iconRow(group: Group): string {
	if (group.mergedInto) return "";
	if (group.order.length === 0) return "";
	let row = group.order.map((id) => group.icons.get(id) ?? "·").join(" ");
	if (group.errored.size > 0) row += " ✗";
	return row;
}

/** Nur für Tests und Diagnose. */
export function groupSize(): number {
	return current.order.length;
}
