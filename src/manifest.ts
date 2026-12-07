import { readFile } from 'node:fs/promises';
import { basename, dirname, extname, resolve } from 'node:path';
import { z } from 'zod';
import type { FirmwareUploadInput } from './api.js';
import { CliError } from './errors.js';

const visibilitySchema = z
	.string()
	.optional()
	.transform((value) => value?.trim().toUpperCase() || 'PRIVATE')
	.pipe(z.enum(['PUBLIC', 'PRIVATE']));

const optionalText = z
	.string()
	.optional()
	.transform((value) => {
		const trimmed = value?.trim();
		return trimmed ? trimmed : undefined;
	});

const manifestSchema = z.looseObject({
	firmwareName: z.string().trim().min(1),
	versionName: z.string().trim().min(1),
	categoryIds: z.array(z.string().regex(/^\d+$/, 'expected a numeric id')).min(1),
	deviceIds: z.array(z.string().regex(/^\d+$/, 'expected a numeric id')).min(1),
	visibility: visibilitySchema,
	sourceUrl: optionalText,
	versionDescription: z.string().optional(),
	binFile: z.string().min(1),
	coverFile: z.string().min(1).optional(),
});

export async function loadFirmwareManifest(path: string): Promise<FirmwareUploadInput> {
	const manifestPath = resolve(path);

	let raw: string;
	try {
		raw = await readFile(manifestPath, 'utf8');
	} catch (error) {
		throw new CliError(`Cannot read manifest "${manifestPath}"`, {
			code: 'MANIFEST_READ_ERROR',
			exitCode: 5,
			hint: 'Pass the path to a JSON file, for example "m5burner firmware upload ./firmware.json".',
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

	const parsed = manifestSchema.safeParse(json);
	if (!parsed.success) {
		throw new CliError(`Manifest "${manifestPath}" is invalid`, {
			code: 'INVALID_MANIFEST',
			exitCode: 5,
			details: parsed.error.issues,
			hint: 'Check the "firmware upload" manifest schema in the README.',
		});
	}

	const manifest = parsed.data;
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
		sourceUrl: manifest.sourceUrl,
		versionDescription: manifest.versionDescription,
		binFile,
		binFileName: basename(binPath),
		coverFile,
		coverFileName,
	};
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
