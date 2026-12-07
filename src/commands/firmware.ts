import type { Command } from 'commander';
import {
	getFirmware,
	getFirmwareVersions,
	listCategories,
	listDevices,
	listFirmwares,
	updateFirmware,
	uploadFirmware,
	type ApiClient,
	type FirmwareDetail,
	type FirmwareSort,
	type FirmwareSummary,
} from '../api.js';
import { CliError } from '../errors.js';
import { loadFirmwareManifest, loadFirmwareUpdateManifest } from '../manifest.js';
import { createClient, resolveGlobals } from '../runtime.js';
import {
	Presenter,
	formatDate,
	joinNames,
	parseDescription,
	renderTable,
	truncate,
} from '../ui.js';

export function registerFirmwareCommands(program: Command): void {
	const firmware = program.command('firmware').description('Browse firmware published on M5Burner');

	firmware
		.command('list')
		.description('List public firmware')
		.option('--keyword <text>', 'search by name or description')
		.option('--category <id|code>', 'filter by category id, code, or name')
		.option('--device <id|slug>', 'filter by device id, code, slug, or name')
		.option('--official', 'only official firmware')
		.option('--sort <sort>', 'latest, updated, downloads, downloads-lowest, or likes', 'latest')
		.option('--page <number>', 'page number (1-based)', '1')
		.option('--limit <number>', 'items per page (1-100)', '20')
		.option('--all', 'fetch every page')
		.option('--max-pages <number>', 'safety cap for --all', '100')
		.action(
			async (
				flags: {
					keyword?: string;
					category?: string;
					device?: string;
					official?: boolean;
					sort?: string;
					page?: string;
					limit?: string;
					all?: boolean;
					maxPages?: string;
				},
				command: Command,
			) => {
				const globals = resolveGlobals(command);
				const presenter = new Presenter(globals);
				const client = createClient(globals);

				const limit = parseInteger(flags.limit, '--limit', 1, 100);
				const page = parseInteger(flags.page, '--page', 1, Number.MAX_SAFE_INTEGER);
				const maxPages = parseInteger(flags.maxPages, '--max-pages', 1, 1000);
				const sort = parseSort(flags.sort ?? 'latest');

				const categoryId = flags.category ? await resolveCategoryId(client, flags.category) : undefined;
				const deviceId = flags.device ? await resolveDeviceId(client, flags.device) : undefined;
				const filters = {
					keyword: flags.keyword?.trim() || undefined,
					categoryId,
					deviceId,
					official: Boolean(flags.official),
					sort,
				};

				let rows: FirmwareSummary[];
				let total: number;
				let currentPage = page;

				if (flags.all) {
					rows = [];
					total = 0;
					for (let pageNum = 1; ; pageNum += 1) {
						const result = await listFirmwares(client, { ...filters, pageNum, pageSize: limit });
						rows.push(...result.rows);
						total = result.total;
						if (rows.length >= total || result.rows.length === 0) break;
						if (pageNum >= maxPages) {
							presenter.warn(`warning: stopped after --max-pages ${maxPages} (${rows.length} of ${total})`);
							break;
						}
					}
					currentPage = 1;
				} else {
					const result = await listFirmwares(client, { ...filters, pageNum: page, pageSize: limit });
					rows = result.rows;
					total = result.total;
				}

				presenter.emit({ rows, total, page: currentPage, pageSize: flags.all ? rows.length : limit }, () => {
					if (rows.length === 0) {
						presenter.line('No firmware found.');
					} else {
						presenter.line(
							renderTable(
								['ID', 'Name', 'Version', 'Author', 'Downloads', 'Updated'],
								rows.map((item) => [
									item.firmwareId,
									truncate(item.firmwareName, 36),
									item.currentVersion?.versionName ?? '-',
									truncate(item.developer.nickname || '-', 20),
									String(item.statistics.downloadCount),
									formatDate(item.updatedAt),
								]),
							),
						);
					}

					if (flags.all || total === 0) {
						presenter.info(`\n${total} firmware${total === 1 ? '' : 's'}`);
					} else {
						const pages = Math.max(1, Math.ceil(total / limit));
						presenter.info(
							`\n${total} firmware${total === 1 ? '' : 's'} · page ${Math.min(currentPage, pages)}/${pages} · ${limit} per page`,
						);
					}
				});
			},
		);

	firmware
		.command('upload')
		.description('Upload a firmware or a new version from a JSON manifest')
		.argument('<manifest>', 'path to a JSON manifest')
		.action(async (manifestPath: string, _flags: unknown, command: Command) => {
			const globals = resolveGlobals(command);
			const presenter = new Presenter(globals);
			const client = createClient(globals, true);

			const input = await loadFirmwareManifest(manifestPath);
			const { data } = await uploadFirmware(client, input);

			presenter.emit(data, () => {
				presenter.line(`Uploaded "${data.firmwareName}" version ${data.versionName}`);
				presenter.line(`Firmware ID: ${data.firmwareId}`);
				presenter.line(`Version ID: ${data.versionId}`);
				const meta = [data.visibility, data.status].filter(Boolean);
				if (meta.length > 0) presenter.line(meta.join(' · '));
				if (data.status === 'PENDING') {
					presenter.info('\nThe version is pending review and is not public yet.');
				}
			});
		});

	firmware
		.command('update')
		.description('Update the public data shared by all versions of a firmware from a JSON manifest')
		.argument('<manifest>', 'path to a JSON manifest')
		.action(async (manifestPath: string, _flags: unknown, command: Command) => {
			const globals = resolveGlobals(command);
			const presenter = new Presenter(globals);
			const client = createClient(globals, true);

			const { firmwareId, input } = await loadFirmwareUpdateManifest(manifestPath);
			const result = await updateFirmware(client, firmwareId, input);

			presenter.emit(result, () => {
				presenter.line(result.msg.trim() || `Updated firmware ${firmwareId}`);
			});
		});

	firmware
		.command('show')
		.description('Show one firmware with its description and metadata')
		.argument('<firmwareId>', 'numeric firmware id')
		.action(async (firmwareId: string, _flags: unknown, command: Command) => {
			const id = requireNumericId(firmwareId, 'firmware id');
			const globals = resolveGlobals(command);
			const presenter = new Presenter(globals);
			const client = createClient(globals);

			const { data } = await getFirmware(client, id);
			presenter.emit(data, () => renderFirmware(presenter, data));
		});

	firmware
		.command('versions')
		.description('List public versions of a firmware')
		.argument('<firmwareId>', 'numeric firmware id')
		.action(async (firmwareId: string, _flags: unknown, command: Command) => {
			const id = requireNumericId(firmwareId, 'firmware id');
			const globals = resolveGlobals(command);
			const presenter = new Presenter(globals);
			const client = createClient(globals);

			const { data: versions } = await getFirmwareVersions(client, id);
			presenter.emit({ firmwareId: id, versions }, () => {
				if (versions.length === 0) {
					presenter.line('No public versions.');
					return;
				}
				presenter.line(
					renderTable(
						['Version', 'Status', 'Published', 'Downloads', 'Current', 'File'],
						versions.map((version) => [
							version.versionName,
							version.status ?? version.visibility ?? '-',
							formatDate(version.publishTime),
							String(version.downloadCount ?? 0),
							version.current ? 'yes' : '',
							truncate(version.binFileName ?? '-', 40),
						]),
					),
				);
				presenter.info(`\n${versions.length} version${versions.length === 1 ? '' : 's'}`);
			});
		});
}

