import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getPrimaryLanguage, type BrainConfig } from "./config.ts";
import { resolveText, type Catalog } from "./catalog.ts";
import { toLanguagePath, type BrainDoc } from "./docs.ts";
import { EXPENSES_BLOCKS, EXPENSES_FILE, findExpenses } from "./expenses.ts";
import { escapeCell, splitFrontmatter } from "./markdown.ts";

export interface GeneratedFile {
	rel: string;
	content: string;
}

interface IndexLabels {
	intro: string;
	translations: string;
	index: string;
	readme: string;
	agents: string;
	catalog: string;
	catalogSummary: string;
}

// The fixed texts of what is generated, by language. Only English has an entry: any other language
// of the brain's `languages` gets these texts in English, around its own titles and summaries.
const INDEX_LABELS: Record<string, IndexLabels> = {
	en: {
		intro: "Read AGENTS.md before writing here.",
		translations:
			"Every document below has its translations next to it, with the language before `.md`.",
		index: "Index",
		readme: "what this brain holds and how it is organized",
		agents: "how to read and write this brain",
		catalog: "Product catalog",
		catalogSummary: "every product with its status, owner and dependencies",
	},
};

interface CatalogLabels {
	empty: string;
	header: [string, string, string, string, string];
	diagram: string;
}

const CATALOG_LABELS: Record<string, CatalogLabels> = {
	en: {
		empty: "No products yet: add them to `catalog.yaml`.",
		header: ["Product", "Category", "Status", "Repository", "Summary"],
		diagram: "Each arrow goes from a product to one it depends on.",
	},
};

function pickLabels<T>(labels: Record<string, T>, language: string): T {
	const picked = labels[language] ?? labels.en;
	if (!picked) throw new Error("the English labels are missing");
	return picked;
}

interface IndexEntry {
	folder: string;
	line: string;
}

/** The index entry of a primary-language document, or null when it does not belong there. */
/**
 * One line of the index. A draft says so, because an agent reads it as not approved, and so does a
 * visibility closer than its folder's, because the line alone does not show it.
 */
function toIndexEntry(doc: BrainDoc, primary: string, config: BrainConfig): IndexEntry | null {
	if (!doc.isContent || doc.language !== primary) return null;
	const { frontmatter } = splitFrontmatter(doc.source);
	if (!frontmatter || typeof frontmatter !== "object") return null;
	const { title, summary, status, visibility } = frontmatter as Record<string, unknown>;
	if (typeof title !== "string" || status === "deprecated") return null;
	const folder = doc.rel.split("/")[0] ?? "";
	const marks = [
		status === "draft" ? "draft" : null,
		typeof visibility === "string" && visibility !== config.folders[folder]?.visibility
			? visibility
			: null,
	].filter((mark): mark is string => mark !== null);
	const tag = marks.length > 0 ? ` (${marks.join(", ")})` : "";
	const description = typeof summary === "string" ? `: ${summary}` : "";
	return { folder, line: `- [${title}](${doc.rel})${tag}${description}` };
}

/** `llms.txt`: the index an agent reads first, from the frontmatter of every active document. */
export function buildLlmsTxt(config: BrainConfig, docs: readonly BrainDoc[]): string {
	const primary = getPrimaryLanguage(config);
	const labels = pickLabels(INDEX_LABELS, primary);
	const intro =
		config.languages.length > 1 ? `${labels.intro} ${labels.translations}` : labels.intro;
	const lines = [
		`# ${config.name}`,
		"",
		`> ${config.description}`,
		"",
		intro,
		"",
		`## ${labels.index}`,
		"",
		`- [README](README.md): ${labels.readme}`,
		`- [AGENTS](AGENTS.md): ${labels.agents}`,
		`- [${labels.catalog}](20-product/catalog.yaml): ${labels.catalogSummary}`,
	];
	const byFolder = new Map<string, string[]>();
	for (const doc of docs) {
		const entry = toIndexEntry(doc, primary, config);
		if (!entry) continue;
		byFolder.set(entry.folder, [...(byFolder.get(entry.folder) ?? []), entry.line]);
	}
	for (const [folder, entries] of [...byFolder].sort(([a], [b]) => a.localeCompare(b))) {
		lines.push("", `## ${folder}`, "", ...entries);
	}
	return `${lines.join("\n")}\n`;
}

// Mermaid does not accept hyphens in a node id.
function toNodeId(slug: string): string {
	return slug.replaceAll("-", "_");
}

