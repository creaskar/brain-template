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
	"tsconfig.json",
	"CLAUDE.md",
	".editorconfig",
	".prettierrc",
	".gitattributes",
	".gitignore",
	".prettierignore",
];

/** Folders that hold only what the template delivered: a file of the brain's own there is an error. */
const TEMPLATE_ONLY_FOLDERS = ["scripts/", "schemas/"];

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

/** The record's text for the managed files under `root`. */
export function buildTemplateFiles(root: string): string {
	const files = Object.fromEntries(
		listManagedFiles(root).map((rel) => [rel, hashFile(join(root, rel))]),
	);
	const comment =
		"Written by brain-template for each version (pnpm template-files). pnpm check compares the brain's files with it.";
	return `${JSON.stringify({ $comment: comment, files }, null, "\t")}\n`;
}

/** Each managed file that is missing, edited, or added where only the template's belong. */
export function listTemplateFileErrors(root: string): string[] {
	const path = join(root, TEMPLATE_FILES);
	if (!existsSync(path)) {
		// A brain that removed both records left the template on purpose (its README says how).
		if (!existsSync(join(root, ANSWERS_FILE))) return [];
		return [`${TEMPLATE_FILES} is missing: bring it with copier update`];
	}
	const { files } = JSON.parse(readFileSync(path, "utf8")) as { files: Record<string, string> };
	const changed = Object.entries(files).flatMap(([rel, hash]) => {
		const file = join(root, rel);
		if (!existsSync(file)) return [`${rel}: missing; ${FIX}`];
		return hashFile(file) === hash ? [] : [`${rel}: differs from the template's version; ${FIX}`];
	});
	const added = listManagedFiles(root).filter(
		(rel) => !(rel in files) && TEMPLATE_ONLY_FOLDERS.some((folder) => rel.startsWith(folder)),
	);
	return [...changed, ...added.map((rel) => `${rel}: not from the template; ${FIX}`)];
}
