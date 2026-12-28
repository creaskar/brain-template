import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { isMoreOpen, readBrainConfig, type BrainConfig, type Visibility } from "./config.ts";
import {
	CATALOG_FILE,
	findRepoModules,
	readCatalog,
	STATUSES_WITH_FOLDER,
	toModulesFile,
	type Catalog,
} from "./catalog.ts";
import { listAccessFileErrors } from "./access.ts";
import { listBrandErrors } from "./brand.ts";
import { listContractErrors } from "./contracts.ts";
import { buildLanguageSelector, readBrainDocs, toLanguagePath, type BrainDoc } from "./docs.ts";
import { listExpensesErrors } from "./expenses.ts";
import { listGeneratedFiles } from "./generated.ts";
import { extractLinks, findFirstLine, isLocalLink, splitFrontmatter } from "./markdown.ts";
import { listQuestionErrors } from "./questions.ts";
import { listSchemaErrors } from "./schemas.ts";
import { listWideTables } from "./tables.ts";
import { listTemplateFileErrors } from "./template-files.ts";

export interface CheckResult {
	name: string;
	errors: string[];
}

interface Frontmatter {
	id: string;
	type: string;
	status: string;
	visibility: Visibility;
	related: string[];
	superseded_by?: string;
}

const DECISIONS_FOLDER = "70-decisions";
const ADR_FILE_RE = /^\d{4}-[a-z0-9]+(-[a-z0-9]+)*(\.[a-z]{2})?\.md$/;

function getMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** Numbered top-level folders and the config describe the same set. */
function listFolderErrors(root: string, config: BrainConfig): string[] {
	const onDisk = readdirSync(root, { withFileTypes: true })
		.filter((entry) => entry.isDirectory() && /^\d{2}-/.test(entry.name))
		.map((entry) => entry.name);
	return [
		...onDisk
			.filter((folder) => !(folder in config.folders))
			.map((folder) => `${folder}/: not declared in brain.config.yaml (folders)`),
		...Object.keys(config.folders)
			.filter((folder) => !onDisk.includes(folder))
			.map((folder) => `brain.config.yaml: folder ${folder}/ does not exist`),
	];
}

/** Parsed frontmatter of each content document, and the errors of the ones that fail. */
function readFrontmatters(
	root: string,
	docs: readonly BrainDoc[],
): { valid: Map<string, Frontmatter>; errors: string[] } {
	const valid = new Map<string, Frontmatter>();
	const errors: string[] = [];
	for (const doc of docs.filter((d) => d.isContent)) {
		let frontmatter: unknown;
		try {
			frontmatter = splitFrontmatter(doc.source).frontmatter;
		} catch (error) {
			errors.push(`${doc.rel}: invalid YAML in the frontmatter (${getMessage(error)})`);
			continue;
		}
		if (frontmatter === null) {
			errors.push(`${doc.rel}: missing frontmatter`);
			continue;
		}
		const schemaErrors = listSchemaErrors(root, "frontmatter", frontmatter);
		if (schemaErrors.length > 0) {
			errors.push(...schemaErrors.map((error) => `${doc.rel}: ${error}`));
			continue;
		}
		valid.set(doc.rel, frontmatter as Frontmatter);
	}
	return { valid, errors };
}

function listFrontmatterErrors(
	root: string,
	config: BrainConfig,
	docs: readonly BrainDoc[],
): string[] {
	const { valid, errors } = readFrontmatters(root, docs);
	const owners = new Map<string, string>();
	const ids = new Set<string>();
	for (const doc of docs) {
		const frontmatter = valid.get(doc.rel);
		if (!frontmatter) continue;
		ids.add(frontmatter.id);
		const key = `${doc.language}:${frontmatter.id}`;
		const previous = owners.get(key);
		if (previous) errors.push(`${doc.rel}: id "${frontmatter.id}" is already used by ${previous}`);
		else owners.set(key, doc.rel);
		errors.push(...listFolderRuleErrors(doc.rel, frontmatter, config));
	}
	for (const doc of docs) {
		const frontmatter = valid.get(doc.rel);
		if (!frontmatter) continue;
		const references = [...frontmatter.related, frontmatter.superseded_by ?? ""].filter(Boolean);
		for (const id of references) {
			if (!ids.has(id)) errors.push(`${doc.rel}: no document has id "${id}"`);
		}
	}
	return errors;
}