/** The product table and its dependency diagram, in one language. */
export function buildCatalogBlock(catalog: Catalog, language: string, config: BrainConfig): string {
	const primary = getPrimaryLanguage(config);
	const labels = pickLabels(CATALOG_LABELS, language);
	if (catalog.products.length === 0) return labels.empty;
	const categories = new Map(
		catalog.categories.map((category) => [
			category.slug,
			resolveText(category.name, language, primary),
		]),
	);
	const lines = [
		`| ${labels.header.join(" | ")} |`,
		`| ${labels.header.map(() => "---").join(" | ")} |`,
		...catalog.products.map((product) => {
			const repo = product.repo ? `[${product.repo}](https://github.com/${product.repo})` : "-";
			const cells = [
				product.name,
				categories.get(product.category) ?? product.category,
				`\`${product.status}\``,
				repo,
				resolveText(product.summary, language, primary),
			];
			return `| ${cells.map((cell) => escapeCell(cell)).join(" | ")} |`;
		}),
	];
	const edges = catalog.products.flatMap((product) =>
		(product.depends_on ?? []).map((dependency) => [product.slug, dependency] as const),
	);
	if (edges.length === 0) return lines.join("\n");
	const names = new Map(catalog.products.map((product) => [product.slug, product.name]));
	const nodes = [...new Set(edges.flat())].map(
		(slug) => `    ${toNodeId(slug)}["${names.get(slug) ?? slug}"]`,
	);
	return [
		...lines,
		"",
		labels.diagram,
		"",
		"```mermaid",
		"flowchart LR",
		...nodes,
		...edges.map(([from, to]) => `    ${toNodeId(from)} --> ${toNodeId(to)}`),
		"```",
	].join("\n");
}

/**
 * Replaces the content between `<!-- generated:<name>:start -->` and its `:end`. Prettier leaves
 * it alone (`prettier-ignore-start`), so the file stays byte for byte what the generator writes.
 * Returns null when the markers are missing.
 */
export function setGeneratedBlock(source: string, name: string, content: string): string | null {
	const start = `<!-- generated:${name}:start -->`;
	const end = `<!-- generated:${name}:end -->`;
	const from = source.indexOf(start);
	const to = source.indexOf(end);
	if (from === -1 || to === -1 || to < from) return null;
	const block = [
		start,
		"<!-- prettier-ignore-start -->",
		content,
		"<!-- prettier-ignore-end -->",
		end,
	].join("\n");
	return source.slice(0, from) + block + source.slice(to + end.length);
}

/** Whether a page asks for a block: its marker is alone on its line, and not quoted in a sentence. */
function hasGeneratedBlock(source: string, name: string): boolean {
	return source.split(/\r?\n/).includes(`<!-- generated:${name}:start -->`);
}

export const PRODUCTS_README = "20-product/README.md";

/** Every file the generator writes, with the content it must have, and what stops it. */
export function listGeneratedFiles(
	root: string,
	config: BrainConfig,
	docs: readonly BrainDoc[],
	catalog: Catalog,
): { files: GeneratedFile[]; errors: string[] } {
	const files: GeneratedFile[] = [{ rel: "llms.txt", content: buildLlmsTxt(config, docs) }];
	const errors: string[] = [];
	for (const language of config.languages) {
		const rel = toLanguagePath(PRODUCTS_README, language, config);
		const file = join(root, rel);
		if (!existsSync(file)) continue;
		const current = readFileSync(file, "utf8").replaceAll("\r\n", "\n");
		const content = setGeneratedBlock(
			current,
			"catalog",
			buildCatalogBlock(catalog, language, config),
		);
		if (content === null) errors.push(`${rel}: the generated:catalog markers are missing`);
		else files.push({ rel, content });
	}
	const pages = fillExpensesPages(root, docs, files);
	return {
		files: [
			...files.filter(({ rel }) => !pages.files.some((page) => page.rel === rel)),
			...pages.files,
		],
		errors: [...errors, ...pages.errors],
	};
}

/**
 * The pages that ask for a table of `expenses.json`, with it inside. Any page of the brain can ask,
 * also one that already has another generated block.
 */
function fillExpensesPages(
	root: string,
	docs: readonly BrainDoc[],
	written: readonly GeneratedFile[],
): { files: GeneratedFile[]; errors: string[] } {
	const files: GeneratedFile[] = [];
	const errors: string[] = [];
	const expenses = findExpenses(root);
	for (const doc of docs) {
		const asked = Object.keys(EXPENSES_BLOCKS).filter((name) =>
			hasGeneratedBlock(doc.source, name),
		);
		if (asked.length === 0) continue;
		if (!expenses) {
			errors.push(
				`${doc.rel}: its generated:${asked[0] ?? ""} table needs a valid ${EXPENSES_FILE}`,
			);
			continue;
		}
		let content =
			written.find(({ rel }) => rel === doc.rel)?.content ?? doc.source.replaceAll("\r\n", "\n");
		for (const name of asked) {
			const filled = setGeneratedBlock(content, name, EXPENSES_BLOCKS[name]?.(expenses) ?? "");
			if (filled === null) errors.push(`${doc.rel}: the end of generated:${name} is missing`);
			else content = filled;
		}
		files.push({ rel: doc.rel, content });
	}
	return { files, errors };
}
