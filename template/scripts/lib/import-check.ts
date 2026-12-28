// Whether a brain received what a person approved, and nothing that was left out. When it cannot
// tell, it fails. No message shows a text that was left out, nor a path that holds one: only the
// number of its item.
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import { join } from "node:path";
import {
	createGitReader,
	decodeText,
	describeCommit,
	findBaseError,
	findCommit,
	type GitReader,
	listChangedFiles,
	listFiles,
	listRefNames,
	readWrittenTexts,
	UnreadableError,
} from "./import-history.ts";
import {
	IMPORT_LIST,
	type ImportItem,
	type ImportList,
	isFromInbox,
	parseImportList,
} from "./import-list.ts";
import { createTextFinder, describePath, includesText, statesFact } from "./import-text.ts";
import { splitFrontmatter } from "./markdown.ts";
import { QUESTIONS_FILE } from "./questions.ts";
import { listDeliveredFiles, TEMPLATE_FILES } from "./template-files.ts";

export interface ImportCheck {
	errors: string[];
	/** What was compared, for the person who reads the result. */
	notes: string[];
}

/** What is in `inbox/` and is not material. */
const NOT_MATERIAL = new Set(["inbox/README.md", QUESTIONS_FILE, IMPORT_LIST]);
/** Its README in another language, which is material unless git keeps it. */
const INBOX_TRANSLATION = /^inbox\/README\.[a-z]{2}\.md$/;
/** What the system leaves in any folder. */
const SYSTEM_FILE = /(?:^|\/)(?:\.DS_Store|Thumbs\.db)$/;
/** What `pnpm generate` and the release notes change in any import. */
const ALWAYS_ALLOWED = ["CHANGELOG.md", "llms.txt", QUESTIONS_FILE];
const CATALOG = "20-product/catalog.yaml";
/** `pnpm generate` writes the catalog in it. */
const CATALOG_PAGE = /^20-product\/README(?:\.[a-z]{2})?\.md$/;

const UNSEEN = [
	"It cannot see, so a person has to read for it:",
	"  - what changed before that commit: it has to be the last one before the import",
	"  - a sentence that nobody approved, inside a file that an import changes",
	"  - a page of the other brain that is in no item of the list",
	"  - a text inside an image, a PDF or a compressed file",
	"  - a text left out that is written with other words, or a phone number with another prefix",
	"  - a text of fewer than six letters and figures, if a file name writes it with other signs",
	"  - a text cut between the names of a folder and of its file, if both are gone",
	"  - the template's own programs, while they are as it delivered them",
	"  - the name and the address of who made each commit",
];

function listInboxFiles(root: string, folder = "inbox"): string[] {
	return readdirSync(join(root, folder), { withFileTypes: true }).flatMap((entry) => {
		const rel = `${folder}/${entry.name}`;
		return entry.isDirectory() ? listInboxFiles(root, rel) : [rel];
	});
}

function listMaterialErrors(
	root: string,
	items: readonly ImportItem[],
	kept: ReadonlySet<string>,
	show: Shower,
): string[] {
	const sources = new Set(items.flatMap(({ from }) => from));
	const material = new Set(
		listInboxFiles(root).filter(
			(rel) =>
				!NOT_MATERIAL.has(rel) &&
				!SYSTEM_FILE.test(rel) &&
				!(INBOX_TRANSLATION.test(rel) && kept.has(rel)),
		),
	);
	return [
		...[...material]
			.filter((rel) => !sources.has(rel))
			.map((rel) => `${show(rel)}: no item of the list comes from it`),
		...items
			.filter(({ from }) => from.some((rel) => isFromInbox(rel) && !material.has(rel)))
			.map(({ id }) => `item ${id}: a file of its \`from\` is not in inbox/`),
	];
}

type Shower = (path: string) => string;

/** The text of a page, or `null` if it is not a file of the brain itself. */
function readPage(root: string, rel: string): string | null {
	const parts = rel.split("/");
	const paths = parts.map((_, index) => join(root, ...parts.slice(0, index + 1)));
	for (const [index, path] of paths.entries()) {
		if (!existsSync(path)) return null;
		const stats = lstatSync(path);
		// A link would take the text out of the brain.
		if (index === paths.length - 1 ? !stats.isFile() : !stats.isDirectory()) return null;
	}
	const text = decodeText(readFileSync(join(root, rel)));
	// Its date is not the page saying a figure.
	return rel.endsWith(".md") ? splitFrontmatter(text).body : text;
}

function listFactErrors(
	root: string,
	{ id, to, find }: ImportItem,
	changed: ReadonlySet<string>,
	show: Shower,
): string[] {
	if (to === null) return [];
	const page = readPage(root, to);
	if (page === null) return [`item ${id}: ${show(to)} does not exist, or it is a link`];
	const errors = changed.has(to) ? [] : [`item ${id}: ${show(to)} has not changed since \`base\``];
	for (const [index, fact] of find.entries()) {
		if (!statesFact(page, fact)) {
			errors.push(`item ${id}: ${show(to)} does not say the text ${index + 1} of its \`find\``);
		}
	}
	return errors;
}

