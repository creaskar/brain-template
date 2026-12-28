// The list of `/brain-import`: what a person approved to bring into the brain, and what stays out.
// Its errors name an item and a key, never a value: the list holds the texts that were left out.
import { posix } from "node:path";
import { parseDocument } from "yaml";
import { normalizeText } from "./import-text.ts";
import { QUESTIONS_FILE } from "./questions.ts";

export const IMPORT_LIST = "inbox/import.yaml";

export interface ImportItem {
	id: number;
	/** Each file it comes from: in `inbox/`, or in another brain. */
	from: string[];
	decision: "move" | "ask" | "leave";
	/** The page that has to say it; for `leave`, none. */
	to: string | null;
	/** Texts that page says. */
	find: string[];
	/** Texts that appear nowhere in the brain. */
	never: string[];
}

export interface ImportList {
	base: string;
	items: ImportItem[];
}

const LIST_KEYS = new Set(["base", "owner_approved_by", "approved_by", "items"]);
const ITEM_KEYS = new Set([
	"id",
	"from",
	"fact",
	"decision",
	"to",
	"find",
	"reason",
	"owner_only",
	"never",
]);
const COMMIT = /^[\da-f]{7,64}$/;
const PAGE = /^\d{2}-[\w-]+\/(?:[\w-][\w.-]*\/)*[\w-][\w.-]*\.(?:md|json|ya?ml)$/;
/** What a program or an agent obeys, though it is in a numbered folder. */
const NOT_A_PAGE = /(?:^|\/)(?:AGENTS\.md|CLAUDE(?:\.local)?\.md)$|^00-company\/access\.ya?ml$/i;

type Fields = Record<string, unknown>;

function isFields(value: unknown): value is Fields {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
	return typeof value === "string" && normalizeText(value) !== "";
}

/** The texts of a key, or `null` when it holds anything else: YAML reads `0100` as a number. */
function readTexts(value: unknown): string[] | null {
	if (value === undefined) return [];
	if (!Array.isArray(value)) return null;
	const texts = value.filter((one) => isText(one));
	return texts.length === value.length ? texts : null;
}

export function isPage(path: string): boolean {
	return PAGE.test(path) && !NOT_A_PAGE.test(path);
}

export function isFromInbox(path: string): boolean {
	return path.startsWith("inbox/");
}

function readSources(value: unknown): string[] | null {
	const sources = readTexts(typeof value === "string" ? [value] : value);
	if (!sources || sources.length === 0) return null;
	if (sources.some((source) => source.includes(", "))) return null;
	return sources.map((source) => posix.normalize(source.replaceAll("\\", "/")));
}

function readDecision(value: unknown): ImportItem["decision"] | null {
	return value === "move" || value === "ask" || value === "leave" ? value : null;
}

/** What the decision of an item asks of its other keys. */
function listDecisionErrors(fields: Fields, item: ImportItem): string[] {
	const errors: string[] = [];
	if (item.decision === "leave") {
		if (item.never.length === 0) errors.push("needs `never`");
	} else {
		if (item.find.length === 0) errors.push("needs `find`");
		if (fields.owner_only === true) {
			errors.push("is `owner_only`, so its `decision` can only be `leave`");
		}
	}
	if (item.decision === "move" && !isPage(item.to ?? "")) {
		errors.push(
			"needs a `to` that is a page of the numbered folders, and not one that a program or an agent obeys",
		);
	}
	return errors;
}

/** What each key of an item has to hold, whatever its decision. */
const KEY_RULES: readonly { holds: (fields: Fields) => boolean; error: string }[] = [
	{
		holds: (fields) => Object.keys(fields).every((key) => ITEM_KEYS.has(key)),
		error: `has a key that is none of ${[...ITEM_KEYS].join(", ")}`,
	},
	{ holds: ({ id }) => Number.isSafeInteger(id), error: "needs an `id` that is a number" },
	{
		holds: ({ from }) => readSources(from) !== null,
		error: "needs `from`, a list with every file it comes from",
	},
	{
		holds: ({ find }) => readTexts(find) !== null,
		error: "`find` has to be a list of texts, each one in quotes",
	},
	{
		holds: ({ never }) => readTexts(never) !== null,
		error: "`never` has to be a list of texts, each one in quotes",
	},
	{
		holds: ({ decision }) => readDecision(decision) !== null,
		error: "`decision` has to be move, ask or leave",
	},
	{
		holds: ({ owner_only: ownerOnly }) => ownerOnly === undefined || typeof ownerOnly === "boolean",
		error: "`owner_only` has to be true or false",
	},
];

