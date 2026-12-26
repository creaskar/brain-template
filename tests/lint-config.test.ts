import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import sonarjs from "eslint-plugin-sonarjs";
import { describe, expect, it } from "vitest";
import oxlintConfig from "../oxlint.config.ts";
import { SONAR_RULES_WITHOUT_TYPES } from "../lint/sonar-way.mjs";

// This repository and every brain lint their scripts with one Oxlint config, written twice: in the
// root for brain-template's own scripts and tests, and in `template/` for what a brain receives.
// A rule changed in one place and not in the other would lint the two differently.

const ROOT = join(import.meta.dirname, "..");

function readLintFiles(folder: string): Record<string, string> {
	const files = ["oxlint.config.ts", ...readdirSync(join(ROOT, folder, "lint"))];
	return Object.fromEntries(
		files.map((file) => {
			const path = file === "oxlint.config.ts" ? file : join("lint", file);
			return [file, readFileSync(join(ROOT, folder, path), "utf8").replaceAll("\r\n", "\n")];
		}),
	);
}

/** Answers to any property and any call, like a compiler nobody has to start. */
const compiler: object = new Proxy(() => undefined, {
	get: () => compiler,
	apply: () => compiler,
});

interface PluginRule {
	create: (context: unknown) => object;
}

// The plugin takes its types from a package that is not installed, so they are written here.
const plugin = sonarjs as unknown as {
	configs: { recommended: { rules: Record<string, string> } };
	rules: Record<string, PluginRule>;
};

/** How many nodes a rule listens to, with the types of the parser or without them. */
function countListeners(name: string, parserServices: object): number {
	const visitor = plugin.rules[name]?.create({
		options: [],
		settings: {},
		filename: "file.ts",
		physicalFilename: "file.ts",
		cwd: ROOT,
		languageOptions: {},
		sourceCode: {
			parserServices,
			text: "",
			ast: { body: [], tokens: [], comments: [] },
			scopeManager: { scopes: [] },
			getAllComments: () => [],
		},
	});
	return Object.keys(visitor ?? {}).length;
}

function listRulesThatNeedTypes(): string[] {
	const types = { program: compiler, esTreeNodeToTSNodeMap: compiler };
	return Object.keys(plugin.configs.recommended.rules)
		.map((rule) => rule.replace("sonarjs/", ""))
		.filter((rule) => countListeners(rule, types) > 0 && countListeners(rule, {}) === 0);
}

describe("lint config", () => {
	const rules: Record<string, unknown> = oxlintConfig.rules;

	it("is the same in the root and in what a brain receives", () => {
		expect(readLintFiles("template")).toEqual(readLintFiles("."));
	});

	it("has no SonarJS rule on that needs types: it would never fire, and nobody would know", () => {
		const needTypes = listRulesThatNeedTypes();
		expect(needTypes).toContain("prefer-read-only-props");
		expect(needTypes.filter((rule) => rules[`sonarjs/${rule}`] !== "off")).toEqual([]);
	});

	it("names for each of those a rule that is on, or why it goes without one", () => {
		const isOn = (rule: string) =>
			[rules, ...oxlintConfig.overrides.map((layer) => layer.rules)].some((layer) => {
				const setting: unknown = Reflect.get(layer, rule);
				return setting === "error" || (Array.isArray(setting) && setting[0] === "error");
			});
		const missing = Object.values(SONAR_RULES_WITHOUT_TYPES).filter(
			(substitute) =>
				!/^(TypeScript|nobody: )/.test(substitute) && !isOn(substitute.split(",")[0] ?? ""),
		);
		expect(missing).toEqual([]);
	});
});
