// Checks that the brain received what the list of `/brain-import` approved, and nothing it left out.
// It exits with 1 if something fails or cannot be checked.
import { runImportCheck } from "./lib/import-check.ts";

const { errors, notes } = runImportCheck(process.cwd());
for (const error of errors) console.log(`  fail  ${error}`);
for (const note of notes) console.log(note);
console.log(
	errors.length === 0
		? "\nThe import matches its list."
		: `\nThe import does not match its list: ${String(errors.length)} problem(s).`,
);
process.exitCode = errors.length === 0 ? 0 : 1;
