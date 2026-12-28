// A price, a percentage or a phone number in the ways that somebody who writes it again would: «42%»
// is also «42 %», and «$1,200» is «$ 1200» and «1.200,00 $». It is never part of a longer figure,
// but a phone number is also found after its prefix.

/** Spaces and signs that only separate. A currency or a «%» is not one: it says what a figure is. */
const SEPARATOR = String.raw`\s=<>.,:;/|+()[\]"'‘’“”«»·•*_\x60~\\\p{Pd}`;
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

/** What says what a figure is: a currency or another sign, only words, or nothing. */
type FigureUnit = "sign" | "words" | "none";

function resolveFigureUnit(tokens: readonly string[]): FigureUnit {
	if (tokens.length === 1) return "none";
	if (!tokens.some((token) => isWord(token))) return "sign";
	return tokens.some((token) => token === "%" || isCurrency(token)) ? "sign" : "words";
}

/** What cannot go before a figure and after it. Without a sign, a dot may join it to its prefix. */
function findLimits(number: string, unit: FigureUnit): [before: string, after: string] {
	const digits = countDigits(number);
	const [before, after] = [String.raw`(?<!\d|\d[.,])`, String.raw`(?!\d|[.,]\d)`];
	if (unit === "sign") return [before, after];
	// «42 percent» is not in «1.42 percent», and «server 10.0.0» is in «server 10.0.0.5».
	if (unit === "words") return [digits < PHONE ? before : "", String.raw`(?!\d)`];
	if (digits < LONG_FIGURE) return [before, after];
	return [digits < PHONE ? String.raw`(?<!\d)` : "", String.raw`(?!\d)`];
}

function toNumberPattern(number: string, unit: FigureUnit): string {
	const [before, after] = findLimits(number, unit);
	if (unit !== "sign" && countDigits(number) >= PHONE) {
		// Each country, and each person, cuts a phone number in other places.
		return before + number.replaceAll(/\D/g, "").split("").join(ANY_SEPARATOR) + after;
	}
	const [whole = "", cents] = number.split(DECIMALS);
	// «$1,200.00» is also «$1,200».
	const decimals = unit === "sign" && /^0+$/.test(cents ?? "") ? undefined : cents;
	const isLong = countDigits(whole) >= LONG_FIGURE;
	const pattern = whole
		.split(/\D+/)
		.map((digits) => (isLong ? digits.split("").join(INSIDE) : digits))
		.join(ANY_SEPARATOR);
	return before + pattern + (decimals === undefined ? NO_CENTS : `[.,]${decimals}`) + after;
}

/** What finds a text with figures, already without capitals nor accents, or `null` if it has none. */
export function toFigurePattern(text: string): RegExp | null {
	if (!/\d/.test(text)) return null;
	const tokens = text.match(TOKENS) ?? [];
	const unit = resolveFigureUnit(tokens);
	const toPattern = (token: string) =>
		isNumber(token)
			? toNumberPattern(token, unit)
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
