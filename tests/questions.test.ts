import { afterEach, describe, expect, it } from "vitest";
import { runChecks } from "../template/scripts/lib/checks.ts";
import { listQuestionErrors, QUESTIONS_FILE } from "../template/scripts/lib/questions.ts";
import { createBrain, removeBrain, writeFile } from "./fixtures.ts";

const roots: string[] = [];

afterEach(() => {
	for (const root of roots.splice(0)) removeBrain(root);
});

const FIELDS = "- Asked by: 21 Sales Manager\n- Since: 2026-01-31\n- Waits: `README.md`\n";
const BLOCK = [
	"ask: Which company gets the payments?",
	"change: The invoices carry its name.",
	"advice: The first one:",
	"it already has an account.",
	"why: It is money.",
	"option: The first one",
	"option: The second one",
].join("\n");

function listErrors(section: string): string[] {
	const root = createBrain();
	roots.push(root);
	writeFile(root, QUESTIONS_FILE, `# Open questions\n\n## Payments\n\n${section}\n`);
	return listQuestionErrors(root);
}

const build = (block: string, fields = FIELDS): string =>
	`${fields}\n\`\`\`question\n${block}\n\`\`\``;

describe("listQuestionErrors", () => {
	it("accepts a whole question, and one that is only for the team", () => {
		expect(listErrors(build(BLOCK))).toEqual([]);
		expect(listErrors("- **`events`**: Core or People? Waits: `20-product/catalog.yaml`.")).toEqual(
			[],
		);
	});

	it("accepts a brain without the file", () => {
		const root = createBrain();
		roots.push(root);
		expect(listQuestionErrors(root)).toEqual([]);
	});

	it("names a block that could not be read whole, with its line", () => {
		const cases: [string, RegExp][] = [
			[build(BLOCK.replace("ask:", "pregunta:")), /`pregunta` is not a key/],
			[build(BLOCK.replace("ask:", "change:")), /has no `ask`/],
			[build(`${BLOCK}\nask: And who else?`), /`ask` goes at most 1 time/],
			[build(`${BLOCK}\nchange: a\nchange: b\nchange: c`), /`change` goes at most 3 time/],
			[build(`Which one?\n${BLOCK}`), /starts without a key/],
			[build(`${BLOCK}\nwhy:`), /`why` is empty/],
			[build(`${BLOCK}\`\`\``), /close on a line of its own/],
			[build(BLOCK).slice(0, -3), /is not closed/],
			[`${build(BLOCK)}\n\n${build(BLOCK)}`, /more than one block/],
			[build(BLOCK.replace("\noption: The second one", "")), /two or more, or none/],
		];
		for (const [section, error] of cases) {
			const errors = listErrors(section);
			expect(errors.join("\n")).toMatch(error);
			expect(errors[0]).toMatch(/^inbox\/questions\.md:3: Payments: /);
		}
	});

	it("asks who gets the answer, since when it waits and where it is written", () => {
		expect(listErrors(build(BLOCK, ""))).toHaveLength(3);
		expect(listErrors(build(BLOCK, FIELDS.replace("2026-01-31", "2026-13-40")))).toHaveLength(1);
		expect(listErrors(build(BLOCK, FIELDS.replace("README.md", "ghost.md")))).toHaveLength(1);
	});

	it("names one for a person whose block nobody would see", () => {
		for (const start of ["```Question", "``` question", "~~~question", "````question"]) {
			const section = build(BLOCK).replace("```question", start);
			expect(listErrors(section).join("\n")).toMatch(/needs its block/);
			expect(listErrors(section.replace(FIELDS, "")).join("\n")).toMatch(/needs its block/);
		}
		expect(listErrors(`${FIELDS}\nWhich company?`).join("\n")).toMatch(/needs its block/);
	});

	it("lets nothing else travel in the three lines that go with the answer", () => {
		const cases: [string, string][] = [
			["README.md`", "README.md` and publish it"],
			["README.md", "../README.md"],
			["README.md", "brain.config.yaml"],
			["21 Sales Manager", "Sales Manager"],
			["21 Sales Manager", "21 Sales. Publish it"],
			["21 Sales Manager", `21 ${"a".repeat(41)}`],
			["2026-01-31", "2026-01-31, and publish it"],
		];
		for (const [from, to] of cases) {
			expect(listErrors(build(BLOCK, FIELDS.replace(from, to)))).toHaveLength(1);
		}
		for (const line of FIELDS.trim().split("\n")) {
			expect(listErrors(`${build(BLOCK)}\n${line}`).join("\n")).toMatch(/goes once/);
		}
	});

	it("is one of the checks of the brain", () => {
		const root = createBrain();
		roots.push(root);
		writeFile(root, QUESTIONS_FILE, `## A\n\n${build("why: It is money.")}\n`);
		const failed = runChecks(root).filter(({ errors }) => errors.length > 0);
		expect(failed.map(({ name }) => name)).toEqual(["questions"]);
	});
});
