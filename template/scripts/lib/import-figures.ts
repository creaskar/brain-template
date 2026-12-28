// A price, a percentage or a phone number in the ways that somebody who writes it again would: «42%»
// is also «42 %», and «$1,200» is «$ 1200» and «$1.200,00». It is never part of a longer figure.

/** Spaces and signs that only separate. A currency or a «%» is not one: it says what a figure is. */
const SEPARATOR = String.raw`\s.,:;/+()'’*_\x60~\\\-`;
const ANY_SEPARATOR = `[${SEPARATOR}]*`;
/** What can cut a long figure that was written whole. A dot or a comma, only before a thousand. */
const INSIDE = String.raw`(?:[\s()'’*_\x60~\-]|[.,](?=\d{3}(?!\d)))*`;
const TOKENS = new RegExp(
	String.raw`\d+(?:[${SEPARATOR}]+\d+)*|\p{L}+|[^${SEPARATOR}\p{L}\d]`,
	"gu",
);
/** A shorter figure is not cut by anything: «4 2» is two figures. */
const LONG_FIGURE = 4;
/** «4.2» is not «42», and it is «4,2» in other languages. */
const DECIMALS = /[.,](?=\d{1,2}$)/;
const NO_CENTS = String.raw`(?:[.,]0{1,2}(?!\d))?`;

function toNumberPattern(number: string): string {
	const [whole = "", decimals] = number.split(DECIMALS);
	const groups = whole.split(/\D+/);
	const isLong = groups.join("").length >= LONG_FIGURE;
	const pattern = groups
		.map((digits) => (isLong ? digits.split("").join(INSIDE) : digits))
		.join(ANY_SEPARATOR);
	return pattern + (decimals === undefined ? NO_CENTS : `[.,]${decimals}`);
}

/** What finds a text with figures, already without capitals nor accents, or `null` if it has none. */
export function toFigurePattern(text: string): RegExp | null {
	if (!/\d/.test(text)) return null;
	const tokens = text.match(TOKENS) ?? [];
	const isWord = (token = "") => /^\p{L}/u.test(token);
	const isNumber = (token = "") => /^\d/.test(token);
	const pattern = tokens
		.map((token, index) => {
			if (isNumber(token)) return toNumberPattern(token);
			const literal = token.replaceAll(/[$^|?[\]{}]/g, String.raw`\$&`);
			// Two words are never one.
			return isWord(token) && isWord(tokens[index - 1])
				? String.raw`[^\p{L}\p{N}]+${literal}`
				: literal;
		})
		.join(ANY_SEPARATOR);
	const start = isNumber(tokens[0]) ? String.raw`(?<!\d|\d[.,])` : "";
	const end = isNumber(tokens.at(-1)) ? String.raw`(?!\d|[.,]\d)` : "";
	return new RegExp(start + pattern + end, "u");
}
