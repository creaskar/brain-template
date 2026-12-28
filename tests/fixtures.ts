import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { readBrainConfig } from "../template/scripts/lib/config.ts";
import { readCatalog } from "../template/scripts/lib/catalog.ts";
import { readBrainDocs } from "../template/scripts/lib/docs.ts";
import { listGeneratedFiles } from "../template/scripts/lib/generated.ts";
import { MANAGED_PATHS, TEMPLATE_FILES } from "../template/scripts/lib/template-files.ts";

const TEMPLATE = join(import.meta.dirname, "..", "template");

const FOLDERS = [
	"00-company",
	"10-brand",
	"20-product",
	"30-architecture",
	"40-engineering",
	"50-operations",
	"60-clients",
	"70-decisions",
];

const VISIBILITY: Record<string, string> = {
	"40-engineering": "public",
	"60-clients": "confidential",
};

/** A minimal valid brain in a temporary folder: config, folders, catalog and generated files. */
export function createBrain(languages: string[] = ["en"]): string {
	const root = mkdtempSync(join(tmpdir(), "brain-"));
	// What a brain receives as is, with its record, as `copier copy` leaves it.
	for (const rel of [...MANAGED_PATHS, TEMPLATE_FILES]) {
		if (existsSync(join(TEMPLATE, rel))) {
			cpSync(join(TEMPLATE, rel), join(root, rel), { recursive: true });
		}
	}
	const folders = FOLDERS.map(
		(folder) => `  ${folder}: { visibility: ${VISIBILITY[folder] ?? "internal"} }`,
	);
	writeFile(
		root,
		"brain.config.yaml",
		[
			"schema_version: 1",
			"slug: example",
			'name: "Example"',
			'description: "Makes examples."',
			`languages: [${languages.join(", ")}]`,
			'owners: ["@example"]',
			"repository:",
			'  description: "Example\'s company context."',
			"  topics: [adr]",
			"folders:",
			...folders,
			"",
		].join("\n"),
	);
	for (const folder of FOLDERS) mkdirSync(join(root, folder), { recursive: true });
	writeFile(root, "20-product/catalog.yaml", "categories: []\nproducts: []\n");
	for (const language of languages) {
		const suffix = language === languages[0] ? "" : `.${language}`;
		writeFile(
			root,
			`20-product/README${suffix}.md`,
			`${selectorFor(languages, language, "README.md")}# Products\n\n<!-- generated:catalog:start -->\n<!-- generated:catalog:end -->\n`,
		);
	}
	writeFile(root, "README.md", "# Example\n");
	writeFile(root, "AGENTS.md", "# Agents\n");
	if (languages.length > 1) {
		writeFile(
			root,
			"README.md",
			`${selectorFor(languages, languages[0] ?? "", "README.md")}# Example\n`,
		);
		for (const language of languages.slice(1)) {
			writeFile(
				root,
				`README.${language}.md`,
				`${selectorFor(languages, language, "README.md")}# Example\n`,
			);
		}
	}
	writeGenerated(root);
	return root;
}

const NAMES: Record<string, string> = { en: "English", es: "Español" };

function selectorFor(languages: string[], current: string, base: string): string {
	if (languages.length < 2) return "";
	const line = languages
		.map((language) => {
			const name = NAMES[language] ?? language;
			if (language === current) return `**${name}**`;
			const file = language === languages[0] ? base : base.replace(/\.md$/, `.${language}.md`);
			return `[${name}](${file})`;
		})
		.join(" | ");
	return `${line}\n\n`;
}

export function writeFile(root: string, rel: string, content: string): void {
	mkdirSync(dirname(join(root, rel)), { recursive: true });
	writeFileSync(join(root, rel), content);
}

/** What `pnpm generate` would do. */
export function writeGenerated(root: string): void {
	const config = readBrainConfig(root);
	const { files } = listGeneratedFiles(
		root,
		config,
		readBrainDocs(root, config),
		readCatalog(root),
	);
	for (const file of files) writeFile(root, file.rel, file.content);
}

/** A document with valid frontmatter, which can be overridden field by field. */
export function buildDoc(fields: Record<string, string> = {}, body = "Body.\n"): string {
	const values: Record<string, string> = {
		id: "mission",
		title: "Mission",
		type: "company",
		status: "active",
		// Quoted: in YAML an `@` cannot start an unquoted value.
		owner: '"@example"',
		updated: "2026-01-01",
		review_by: "2027-01-01",
		visibility: "internal",
		tags: "[]",
		related: "[]",
		source: "human",
		...fields,
	};
	const lines = Object.entries(values).map(([key, value]) => `${key}: ${value}`);
	return `---\n${lines.join("\n")}\n---\n\n${body}`;
}

export const IMPORT_PAGE = "50-operations/orders.md";
export const IMPORT_SECRET = "42 percent";
export const IMPORT_OTHER_CLIENT = "Cafe Boreal";

type ImportFields = Record<string, unknown>;

/** The items of a list of `/brain-import`: one that moves, one that asks and one left out. */
export function buildImportItems(): [ImportFields, ImportFields, ImportFields] {
	return [
		{
			id: 1,
			from: ["inbox/notes/how-we-work.md"],
			fact: "Orders close at 16:00.",
			decision: "move",
			to: IMPORT_PAGE,
			find: ["close at 16:00", "20"],
		},
		{
			id: 2,
			from: ["inbox/notes/how-we-work.md"],
			fact: "Who approves an order.",
			decision: "ask",
			find: ["who approves an order"],
		},
		{
			id: 3,
			from: ["../agency/60-clients/example.md"],
			fact: "What the agency earns.",
			decision: "leave",
			reason: "the agency keeps it for itself",
			owner_only: true,
			never: [IMPORT_SECRET, IMPORT_OTHER_CLIENT],
		},
	];
}

export function removeBrain(root: string): void {
	rmSync(root, { recursive: true, force: true });
}
