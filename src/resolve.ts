import { listCategories, listDevices, type ApiClient } from './api.js';
import { CliError } from './errors.js';

const NUMERIC_ID = /^\d+$/;

/**
 * Resolves category identifiers to their numeric ids.
 * Numeric ids are passed through unchanged.
 */
export async function resolveCategoryIds(client: ApiClient, values: string[]): Promise<string[]> {
	const needsLookup = values.some((value) => !isNumericId(value));
	if (!needsLookup) return values.map(normalizeId);

	const { data: categories } = await listCategories(client);

	return values.map((value) => {
		const id = normalizeId(value);
		if (isNumericId(id)) return id;

		const needle = id.toLowerCase();
		const match = categories.find((category) => category.categoryCode.toLowerCase() === needle);
		if (!match) {
			throw new CliError(`Unknown category "${value}"`, {
				code: 'UNKNOWN_CATEGORY',
				exitCode: 5,
				hint: 'Use a category code or numeric id. Run "m5burner category list" to see available categories.',
			});
		}
		return match.categoryId;
	});
}

/**
 * Resolves device identifiers to their numeric ids.
 * Numeric ids are passed through unchanged.
 */
export async function resolveDeviceIds(client: ApiClient, values: string[]): Promise<string[]> {
	const needsLookup = values.some((value) => !isNumericId(value));
	if (!needsLookup) return values.map(normalizeId);

	const { data: devices } = await listDevices(client);

	return values.map((value) => {
		const id = normalizeId(value);
		if (isNumericId(id)) return id;

		const needle = id.toLowerCase();
		const match = devices.find(
			(device) =>
				device.deviceCode.toLowerCase() === needle || device.deviceSlug.toLowerCase() === needle,
		);
		if (!match) {
			throw new CliError(`Unknown device "${value}"`, {
				code: 'UNKNOWN_DEVICE',
				exitCode: 5,
				hint: 'Use a device code, slug, or numeric id. Run "m5burner device list" to see available devices.',
			});
		}
		return match.deviceId;
	});
}

export async function resolveCategoryId(client: ApiClient, value: string): Promise<string> {
	const [id] = await resolveCategoryIds(client, [value]);
	return id ?? value;
}

export async function resolveDeviceId(client: ApiClient, value: string): Promise<string> {
	const [id] = await resolveDeviceIds(client, [value]);
	return id ?? value;
}

function normalizeId(value: string): string {
	return value.trim();
}

function isNumericId(value: string): boolean {
	return NUMERIC_ID.test(normalizeId(value));
}
