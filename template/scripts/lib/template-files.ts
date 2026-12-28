// The files a brain receives from brain-template as they are, and whether they are still the ones
// its version delivered. They change in the template and reach every brain with `copier update`: an
// edit made in one brain is overwritten by the next update and never reaches the others, and a copy
// taken from another version leaves `.copier-answers.yml` naming a version the brain does not have.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";

/** The record of what the template delivered: written by brain-template, never by hand. */
export const TEMPLATE_FILES = ".template-files.json";

/** What a brain receives as is: its tooling, never its content. */
export const MANAGED_PATHS = [
	"scripts",
	"schemas",
	".github/workflows",
	"package.json",
	"pnpm-lock.yaml",
	// Managed so that a brain cannot shorten the wait before a new version without the check seeing it.
	"pnpm-workspace.yaml",
	"tsconfig.json",
	"oxlint.config.ts",
	"lint",
	"knip.jsonc",
	"CLAUDE.md",
	".editorconfig",
	".prettierrc",
	// Managed so that a brain cannot widen what gitleaks forgives without the check seeing it.
	".gitleaks.toml",
	".gitattributes",
	".gitignore",
	".prettierignore",
];

/** Folders that hold only what the template delivered: a file of the brain's own there is an error. */
const TEMPLATE_ONLY_FOLDERS = ["scripts/", "schemas/", "lint/"];

/**
 * Where another template, by the key of its record `.template-files.<key>.json`, may deliver inside
 * what this template manages: its scripts in a folder of its own, `scripts/<key>/`, and its
 * workflows as `.github/workflows/<key>.yml` or `<key>-*.yml`, since a workflow has no other place.
 * This template never delivers a path of that shape; a file two records claim fails all the same.
 */
function isOtherTemplateSlot(key: string, rel: string): boolean {
	if (rel.startsWith(`scripts/${key}/`)) return true;
	const workflow = /^\.github\/workflows\/([^/]+)\.yml$/.exec(rel)?.[1];
	return workflow === key || (workflow?.startsWith(`${key}-`) ?? false);
}

const OTHER_TEMPLATE_SLOTS = "scripts/<key>/ and .github/workflows/<key>.yml or <key>-*.yml";

/** Copier's record of the template and version a brain follows; without it, the brain left the template. */
const ANSWERS_FILE = ".copier-answers.yml";

const FIX = "change it in brain-template and bring it with copier update";

/** The file's sha256, with line endings normalized: a checkout on Windows is the same file. */
export function hashFile(path: string): string {
	const content = readFileSync(path, "utf8").replaceAll("\r\n", "\n");
	return createHash("sha256").update(content).digest("hex");
}

/** The managed files under `root`, as sorted POSIX paths. */
export function listManagedFiles(root: string): string[] {
	const files: string[] = [];
	const walk = (rel: string): void => {
		const path = join(root, rel);
		if (!existsSync(path)) return;
		if (!statSync(path).isDirectory()) {
			files.push(rel);
			return;
		}
		for (const entry of readdirSync(path)) {
			if (entry !== "node_modules") walk(posix.join(rel, entry));
		}
	};
	for (const rel of MANAGED_PATHS) walk(rel);
	return files.sort();
}

/**
 * The record's text for the managed files under `root`. Only brain-template writes the record
 * (`pnpm template-files`); a brain receives this file with it and only reads the record.
 * @public
 */
export function buildTemplateFiles(root: string): string {
	const files = Object.fromEntries(
		listManagedFiles(root).map((rel) => [rel, hashFile(join(root, rel))]),
	);
	const comment =
		"Written by brain-template for each version (pnpm template-files). pnpm check compares the brain's files with it.";
	return `${JSON.stringify({ $comment: comment, files }, null, "\t")}\n`;
}

/**
 * The record of another template applied to the same brain, `.template-files.<name>.json`: the
 * files that template delivered, compared the same way as this template's own.
 */
const OTHER_TEMPLATE_FILES = /^\.template-files\.(.+)\.json$/;

// A name becomes part of a file name and of every message, so it never carries a path.
const OTHER_TEMPLATE_NAME = /^[a-z][a-z0-9_-]*$/;

type Hashes = Record<string, string>;

function readHashes(path: string): Hashes {
	return (JSON.parse(readFileSync(path, "utf8")) as { files: Hashes }).files;
}

/** The files of `hashes` that are missing or no longer the ones the template delivered. */
function listChangedFiles(root: string, hashes: Hashes, fix: string): string[] {
	return Object.entries(hashes).flatMap(([rel, hash]) => {
		const file = join(root, rel);
		if (!existsSync(file)) return [`${rel}: missing; ${fix}`];
		return hashFile(file) === hash ? [] : [`${rel}: differs from the template's version; ${fix}`];
	});
}

function isManagedPath(rel: string): boolean {
	return MANAGED_PATHS.some((path) => rel === path || rel.startsWith(`${path}/`));
}

/** The managed files that are still as this template delivered them; none without its record. */
export function listDeliveredFiles(root: string): string[] {
	const record = join(root, TEMPLATE_FILES);
	if (!existsSync(record)) return [];
	return Object.entries(readHashes(record)).flatMap(([rel, hash]) => {
		const file = join(root, rel);
		return isManagedPath(rel) && existsSync(file) && hashFile(file) === hash ? [rel] : [];
	});
}