// Argument parsing and lookup helpers

const SORT_ALIASES = {
	latest: 'LATEST',
	updated: 'RECENTLY_UPDATED',
	downloads: 'MOST_DOWNLOADED',
	'downloads-lowest': 'LOWEST_DOWNLOADS',
	likes: 'MOST_LIKED',
} as const satisfies Record<string, FirmwareSort>;

function parseSort(value: string): FirmwareSort {
	const sort = SORT_ALIASES[value as keyof typeof SORT_ALIASES];
	if (!sort) {
		throw new CliError(`Unknown sort "${value}"`, {
			code: 'INVALID_SORT',
			exitCode: 5,
			hint: `Use one of: ${Object.keys(SORT_ALIASES).join(', ')}.`,
		});
	}
	return sort;
}

function parseInteger(value: string | undefined, flag: string, min: number, max: number): number {
	const parsed = Number(value);
	if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
		throw new CliError(`Invalid value for ${flag}: "${value ?? ''}"`, {
			code: 'INVALID_ARGUMENT',
			exitCode: 5,
			hint: `Expected an integer between ${min} and ${max}.`,
		});
	}
	return parsed;
}

function requireNumericId(value: string, label: string): string {
	if (!/^\d+$/.test(value)) {
		throw new CliError(`Invalid ${label}: "${value}"`, {
			code: 'INVALID_ID',
			exitCode: 5,
			hint: `Expected a numeric ${label} (digits only).`,
		});
	}
	return value;
}

