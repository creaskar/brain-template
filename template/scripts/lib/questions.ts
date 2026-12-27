// `inbox/questions.md` keeps what the brain does not know. A question that only a person of the
// company can answer carries a `question` block, which an application of the team can show with
// buttons. A block nobody can read whole would be left out in silence: `pnpm check` names it.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const QUESTIONS_FILE = "inbox/questions.md";

const BLOCK_START = "```question";
const FENCE = "```";
/** How many lines each key may have. `ask` is the only one a block cannot go without. */
const MAX_LINES: Readonly<Record<string, number>> = {
	ask: 1,
	change: 3,
	advice: 1,
	why: 1,
	option: Number.POSITIVE_INFINITY,
};
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ROLE = /^\d{2} \p{L}[\p{L}\p{N} /&-]{0,39}$/u;
const PAGE = /^[\dA-Za-z][\w./-]*\.md$/;

interface Section {
	title: string;
	/** Of its heading, counted from 1. */
	line: number;
	lines: string[];
}

/** What goes under each heading. A `#` inside a code block is part of it. */
function splitSections(source: string): Section[] {
	const sections: Section[] = [{ title: "the start", line: 1, lines: [] }];
	let isInsideFence = false;
	for (const [index, line] of source.replaceAll("\r\n", "\n").split("\n").entries()) {
		if (line.trimStart().startsWith(FENCE)) isInsideFence = !isInsideFence;
		if (line.startsWith("#") && !isInsideFence) {
			sections.push({ title: line.replace(/^#+\s*/, ""), line: index + 1, lines: [] });
		} else sections.at(-1)?.lines.push(line);
	}
	return sections;
}

/** The key a line starts with. Without one it goes on with the line before. */
function findKey(line: string): string | undefined {
	return /^([^\s:]+):/.exec(line)?.[1];
}

function listKeyErrors(line: string): string[] {
	const key = findKey(line);
	if (key === undefined) return [];
	if (!Object.hasOwn(MAX_LINES, key)) {
		return [`\`${key}\` is not a key of the block (${Object.keys(MAX_LINES).join(", ")})`];
	}
	return line === `${key}:` ? [`\`${key}\` is empty`] : [];
}

function listBlockErrors(block: readonly string[]): string[] {
	const lines = block.map((line) => line.trim()).filter((line) => line !== "");
	if (lines.some((line) => line.includes(FENCE))) {
		return ["the block has to close on a line of its own"];
	}
	const errors = lines.flatMap((line) => listKeyErrors(line));
	const [first] = lines;
	if (first !== undefined && findKey(first) === undefined) {
		errors.push(`the block starts without a key: ${first}`);
	}
	const keys = lines.map((line) => findKey(line));
	if (!keys.includes("ask")) errors.push("the block has no `ask`");
	for (const [key, max] of Object.entries(MAX_LINES)) {
		if (keys.filter((one) => one === key).length > max) {
			errors.push(`\`${key}\` goes at most ${String(max)} time(s)`);
		}
	}
	if (keys.filter((key) => key === "option").length === 1) {
		errors.push("`option` goes once for each answer to choose from: two or more, or none");
	}
	return errors;
}

interface Field {
	name: string;
	error: string;
	/** These lines travel with the answer, so each has one shape and nothing else fits in it. */
	isRight: (value: string, root: string) => boolean;
}

const FIELDS: readonly Field[] = [
	{
		name: "Asked by",
		error: "has to be the number and the name of a role, as in 21 Sales Manager",
		isRight: (value) => ROLE.test(value),
	},
	{
		name: "Since",
		error: "has to be a day, as in 2026-01-31",
		isRight: (value) => DAY.test(value) && !Number.isNaN(Date.parse(value)),
	},
	{
		name: "Waits",
		error: "has to be a document of the brain, from its root, as in 00-company/sales-plan.md",
		isRight: (value, root) =>
			PAGE.test(value) && !value.includes("..") && existsSync(join(root, value)),
	},
];

/** Who gets the answer, since when it waits and the page where it is written. */
function listFieldErrors(root: string, lines: readonly string[]): string[] {
	return FIELDS.flatMap(({ error, isRight, name }) => {
		const start = `- ${name}:`;
		const values = lines
			.filter((line) => line.startsWith(start))
			.map((line) =>
				line
					.slice(start.length)
					.trim()
					.replaceAll(/^`+|`+$/g, ""),
			);
		if (values.length > 1) return [`\`${start}\` goes once`];
		return isRight(values[0] ?? "", root) ? [] : [`\`${start}\` ${error}`];
	});
}

/** One written for a person: it says who asks, or tries to open the block. */
function isForPerson(lines: readonly string[]): boolean {
	return lines.some(
		(line) => line.startsWith("- Asked by:") || /^\s*(?:`{3,}|~{3,})\s*question\b/i.test(line),
	);
}

function listSectionErrors(root: string, lines: readonly string[]): string[] {
	const isStart = (line: string): boolean => line.trim() === BLOCK_START;
	const start = lines.findIndex((line) => isStart(line));
	if (start === -1) {
		return isForPerson(lines)
			? [`it needs its block, which opens with \`${BLOCK_START}\` and nothing else in the line`]
			: [];
	}
	if (lines.filter((line) => isStart(line)).length > 1) {
		return ["one question for each heading: it has more than one block"];
	}
	const inside = lines.slice(start + 1);
	const end = inside.findIndex((line) => line.trim() === FENCE);
	if (end === -1) return ["the block is not closed"];
	return [...listBlockErrors(inside.slice(0, end)), ...listFieldErrors(root, lines)];
}

/** Each question for a person that could not be shown to them. One without a block is not one. */
export function listQuestionErrors(root: string): string[] {
	const file = join(root, QUESTIONS_FILE);
	if (!existsSync(file)) return [];
	return splitSections(readFileSync(file, "utf8")).flatMap(({ line, lines, title }) =>
		listSectionErrors(root, lines).map(
			(error) => `${QUESTIONS_FILE}:${String(line)}: ${title}: ${error}`,
		),
	);
}
