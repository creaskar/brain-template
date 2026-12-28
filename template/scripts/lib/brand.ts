import { existsSync, lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CONFIG_FILE, type Brand, type BrainConfig } from "./config.ts";

/** The palette of a company that has one, in the format of the Design Tokens Community Group. */
export const COLORS_FILE = "10-brand/tokens/colors.tokens.json";
/** A page carries the logo inside: a bigger one would make each document heavy. */
const LARGEST_LOGO = 512 * 1024;
/** Of WCAG 2.2 for text of any size. */
const LEAST_CONTRAST = 4.5;

/** Contrast of a color, `#1c2740`, with white, from 1 to 21, as WCAG 2.2 measures it. */
export function measureContrastWithWhite(color: string): number {
	const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((start) => {
		const channel = Number.parseInt(color.slice(start, start + 2), 16) / 255;
		return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
	});
	return 1.05 / (0.2126 * red + 0.7152 * green + 0.0722 * blue + 0.05);
}

/** Every `#RRGGBB` a tokens file has, wherever it is, in lowercase. */
function listTokenColors(tokens: unknown): string[] {
	if (typeof tokens === "string")
		return /^#[0-9a-f]{6}$/i.test(tokens) ? [tokens.toLowerCase()] : [];
	if (typeof tokens !== "object" || tokens === null) return [];
	return Object.values(tokens).flatMap((value) => listTokenColors(value));
}

function listColorErrors(root: string, brand: Brand): string[] {
	const errors: string[] = [];
	const colors = [
		{ key: "main", color: brand.main },
		{ key: "accent", color: brand.accent },
	];
	for (const { key, color } of colors) {
		if (measureContrastWithWhite(color) < LEAST_CONTRAST) {
			errors.push(
				`${CONFIG_FILE}: brand.${key} ${color} is too light, it needs a contrast of ${String(LEAST_CONTRAST)} with white`,
			);
		}
	}
	const file = join(root, COLORS_FILE);
	if (!existsSync(file)) return errors;
	let palette: Set<string>;
	try {
		palette = new Set(listTokenColors(JSON.parse(readFileSync(file, "utf8"))));
	} catch {
		return [...errors, `${COLORS_FILE}: invalid JSON`];
	}
	for (const { key, color } of colors) {
		if (!palette.has(color.toLowerCase())) {
			errors.push(
				`${CONFIG_FILE}: brand.${key} ${color} is not the hex of any color of ${COLORS_FILE}`,
			);
		}
	}
	return errors;
}

/** By its first bytes: a name can say anything. */
function isPicture(bytes: Buffer): boolean {
	const has = (text: string, start: number) =>
		bytes.toString("latin1", start, start + text.length) === text;
	return (
		has("\u0089PNG\r\n\u001A\n", 0) ||
		has("\u00FF\u00D8\u00FF", 0) ||
		(has("RIFF", 0) && has("WEBP", 8))
	);
}

function listLogoErrors(root: string, logo: string): string[] {
	const name = `${CONFIG_FILE}: brand.logo ${logo}`;
	let path = root;
	for (const part of logo.split("/")) {
		path = join(path, part);
		const entry = lstatSync(path, { throwIfNoEntry: false });
		if (!entry) return [`${name} does not exist`];
		if (entry.isSymbolicLink()) return [`${name} goes through a link, which can leave the brain`];
	}
	const entry = lstatSync(path);
	if (!entry.isFile()) return [`${name} is not a file`];
	if (entry.size > LARGEST_LOGO) {
		return [`${name} is larger than ${String(LARGEST_LOGO / 1024)} KB`];
	}
	return isPicture(readFileSync(path)) ? [] : [`${name} is not a PNG, JPG or WebP picture`];
}

/** The `brand` block against the palette and the files of the brain. It is optional. */
export function listBrandErrors(root: string, config: BrainConfig): string[] {
	const { brand } = config;
	if (!brand) return [];
	return [
		...listColorErrors(root, brand),
		...(brand.logo === undefined ? [] : listLogoErrors(root, brand.logo)),
	];
}
