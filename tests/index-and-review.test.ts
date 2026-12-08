import { afterEach, describe, expect, it } from "vitest";
import { readCatalog } from "../template/scripts/lib/catalog.ts";
import { readBrainConfig } from "../template/scripts/lib/config.ts";
import { readBrainDocs } from "../template/scripts/lib/docs.ts";
import { buildLlmsTxt } from "../template/scripts/lib/generated.ts";
import { listReviewItems } from "../template/scripts/lib/review.ts";
import { buildDoc, createBrain, removeBrain, writeFile } from "./fixtures.ts";

const roots: string[] = [];

function brain(): string {
	const root = createBrain();
	roots.push(root);
	return root;
}

afterEach(() => {
	for (const root of roots.splice(0)) removeBrain(root);
});

function readDocs(root: string) {
	return readBrainDocs(root, readBrainConfig(root));
}

describe("llms.txt", () => {
	it("marks a draft and a visibility closer than its folder's", () => {
		const root = brain();
		writeFile(root, "00-company/mission.md", buildDoc({ status: "draft" }));
		writeFile(
			root,
			"00-company/salaries.md",
			buildDoc({ id: "salaries", title: "Salaries", visibility: "confidential" }),
		);
		writeFile(root, "00-company/values.md", buildDoc({ id: "values", title: "Values" }));
		const index = buildLlmsTxt(readBrainConfig(root), readDocs(root));

		expect(index).toContain("- [Mission](00-company/mission.md) (draft)");
		expect(index).toContain("- [Salaries](00-company/salaries.md) (confidential)");
		expect(index).toContain("- [Values](00-company/values.md)\n");
	});
});

describe("pnpm review", () => {
	it("flags a citation of a deprecated decision, except from the one that replaced it", () => {
		const root = brain();
		const adr = { type: "adr", decided: "2026-01-01" };
		writeFile(
			root,
			"70-decisions/0001-old.md",
			buildDoc({ ...adr, id: "old", status: "deprecated", superseded_by: "new" }),
		);
		writeFile(root, "70-decisions/0002-new.md", buildDoc({ ...adr, id: "new", related: "[old]" }));
		writeFile(root, "00-company/mission.md", buildDoc({ related: "[old]" }));
		const items = listReviewItems(readDocs(root), readCatalog(root), "2026-06-01");

		expect(items.filter((item) => item.kind === "deprecated")).toEqual([
			{ kind: "deprecated", message: "00-company/mission.md: relates to the deprecated old" },
		]);
	});
});
