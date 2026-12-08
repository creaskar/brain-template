// What a brain must keep after `copier update`: no conflict left behind, and every change of its own
// as the brain wrote it. `scripts/update-test.ts` checks it on a brain it changes itself; the list
// is apart so it can be tested without Copier.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";

/** A change a brain makes on its own, and how to tell it survived the update. */
export type OwnChange =
	| { readonly kind: "edited"; readonly rel: string; readonly text: string }
	| { readonly kind: "added"; readonly rel: string; readonly text: string }
	| { readonly kind: "deleted"; readonly rel: string };

// Git's conflict marker at the start of a line, as Copier writes it with `--conflict inline`.
const CONFLICT_MARKER = /^(<{7}|>{7}) /m;

// Copier's own folder and the installed packages are not the brain's content.
const SKIPPED_FOLDERS = new Set([".git", "node_modules"]);

/** Every file under `root`, as POSIX paths. */
function listFiles(root: string, rel = ""): string[] {
	const files: string[] = [];
	for (const name of readdirSync(join(root, rel))) {
		if (SKIPPED_FOLDERS.has(name)) continue;
		const child = rel ? posix.join(rel, name) : name;
		if (statSync(join(root, child)).isDirectory()) files.push(...listFiles(root, child));
		else files.push(child);
	}
	return files;
}

/**
 * The release a brain updates from: the first tag of `git tag --list v* --merged HEAD --no-contains
 * HEAD --sort=-v:refname`, or `null` on the repository's first release, which has none before it.
 */
export function findPreviousRelease(tagList: string): string | null {
	return (
		tagList
			.split("\n")
			.find((tag) => tag.trim() !== "")
			?.trim() ?? null
	);
}

/**
 * What the update broke or lost, one line each, or nothing when it kept the brain whole: a `.rej`
 * file or a conflict marker Copier left, and each own change that is no longer as the brain wrote it.
 */
export function listUpdateProblems(root: string, changes: readonly OwnChange[]): string[] {
	const problems: string[] = [];
	for (const rel of listFiles(root)) {
		if (rel.endsWith(".rej")) {
			problems.push(`${rel}: Copier could not apply part of the update`);
			continue;
		}
		if (CONFLICT_MARKER.test(readFileSync(join(root, rel), "utf8"))) {
			problems.push(`${rel}: conflict markers left by the update`);
		}
	}
	for (const change of changes) {
		const path = join(root, change.rel);
		if (change.kind === "deleted") {
			if (existsSync(path))
				problems.push(`${change.rel}: deleted by the brain, back after the update`);
			continue;
		}
		if (!existsSync(path)) {
			problems.push(`${change.rel}: ${change.kind} by the brain, missing after the update`);
			continue;
		}
		if (!readFileSync(path, "utf8").includes(change.text)) {
			problems.push(`${change.rel}: the brain's own text is gone after the update`);
		}
	}
	return problems;
}