/** What a file of the folder says; of a link, only where it goes. */
function readFile(path: string): string {
	const stats = lstatSync(path);
	if (stats.isSymbolicLink()) return readlinkSync(path);
	if (!stats.isFile()) throw new UnreadableError("the brain has another repository inside");
	return decodeText(readFileSync(path));
}

interface Place {
	name: string;
	includes: (part: string) => boolean;
}

/**
 * The template's own programs and settings, whose examples have figures that no import brought. Only
 * if neither the file nor the record that vouches for it changed since `base`.
 */
function listTemplateFiles(root: string, changed: ReadonlySet<string>): Set<string> {
	if (changed.has(TEMPLATE_FILES)) return new Set();
	return new Set(listDeliveredFiles(root).filter((rel) => !changed.has(rel)));
}

interface PlacesInput {
	base: string;
	files: readonly string[];
	/** Files whose content is not read; their names are. */
	skipped: ReadonlySet<string>;
	show: Shower;
}

/** Where a text that was left out could be, with the name each place has in a message. */
function listPlaces(
	root: string,
	git: GitReader,
	{ base, files, skipped, show }: PlacesInput,
): Place[] {
	const inFolder = files.flatMap((rel): Place[] => {
		const path = join(root, rel);
		const named = { name: show(rel), includes: createTextFinder(rel) };
		if (skipped.has(rel)) return [named];
		// Removed from the folder, and still in the last commit.
		if (!lstatSync(path, { throwIfNoEntry: false })) return [named];
		return [named, { name: show(rel), includes: createTextFinder(readFile(path)) }];
	});
	const written = readWrittenTexts(git, base, skipped).map((one): Place => ({
		get name() {
			const id = findCommit(git, base, one);
			if (id === null) return "a file that git has for the next commit";
			if (one.kind === "message") return `the message of the commit or tag ${id}`;
			return `the ${one.kind} of something in the commit ${id}`;
		},
		includes: createTextFinder(one.text),
	}));
	const refs = listRefNames(git).map((ref): Place => ({
		name: "the name of a branch or a tag",
		includes: createTextFinder(ref),
	}));
	return [...inFolder, ...written, ...refs];
}

function listLeftOutErrors(items: readonly ImportItem[], places: readonly Place[]): string[] {
	const errors = items.flatMap(({ id, never }) =>
		places
			.filter(({ includes }) => never.some((part) => includes(part)))
			.map(({ name }) => `item ${id}: ${name} has a text that was left out`),
	);
	return [...new Set(errors)];
}

function listUnapprovedErrors(
	items: readonly ImportItem[],
	changed: ReadonlySet<string>,
	show: Shower,
): string[] {
	const allowed = new Set([...ALWAYS_ALLOWED, ...items.flatMap(({ to }) => to ?? [])]);
	return [...changed]
		.filter((rel) => !allowed.has(rel) && !(allowed.has(CATALOG) && CATALOG_PAGE.test(rel)))
		.map((rel) => `${show(rel)}: it changed, and no item of the list goes there`);
}

function describeResult(git: GitReader, { base, items }: ImportList, leftOut: string[]): string[] {
	const count = (decision: ImportItem["decision"]) =>
		items.filter((item) => item.decision === decision).length;
	const commit = describeCommit(git, base);
	const shown = leftOut.some((part) => includesText(commit, part)) ? base : commit;
	return [
		`Compared with the brain before the import: ${shown}`,
		`${count("move")} moved, ${count("ask")} asked, ${count("leave")} left out.`,
		...UNSEEN,
	];
}

function compareWithList(root: string, list: ImportList): ImportCheck {
	const git = createGitReader(root);
	const baseError = findBaseError(git, list.base);
	if (baseError !== null) return { errors: [baseError], notes: [] };
	const { base, items } = list;
	const leftOut = items.flatMap(({ never }) => never);
	const show: Shower = (path) => describePath(path, leftOut);
	const changed = listChangedFiles(git, base);
	const files = listFiles(git);
	const skipped = listTemplateFiles(root, changed);
	return {
		errors: [
			...listMaterialErrors(root, items, new Set(files), show),
			...items.flatMap((item) => listFactErrors(root, item, changed, show)),
			...listLeftOutErrors(items, listPlaces(root, git, { base, files, skipped, show })),
			...listUnapprovedErrors(items, changed, show),
		],
		notes: describeResult(git, list, leftOut),
	};
}

export function runImportCheck(root: string): ImportCheck {
	const path = join(root, IMPORT_LIST);
	if (!existsSync(path)) {
		return { errors: [`${IMPORT_LIST} does not exist: /brain-import writes it`], notes: [] };
	}
	const { list, errors } = parseImportList(readFileSync(path, "utf8"));
	if (list === null) {
		return { errors: errors.map((error) => `${IMPORT_LIST}: ${error}`), notes: [] };
	}
	try {
		return compareWithList(root, list);
	} catch (error) {
		// Any other error could quote a path or a text that was left out.
		const reason = error instanceof UnreadableError ? `: ${error.message}` : "";
		return {
			errors: [`the brain could not be read whole, so nothing is proved${reason}`],
			notes: [],
		};
	}
}
