// Runs `gh` for the brain's commands, with the session of whoever runs them: no token is passed.
import { execFileSync } from "node:child_process";

/** Runs one `gh` command and returns what it prints; the tests pass one with saved answers. */
export type GhRunner = (args: string[]) => string;

/**
 * Throws with the error of `gh` when it fails. The arguments go as a list and never through a shell:
 * some are names from GitHub, and in a shell one could carry a command.
 */
export const runGh: GhRunner = (args) => {
	try {
		return execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
	} catch (error) {
		const detail = (error as { stderr?: string }).stderr?.trim() || (error as Error).message;
		throw new Error(`gh ${args.slice(0, 4).join(" ")} failed: ${detail}`, { cause: error });
	}
};

/** A runner that ends the script when `gh` fails, with its error and `hint` as what to do. */
export function buildGhRunner(hint: string): GhRunner {
	return (args) => {
		try {
			return runGh(args);
		} catch (error) {
			console.error((error as Error).message);
			console.error(hint);
			process.exit(1);
		}
	};
}
