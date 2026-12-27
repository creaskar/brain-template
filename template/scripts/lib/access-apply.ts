// Runs what the plan of `access:sync --apply` adds, once a person types the organization's name, and
// reads the organization again to say what is left. `gh`, the question and the output come in as
// arguments, so the tests run it whole without touching an organization.
import { ACCESS_FILE, type OrganizationAccess } from "./access.ts";
import { readPublishedAccess } from "./access-github.ts";
import { type AccessPlan, buildAccessPlan, listMissingItems } from "./access-plan.ts";
import type { GhRunner } from "./gh.ts";

export interface ApplyConsole {
	/** What the person typed, or `null` without a terminal to ask in. */
	askOrganization: (organization: string) => Promise<string | null>;
	print: (line: string) => void;
	printError: (line: string) => void;
}

function printPlan(plan: AccessPlan, print: ApplyConsole["print"]): void {
	for (const item of plan.items) {
		if (item.present) continue;
		const detail = item.manual ? `${item.manual.reason} (${item.manual.docs})` : (item.note ?? "");
		const mark = item.kind === "extra" ? "extra" : "missing";
		const suffix = detail ? ": " + detail : "";
		print(`  ${mark}  ${item.kind} ${item.name}${suffix}`);
	}
}

/** Returns whether the organization ends with everything the file declares. */
export async function applyAccessPlan(
	organization: string,
	wanted: OrganizationAccess,
	runGh: GhRunner,
	{ askOrganization, print, printError }: ApplyConsole,
): Promise<boolean> {
	const plan = buildAccessPlan(organization, wanted, readPublishedAccess(runGh, organization));
	printPlan(plan, print);
	const runnable = plan.items.filter((item) => item.commands.length > 0);
	if (runnable.length === 0) {
		print("Nothing to add.");
	} else {
		const answer = await askOrganization(organization);
		if (answer === null) {
			printError("`--apply` asks for the organization's name in a terminal, and there is none.");
		}
		if (answer?.trim() !== organization) {
			printError("Nothing changed.");
			return false;
		}
		for (const item of runnable) {
			for (const command of item.commands) runGh(command.args);
			print(`  added  ${item.kind} ${item.name}`);
		}
	}
	const after = buildAccessPlan(organization, wanted, readPublishedAccess(runGh, organization));
	const extras = after.items.filter((item) => item.kind === "extra").length;
	if (extras > 0) {
		print(`${String(extras)} access(es) on GitHub that the file lacks: a person decides.`);
	}
	const missing = listMissingItems(after);
	if (missing.length > 0) {
		printPlan({ ...after, items: missing }, print);
		printError(`${String(missing.length)} item(s) still to do.`);
		return false;
	}
	print(`The organization ${organization} has everything ${ACCESS_FILE} declares.`);
	return true;
}
