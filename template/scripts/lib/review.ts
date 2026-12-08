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
		return frontmatter && typeof frontmatter === "object" ? (frontmatter as ReviewedFields) : null;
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
		if (!f) continue;
		if (f.status === "draft") items.push({ kind: "draft", message: doc.rel });
		if (f.status !== "deprecated" && typeof f.review_by === "string" && f.review_by < today) {
			items.push({ kind: "overdue", message: `${doc.rel}: review was due ${f.review_by}` });
		}
		if (f.status === "active" && Array.isArray(f.related)) {
			for (const id of f.related) {
				if (deprecated.has(id) && deprecated.get(id) !== f.id) {
					items.push({
						kind: "deprecated",
						message: `${doc.rel}: relates to the deprecated ${String(id)}`,
					});
				}
			}
		}
	}
	for (const product of catalog.products) {
		if ((product.status === "idea" || product.status === "planned") && product.repo) {
			items.push({
				kind: "catalog",
				message: `${product.slug}: has a repository (${product.repo}) but is still ${product.status}`,
			});
		}
	}
	return items;
}
