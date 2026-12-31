import { readFile } from 'node:fs/promises';
import { basename, dirname, extname, resolve } from 'node:path';
import { z } from 'zod';
import type { FirmwareUpdateInput, FirmwareUploadInput } from './api.js';
import { CliError } from './errors.js';

const visibilitySchema = z
	.string()
	.optional()
	.transform((value) => value?.trim().toUpperCase() || 'PRIVATE')
	.pipe(z.enum(['PUBLIC', 'PRIVATE']));

const uiflowTypeSchema = z
	.string()
	.trim()
	.transform((value) => value.toUpperCase())
	.pipe(z.enum(['', 'UIFLOW1', 'UIFLOW2']))
	.optional();

const optionalText = z
	.string()
	.optional()
	.transform((value) => {
		const trimmed = value?.trim();
		return trimmed ? trimmed : undefined;
	});

// Numeric ids, category codes, device codes, and device slugs are resolved
// later, so the schema only requires a non-empty value.
const referenceSchema = z.string().trim().min(1);

const manifestSchema = z.looseObject({
	firmwareName: z.string().trim().min(1),
	versionName: z.string().trim().min(1),
	categoryIds: z.array(referenceSchema).min(1),
	deviceIds: z.array(referenceSchema).min(1),
	visibility: visibilitySchema,
	uiflowType: uiflowTypeSchema,
	sourceUrl: optionalText,
	firmwareDescription: z.string().optional(),
	versionDescription: z.string().optional(),
	binFile: z.string().min(1),
	coverFile: z.string().min(1).optional(),
});

const updateManifestSchema = z
	.looseObject({
		firmwareId: z.string().regex(/^\d+$/, 'expected a numeric id'),
		firmwareName: z.string().trim().min(1).optional(),
		firmwareDescription: z.string().optional(),
		uiflowType: uiflowTypeSchema,
		categoryIds: z.array(referenceSchema).min(1).optional(),
		deviceIds: z.array(referenceSchema).min(1).optional(),
	})
	.refine(
		(value) =>
			value.firmwareName !== undefined ||
			value.firmwareDescription !== undefined ||
			value.uiflowType !== undefined ||
			value.categoryIds !== undefined ||
			value.deviceIds !== undefined,
		{ message: 'at least one field to update is required' },
	);

export interface FirmwareUpdateManifest {
	firmwareId: string;
	input: FirmwareUpdateInput;
}

export async function loadFirmwareManifest(path: string): Promise<FirmwareUploadInput> {
	const manifestPath = resolve(path);
	const manifest = await readManifest(
		manifestPath,
		manifestSchema,
		'Pass the path to a JSON file, for example "m5burner firmware upload ./firmware.json".',
		'Check the "firmware upload" manifest schema in the README.',
	);

	const baseDir = dirname(manifestPath);
	const binPath = resolve(baseDir, manifest.binFile);
	const binFile = await readBlob(binPath, 'application/octet-stream');

	let coverFile: Blob | undefined;
	let coverFileName: string | undefined;
	if (manifest.coverFile) {
		const coverPath = resolve(baseDir, manifest.coverFile);
		coverFile = await readBlob(coverPath, mimeTypeFor(coverPath));
		coverFileName = basename(coverPath);
	}

	return {
		firmwareName: manifest.firmwareName,
		versionName: manifest.versionName,
		categoryIds: manifest.categoryIds,
		deviceIds: manifest.deviceIds,
		visibility: manifest.visibility,
		uiflowType: manifest.uiflowType,
		sourceUrl: manifest.sourceUrl,
		firmwareDescription: manifest.firmwareDescription,
		versionDescription: manifest.versionDescription,
		binFile,
		binFileName: basename(binPath),
		coverFile,
		coverFileName,
	};
}

export async function loadFirmwareUpdateManifest(path: string): Promise<FirmwareUpdateManifest> {
	const manifestPath = resolve(path);
	const manifest = await readManifest(
		manifestPath,
		updateManifestSchema,
		'Pass the path to a JSON file, for example "m5burner firmware update ./firmware-update.json".',
		'Check the "firmware update" manifest schema in the README.',
	);

	const input: FirmwareUpdateInput = {};
	if (manifest.firmwareName !== undefined) input.firmwareName = manifest.firmwareName;
	if (manifest.firmwareDescription !== undefined) {
		input.firmwareDescription = manifest.firmwareDescription;
	}
	if (manifest.uiflowType !== undefined) input.uiflowType = manifest.uiflowType;
	if (manifest.categoryIds !== undefined) input.categoryIds = manifest.categoryIds;
	if (manifest.deviceIds !== undefined) input.deviceIds = manifest.deviceIds;

	return { firmwareId: manifest.firmwareId, input };
}

async function readManifest<T extends z.ZodType>(
	manifestPath: string,
	schema: T,
	readHint: string,
	invalidHint: string,
): Promise<z.infer<T>> {
	let raw: string;
	try {
		raw = await readFile(manifestPath, 'utf8');
	} catch (error) {
		throw new CliError(`Cannot read manifest "${manifestPath}"`, {
			code: 'MANIFEST_READ_ERROR',
			exitCode: 5,
			hint: readHint,
			cause: error,
		});
	}

	let json: unknown;
	try {
		json = JSON.parse(raw);
	} catch (error) {
		throw new CliError(`Manifest "${manifestPath}" is not valid JSON`, {
			code: 'INVALID_MANIFEST_JSON',
			exitCode: 5,
			cause: error,
		});
	}

	const parsed = schema.safeParse(json);
	if (!parsed.success) {
		throw new CliError(`Manifest "${manifestPath}" is invalid`, {
			code: 'INVALID_MANIFEST',
			exitCode: 5,
			details: parsed.error.issues,
			hint: invalidHint,
		});
	}

	return parsed.data;
}

async function readBlob(path: string, type: string): Promise<Blob> {
	try {
		const data = await readFile(path);
		return new Blob([new Uint8Array(data)], { type });
	} catch (error) {
		throw new CliError(`Cannot read file "${path}"`, {
			code: 'FILE_READ_ERROR',
			exitCode: 5,
			cause: error,
		});
	}
}

function mimeTypeFor(path: string): string {
	switch (extname(path).toLowerCase()) {
		case '.png':
			return 'image/png';
		case '.jpg':
		case '.jpeg':
			return 'image/jpeg';
		case '.webp':
			return 'image/webp';
		case '.gif':
			return 'image/gif';
		default:
			return 'application/octet-stream';
	}
}
