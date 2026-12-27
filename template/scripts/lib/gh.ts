// Runs `gh` for the brain's commands, with the session of whoever runs them: no token is passed.
import { execFileSync } from "node:child_process";

/** Runs one `gh` command and returns what it prints; the tests pass one with saved answers. */
export type GhRunner = (args: string[]) => string;

/** A runner that ends the script when `gh` fails, with its error and `hint` as what to do. */
export function buildGhRunner(hint: string): GhRunner {
	return (args) => {
		try {
			return execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
		} catch (error) {
			const detail = (error as { stderr?: string }).stderr?.trim() || (error as Error).message;
			console.error(`gh ${args.slice(0, 4).join(" ")} failed: ${detail}`);
			console.error(hint);
			process.exit(1);
		}
	};
}
