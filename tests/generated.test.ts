import { describe, expect, it } from "vitest";
import type { BrainConfig } from "../template/scripts/lib/config.ts";
import type { Catalog } from "../template/scripts/lib/catalog.ts";
import { buildCatalogBlock, setGeneratedBlock } from "../template/scripts/lib/generated.ts";
import { extractLinks } from "../template/scripts/lib/markdown.ts";

const config: BrainConfig = {
	schema_version: 1,
	slug: "example",
	name: "Example",
	description: "Makes examples.",
	languages: ["en", "es"],
	owners: ["@example"],
	repository: { description: "Example's company context.", topics: ["adr"] },
	folders: {},
};

const catalog: Catalog = {
	categories: [{ slug: "platform", name: { en: "Platform", es: "Plataforma" } }],
	products: [
		{
			slug: "core",
			name: "Core",
			category: "platform",
			status: "live",
			repo: "org/core",
			summary: { en: "The base.", es: "La base." },
		},
		{
			slug: "ai-lab",
			name: "AI | Lab",
			category: "platform",
			status: "idea",
			depends_on: ["core"],
			summary: "Later.",
		},
	],
};

describe("buildCatalogBlock", () => {
	it("writes the catalog texts in the requested language under English headers and escapes the pipes", () => {
		const block = buildCatalogBlock(catalog, "es", config);
		expect(block).toContain("| Product | Category | Status | Repository | Summary |");
		expect(block).toContain(
			"| Core | Plataforma | `live` | [org/core](https://github.com/org/core) | La base. |",
		);
		expect(block).toContain("| AI \\| Lab | Plataforma | `idea` | - | Later. |");
	});

	it("draws the dependencies with ids Mermaid accepts", () => {
		const block = buildCatalogBlock(catalog, "en", config);
		expect(block).toContain('    ai_lab["AI | Lab"]');
		expect(block).toContain("    ai_lab --> core");
	});

	it("leaves the empty catalog notice without products", () => {
		expect(buildCatalogBlock({ categories: [], products: [] }, "en", config)).toBe(
			"No products yet: add them to `catalog.yaml`.",
		);
	});
});

describe("setGeneratedBlock", () => {
	it("replaces only what is between the markers and shields it from Prettier", () => {
		const source = "antes\n<!-- generated:x:start -->\nviejo\n<!-- generated:x:end -->\ndespués\n";
		expect(setGeneratedBlock(source, "x", "nuevo")).toBe(
			"antes\n<!-- generated:x:start -->\n<!-- prettier-ignore-start -->\nnuevo\n<!-- prettier-ignore-end -->\n<!-- generated:x:end -->\ndespués\n",
		);
	});

	it("returns null without the markers", () => {
		expect(setGeneratedBlock("nada", "x", "nuevo")).toBeNull();
	});
});

describe("extractLinks", () => {
	it("reads links and image attributes with their line", () => {
		const source = 'texto [a](a.md)\n<img src="logo.svg">\n<source srcset="dark.svg">';
		expect(extractLinks(source)).toEqual([
			{ target: "a.md", line: 1 },
			{ target: "logo.svg", line: 2 },
			{ target: "dark.svg", line: 3 },
		]);
	});
});
