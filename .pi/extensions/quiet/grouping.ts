// Gruppengrenzen und die gemeinsame Icon-Zeile.
//
// Eine Gruppe beginnt mit jeder Assistant-Nachricht. Das erste Tool der Gruppe
// wird Leader und malt die Zeile; alle weiteren rendern auf Höhe 0 (siehe
// index.ts: renderShell "self" plus leerer Container) und melden sich beim
// Leader an, der sich neu malt, sobald ein Symbol dazukommt.
//
// Wichtig: jede Tool-Komponente merkt sich *ihre* Gruppe (in renderer state).
// Würde die Zeile beim Rendern die globale "aktuelle" Gruppe lesen, dann
// verschwände jede ältere Gruppe in dem Moment, in dem die nächste Assistant-
// Nachricht beginnt — ein voller Repaint (Resize, Scrollen) würde den halben
// Verlauf löschen.
//
// Ohne aktive Assistant-Nachricht — etwa beim Wiederherstellen alter Sessions,
// wo kein message_start mehr feuert — wird jede Zeile ihre eigene Gruppe.

export interface Group {
	order: string[];
	icons: Map<string, string>;
	errored: Set<string>;
	invalidators: Map<string, () => void>;
}

function emptyGroup(): Group {
	return { order: [], icons: new Map(), errored: new Set(), invalidators: new Map() };
}

let current: Group = emptyGroup();

export function startGroup(): void {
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

/** Fehler eines Mitglieds vermerken, damit das ✗ in der Zeile erscheint. */
export function markError(group: Group | undefined, toolCallId: string): void {
	if (!group || group.errored.has(toolCallId)) return;
	group.errored.add(toolCallId);
	refreshLeader(group);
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

/** Die Zeile, wie der Leader sie malt. */
export function iconRow(group: Group): string {
	if (group.order.length === 0) return "";
	let row = group.order.map((id) => group.icons.get(id) ?? "·").join(" ");
	if (group.errored.size > 0) row += " ✗";
	return row;
}

/** Nur für Tests und Diagnose. */
export function groupSize(): number {
	return current.order.length;
}
