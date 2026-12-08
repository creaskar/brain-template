import { describe, expect, it } from "vitest";
import { listWideTables, MAX_TABLE_ROW_CHARS } from "../template/scripts/lib/tables.ts";

const row = (width: number): string => `| ${"x".repeat(width - 4)} |`;

describe("listWideTables", () => {
	it("accepts tables whose rows fit", () => {
		const source = `# Title\n\n${row(40)}\n${row(MAX_TABLE_ROW_CHARS)}\n`;
		expect(listWideTables("a.md", source)).toEqual([]);
	});

	it("names a wide table on its header line, once", () => {
		const source = `# Title\n\n${row(40)}\n${row(200)}\n${row(300)}\n\nText.\n`;
		expect(listWideTables("a.md", source)).toEqual([
			expect.stringMatching(/^a\.md:3: a table row has 300 characters/),
		]);
	});

	it("counts an accented letter as one character", () => {
		const source = `| ${"é".repeat(MAX_TABLE_ROW_CHARS - 4)} |\n`;
		expect(listWideTables("a.md", source)).toEqual([]);
	});

	it("leaves a generated block to the script that writes it", () => {
		const source = `<!-- generated:catalog:start -->\n${row(300)}\n<!-- generated:catalog:end -->\n`;
		expect(listWideTables("a.md", source)).toEqual([]);
		expect(listWideTables("a.md", `${source}\n${row(300)}\n`)).toHaveLength(1);
	});

	it("ignores a table inside a code block", () => {
		expect(listWideTables("a.md", `\`\`\`markdown\n${row(300)}\n\`\`\`\n`)).toEqual([]);
	});
});
