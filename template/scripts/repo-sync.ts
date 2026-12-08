// Sets the repo description, website and topics on GitHub to what `brain.config.yaml` says.
// With `--check` it only compares, and exits with an error if they differ. It uses `gh` with the
// session of whoever runs it, on the repo of this folder's `origin` remote.
import { execFileSync } from "node:child_process";
import { readBrainConfig } from "./lib/config.ts";
import {
	REPO_VIEW_FIELDS,
	buildRepoEditArgs,
	listRepositoryDrift,
	parsePublishedRepository,
} from "./lib/repository.ts";

function runGh(args: string[]): string {
	try {
		return execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
	} catch (error) {
		const detail = (error as { stderr?: string }).stderr?.trim() || (error as Error).message;
		console.error(`gh ${args.slice(0, 2).join(" ")} failed: ${detail}`);
		console.error(
			"Install the GitHub CLI, run `gh auth login` and push this brain to GitHub first.",
		);
		process.exit(1);
	}
}

const checkOnly = process.argv.includes("--check");
const wanted = readBrainConfig(process.cwd()).repository;
const published = parsePublishedRepository(runGh(["repo", "view", "--json", REPO_VIEW_FIELDS]));
const drift = listRepositoryDrift(wanted, published);

if (drift.length === 0) {
	console.log("The repository on GitHub matches brain.config.yaml.");
} else if (checkOnly) {
	for (const line of drift) console.error(`  ${line}`);
	console.error("Run `pnpm repo:sync` to apply brain.config.yaml.");
	process.exit(1);
} else {
	const args = buildRepoEditArgs(wanted, published);
	if (args) runGh(args);
	for (const line of drift) console.log(`  fixed  ${line}`);
	console.log("The repository on GitHub now matches brain.config.yaml.");
}
