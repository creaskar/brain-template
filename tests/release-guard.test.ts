import { describe, expect, it } from "vitest";
import { listReleaseBlockers, type ReleaseState } from "../scripts/release-guard.ts";

const ready: ReleaseState = {
	version: "1.2.0",
	branch: "main",
	clean: true,
	head: "abc",
	remoteHead: "abc",
	changelog: "# Changelog\n\n## 1.2.0 (2026-11-27)\n",
	tags: ["v1.1.0"],
	runs: [{ name: "CI", status: "completed", conclusion: "success" }],
};

describe("listReleaseBlockers", () => {
	it("releases a pushed commit with its entry and a green CI", () => {
		expect(listReleaseBlockers(ready)).toEqual([]);
	});

	it("refuses a red, a running or a missing CI run", () => {
		expect(
			listReleaseBlockers({
				...ready,
				runs: [{ name: "CI", status: "completed", conclusion: "failure" }],
			}),
		).toEqual(["CI ended failure"]);
		expect(
			listReleaseBlockers({
				...ready,
				runs: [{ name: "CI", status: "in_progress", conclusion: null }],
			}),
		).toEqual(["CI is still in_progress"]);
		expect(listReleaseBlockers({ ...ready, runs: [] })).toEqual([
			"no CI run for this commit yet: wait for it",
		]);
	});

	it("refuses an unpushed commit, another branch, local changes, no entry or an existing tag", () => {
		expect(
			listReleaseBlockers({
				...ready,
				branch: "dev",
				clean: false,
				remoteHead: "def",
				changelog: "# Changelog\n",
				tags: ["v1.2.0"],
			}),
		).toHaveLength(5);
	});

	it("refuses an entry that is still unreleased, without its date", () => {
		expect(
			listReleaseBlockers({ ...ready, changelog: "# Changelog\n\n## 1.2.0 (unreleased)\n" }),
		).toEqual([
			'CHANGELOG.md has "## 1.2.0" unreleased: date it first, as "## 1.2.0 (YYYY-MM-DD)"',
		]);
	});

	it("refuses a version that is not X.Y.Z", () => {
		expect(listReleaseBlockers({ ...ready, version: "v1.2" })[0]).toMatch(/not X\.Y\.Z/);
	});
});
