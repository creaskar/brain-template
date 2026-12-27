// What a person confirms before `access:sync --apply` runs: the organization's name, typed, and the
// digest of the plan they read. A program with a window sends both through stdin.
import { createHash } from "node:crypto";
import type { AccessPlan } from "./access-plan.ts";

export interface PlanConfirmation {
	/** The organization's name as the person typed it. */
	organization: string;
	/** `computePlanDigest` of the plan they were shown. */
	digest: string;
}

const MAX_CONFIRMATION_BYTES = 4096;
const DIGEST = /^[0-9a-f]{64}$/;

/** The same value always gives the same text: the keys of every object go in alphabetical order. */
function toStableJson(value: unknown): string {
	return JSON.stringify(value, (_key, inner: unknown) => {
		if (typeof inner !== "object" || inner === null || Array.isArray(inner)) return inner;
		return Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)));
	});
}

/**
 * The SHA-256 of everything the plan shows: the organization and every item, the ones already present
 * and the `extra` ones included. The order in which GitHub lists the items does not change it.
 */
export function computePlanDigest({ organization, items }: AccessPlan): string {
	const text = toStableJson({
		organization,
		items: items.map((item) => toStableJson(item)).sort(),
	});
	return createHash("sha256").update(text).digest("hex");
}

/** The confirmation in one JSON object with those two keys and no other, or `null`. */
export function parseConfirmation(text: string): PlanConfirmation | null {
	if (Buffer.byteLength(text) > MAX_CONFIRMATION_BYTES) return null;
	let data: unknown;
	try {
		data = JSON.parse(text);
	} catch {
		return null;
	}
	if (typeof data !== "object" || data === null || Object.keys(data).length !== 2) return null;
	const { organization, digest } = data as Partial<Record<string, unknown>>;
	if (typeof organization !== "string" || typeof digest !== "string") return null;
	return DIGEST.test(digest) ? { organization, digest } : null;
}

/** Reads the confirmation from a stream, and stops reading one that is too long. */
export async function readConfirmation(
	input: AsyncIterable<Buffer | string>,
): Promise<PlanConfirmation | null> {
	const chunks: Buffer[] = [];
	let bytes = 0;
	for await (const chunk of input) {
		const buffer = Buffer.from(chunk);
		bytes += buffer.length;
		if (bytes > MAX_CONFIRMATION_BYTES) return null;
		chunks.push(buffer);
	}
	return parseConfirmation(Buffer.concat(chunks).toString("utf8"));
}
