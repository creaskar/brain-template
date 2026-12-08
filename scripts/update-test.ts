// `pnpm test:update [<tag>]`: proves that `copier update` keeps what a brain made its own. It renders
// a brain with the previous release (the last tag before HEAD, or the one given), changes it as an
// organization would (a merged page and `AGENTS.md` edited, a page added, a page deleted), updates
// it to HEAD and fails if the update left a conflict, lost one of those changes or broke the brain's
// own checks. CI runs it on every push: a release that would break existing brains never ships.
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { findPreviousRelease, listUpdateProblems, type OwnChange } from "./lib/brain-update.ts";

const TEMPLATE = join(dirname(fileURLToPath(import.meta.url)), "..");
// The version CI renders with: the same Copier on every run.
const COPIER = ["--from", "copier==9.19.1", "copier"];
// The fullest brain, as the `render` job's first row: with clients.
const ANSWERS = [
	"company_name=Example Co",
	"description=Makes examples for tests.",
	"owners=@example-org/owners",
	"has_clients=true",
];

function buildAnswers(): string[] {
	return ANSWERS.flatMap((answer) => ["--data", answer]);
}

const OWN_LINE = "- Own rule of this brain: the mission is reviewed every quarter.";
const OWN_AGENTS_LINE = "- Own instruction of this brain: answer in the brain's own words.";
const OWN_PAGE_TEXT = "Own page of this brain: make examples for tests.";

function run(command: string, args: string[], cwd: string): string {
	return execFileSync(command, args, {
		cwd,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "inherit"],
	});
}

// The pnpm that launched this script (`npm_execpath`), its script through Node or its binary as it
// is: on Windows the `pnpm` on the PATH is a `.cmd`, which Node only spawns through a shell.
function runPnpm(args: string[], cwd: string): string {
	const pnpm = process.env.npm_execpath;
	if (!pnpm) return run("pnpm", args, cwd);
	return /\.[cm]?js$/.test(pnpm)
		? run(process.execPath, [pnpm, ...args], cwd)
		: run(pnpm, args, cwd);
}

/** A page with the frontmatter `schemas/frontmatter.schema.json` asks for. */
function buildPage(id: string, title: string, body: string): string {
	return [
		"---",
		`id: ${id}`,
		`title: ${title}`,
		"type: company",
		"status: active",
		'owner: "@example-org/owners"',
		"updated: 2026-01-01",
		"review_by: 2027-01-01",
		"visibility: internal",
		"tags: []",
		"related: []",
		"source: human",
		"---",
		"",
		`# ${title}`,
		"",
		body,
		"",
	].join("\n");
}

function commitAll(brain: string, message: string): void {
	run("git", ["add", "--all"], brain);
	// The author is the machine's, or the one the CI job sets in its environment.
	run("git", ["commit", "--quiet", "-m", message], brain);
}

/** Renders the brain with `from` and commits it with a page of its own it will delete later. */
function createBrain(work: string, brain: string, from: string): void {
	run(
		"uvx",
		[
			...COPIER,
			"copy",
			"--quiet",
			"--defaults",
			"--vcs-ref",
			from,
			...buildAnswers(),
			TEMPLATE,
			brain,
		],
		work,
	);
	// The template ships no page a brain can do without (each folder keeps its README), so the page
	// the brain deletes is one of its own.
	writeFileSync(
		join(brain, "00-company", "history.md"),
		buildPage("history", "History", "Founded."),
	);
	runPnpm(["install", "--frozen-lockfile", "--silent"], brain);
	runPnpm(["generate"], brain);
	run("git", ["init", "--quiet", "--initial-branch=main"], brain);
	commitAll(brain, "chore: create the brain");
}

/** The organization's own changes, committed as it would before updating. */
function applyOwnChanges(brain: string): OwnChange[] {
	appendFileSync(join(brain, "00-company", "README.md"), `${OWN_LINE}\n`);
	appendFileSync(join(brain, "AGENTS.md"), `\n${OWN_AGENTS_LINE}\n`);
	writeFileSync(
		join(brain, "00-company", "mission.md"),
		buildPage("mission", "Mission", OWN_PAGE_TEXT),
	);
	rmSync(join(brain, "00-company", "history.md"));
	runPnpm(["generate"], brain);
	commitAll(brain, "docs: own changes of the brain");
	return [
		{ kind: "edited", rel: "00-company/README.md", text: OWN_LINE },
		{ kind: "edited", rel: "AGENTS.md", text: OWN_AGENTS_LINE },
		{ kind: "added", rel: "00-company/mission.md", text: OWN_PAGE_TEXT },
		{ kind: "deleted", rel: "00-company/history.md" },
	];
}

/** Updates the brain to HEAD and returns what it broke or lost. */
function updateBrain(brain: string, from: string, changes: readonly OwnChange[]): string[] {
	// `rej` leaves each conflict in its own file instead of in the page, so none hides in the text.
	run(
		"uvx",
		[...COPIER, "update", "--quiet", "--defaults", "--vcs-ref", "HEAD", "--conflict", "rej"],
		brain,
	);
	const problems = listUpdateProblems(brain, changes);
	const answers = readFileSync(join(brain, ".copier-answers.yml"), "utf8");
	if (answers.includes(`_commit: ${from}\n`)) {
		problems.push(`.copier-answers.yml: still on ${from}, the update did not run`);
	}
	return problems;
}

// `--no-contains HEAD` leaves out a tag on HEAD itself; on the repository's first commit the list is
// empty, where `git describe HEAD^` failed for lack of a parent.
const from =
	process.argv[2] ??
	findPreviousRelease(
		run(
			"git",
			["tag", "--list", "v*", "--merged", "HEAD", "--no-contains", "HEAD", "--sort=-v:refname"],
			TEMPLATE,
		),
	);
if (from === null) {
	console.log("  first release: nothing to update from");
	process.exit(0);
}
const work = mkdtempSync(join(tmpdir(), "brain-update-"));
const brain = join(work, "brain");
console.log(`  brain from ${from}, updated to HEAD`);

try {
	createBrain(work, brain, from);
	const problems = updateBrain(brain, from, applyOwnChanges(brain));
	if (problems.length > 0) {
		console.error(`\x1b[31m  The update from ${from} breaks a brain:\x1b[0m`);
		for (const problem of problems) console.error(`\x1b[31m  - ${problem}\x1b[0m`);
		process.exitCode = 1;
	} else {
		// The brain's own gates, as its CI runs them after an update.
		runPnpm(["install", "--frozen-lockfile", "--silent"], brain);
		runPnpm(["check"], brain);
		runPnpm(["typecheck"], brain);
		runPnpm(["format:check"], brain);
		console.log(
			`\x1b[32m  The update from ${from} keeps the brain's own changes and its checks green\x1b[0m`,
		);
	}
} finally {
	rmSync(work, { recursive: true, force: true });
}
