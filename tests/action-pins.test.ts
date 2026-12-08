import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Dependabot reads only this repository's `/.github/workflows`, so its monthly pull request bumps
// the pins of `ci.yml` and never the ones a brain receives in `template/.github/workflows`. This
// keeps both on the same commit: the bump fails here until the brain's workflows follow it.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OWN_WORKFLOWS = join(ROOT, ".github", "workflows");
const BRAIN_WORKFLOWS = join(ROOT, "template", ".github", "workflows");
// `uses: owner/action@<commit> # v1.2.3`, the only form a workflow here may use.
const USES_LINE = /^\s*-?\s*uses:\s*([^@\s]+)@(\S+)(?:\s+#\s*(\S+))?/;
const COMMIT = /^[0-9a-f]{40}$/;

interface ActionPin {
	readonly action: string;
	readonly ref: string;
	readonly version: string | null;
	readonly file: string;
}

function listActionPins(folder: string): ActionPin[] {
	return readdirSync(folder)
		.filter((name) => /\.ya?ml$/.test(name))
		.flatMap((name) =>
			readFileSync(join(folder, name), "utf8")
				.split("\n")
				.map((line) => USES_LINE.exec(line))
				.filter((match) => match !== null)
				.map((match) => ({
					action: match[1] ?? "",
					ref: match[2] ?? "",
					version: match[3] ?? null,
					file: name,
				})),
		);
}

describe("the actions of the workflows", () => {
	const own = listActionPins(OWN_WORKFLOWS);
	const brain = listActionPins(BRAIN_WORKFLOWS);

	it("are pinned by commit, with the version beside it", () => {
		// An empty list would pass the other two without reading a pin.
		expect(own.length).toBeGreaterThan(0);
		expect(brain.length).toBeGreaterThan(0);
		const loose = [...own, ...brain].filter((pin) => !COMMIT.test(pin.ref) || pin.version === null);
		expect(loose.map((pin) => `${pin.file}: ${pin.action}@${pin.ref}`)).toEqual([]);
	});

	it("give a brain the same commit as this repository's CI", () => {
		const ownRefs = new Map(own.map((pin) => [pin.action, pin.ref]));
		const behind = brain
			.filter((pin) => ownRefs.has(pin.action) && ownRefs.get(pin.action) !== pin.ref)
			.map((pin) => `${pin.file}: ${pin.action}@${pin.ref}, CI has ${ownRefs.get(pin.action)}`);
		expect(behind).toEqual([]);
	});

	it("in a brain all come from this repository's CI, which Dependabot updates", () => {
		const ownActions = new Set(own.map((pin) => pin.action));
		const unwatched = brain.filter((pin) => !ownActions.has(pin.action));
		expect(unwatched.map((pin) => `${pin.file}: ${pin.action}`)).toEqual([]);
	});
});
