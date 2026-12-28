// A price, a percentage or a phone number in the ways that somebody who writes it again would: «42%»
// is also «42 %», and «$1,200» is «$ 1200» and «1.200,00 $». It is never part of a longer figure,
// but a phone number is also found after its prefix.

/** Spaces and signs that only separate. A currency or a «%» is not one: it says what a figure is. */
const SEPARATOR = String.raw`\s.,:;/|+()[\]"'‘’“”«»·•*_\x60~\\\p{Pd}`;
const ANY_SEPARATOR = `[${SEPARATOR}]*`;
/** What can cut a long figure that was written whole. A dot or a comma, only before a thousand. */
const INSIDE = String.raw`(?:[\s()'’*_\x60~\p{Pd}]|[.,](?=\d{3}(?!\d)))*`;
const TOKENS = new RegExp(
	String.raw`\d+(?:[${SEPARATOR}]+\d+)*|\p{L}+|[^${SEPARATOR}\p{L}\d]`,
	"gu",
);
/** A shorter figure is not cut by anything: «4 2» is two figures. */
const LONG_FIGURE = 4;
/** With so many digits and no sign, a figure is a phone number, or as hard to repeat by chance. */
const PHONE = 7;
/** «4.2» is not «42», and it is «4,2» in other languages. */
const DECIMALS = /[.,](?=\d{1,2}$)/;
const NO_CENTS = String.raw`(?:[.,]0{1,2}(?!\d))?`;
const CURRENCY_CODES = new Set(
	Intl.supportedValuesOf("currency").map((code) => code.toLowerCase()),
);

const isNumber = (token = "") => /^\d/.test(token);
const isWord = (token = "") => /^\p{L}/u.test(token);
const isCurrency = (token = "") => /^\p{Sc}$/u.test(token) || CURRENCY_CODES.has(token);

function countDigits(text: string): number {
	return text.replaceAll(/\D/g, "").length;
}

/** What cannot go before a figure and after it. Without a sign, a dot may join it to its prefix. */
function findLimits(number: string, hasSign: boolean): [before: string, after: string] {
	if (hasSign || countDigits(number) < LONG_FIGURE) {
		return [String.raw`(?<!\d|\d[.,])`, String.raw`(?!\d|[.,]\d)`];
	}
	return [countDigits(number) < PHONE ? String.raw`(?<!\d)` : "", String.raw`(?!\d)`];
}

function toNumberPattern(number: string, hasSign: boolean): string {
	const [whole = "", decimals] = number.split(DECIMALS);
	const isLong = countDigits(whole) >= LONG_FIGURE;
	const pattern = whole
		.split(/\D+/)
		.map((digits) => (isLong ? digits.split("").join(INSIDE) : digits))
		.join(ANY_SEPARATOR);
	const [before, after] = findLimits(number, hasSign);
	return before + pattern + (decimals === undefined ? NO_CENTS : `[.,]${decimals}`) + after;
}

/** What finds a text with figures, already without capitals nor accents, or `null` if it has none. */
export function toFigurePattern(text: string): RegExp | null {
	if (!/\d/.test(text)) return null;
	const tokens = text.match(TOKENS) ?? [];
	const toPattern = (token: string) =>
		isNumber(token)
			? toNumberPattern(token, tokens.length > 1)
			: token.replaceAll(/[$^|?[\]{}]/g, String.raw`\$&`);
	const patterns: string[] = [];
	for (let index = 0; index < tokens.length; index += 1) {
		const token = tokens[index] ?? "";
		const next = tokens[index + 1] ?? "";
		const pattern = toPattern(token);
		if ((isCurrency(token) && isNumber(next)) || (isNumber(token) && isCurrency(next))) {
			// Each language writes the currency on its side.
			const [one, other] = [pattern, toPattern(next)];
			patterns.push(`(?:${one}${ANY_SEPARATOR}${other}|${other}${ANY_SEPARATOR}${one})`);
			index += 1;
		} else if (isWord(token) && isWord(tokens[index - 1])) {
			// Two words are never one.
			patterns.push(String.raw`[^\p{L}\p{N}]+${pattern}`);
		} else {
			patterns.push(pattern);
		}
	}
	return new RegExp(patterns.join(ANY_SEPARATOR), "u");
}
