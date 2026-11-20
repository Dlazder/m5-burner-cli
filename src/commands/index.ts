import type { Command } from 'commander';
import { registerAuthCommands } from './auth.js';
import { registerCatalogCommands } from './catalog.js';
import { registerFirmwareCommands } from './firmware.js';

export function registerCommands(program: Command): void {
	registerAuthCommands(program);
	registerFirmwareCommands(program);
	registerCatalogCommands(program);
}
