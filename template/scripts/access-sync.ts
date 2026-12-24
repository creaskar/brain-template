// Compares the GitHub organization with `00-company/access.yaml` and, on request, adds what the file
// declares and GitHub lacks. It uses `gh` with the session of whoever runs it, which has to be an
// organization owner: only an owner reads the 2FA setting and the members of a secret team.
//
// --check  exits with an error on any difference, and changes nothing.
// --plan   prints in JSON what is present, what is missing and the commands that would add it.
// --apply  shows the plan, asks for the organization's name typed in a terminal, and runs it.
//
// `--apply` never takes an access away: an access GitHub has and the file does not, or a role
// higher than the file's, stays as an `extra` item without commands, for a person to decide. It is
// run by a person who owns the organization, never by an agent.
import { execFileSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { ACCESS_FILE, listAccessDrift, readAccessFile } from "./lib/access.ts";
import { applyAccessPlan } from "./lib/access-apply.ts";
import { type GhRunner, readPublishedAccess } from "./lib/access-github.ts";
import { buildAccessPlan } from "./lib/access-plan.ts";

function exitGhFailure(args: string[], error: unknown): never {
	const detail = (error as { stderr?: string }).stderr?.trim() || (error as Error).message;
	console.error(`gh ${args.slice(0, 4).join(" ")} failed: ${detail}`);
	console.error("Run it with `gh auth login` as an owner of the organization.");
	process.exit(1);
}

const runGh: GhRunner = (args) => {
	try {
		return execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
	} catch (error) {
		return exitGhFailure(args, error);
	}
};

async function askOrganization(organization: string): Promise<string | null> {
	if (!process.stdin.isTTY) return null;
	const reader = createInterface({ input: process.stdin, output: process.stdout });
	const answer = await reader.question(`Type ${organization} to add what is missing: `);
	reader.close();
	return answer;
}

const mode = ["--check", "--plan", "--apply"].find((flag) => process.argv.includes(flag));
if (mode === undefined) {
	console.error("Usage: pnpm access:sync --check | --plan | --apply");
	console.error(`Change an access through its issue, and ${ACCESS_FILE} in the same issue.`);
	process.exit(1);
}

const wanted = readAccessFile(process.cwd());
const { organization } = wanted;
if (mode === "--check") {
	const drift = listAccessDrift(wanted, readPublishedAccess(runGh, organization));
	if (drift.length === 0) {
		console.log(`The organization ${organization} on GitHub matches ${ACCESS_FILE}.`);
	} else {
		for (const line of drift) console.error(`  ${line}`);
		console.error(
			`${String(drift.length)} difference(s). Each access changes through its issue, and ${ACCESS_FILE} in the same issue.`,
		);
		process.exit(1);
	}
} else if (mode === "--plan") {
	const plan = buildAccessPlan(organization, wanted, readPublishedAccess(runGh, organization));
	console.log(JSON.stringify(plan, null, 2));
} else {
	const complete = await applyAccessPlan(organization, wanted, runGh, {
		askOrganization,
		print: (line) => {
			console.log(line);
		},
		printError: (line) => {
			console.error(line);
		},
	});
	if (!complete) process.exit(1);
}
