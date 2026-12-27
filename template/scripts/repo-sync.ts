// Sets the repo description, website and topics on GitHub to what `brain.config.yaml` says.
// With `--check` it only compares, and exits with an error if they differ. It uses `gh` with the
// session of whoever runs it, on the repo of this folder's `origin` remote.
import { readBrainConfig } from "./lib/config.ts";
import { buildGhRunner } from "./lib/gh.ts";
import {
	REPO_VIEW_FIELDS,
	buildRepoEditArgs,
	listRepositoryDrift,
	parsePublishedRepository,
} from "./lib/repository.ts";

const runGh = buildGhRunner(
	"Install the GitHub CLI, run `gh auth login` and push this brain to GitHub first.",
);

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
