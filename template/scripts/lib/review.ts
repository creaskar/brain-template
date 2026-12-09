import type { Catalog } from "./catalog.ts";
import type { BrainDoc } from "./docs.ts";
import { splitFrontmatter } from "./markdown.ts";

export interface ReviewItem {
	kind: "draft" | "overdue" | "deprecated" | "catalog";
	message: string;
}

interface ReviewedFields {
	id?: unknown;
	status?: unknown;
	review_by?: unknown;
	related?: unknown;
	superseded_by?: unknown;
}

function readFields(doc: BrainDoc): ReviewedFields | null {
	try {
		const { frontmatter } = splitFrontmatter(doc.source);
		return frontmatter && typeof frontmatter === "object" ? frontmatter : null;
	} catch {
		return null;
	}
}

/**
 * What a person should look at, in the primary language only (a translation follows its
 * original). `today` is `YYYY-MM-DD`, so dates compare as text.
 */
export function listReviewItems(
	docs: readonly BrainDoc[],
	catalog: Catalog,
	today: string,
): ReviewItem[] {
	const items: ReviewItem[] = [];
	const originals = docs.filter((doc) => doc.isContent && doc.rel === doc.pairKey);
	const fields = new Map(originals.map((doc) => [doc.rel, readFields(doc)]));
	// Each deprecated id with the id that replaced it: the replacement citing it is history, not a
	// stale reference.
	const deprecated = new Map(
		originals
			.map((doc) => fields.get(doc.rel))
			.filter((f) => f?.status === "deprecated" && typeof f.id === "string")
			.map((f) => [f?.id, f?.superseded_by]),
	);
	for (const doc of originals) {
		const f = fields.get(doc.rel);
		if (f) items.push(...listDocItems(doc.rel, f, deprecated, today));
	}
	items.push(...listCatalogItems(catalog));
	return items;
}

/** What one page asks for: a draft, an overdue review, or a link to a deprecated page. */
function listDocItems(
	rel: string,
	f: ReviewedFields,
	deprecated: ReadonlyMap<unknown, unknown>,
	today: string,
): ReviewItem[] {
	const items: ReviewItem[] = [];
	if (f.status === "draft") items.push({ kind: "draft", message: rel });
	if (f.status !== "deprecated" && typeof f.review_by === "string" && f.review_by < today) {
		items.push({ kind: "overdue", message: `${rel}: review was due ${f.review_by}` });
	}
	if (f.status !== "active" || !Array.isArray(f.related)) return items;
	for (const id of f.related) {
		if (deprecated.has(id) && deprecated.get(id) !== f.id) {
			items.push({
				kind: "deprecated",
				message: `${rel}: relates to the deprecated ${String(id)}`,
			});
		}
	}
	return items;
}

/** A product that has a repository but is still an idea or planned. */
function listCatalogItems(catalog: Catalog): ReviewItem[] {
	return catalog.products
		.filter(
			(product) => (product.status === "idea" || product.status === "planned") && product.repo,
		)
		.map((product): ReviewItem => ({
			kind: "catalog",
			message: `${product.slug}: has a repository (${String(product.repo)}) but is still ${product.status}`,
		}));
}
