// Writes the brain's first `00-company/access.yaml`, with whoever runs it as the owner and the teams
// without members. It changes nothing on GitHub, and leaves a file that already exists as it is.
import { parseArgs } from "node:util";
import { ACCESS_FILE, readAccessFile } from "./lib/access.ts";
import { ensureAccessFile } from "./lib/access-init.ts";
import { buildGhRunner } from "./lib/gh.ts";

function exitUsage(problem: string): never {
	console.error(problem);
	console.error(
		"Usage: pnpm access:init --organization=<login> --repository=<name> [--repository=…]",
	);
	process.exit(1);
}

function readOptions(): { organization: string; repositories: string[] } {
	try {
		const { values } = parseArgs({
			options: {
				organization: { type: "string" },
				repository: { type: "string", multiple: true },
			},
		});
		if (!values.organization) return exitUsage("--organization is missing.");
		if (!values.repository) return exitUsage("--repository is missing.");
		return { organization: values.organization, repositories: values.repository };
	} catch (error) {
		return exitUsage((error as Error).message);
	}
}

const { organization, repositories } = readOptions();
const runGh = buildGhRunner("Run it with `gh auth login` as an owner of the organization.");
const root = process.cwd();
try {
	const owner = runGh(["api", "user", "--jq", ".login"]).trim();
	const written = ensureAccessFile(root, { organization, owner, repositories });
	const declared = readAccessFile(root).organization;
	if (declared.toLowerCase() !== organization.toLowerCase()) {
		throw new Error(`${ACCESS_FILE} already exists and is for ${declared}: it stays as it is.`);
	}
	console.log(
		written
			? `${ACCESS_FILE} written, with ${owner} as the owner. Next: pnpm access:sync --plan`
			: `${ACCESS_FILE} already exists: it stays as it is.`,
	);
} catch (error) {
	console.error((error as Error).message);
	process.exit(1);
}
