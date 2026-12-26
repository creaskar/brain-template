import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MANAGED_PATHS } from "../template/scripts/lib/template-files.ts";

// The README describes what a brain gets; a piece added to `template/` without its line there
// is the drift this test exists for.
const ROOT = path.resolve(import.meta.dirname, "..");

// Plumbing every Node project carries, and the local install git ignores; the README describes
// the brain, not its tooling files.
const NOT_DESCRIBED = new Set([
	".gitignore",
	".prettierignore",
	"node_modules",
	"pnpm-lock.yaml",
	"pnpm-workspace.yaml",
	"tsconfig.json",
]);

/** The name an entry of `template/` gets in a brain. */
function toBrainName(entry: string): string {
	if (entry.includes("_copier_conf.answers_file")) return ".copier-answers.yml";
	const conditional = /\{% if \w+ %\}([^{]+)\{% endif %\}/.exec(entry)?.[1];
	return (conditional ?? entry).replace(/\.jinja$/, "");
}

function listBrainPieces(): string[] {
	return readdirSync(path.join(ROOT, "template"))
		.map((entry) => toBrainName(entry))
		.filter((name) => !NOT_DESCRIBED.has(name));
}

describe("README coverage", () => {
	it("README.md names every piece a brain gets", () => {
		const readme = readFileSync(path.join(ROOT, "README.md"), "utf8");
		expect(listBrainPieces().filter((piece) => !readme.includes(piece))).toEqual([]);
	});

	it("README.md draws every folder the template manages, and says an update replaces it", () => {
		const readme = readFileSync(path.join(ROOT, "README.md"), "utf8");
		const tree = /```text\nbrain\/\n([\s\S]*?)```/.exec(readme)?.[1] ?? "";
		const replaced = /^- .*replaced by an update:.*$/m.exec(readme)?.[0] ?? "";
		const folders = MANAGED_PATHS.filter((rel) =>
			statSync(path.join(ROOT, "template", rel)).isDirectory(),
		);
		expect(folders).toContain("lint");
		const missing = folders.filter(
			(rel) => !tree.includes(`── ${rel.split("/")[0]}/`) || !replaced.includes(`\`${rel}/\``),
		);
		expect(missing).toEqual([]);
	});
});
