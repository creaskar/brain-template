// Runs what the plan of `access:sync --apply` adds, once a person confirms the plan they read, and
// reads the organization again to say what is left. `gh`, the file, the confirmation and the output
// come in as arguments, so the tests run it whole without touching an organization.
import { ACCESS_FILE, type AccessFile } from "./access.ts";
import { type PlanConfirmation, computePlanDigest } from "./access-confirm.ts";
import { readPublishedAccess } from "./access-github.ts";
import {
	type AccessPlan,
	type AccessPlanItem,
	buildAccessPlan,
	listMissingItems,
} from "./access-plan.ts";
import type { GhRunner } from "./gh.ts";

export interface ApplyConsole {
	/** What the person confirmed after seeing the plan, or `null` without a way to ask. */
	askConfirmation: (plan: AccessPlan) => Promise<PlanConfirmation | null>;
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

function listRunnableItems(plan: AccessPlan): AccessPlanItem[] {
	return plan.items.filter((item) => item.commands.length > 0);
}

/** Runs the commands in order and stops at the first that fails, saying what was not done. */
function runItems(
	items: AccessPlanItem[],
	runGh: GhRunner,
	{ print, printError }: ApplyConsole,
): boolean {
	for (const [index, item] of items.entries()) {
		try {
			for (const command of item.commands) runGh(command.args);
		} catch (error) {
			printError(`  failed  ${item.kind} ${item.name}: ${(error as Error).message}`);
			for (const left of items.slice(index + 1))
				printError(`  not done  ${left.kind} ${left.name}`);
			printError(
				`Stopped: ${String(index)} done, ${String(items.length - index)} not. See what is left with --plan.`,
			);
			return false;
		}
		print(`  ${item.kind === "team-creator" ? "removed" : "added"}  ${item.kind} ${item.name}`);
	}
	return true;
}

/**
 * Returns whether the organization ends with everything the file declares. After the confirmation it
 * reads the file and GitHub again, and runs the plan only if it is still the one that was confirmed.
 */
export async function applyAccessPlan(
	readWanted: () => AccessFile,
	runGh: GhRunner,
	output: ApplyConsole,
): Promise<boolean> {
	const { askConfirmation, print, printError } = output;
	const readPlan = (): AccessPlan => {
		const wanted = readWanted();
		const published = readPublishedAccess(runGh, wanted.organization);
		return buildAccessPlan(wanted.organization, wanted, published);
	};

	const shown = readPlan();
	printPlan(shown, print);
	if (listRunnableItems(shown).length === 0) {
		print("Nothing to add.");
	} else {
		const confirmation = await askConfirmation(shown);
		if (confirmation === null) {
			printError("`--apply` asks for the organization's name in a terminal, and there is none.");
		}
		if (confirmation?.organization.trim() !== shown.organization) {
			printError("Nothing changed.");
			return false;
		}
		const plan = readPlan();
		if (computePlanDigest(plan) !== confirmation.digest) {
			printError("The plan is no longer the one you confirmed. Nothing changed. It is now:");
			printPlan(plan, print);
			return false;
		}
		if (!runItems(listRunnableItems(plan), runGh, output)) return false;
	}

	const after = readPlan();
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
	print(`The organization ${after.organization} has everything ${ACCESS_FILE} declares.`);
	return true;
}
