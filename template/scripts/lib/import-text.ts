// How `pnpm check:import` looks for a text. A fact is found only whole, so that «20» is not taken for
// said by «2026». A text that was left out is found also without its accents and with other signs
// between its words, as a file name or a bold figure has it.
import { posix } from "node:path";

/** Characters that nobody sees and that would cut a text in two. */
const INVISIBLE = /[\u{AD}\u{200B}-\u{200D}\u{2060}\u{FEFF}]/gu;

/** Without its signs, a shorter text would be in too many places: «42%» is not «42». */
const FEWEST_WORD_CHARACTERS = 6;

/** One form for all: no capitals, one space for any run of spaces and line breaks. */
export function normalizeText(text: string): string {
	return text
		.normalize("NFKC")
		.replaceAll(INVISIBLE, "")
		.toLowerCase()
		.replaceAll(/\s+/g, " ")
		.trim();
}

function stripAccents(text: string): string {
	return normalizeText(text).normalize("NFKD").replaceAll(/\p{M}/gu, "");
}

/** Only its letters and figures, each word between spaces. */
function toWords(text: string): string {
	return ` ${text.replaceAll(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
}

/** Says whether a text has a part, reading the text once for all the parts. */
export function createTextFinder(text: string): (part: string) => boolean {
	const plain = stripAccents(text);
	const words = toWords(plain);
	return (part) => {
		const wanted = stripAccents(part);
		if (plain.includes(wanted)) return true;
		const wantedWords = toWords(wanted);
		return wantedWords.trim().length >= FEWEST_WORD_CHARACTERS && words.includes(wantedWords);
	};
}

export function includesText(text: string, part: string): boolean {
	return createTextFinder(text)(part);
}

/** Whether `text` says `fact` and not a longer word or figure that holds it. */
export function statesFact(text: string, fact: string): boolean {
	const wanted = normalizeText(fact);
	// «20» is not in «2026», in «1,020» nor in «16:20».
	const start = /^[\p{L}\p{N}]/u.test(wanted) ? String.raw`(?<![\p{L}\p{N}\p{M}]|\p{N}[.,:])` : "";
	const end = /[\p{L}\p{N}\p{M}]$/u.test(wanted)
		? String.raw`(?![\p{L}\p{N}\p{M}]|[.,:]\p{N})`
		: "";
	const literal = wanted.replaceAll(/[$()*+./?[\\\]^{|}]/g, String.raw`\$&`);
	return new RegExp(`${start}${literal}${end}`, "u").test(normalizeText(text));
}

/** A path for a message. If it holds a text that was left out, only the folder that does not. */
export function describePath(path: string, leftOut: readonly string[]): string {
	let shown = path;
	while (shown !== "." && leftOut.some((part) => includesText(shown, part))) {
		shown = posix.dirname(shown);
	}
	if (shown === path) return path;
	return shown === "." ? "a file" : `a file in ${shown}/`;
}
