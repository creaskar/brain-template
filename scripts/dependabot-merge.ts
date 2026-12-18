/**
 * Whether a Dependabot pull request the release role labeled for merging may be merged by the
 * workflow.
 *
 * The release role reviews each Dependabot pull request and, once it approves, adds the merge
 * label. `dependabot-merge.yml` then asks this script before merging: a major version or a change
 * to `.github/` (it needs a security review) is left for a person, with the reason in a comment.
 * So is one that does not target `main`, the only branch of this repository.
 *
 * It needs no dependencies and runs with Node alone, so the workflow does not install the project.
 *
 * Usage (in the workflow): node scripts/dependabot-merge.ts
 * with BASE_BRANCH, UPDATE_TYPE (from `dependabot/fetch-metadata`), CHANGED_FILES (one path per
 * line) and GITHUB_OUTPUT. It writes `merge=true` or `merge=false` and `reason=<why>` to
 * GITHUB_OUTPUT.
 */

import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** The update type `dependabot/fetch-metadata` reports for a major version. */
export const MAJOR_UPDATE = "version-update:semver-major";

/** The only branch the workflow merges into: this repository releases from `main`. */
export const MERGE_BASE_BRANCH = "main";

export interface MergeRequest {
	/** The branch the pull request targets. */
	readonly baseBranch: string;
	/** The highest semver change of the pull request, as `fetch-metadata` gives it. */
	readonly updateType: string;
	/** The paths the pull request changes, relative to the repository root. */
	readonly changedFiles: readonly string[];
}

export type MergeDecision =
	{ readonly merge: true } | { readonly merge: false; readonly reason: string };

/** Decides whether the workflow may merge the pull request, or why a person has to. */
export function resolveMergeDecision(request: MergeRequest): MergeDecision {
	if (request.baseBranch !== MERGE_BASE_BRANCH) {
		return {
			merge: false,
			reason: `it targets ${request.baseBranch || "no branch"}, not ${MERGE_BASE_BRANCH}`,
		};
	}
	if (request.updateType === MAJOR_UPDATE) {
		return { merge: false, reason: "it brings a major version, which is read and merged by hand" };
	}
	if (request.updateType === "") {
		return { merge: false, reason: "fetch-metadata did not report the update type" };
	}
	if (request.changedFiles.some((file) => file.startsWith(".github/"))) {
		return {
			merge: false,
			reason: "it changes .github/, which needs a security review: a person merges it",
		};
	}
	return { merge: true };
}

/** The changed paths from the variable: one per line, blank lines left out. */
export function parseChangedFiles(value: string | undefined): string[] {
	return (value ?? "")
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean);
}

function main(): void {
	const { BASE_BRANCH, UPDATE_TYPE, CHANGED_FILES, GITHUB_OUTPUT } = process.env;
	if (!GITHUB_OUTPUT) throw new Error("GITHUB_OUTPUT is required");
	const changedFiles = parseChangedFiles(CHANGED_FILES);
	if (changedFiles.length === 0) throw new Error("CHANGED_FILES is empty");
	const decision = resolveMergeDecision({
		baseBranch: BASE_BRANCH ?? "",
		updateType: UPDATE_TYPE ?? "",
		changedFiles,
	});
	const lines = decision.merge ? ["merge=true"] : ["merge=false", `reason=${decision.reason}`];
	appendFileSync(GITHUB_OUTPUT, `${lines.join("\n")}\n`);
	console.log(
		decision.merge ? "The workflow merges it." : `Left for a person: ${decision.reason}.`,
	);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
