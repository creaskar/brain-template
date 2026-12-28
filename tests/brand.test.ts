import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	COLORS_FILE,
	listBrandErrors,
	measureContrastWithWhite,
} from "../template/scripts/lib/brand.ts";
import { runChecks } from "../template/scripts/lib/checks.ts";
import { readBrainConfig, type Brand } from "../template/scripts/lib/config.ts";
import { listConfigErrors } from "../template/scripts/lib/schemas.ts";
import { createBrain, removeBrain, writeFile } from "./fixtures.ts";

const NAVY: Brand = { main: "#1c2740", accent: "#2b5c8a" };
const LOGO = "10-brand/logos/logo.png";
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const roots: string[] = [];

function brain(): string {
	const root = createBrain();
	roots.push(root);
	mkdirSync(join(root, "10-brand/logos"), { recursive: true });
	return root;
}

function listErrors(root: string, brand?: Brand): string {
	const config = readBrainConfig(root);
	return listBrandErrors(root, brand ? { ...config, brand } : config).join("\n");
}

afterEach(() => {
	for (const root of roots.splice(0)) removeBrain(root);
});

describe("the brand of a company", () => {
	it("is optional, and is one step of the check", () => {
		const root = brain();
		expect(runChecks(root).find((result) => result.name === "brand")?.errors).toEqual([]);
	});

	it("has the two colors alone when there is no palette", () => {
		expect(listErrors(brain(), NAVY)).toBe("");
	});

	it("only has colors of the palette when there is one", () => {
		const root = brain();
		const tokens = { color: { navy: { $value: { hex: "#1C2740" } }, sea: { $value: "#2b5c8a" } } };
		writeFile(root, COLORS_FILE, JSON.stringify(tokens));
		expect(listErrors(root, NAVY)).toBe("");
		expect(listErrors(root, { ...NAVY, accent: "#0b7d6d" })).toContain("brand.accent #0b7d6d");
		writeFile(root, COLORS_FILE, "{");
		expect(listErrors(root, NAVY)).toContain("invalid JSON");
	});

	it("has no color that is not read with white", () => {
		expect(measureContrastWithWhite("#ffffff")).toBeCloseTo(1);
		expect(measureContrastWithWhite("#000000")).toBeCloseTo(21);
		expect(listErrors(brain(), { ...NAVY, main: "#3fd6bc" })).toContain(
			"brand.main #3fd6bc is too",
		);
	});

	it("has a logo that is a picture and is not too heavy", () => {
		const root = brain();
		const brand = { ...NAVY, logo: LOGO };
		expect(listErrors(root, brand)).toContain("does not exist");
		writeFile(root, LOGO, "<svg/>");
		expect(listErrors(root, brand)).toContain("is not a PNG, JPG or WebP picture");
		writeFileSync(join(root, LOGO), PNG);
		expect(listErrors(root, brand)).toBe("");
		writeFileSync(join(root, LOGO), Buffer.concat([PNG, Buffer.alloc(512 * 1024)]));
		expect(listErrors(root, brand)).toContain("is larger than 512 KB");
	});

	it("has no logo from out of the brain", () => {
		const root = brain();
		const outside = brain();
		writeFileSync(join(outside, "logo.png"), PNG);
		symlinkSync(outside, join(root, "10-brand/linked"), "junction");
		const logo = "10-brand/linked/logo.png";
		expect(listErrors(root, { ...NAVY, logo })).toContain("goes through a link");
	});

	it("is refused by the schema with another shape", () => {
		const root = brain();
		const config = readBrainConfig(root);
		const list = (brand: unknown) => listConfigErrors(root, { ...config, brand });
		expect(list({ ...NAVY, logo: LOGO })).toEqual([]);
		for (const brand of [
			{ main: NAVY.main },
			{ ...NAVY, main: "navy" },
			{ ...NAVY, logo: "10-brand/../../logo.png" },
			{ ...NAVY, logo: "C:/logo.png" },
			{ ...NAVY, logo: "10-brand/logo.svg" },
			{ ...NAVY, font: "Inter" },
		]) {
			expect(list(brand)).not.toEqual([]);
		}
	});
});