async function resolveCategoryId(client: ApiClient, value: string): Promise<string> {
	if (/^\d+$/.test(value)) return value;

	const { data: categories } = await listCategories(client);
	const needle = normalize(value);
	const match = categories.find(
		(category) =>
			normalize(category.categoryId) === needle ||
			normalize(category.categoryCode) === needle ||
			normalize(category.categoryName) === needle,
	);

	if (!match) {
		throw new CliError(`Unknown category "${value}"`, {
			code: 'UNKNOWN_CATEGORY',
			exitCode: 5,
			hint: 'Run "m5burner category list" to see available categories.',
		});
	}
	return match.categoryId;
}

async function resolveDeviceId(client: ApiClient, value: string): Promise<string> {
	if (/^\d+$/.test(value)) return value;

	const { data: devices } = await listDevices(client);
	const needle = normalize(value);
	const match = devices.find(
		(device) =>
			normalize(device.deviceId) === needle ||
			normalize(device.deviceCode) === needle ||
			normalize(device.deviceSlug) === needle ||
			normalize(device.deviceName) === needle,
	);

	if (!match) {
		throw new CliError(`Unknown device "${value}"`, {
			code: 'UNKNOWN_DEVICE',
			exitCode: 5,
			hint: 'Run "m5burner device list" to see supported devices.',
		});
	}
	return match.deviceId;
}

function normalize(value: string): string {
	return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

// Human rendering

function renderFirmware(presenter: Presenter, firmware: FirmwareDetail): void {
	presenter.line(`${firmware.firmwareName}  (${firmware.firmwareId})`);

	const meta = [
		firmware.developer.nickname ? `by ${firmware.developer.nickname}` : undefined,
		firmware.sourceType,
		firmware.updatedAt ? `updated ${formatDate(firmware.updatedAt)}` : undefined,
	].filter(Boolean);
	if (meta.length > 0) presenter.line(meta.join(' · '));

	presenter.line();
	if (firmware.currentVersion) {
		const version = firmware.currentVersion;
		const versionMeta = [
			version.status ?? version.visibility,
			version.publishTime ? formatDate(version.publishTime) : undefined,
		].filter(Boolean);
		presenter.line(
			`Current version: ${version.versionName}${versionMeta.length > 0 ? ` (${versionMeta.join(' · ')})` : ''}`,
		);
	}
	presenter.line(`Categories: ${joinNames(firmware.categories.map((category) => category.categoryName))}`);
	presenter.line(`Devices: ${joinNames(firmware.supportedDevices.map((device) => device.deviceName))}`);
	if (firmware.sourceUrl) presenter.line(`Source: ${firmware.sourceUrl}`);
	presenter.line(
		`Downloads: ${firmware.statistics.downloadCount} · Likes: ${firmware.statistics.likeCount} · Comments: ${firmware.statistics.commentCount}`,
	);

	const description = parseDescription(firmware.firmwareDescription).trim();
	presenter.line();
	presenter.line(description.length > 0 ? description : '(no description)');
}