/** What a page's folder asks of it: a visibility no more open than the folder's, and the ADR form. */
function listFolderRuleErrors(
	rel: string,
	frontmatter: Frontmatter,
	config: BrainConfig,
): string[] {
	const errors: string[] = [];
	const folder = rel.split("/")[0] ?? "";
	const limit = config.folders[folder]?.visibility;
	if (limit && isMoreOpen(frontmatter.visibility, limit)) {
		errors.push(
			`${rel}: visibility ${frontmatter.visibility} is more open than its folder (${limit})`,
		);
	}
	if (folder !== DECISIONS_FOLDER) return errors;
	if (!ADR_FILE_RE.test(posix.basename(rel)))
		errors.push(`${rel}: a decision is named NNNN-title.md`);
	if (frontmatter.type !== "adr") errors.push(`${rel}: a decision has type adr`);
	return errors;
}

/** Each translated document exists in every language, with its selector and the same id. */
function listLanguageErrors(config: BrainConfig, docs: readonly BrainDoc[]): string[] {
	if (config.languages.length < 2) return [];
	const errors: string[] = [];
	const groups = new Map<string, BrainDoc[]>();
	for (const doc of docs.filter((d) => d.isTranslated)) {
		groups.set(doc.pairKey, [...(groups.get(doc.pairKey) ?? []), doc]);
	}
	for (const [pairKey, unsorted] of groups) {
		// The original first and its translations in config order, not alphabetical.
		const group = unsorted.toSorted(
			(a, b) => config.languages.indexOf(a.language) - config.languages.indexOf(b.language),
		);
		const present = group.map((doc) => doc.rel).join(", ");
		for (const language of config.languages) {
			if (!group.some((doc) => doc.language === language)) {
				errors.push(
					`${toLanguagePath(pairKey, language, config)}: missing, translation of ${present}`,
				);
			}
		}
		for (const doc of group) {
			const expected = buildLanguageSelector(pairKey, doc.language, config);
			const { body } = splitFrontmatterSafe(doc.source);
			if (findFirstLine(body) !== expected) {
				errors.push(`${doc.rel}: the first line must be the selector ${expected}`);
			}
		}
		const ids = new Set(group.map((doc) => readId(doc.source)).filter(Boolean));
		if (ids.size > 1) errors.push(`${present}: translations with different ids`);
	}
	return errors;
}

function splitFrontmatterSafe(source: string): { body: string } {
	try {
		return splitFrontmatter(source);
	} catch {
		return { body: source };
	}
}

function readId(source: string): string {
	try {
		const { frontmatter } = splitFrontmatter(source);
		const id = (frontmatter as { id?: unknown } | null)?.id;
		return typeof id === "string" ? id : "";
	} catch {
		return "";
	}
}

/** Every relative link of every Markdown file points to something that exists. */
function listLinkErrors(root: string, docs: readonly BrainDoc[]): string[] {
	const errors: string[] = [];
	for (const doc of docs) {
		for (const { target, line } of extractLinks(doc.source)) {
			if (!isLocalLink(target)) continue;
			const path = decodeURI(target.split("#")[0] ?? "");
			if (!path) continue;
			if (!existsSync(join(root, dirname(doc.rel), path))) {
				errors.push(`${doc.rel}:${String(line)}: broken link ${target}`);
			}
		}
	}
	return errors;
}

function listCatalogErrors(root: string, catalog: Catalog): string[] {
	const errors: string[] = [];
	const slugs = new Set<string>();
	const categories = new Set(catalog.categories.map((category) => category.slug));
	for (const product of catalog.products) {
		if (slugs.has(product.slug))
			errors.push(`${CATALOG_FILE}: product ${product.slug} is repeated`);
		slugs.add(product.slug);
		if (!categories.has(product.category)) {
			errors.push(`${CATALOG_FILE}: ${product.slug} uses the unknown category ${product.category}`);
		}
	}
	for (const product of catalog.products) errors.push(...listProductErrors(root, product, slugs));
	for (const entry of readdirSync(join(root, "20-product"), { withFileTypes: true })) {
		if (entry.isDirectory() && !slugs.has(entry.name)) {
			errors.push(`20-product/${entry.name}/: no product in the catalog has this slug`);
		}
	}
	return [...errors, ...listModuleClaimErrors(root, catalog)];
}

