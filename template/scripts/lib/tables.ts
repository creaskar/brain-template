// No row of a Markdown table is wider than `MAX_TABLE_ROW_CHARS`. Prettier aligns every column to
// its longest cell, so one cell with a sentence stretches every row of the table: in an editor it
// wraps into lines nobody can follow, and rendered it squeezes the other columns. A table holds
// short data (a name, a path, a value); what needs a sentence goes in a list under a heading.

/** Prettier's line width (100) plus a margin for a table of short columns. */
export const MAX_TABLE_ROW_CHARS = 120;

const FENCE = /^\s*(```|~~~)/;
const TABLE_ROW = /^\s*\|/;
// A generated block (the product table) is written compact, without the padding that stretches a
// table, and its shape belongs to the script that writes it.
const GENERATED_START = /<!-- generated:[\w-]+:start -->/;
const GENERATED_END = /<!-- generated:[\w-]+:end -->/;

/** Each table of `source`, outside code blocks, whose widest row passes the limit, on its header line. */
export function listWideTables(rel: string, source: string): string[] {
	const errors: string[] = [];
	let header = 0;
	let widest = 0;
	let insideFence = false;
	let insideGenerated = false;
	const close = (): void => {
		if (header > 0 && widest > MAX_TABLE_ROW_CHARS) {
			errors.push(
				`${rel}:${String(header)}: a table row has ${String(widest)} characters (at most ${String(MAX_TABLE_ROW_CHARS)}); shorten its cells or turn the long column into a list`,
			);
		}
		header = 0;
		widest = 0;
	};
	for (const [index, line] of source.split("\n").entries()) {
		if (FENCE.test(line)) insideFence = !insideFence;
		if (GENERATED_START.test(line)) insideGenerated = true;
		if (GENERATED_END.test(line)) insideGenerated = false;
		if (insideFence || insideGenerated || !TABLE_ROW.test(line)) {
			close();
			continue;
		}
		if (header === 0) header = index + 1;
		// By characters, not bytes: an accent takes one column in the editor.
		widest = Math.max(widest, Array.from(line.trimEnd()).length);
	}
	close();
	return errors;
}