function resolvePage(fields: Fields, decision: ImportItem["decision"]): string | null {
	if (decision === "ask") return QUESTIONS_FILE;
	return decision === "move" && typeof fields.to === "string" ? fields.to : null;
}

function parseItem(
	value: unknown,
	position: number,
): { item: ImportItem | null; errors: string[] } {
	const place = `item in place ${String(position)}`;
	if (!isFields(value)) return { item: null, errors: [`${place}: is not an item`] };
	const id = Number(value.id);
	const name = Number.isSafeInteger(value.id) ? `item ${String(id)}` : place;
	const errors = KEY_RULES.filter(({ holds }) => !holds(value)).map(({ error }) => error);
	const decision = readDecision(value.decision);
	const from = readSources(value.from);
	let item: ImportItem | null = null;
	if (errors.length === 0 && decision && from) {
		const [find = [], never = []] = [value.find, value.never].map(
			(texts) => readTexts(texts) ?? [],
		);
		item = { id, from, decision, to: resolvePage(value, decision), find, never };
		errors.push(...listDecisionErrors(value, item));
	}
	return { item, errors: errors.map((error) => `${name}: ${error}`) };
}

function listApprovalErrors(fields: Fields, items: readonly ImportItem[]): string[] {
	const errors: string[] = [];
	if (!isText(fields.approved_by)) {
		errors.push("`approved_by` is empty: this company has not approved the list");
	}
	const comesFromOther = items.some(({ from }) => from.some((source) => !isFromInbox(source)));
	if (comesFromOther && !isText(fields.owner_approved_by)) {
		errors.push(
			"`owner_approved_by` is empty: an item comes from another brain, and its owner has not approved the list",
		);
	}
	return errors;
}

/** The list, or what stops it from being one. */
export function parseImportList(source: string): { list: ImportList | null; errors: string[] } {
	const document = parseDocument(source);
	const [mistake] = document.errors;
	if (mistake) {
		// The message of the parser quotes the line, which may be a text that was left out.
		const line = mistake.linePos?.[0].line;
		const place = line === undefined ? "" : `, at line ${String(line)}`;
		return { list: null, errors: [`is not valid YAML${place}`] };
	}
	let fields: unknown;
	try {
		fields = document.toJS();
	} catch {
		// Without its quotes, a text that starts with `*` is read as a link to another one.
		return { list: null, errors: ["is not valid YAML: every text goes in quotes"] };
	}
	if (!isFields(fields)) return { list: null, errors: ["is empty"] };
	const { base } = fields;
	const errors: string[] = [];
	if (Object.keys(fields).some((key) => !LIST_KEYS.has(key))) {
		errors.push(`it has a key that is none of ${[...LIST_KEYS].join(", ")}`);
	}
	const isCommit = typeof base === "string" && COMMIT.test(base);
	if (!isCommit) errors.push("`base` has to be the id of a commit, in quotes");
	const values = Array.isArray(fields.items) ? (fields.items as unknown[]) : [];
	if (values.length === 0) errors.push("it has no items");
	const parsed = values.map((value, index) => parseItem(value, index + 1));
	const items = parsed.flatMap(({ item }) => (item ? [item] : []));
	errors.push(...parsed.flatMap((one) => one.errors), ...listApprovalErrors(fields, items));
	const ids = items.map(({ id }) => id);
	const repeated = new Set(ids.filter((id, index) => ids.indexOf(id) !== index));
	for (const id of repeated) errors.push(`item ${id}: another item has the same \`id\``);
	return { list: isCommit && errors.length === 0 ? { base, items } : null, errors };
}
