// `pnpm release <X.Y.Z>`: tags a version of the template, signed, only when its commit is on
// origin/main, has its CHANGELOG entry and a green CI. Nobody tags by hand.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { listReleaseBlockers } from "./release-guard.ts";

function run(command: string, args: string[]): string {
	return execFileSync(command, args, { encoding: "utf8" }).trim();
}

const version = process.argv[2] ?? "";
run("git", ["fetch", "--quiet", "--tags", "origin", "main"]);
const head = run("git", ["rev-parse", "HEAD"]);
const runs = JSON.parse(
	run("gh", ["run", "list", "--commit", head, "--json", "name,status,conclusion"]),
) as { name: string; status: string; conclusion: string | null }[];
const blockers = listReleaseBlockers({
	version,
	branch: run("git", ["branch", "--show-current"]),
	clean: run("git", ["status", "--porcelain"]) === "",
	head,
	remoteHead: run("git", ["rev-parse", "origin/main"]),
	changelog: readFileSync("CHANGELOG.md", "utf8"),
	tags: run("git", ["tag", "--list"]).split("\n"),
	runs,
});

if (blockers.length > 0) {
	console.error(`\x1b[31m  Not released: v${version}\x1b[0m`);
	for (const blocker of blockers) console.error(`\x1b[31m  - ${blocker}\x1b[0m`);
	process.exit(1);
}
run("git", ["tag", "-s", `v${version}`, "-m", `v${version}`]);
run("git", ["push", "origin", `v${version}`]);
console.log(`\x1b[32m  Released v${version} on ${head.slice(0, 7)}\x1b[0m`);
