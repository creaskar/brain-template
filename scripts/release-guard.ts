// What must be true before a version of the template is tagged. A tag is what every brain installs
// with `copier update`, so it never goes on a commit whose CI is not green: 0.3.0 and 0.3.1 did, and
// every brain rendered from them failed its own checks.

/** The state of the repository when someone asks to release a version. */
export interface ReleaseState {
	version: string;
	branch: string;
	clean: boolean;
	head: string;
	remoteHead: string;
	changelog: string;
	tags: readonly string[];
	runs: readonly { conclusion: string | null; status: string; name: string }[];
}

const VERSION_RE = /^\d+\.\d+\.\d+$/;

// The entry of the version, dated as it ships: `(unreleased)` waits on `main` until the release
// commit puts the date in its place.
function findChangelogBlocker(changelog: string, version: string): string | null {
	const heading = `## ${version} (`;
	if (!changelog.includes(heading)) return `CHANGELOG.md has no "## ${version} (date)" entry`;
	const escaped = version.replaceAll(".", String.raw`\.`);
	const dated = new RegExp(String.raw`^## ${escaped} \(\d{4}-\d{2}-\d{2}\)`, "m");
	if (!dated.test(changelog)) {
		return `CHANGELOG.md has "## ${version}" unreleased: date it first, as "## ${version} (YYYY-MM-DD)"`;
	}
	return null;
}

/** Each reason not to tag the version now; empty when it can be released. */
export function listReleaseBlockers(state: ReleaseState): string[] {
	const blockers: string[] = [];
	if (!VERSION_RE.test(state.version)) blockers.push(`"${state.version}" is not X.Y.Z`);
	if (state.branch !== "main") blockers.push(`releases come from main, not ${state.branch}`);
	if (!state.clean) blockers.push("the working tree has uncommitted changes");
	if (state.head !== state.remoteHead)
		blockers.push("main is not the same commit as origin/main: push first");
	const changelogBlocker = findChangelogBlocker(state.changelog, state.version);
	if (changelogBlocker) blockers.push(changelogBlocker);
	if (state.tags.includes(`v${state.version}`)) blockers.push(`v${state.version} already exists`);
	if (state.runs.length === 0) blockers.push("no CI run for this commit yet: wait for it");
	for (const run of state.runs) {
		if (run.status !== "completed") blockers.push(`${run.name} is still ${run.status}`);
		else if (run.conclusion !== "success") blockers.push(`${run.name} ended ${run.conclusion}`);
	}
	return blockers;
}
