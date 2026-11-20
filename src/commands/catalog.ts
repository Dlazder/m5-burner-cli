import type { Command } from 'commander';
import { listCategories, listDevices } from '../api.js';
import { createClient, resolveGlobals } from '../runtime.js';
import { Presenter, renderTable, truncate } from '../ui.js';

export function registerCatalogCommands(program: Command): void {
	const category = program.command('category').description('Firmware categories');
	category
		.command('list')
		.description('List firmware categories')
		.action(async (_flags: unknown, command: Command) => {
			const globals = resolveGlobals(command);
			const presenter = new Presenter(globals);
			const client = createClient(globals);

			const { data: categories, totalFirmwareCount } = await listCategories(client);
			const total =
				totalFirmwareCount ?? categories.reduce((sum, item) => sum + (item.firmwareCount ?? 0), 0);

			presenter.emit({ categories, totalFirmwareCount: total }, () => {
				presenter.line(
					renderTable(
						['Code', 'Name', 'Firmwares'],
						categories.map((item) => [
							item.categoryCode,
							truncate(item.categoryName, 32),
							String(item.firmwareCount ?? '-'),
						]),
					),
				);
				presenter.info(`\n${categories.length} categories · ${total} firmwares`);
			});
		});

	const device = program.command('device').description('Supported devices');
	device
		.command('list')
		.description('List supported devices')
		.action(async (_flags: unknown, command: Command) => {
			const globals = resolveGlobals(command);
			const presenter = new Presenter(globals);
			const client = createClient(globals);

			const { data: devices } = await listDevices(client);

			presenter.emit({ devices }, () => {
				presenter.line(
					renderTable(
						['Code', 'Slug', 'Name', 'Chip', 'Firmwares'],
						devices.map((item) => [
							item.deviceCode,
							truncate(item.deviceSlug, 24),
							truncate(item.deviceName, 28),
							item.chipSeries ?? '-',
							String(item.firmwareCount ?? '-'),
						]),
					),
				);
				presenter.info(`\n${devices.length} devices`);
			});
		});
}
