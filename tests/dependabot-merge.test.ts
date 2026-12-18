import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
	MAJOR_UPDATE,
	MERGE_BASE_BRANCH,
	parseChangedFiles,
	resolveMergeDecision,
	type MergeDecision,
} from "../scripts/dependabot-merge.ts";

const ROOT = join(import.meta.dirname, "..");
const MINOR = "version-update:semver-minor";
const LOCKFILE_ONLY = ["package.json", "pnpm-lock.yaml"];
const ON_MAIN = { baseBranch: MERGE_BASE_BRANCH };

/** The reason a decision leaves the pull request for a person; fails the test if it merges. */
function extractReason(decision: MergeDecision): string {
	expect(decision.merge).toBe(false);
	return decision.merge ? "" : decision.reason;
}

describe("resolveMergeDecision", () => {
	it("merges a minor or patch bump of package files", () => {
		expect(
			resolveMergeDecision({ ...ON_MAIN, updateType: MINOR, changedFiles: LOCKFILE_ONLY }),
		).toEqual({ merge: true });
	});

	it("leaves a pull request against another branch for a person", () => {
		expect(
			extractReason(
				resolveMergeDecision({
					baseBranch: "release",
					updateType: MINOR,
					changedFiles: LOCKFILE_ONLY,
				}),
			),
		).toContain("targets release");
		expect(
			extractReason(
				resolveMergeDecision({ baseBranch: "", updateType: MINOR, changedFiles: LOCKFILE_ONLY }),
			),
		).toContain("no branch");
	});

	it("leaves a major version for a person", () => {
		const decision = resolveMergeDecision({
			...ON_MAIN,
			updateType: MAJOR_UPDATE,
			changedFiles: LOCKFILE_ONLY,
		});
		expect(extractReason(decision)).toContain("major");
	});

	it("leaves a pull request without an update type for a person", () => {
		expect(
			resolveMergeDecision({ ...ON_MAIN, updateType: "", changedFiles: LOCKFILE_ONLY }),
		).toMatchObject({ merge: false });
	});

	it("leaves a change to .github/ for a security review", () => {
		const decision = resolveMergeDecision({
			...ON_MAIN,
			updateType: MINOR,
			changedFiles: [".github/workflows/ci.yml"],
		});
		expect(extractReason(decision)).toContain("security review");
	});
});

describe("parseChangedFiles", () => {
	it("reads one path per line and drops blank lines", () => {
		expect(parseChangedFiles("package.json\r\n\npnpm-lock.yaml\n")).toEqual([
			"package.json",
			"pnpm-lock.yaml",
		]);
	});

	it("gives an empty list without a value", () => {
		expect(parseChangedFiles(undefined)).toEqual([]);
	});
});

interface WorkflowJob {
	name: string;
	strategy?: { matrix?: { include?: { name: string }[] } };
}

/** The check names `ci.yml` reports: one per job, and one per matrix entry for `${{ matrix.name }}`. */
function listCheckNames(): string[] {
	const workflow = parse(readFileSync(join(ROOT, ".github", "workflows", "ci.yml"), "utf8")) as {
		jobs: Record<string, WorkflowJob>;
	};
	return Object.values(workflow.jobs).flatMap((job) => {
		const entries = job.strategy?.matrix?.include ?? [];
		if (!job.name.includes("${{ matrix.name }}")) return [job.name];
		return entries.map((entry) => job.name.replace("${{ matrix.name }}", entry.name));
	});
}

describe("the main branch rules", () => {
	it("require every check of ci.yml, by the name it reports", () => {
		const ruleset = JSON.parse(
			readFileSync(join(ROOT, ".github", "rulesets", "require-ci-on-pull-requests.json"), "utf8"),
		) as {
			rules: { parameters?: { required_status_checks?: { context: string }[] } }[];
		};
		const required = ruleset.rules
			.flatMap((rule) => rule.parameters?.required_status_checks ?? [])
			.map((check) => check.context);

		expect(required.toSorted()).toEqual(listCheckNames().toSorted());
	});
});
