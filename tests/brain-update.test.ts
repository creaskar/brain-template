import { afterEach, describe, expect, it } from "vitest";
import {
	findPreviousRelease,
	listUpdateProblems,
	type OwnChange,
} from "../scripts/lib/brain-update.ts";
import { createBrain, removeBrain, writeFile } from "./fixtures.ts";

const CHANGES: OwnChange[] = [
	{ kind: "edited", rel: "README.md", text: "Own line." },
	{ kind: "added", rel: "00-company/mission.md", text: "Own page." },
	{ kind: "deleted", rel: "00-company/history.md" },
];

describe("findPreviousRelease", () => {
	it("takes the newest tag before HEAD", () => {
		expect(findPreviousRelease("v2.1.0\nv2.0.0\n")).toBe("v2.1.0");
	});

	it("is null on the first release, with no tag before it", () => {
		expect(findPreviousRelease("")).toBeNull();
		expect(findPreviousRelease("\n")).toBeNull();
	});
});

describe("listUpdateProblems", () => {
	let root = "";
	afterEach(() => removeBrain(root));

	it("finds nothing when the update kept every own change and left no conflict", () => {
		root = createBrain();
		writeFile(root, "README.md", "# Example\n\nOwn line.\n");
		writeFile(root, "00-company/mission.md", "Own page.\n");
		expect(listUpdateProblems(root, CHANGES)).toEqual([]);
	});

	it("names each own change the update lost or brought back", () => {
		root = createBrain();
		writeFile(root, "00-company/history.md", "Back.\n");
		expect(listUpdateProblems(root, CHANGES)).toEqual([
			"README.md: the brain's own text is gone after the update",
			"00-company/mission.md: added by the brain, missing after the update",
			"00-company/history.md: deleted by the brain, back after the update",
		]);
	});

	it("names a rejected hunk and a conflict marker left in a page", () => {
		root = createBrain();
		writeFile(root, "README.md", "# Example\n\nOwn line.\n");
		writeFile(root, "00-company/mission.md", "Own page.\n");
		writeFile(root, "AGENTS.md.rej", "@@ -1 +1 @@\n");
		writeFile(
			root,
			"00-company/README.md",
			"<<<<<<< before updating\nmine\n=======\ntheirs\n>>>>>>> after updating\n",
		);
		expect(listUpdateProblems(root, CHANGES)).toEqual([
			"00-company/README.md: conflict markers left by the update",
			"AGENTS.md.rej: Copier could not apply part of the update",
		]);
	});
});
