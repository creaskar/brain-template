import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { listSchemaErrors } from "./schemas.ts";

export type ProductStatus = "idea" | "planned" | "building" | "beta" | "live" | "deprecated";

/** Plain text, or one per brain language. */
export type LocalizedText = string | Record<string, string>;

export interface Product {
	slug: string;
	name: string;
	category: string;
	status: ProductStatus;
	owner?: string;
	repo?: string;
	depends_on?: string[];
	modules?: string[];
	summary: LocalizedText;
}

export interface Catalog {
	categories: { slug: string; name: LocalizedText }[];
	products: Product[];
}

export const CATALOG_FILE = "20-product/catalog.yaml";

/** A product with code has its folder in `20-product/`; an idea or a plan lives only in the catalog. */
export const STATUSES_WITH_FOLDER: ReadonlySet<ProductStatus> = new Set([
	"building",
	"beta",
	"live",
]);

/** Reads the catalog and throws with every schema error when it is not valid. */
export function readCatalog(root: string): Catalog {
	const data: unknown = parse(readFileSync(join(root, CATALOG_FILE), "utf8"));
	const errors = listSchemaErrors(root, "catalog", data);
	if (errors.length > 0) throw new Error(`${CATALOG_FILE}: ${errors.join("; ")}`);
	return data as Catalog;
}

/**
 * Where a repository leaves the list of its modules: `_generated/<repo name>/modules.json`, as
 * `{ "modules": ["id", ...] }`. The repository writes it; the brain only reads it.
 */
export function toModulesFile(repo: string): string {
	return `_generated/${repo.split("/")[1]}/modules.json`;
}

/** The modules a repository exports, or null when it has not exported them yet. */
export function findRepoModules(root: string, repo: string): string[] | null {
	const file = join(root, toModulesFile(repo));
	if (!existsSync(file)) return null;
	const data = JSON.parse(readFileSync(file, "utf8")) as { modules?: unknown };
	if (!Array.isArray(data.modules) || !data.modules.every((id) => typeof id === "string")) {
		throw new Error(`${toModulesFile(repo)}: expected { "modules": ["id", ...] }`);
	}
	return data.modules;
}

/** The text in a language, falling back to the primary one and then to the first written. */
export function resolveText(text: LocalizedText, language: string, primary: string): string {
	if (typeof text === "string") return text;
	return text[language] ?? text[primary] ?? Object.values(text)[0] ?? "";
}
