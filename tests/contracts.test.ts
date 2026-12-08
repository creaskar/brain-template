import { afterEach, describe, expect, it } from "vitest";
import { listContractErrors } from "../template/scripts/lib/contracts.ts";
import { createBrain, removeBrain, writeFile } from "./fixtures.ts";

const roots: string[] = [];

function brain(): string {
	const root = createBrain();
	roots.push(root);
	return root;
}

afterEach(() => {
	for (const root of roots.splice(0)) removeBrain(root);
});

const SCHEMA = JSON.stringify({
	type: "object",
	required: ["names"],
	properties: { names: { type: "array" } },
});

describe("contracts", () => {
	it("accepts a brain without contracts, and one whose files exist and match", () => {
		const root = brain();
		expect(listContractErrors(root)).toEqual([]);

		writeFile(root, "60-clients/names.json", '{ "names": [] }');
		writeFile(root, "60-clients/names.schema.json", SCHEMA);
		writeFile(root, "_generated/app/modules.json", "[]");
		writeFile(
			root,
			"contracts.yaml",
			[
				"reads:",
				"  - path: 60-clients/names.json",
				"    schema: 60-clients/names.schema.json",
				"    readers: [app]",
				"    purpose: Names a project may not carry.",
				"writes:",
				"  - folder: _generated/app",
				"    writer: app",
				"    files: [modules.json]",
			].join("\n"),
		);
		expect(listContractErrors(root)).toEqual([]);
	});

	it("rejects a file read that is missing or does not match its schema", () => {
		const root = brain();
		writeFile(root, "60-clients/names.schema.json", SCHEMA);
		writeFile(
			root,
			"contracts.yaml",
			[
				"reads:",
				"  - path: 60-clients/names.json",
				"    schema: 60-clients/names.schema.json",
				"    readers: [app]",
				"    purpose: Names.",
				"writes: []",
			].join("\n"),
		);
		expect(listContractErrors(root)).toEqual([
			"contracts.yaml: 60-clients/names.json does not exist",
		]);

		writeFile(root, "60-clients/names.json", "{}");
		expect(listContractErrors(root)).toEqual([
			"60-clients/names.json must have required property 'names' (60-clients/names.schema.json)",
		]);
	});

	it("rejects what a repository writes without declaring it, and what it declares and never wrote", () => {
		const root = brain();
		writeFile(root, "_generated/app/modules.json", "[]");
		writeFile(root, "_generated/app/extra.json", "[]");
		writeFile(root, "_generated/other/x.json", "[]");
		writeFile(
			root,
			"contracts.yaml",
			[
				"reads: []",
				"writes:",
				"  - folder: _generated/app",
				"    writer: app",
				"    files: [modules.json, routes.json]",
			].join("\n"),
		);

		expect(listContractErrors(root)).toEqual([
			"_generated/app/extra.json: not declared in contracts.yaml",
			"_generated/other/: no repository declares it in contracts.yaml (writes)",
			"contracts.yaml: _generated/app/routes.json is declared but was never written",
		]);
	});
});
