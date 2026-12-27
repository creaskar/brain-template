// Compares the GitHub organization with `00-company/access.yaml` and, on request, adds what the file
// declares and GitHub lacks. It uses `gh` with the session of whoever runs it, which has to be an
// organization owner: only an owner reads the 2FA setting and the members of a secret team.
//
// --check  exits with an error on any difference, and changes nothing.
// --plan   prints in JSON what is present, what is missing, the commands that would add it and the
//          plan's `digest`.
// --apply  shows the plan, asks for the organization's name typed in a terminal, and runs it.
// --apply --confirm-from-stdin  is for a program that showed the plan in its own window: it takes
//          `{ "organization": "<name the person typed>", "digest": "<of the plan they saw>" }`.
//
// `--apply` never takes an access away: an access GitHub has and the file does not, or a role
// higher than the file's, stays as an `extra` item without commands, for a person to decide. Only
// from a team it has just created does it take out whoever runs it, whom GitHub adds on its own. It
// is run by a person who owns the organization, never by an agent.
import { createInterface } from "node:readline/promises";
import { ACCESS_FILE, listAccessDrift, readAccessFile } from "./lib/access.ts";
import { type ApplyConsole, applyAccessPlan } from "./lib/access-apply.ts";
import { computePlanDigest, readConfirmation } from "./lib/access-confirm.ts";
import { readPublishedAccess } from "./lib/access-github.ts";
import { buildAccessPlan } from "./lib/access-plan.ts";
import { buildGhRunner, runGh } from "./lib/gh.ts";

const LOGIN_HINT = "Run it with `gh auth login` as an owner of the organization.";
const CONFIRM_FROM_STDIN = "--confirm-from-stdin";

function exitWithLines(...lines: string[]): never {
	for (const line of lines) console.error(line);
	process.exit(1);
}

const askInTerminal: ApplyConsole["askConfirmation"] = async (plan) => {
	if (!process.stdin.isTTY) return null;
	const reader = createInterface({ input: process.stdin, output: process.stdout });
	const organization = await reader.question(`Type ${plan.organization} to add what is missing: `);
	reader.close();
	return { organization, digest: computePlanDigest(plan) };
};

/** Reads what the window sent before anything else, so a broken one never reaches GitHub. */
async function readStdinConfirmation(): Promise<ApplyConsole["askConfirmation"]> {
	// Claude Code sets it in what it starts. It keeps an agent from running this by mistake; it is not
	// a barrier, since whoever removes the variable passes.
	if (process.env.CLAUDECODE) {
		exitWithLines(
			"A person confirms this, not an agent: open the program yourself, outside Claude.",
		);
	}
	const confirmation = process.stdin.isTTY ? null : await readConfirmation(process.stdin);
	if (confirmation === null) {
		exitWithLines(
			`${CONFIRM_FROM_STDIN} takes one JSON object with "organization" and "digest". Nothing changed.`,
		);
	}
	return () => Promise.resolve(confirmation);
}

const mode = ["--check", "--plan", "--apply"].find((flag) => process.argv.includes(flag));
const fromStdin = process.argv.includes(CONFIRM_FROM_STDIN);
if (mode === undefined || (fromStdin && mode !== "--apply")) {
	exitWithLines(
		`Usage: pnpm access:sync --check | --plan | --apply [${CONFIRM_FROM_STDIN}]`,
		`Change an access through its issue, and ${ACCESS_FILE} in the same issue.`,
	);
}

const root = process.cwd();
if (mode === "--apply") {
	const askConfirmation = fromStdin ? await readStdinConfirmation() : askInTerminal;
	try {
		const complete = await applyAccessPlan(() => readAccessFile(root), runGh, {
			askConfirmation,
			print: (line) => {
				console.log(line);
			},
			printError: (line) => {
				console.error(line);
			},
		});
		if (!complete) process.exit(1);
	} catch (error) {
		exitWithLines((error as Error).message, LOGIN_HINT);
	}
} else {
	const wanted = readAccessFile(root);
	const { organization } = wanted;
	const published = readPublishedAccess(buildGhRunner(LOGIN_HINT), organization);
	if (mode === "--plan") {
		const plan = buildAccessPlan(organization, wanted, published);
		console.log(JSON.stringify({ ...plan, digest: computePlanDigest(plan) }, null, 2));
	} else {
		const drift = listAccessDrift(wanted, published);
		if (drift.length > 0) {
			exitWithLines(
				...drift.map((line) => `  ${line}`),
				`${String(drift.length)} difference(s). Each access changes through its issue, and ${ACCESS_FILE} in the same issue.`,
			);
		}
		console.log(`The organization ${organization} on GitHub matches ${ACCESS_FILE}.`);
	}
}
