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
import { type GhRunner, readPublishedAccess } from "./lib/access-github.ts";
import { type AccessPlan, buildAccessPlan, listMissingItems } from "./lib/access-plan.ts";

const runGh: GhRunner = (args) =>
	execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

function exitGhFailure(args: string[], error: unknown): never {
	const detail = (error as { stderr?: string }).stderr?.trim() || (error as Error).message;
	console.error(`gh ${args.slice(0, 4).join(" ")} failed: ${detail}`);
	console.error("Run it with `gh auth login` as an owner of the organization.");
	process.exit(1);
}

const guardedGh: GhRunner = (args) => {
	try {
		return runGh(args);
	} catch (error) {
		return exitGhFailure(args, error);
	}
};

function printPlan(plan: AccessPlan): void {
	for (const item of plan.items) {
		if (item.present) continue;
		const detail = item.manual ? `${item.manual.reason} (${item.manual.docs})` : (item.note ?? "");
		const mark = item.kind === "extra" ? "extra" : "missing";
		const suffix = detail ? ": " + detail : "";
		console.log(`  ${mark}  ${item.kind} ${item.name}${suffix}`);
	}
}

async function confirmOrganization(organization: string): Promise<boolean> {
	if (!process.stdin.isTTY) {
		console.error("`--apply` asks for the organization's name in a terminal, and there is none.");
		return false;
	}
	const reader = createInterface({ input: process.stdin, output: process.stdout });
	const answer = await reader.question(`Type ${organization} to add what is missing: `);
	reader.close();
	return answer.trim() === organization;
}

async function runApply(organization: string, plan: AccessPlan): Promise<void> {
	printPlan(plan);
	const runnable = plan.items.filter((item) => item.commands.length > 0);
	if (runnable.length === 0) {
		console.log("Nothing to add.");
	} else if (await confirmOrganization(organization)) {
		for (const item of runnable) {
			for (const command of item.commands) guardedGh(command.args);
			console.log(`  added  ${item.kind} ${item.name}`);
		}
	} else {
		console.error("Nothing changed.");
		process.exit(1);
	}
	const wanted = readAccessFile(process.cwd());
	const after = buildAccessPlan(organization, wanted, readPublishedAccess(guardedGh, organization));
	const missing = listMissingItems(after);
	const extras = after.items.filter((item) => item.kind === "extra").length;
	if (extras > 0) {
		console.log(`${String(extras)} access(es) on GitHub that the file lacks: a person decides.`);
	}
	if (missing.length > 0) {
		printPlan({ ...after, items: missing });
		console.error(`${String(missing.length)} item(s) still to do.`);
		process.exit(1);
	}
	console.log(`The organization ${organization} has everything ${ACCESS_FILE} declares.`);
}

const mode = ["--check", "--plan", "--apply"].find((flag) => process.argv.includes(flag));
if (mode === undefined) {
	console.error("Usage: pnpm access:sync --check | --plan | --apply");
	console.error(`Change an access through its issue, and ${ACCESS_FILE} in the same issue.`);
	process.exit(1);
}

const wanted = readAccessFile(process.cwd());
const published = readPublishedAccess(guardedGh, wanted.organization);
if (mode === "--check") {
	const drift = listAccessDrift(wanted, published);
	if (drift.length === 0) {
		console.log(`The organization ${wanted.organization} on GitHub matches ${ACCESS_FILE}.`);
	} else {
		for (const line of drift) console.error(`  ${line}`);
		console.error(
			`${String(drift.length)} difference(s). Each access changes through its issue, and ${ACCESS_FILE} in the same issue.`,
		);
		process.exit(1);
	}
} else {
	const plan = buildAccessPlan(wanted.organization, wanted, published);
	if (mode === "--plan") console.log(JSON.stringify(plan, null, 2));
	else await runApply(wanted.organization, plan);
}
