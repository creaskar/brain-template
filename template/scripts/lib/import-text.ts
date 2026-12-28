// How `pnpm check:import` looks for a text. A fact is found only whole, so that «20» is not taken for
// said by «2026». A text that was left out is found also without its accents and with other signs
// between its words or figures, as a file name or a bold price has it.
import { posix } from "node:path";
import { toFigurePattern } from "./import-figures.ts";

/** Characters that nobody sees and that would cut a text in two. */
const INVISIBLE = /[\u{AD}\u{200B}-\u{200D}\u{2060}\u{FEFF}]/gu;

/** Without its signs, a shorter text would be in too many places: «C++» is not «c». */
const FEWEST_WORD_CHARACTERS = 6;

/** The HTML entities that somebody writes in a page; one of any other name stays as it is. */
const ENTITIES = new Map(
	Object.entries({
		amp: "&",
		apos: "'",
		bull: "•",
		cent: "¢",
		comma: ",",
		dollar: "$",
		emsp: " ",
		ensp: " ",
		euro: "€",
		gt: ">",
		hyphen: "-",
		lt: "<",
		mdash: "—",
		middot: "·",
		nbsp: " ",
		ndash: "–",
		num: "#",
		percnt: "%",
		period: ".",
		pound: "£",
		quot: '"',
		rsquo: "’",
		shy: "\u{AD}",
		thinsp: " ",
		yen: "¥",
		zwj: "\u{200D}",
		zwnj: "\u{200C}",
	}),
);
const ENTITY =
	/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z])(acute|grave|circ|tilde|uml|cedil)|([a-z]+));/gi;
const MARKS = new Map(
	Object.entries({
		acute: "\u{301}",
		grave: "\u{300}",
		circ: "\u{302}",
		tilde: "\u{303}",
		uml: "\u{308}",
		cedil: "\u{327}",
	}),
);
const LAST_CHARACTER = 0x10_ff_ff;

function decodeEntities(text: string): string {
	return text.replaceAll(
		ENTITY,
		(
			entity: string,
			decimal: string | undefined,
			hex: string | undefined,
			letter: string | undefined,
			mark: string | undefined,
			name: string | undefined,
		) => {
			if (letter && mark) return letter + (MARKS.get(mark.toLowerCase()) ?? "");
			if (name) return ENTITIES.get(name.toLowerCase()) ?? entity;
			const code = hex ? Number.parseInt(hex, 16) : Number(decimal);
			return code <= LAST_CHARACTER ? String.fromCodePoint(code) : entity;
		},
	);
}

/** One form for all: no capitals, one space for any run of spaces and line breaks. */
export function normalizeText(text: string): string {
	return decodeEntities(text)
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

/** The same, without cutting a figure at its dot or comma: «2.90 EUR» does not have «90 EUR». */
function toWordsAndFigures(text: string): string {
	return ` ${text.replaceAll(/(?:(?<!\d)[.,]|[.,](?!\d)|[^\p{L}\p{N}.,])+/gu, " ").trim()} `;
}

/** Says whether a text has a part, reading the text once for all the parts. */
export function createTextFinder(text: string): (part: string) => boolean {
	const plain = stripAccents(text);
	const words = toWords(plain);
	const wordsAndFigures = toWordsAndFigures(plain);
	return (part) => {
		const wanted = stripAccents(part);
		const figure = toFigurePattern(wanted);
		// A figure is not searched as it is written: «42 percent» is in «142 percent», another figure.
		if (figure === null ? plain.includes(wanted) : figure.test(plain)) return true;
		const isFigureAlone = figure !== null && !/\p{L}/u.test(wanted);
		// Its words do not have its sign, and «42» is not «42%».
		if (isFigureAlone && /[\p{Sc}%]/u.test(wanted)) return false;
		const hasFigureInWords = figure !== null && !isFigureAlone;
		const [within, wantedWords] = hasFigureInWords
			? [wordsAndFigures, toWordsAndFigures(wanted)]
			: [words, toWords(wanted)];
		return wantedWords.trim().length >= FEWEST_WORD_CHARACTERS && within.includes(wantedWords);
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