/** Whether the template of `key` may deliver `rel`: outside what this one manages, or in its slots. */
function canOtherTemplateDeliver(key: string, rel: string): boolean {
	return !isManagedPath(rel) || isOtherTemplateSlot(key, rel);
}

/** The records of the other templates applied to the brain, by file name, in order. */
function listOtherRecords(root: string): string[] {
	return readdirSync(root)
		.filter((name) => name !== TEMPLATE_FILES && OTHER_TEMPLATE_FILES.test(name))
		.sort();
}

/**
 * The first path of this template's own files that falls in the slots of key `key`, if any: such a
 * key would let another template deliver into this one's space (`lib` into `scripts/lib/`, `check`
 * as `check-nightly.yml`), so it is refused.
 */
function findTakenSlot(key: string, ownFiles: Iterable<[string, unknown]>): string | undefined {
	for (const [rel] of ownFiles) if (isOtherTemplateSlot(key, rel)) return rel;
	return undefined;
}

/** The files the other templates' records claim, from those whose key is valid and free. */
function listOtherTemplateClaims(root: string): Set<string> {
	const ownPath = join(root, TEMPLATE_FILES);
	const own = existsSync(ownPath) ? Object.entries(readHashes(ownPath)) : [];
	const claims = new Set<string>();
	for (const record of listOtherRecords(root)) {
		const key = OTHER_TEMPLATE_FILES.exec(record)?.[1] ?? "";
		if (!OTHER_TEMPLATE_NAME.test(key) || findTakenSlot(key, own)) continue;
		for (const rel of Object.keys(readHashes(join(root, record)))) claims.add(rel);
	}
	return claims;
}

/** This template's own record: each managed file missing, edited, or added where only its files belong. */
function listOwnTemplateFileErrors(root: string): string[] {
	const path = join(root, TEMPLATE_FILES);
	if (!existsSync(path)) {
		// A brain that removed both records left the template on purpose (its README says how).
		if (!existsSync(join(root, ANSWERS_FILE))) return [];
		return [`${TEMPLATE_FILES} is missing: bring it with copier update`];
	}
	const files = readHashes(path);
	// A file another template claims is that record's to check, below.
	const claims = listOtherTemplateClaims(root);
	const added = listManagedFiles(root).filter(
		(rel) =>
			!(rel in files) &&
			!claims.has(rel) &&
			TEMPLATE_ONLY_FOLDERS.some((folder) => rel.startsWith(folder)),
	);
	return [
		...listChangedFiles(root, files, FIX),
		...added.map((rel) => `${rel}: not from the template; ${FIX}`),
	];
}

/**
 * The records of the other templates: each file changed or missing, each file two records claim, and
 * each file another template delivers where only this one's belong: anywhere it manages but that
 * template's slots.
 */
function listOtherTemplateFileErrors(root: string): string[] {
	const errors: string[] = [];
	const owners = new Map<string, string>();
	const ownPath = join(root, TEMPLATE_FILES);
	const own = existsSync(ownPath) ? Object.entries(readHashes(ownPath)) : [];
	for (const [rel] of own) owners.set(rel, TEMPLATE_FILES);
	for (const record of listOtherRecords(root)) {
		const name = OTHER_TEMPLATE_FILES.exec(record)?.[1] ?? "";
		if (!OTHER_TEMPLATE_NAME.test(name)) {
			errors.push(`${record}: the template's name must match ${OTHER_TEMPLATE_NAME.source}`);
			continue;
		}
		const taken = findTakenSlot(name, own);
		if (taken) {
			errors.push(
				`${record}: the key "${name}" takes ${taken}, which brain-template delivers; the template needs another key`,
			);
			continue;
		}
		errors.push(...listRecordErrors(root, record, name, owners));
	}
	return errors;
}

/**
 * The errors of one other template's record, `record` with key `key`: its files changed or missing,
 * delivered outside its slots, or already in `owners`, which it then joins.
 */
function listRecordErrors(
	root: string,
	record: string,
	key: string,
	owners: Map<string, string>,
): string[] {
	const hashes = readHashes(join(root, record));
	const fix = `change it in the template that delivers ${record} and bring it with copier update`;
	const errors = listChangedFiles(root, hashes, fix);
	for (const rel of Object.keys(hashes)) {
		if (!canOtherTemplateDeliver(key, rel)) {
			errors.push(
				`${rel}: ${record} delivers a file only brain-template manages; its own go in ${OTHER_TEMPLATE_SLOTS.replaceAll("<key>", key)}`,
			);
		}
		const owner = owners.get(rel);
		if (owner)
			errors.push(`${rel}: in both ${owner} and ${record}; one template manages each file`);
		else owners.set(rel, record);
	}
	return errors;
}

/**
 * Each file a template delivered that is missing, edited, added where only brain-template's belong,
 * or claimed by two templates.
 */
export function listTemplateFileErrors(root: string): string[] {
	return [...listOwnTemplateFileErrors(root), ...listOtherTemplateFileErrors(root)];
}