/** One product's dependencies, and its folder against its status. */
function listProductErrors(
	root: string,
	product: Catalog["products"][number],
	slugs: ReadonlySet<string>,
): string[] {
	const errors: string[] = [];
	for (const dependency of product.depends_on ?? []) {
		if (dependency === product.slug)
			errors.push(`${CATALOG_FILE}: ${product.slug} depends on itself`);
		else if (!slugs.has(dependency)) {
			errors.push(`${CATALOG_FILE}: ${product.slug} depends on the unknown ${dependency}`);
		}
	}
	const folder = join(root, "20-product", product.slug);
	const hasFolder = STATUSES_WITH_FOLDER.has(product.status);
	if (hasFolder && !existsSync(join(folder, "overview.md"))) {
		errors.push(
			`20-product/${product.slug}/overview.md: missing for a product in ${product.status}`,
		);
	}
	if (!hasFolder && product.status !== "deprecated" && existsSync(folder)) {
		errors.push(
			`20-product/${product.slug}/: a product in ${product.status} lives only in the catalog`,
		);
	}
	return errors;
}

/**
 * Each module a repository exports belongs to exactly one product: none left without an owner,
 * none claimed twice, none that does not exist. Only for the repositories some product claims.
 */
function listModuleClaimErrors(root: string, catalog: Catalog): string[] {
	const errors: string[] = [];
	const owners = new Map<string, Map<string, string>>();
	for (const product of catalog.products) {
		if (!product.repo || !product.modules) continue;
		const claimed = owners.get(product.repo) ?? new Map<string, string>();
		owners.set(product.repo, claimed);
		for (const id of product.modules) {
			const owner = claimed.get(id);
			if (owner)
				errors.push(`${CATALOG_FILE}: module ${id} belongs to both ${owner} and ${product.slug}`);
			else claimed.set(id, product.slug);
		}
	}
	for (const [repo, claimed] of owners) errors.push(...listRepoClaimErrors(root, repo, claimed));
	return errors;
}

/** The modules a repository exports against those its products claim (module id to product slug). */
function listRepoClaimErrors(
	root: string,
	repo: string,
	claimed: ReadonlyMap<string, string>,
): string[] {
	let exported: string[] | null;
	try {
		exported = findRepoModules(root, repo);
	} catch (error) {
		return [getMessage(error)];
	}
	if (!exported) return [`${toModulesFile(repo)}: missing, export the modules of ${repo}`];
	const known = new Set(exported);
	return [
		...[...claimed]
			.filter(([id]) => !known.has(id))
			.map(([id, slug]) => `${CATALOG_FILE}: ${slug} claims ${id}, which ${repo} does not have`),
		...exported
			.filter((id) => !claimed.has(id))
			.map((id) => `${CATALOG_FILE}: no product claims the module ${id} of ${repo}`),
	];
}

function listStaleGeneratedFiles(
	root: string,
	config: BrainConfig,
	docs: readonly BrainDoc[],
	catalog: Catalog,
): string[] {
	const { files, errors } = listGeneratedFiles(root, config, docs, catalog);
	for (const file of files) {
		const path = join(root, file.rel);
		const current = existsSync(path) ? readFileSync(path, "utf8").replaceAll("\r\n", "\n") : null;
		if (current !== file.content) errors.push(`${file.rel}: out of date, run pnpm generate`);
	}
	return errors;
}

/** Every check of the brain, in order. A failed config stops the rest: they all read it. */
export function runChecks(root: string): CheckResult[] {
	let config: BrainConfig;
	try {
		config = readBrainConfig(root);
	} catch (error) {
		return [{ name: "config", errors: [getMessage(error)] }];
	}
	const docs = readBrainDocs(root, config);
	let catalog: Catalog | null = null;
	let catalogError = "";
	try {
		catalog = readCatalog(root);
	} catch (error) {
		catalogError = getMessage(error);
	}
	return [
		{ name: "config", errors: [] },
		{ name: "folders", errors: listFolderErrors(root, config) },
		{ name: "brand", errors: listBrandErrors(root, config) },
		{ name: "frontmatter", errors: listFrontmatterErrors(root, config, docs) },
		{ name: "languages", errors: listLanguageErrors(config, docs) },
		{ name: "links", errors: listLinkErrors(root, docs) },
		{ name: "tables", errors: docs.flatMap((doc) => listWideTables(doc.rel, doc.source)) },
		{ name: "catalog", errors: catalog ? listCatalogErrors(root, catalog) : [catalogError] },
		{
			name: "generated",
			errors: catalog
				? listStaleGeneratedFiles(root, config, docs, catalog)
				: ["needs a valid catalog"],
		},
		{ name: "contracts", errors: listContractErrors(root) },
		{ name: "access", errors: listAccessFileErrors(root) },
		{ name: "expenses", errors: listExpensesErrors(root) },
		{ name: "questions", errors: listQuestionErrors(root) },
		{ name: "template", errors: listTemplateFileErrors(root) },
	];
}
