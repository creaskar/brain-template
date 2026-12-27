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
	return errors;
}

function findField(lines: readonly string[], name: string): string {
	const start = `- ${name}:`;
	const line = lines.find((one) => one.startsWith(start));
	return line?.slice(start.length).trim().replaceAll("`", "") ?? "";
}

/** Who gets the answer, since when it waits and the page where it is written. */
function listFieldErrors(root: string, lines: readonly string[]): string[] {
	const errors: string[] = [];
	if (findField(lines, "Asked by") === "") errors.push("`- Asked by:` has to say which role asks");
	const since = findField(lines, "Since");
	if (!DAY.test(since) || Number.isNaN(Date.parse(since))) {
		errors.push("`- Since:` has to be a day, as in 2026-01-31");
	}
	const page = findField(lines, "Waits");
	if (page === "" || !existsSync(join(root, page))) {
		errors.push("`- Waits:` has to name a file of the brain, from its root");
	}
	return errors;
}

function listSectionErrors(root: string, lines: readonly string[]): string[] {
	const isStart = (line: string): boolean => line.trim() === BLOCK_START;
	const start = lines.findIndex((line) => isStart(line));
	if (start === -1) return [];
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
