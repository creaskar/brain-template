import { afterEach, describe, expect, it } from "vitest";
import { runChecks } from "../template/scripts/lib/checks.ts";
import { createBrain, removeBrain, writeFile } from "./fixtures.ts";

const roots: string[] = [];

// A block another template adds, with the schema it would deliver in `extensions/`.
const TEAM_SCHEMA = JSON.stringify({
	$schema: "https://json-schema.org/draft/2020-12/schema",
	type: "object",
	additionalProperties: false,
	required: ["size"],
	properties: { size: { type: "integer", minimum: 1 } },
});

/** A brain whose config ends with `extra`, its YAML lines at the top level. */
function brainWith(extra: string[]): string {
	const root = createBrain();
	roots.push(root);
	writeFile(
		root,
		"brain.config.yaml",
		[
			"schema_version: 1",
			"slug: example",
			'name: "Example"',
			'description: "Makes examples."',
			"languages: [en]",
			'owners: ["@example"]',
			"repository:",
			'  description: "Example."',
			"  topics: [knowledge-base]",
			"folders: {}",
			...extra,
			"",
		].join("\n"),
	);
	return root;
}

function configErrors(root: string): string[] {
	return runChecks(root)
		.filter((result) => result.name === "config")
		.flatMap((result) => result.errors);
}

afterEach(() => {
	for (const root of roots.splice(0)) removeBrain(root);
});

describe("config extensions", () => {
	it("rejects a top-level key without a schema in extensions/", () => {
		const errors = configErrors(brainWith(["team: { size: 3 }"])).join("\n");
		expect(errors).toContain(
			"/team is not a core key and has no schema in extensions/team.schema.json",
		);
	});

	it("accepts a key whose data is valid against its extension schema", () => {
		const root = brainWith(["team: { size: 3 }"]);
		writeFile(root, "extensions/team.schema.json", TEAM_SCHEMA);
		expect(configErrors(root)).toEqual([]);
	});

	it("rejects invalid data with the path of the error inside the block", () => {
		const root = brainWith(["team: { size: 0 }"]);
		writeFile(root, "extensions/team.schema.json", TEAM_SCHEMA);
		expect(configErrors(root).join("\n")).toContain("/team/size must be >= 1");
	});

	it("does not let an extension redefine a core key", () => {
		const root = brainWith([]);
		writeFile(root, "extensions/slug.schema.json", JSON.stringify({ type: "integer" }));
		expect(configErrors(root).join("\n")).toContain(
			"extensions/slug.schema.json: an extension cannot redefine the core key slug",
		);
	});

	it("rejects a key that is not a plain name, without reading a path from it", () => {
		const errors = configErrors(brainWith(['"../team": 1'])).join("\n");
		expect(errors).toContain("/../team is not a core key");
	});
});
