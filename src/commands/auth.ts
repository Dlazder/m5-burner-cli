import type { Command } from 'commander';
import { login as loginRequest, whoami as whoamiRequest } from '../api.js';
import { ApiError, CliError } from '../errors.js';
import { createClient, resolveGlobals } from '../runtime.js';
import { Presenter } from '../ui.js';

export function registerAuthCommands(program: Command): void {
	const auth = program.command('auth').description('Authentication and token utilities');

	auth
		.command('login')
		.description(
			'Log in and print the access token. Use --json for the full API response. ' +
				'Reads M5_AUTH_EMAIL and M5_AUTH_PASSWORD when flags are omitted.',
		)
		.option('--email <email>', 'account email (overrides M5_AUTH_EMAIL)')
		.option(
			'--password <password>',
			'password (overrides M5_AUTH_PASSWORD; visible in shell history and process list)',
		)
		.option('--remember', 'request a 7-day token instead of the default 2-hour token (rememberMe=true)')
		.option('--device-name <name>', 'device name reported to the API', 'm5-burner-cli')
		.action(
			async (
				flags: {
					email?: string;
					password?: string;
					remember?: boolean;
					deviceName?: string;
				},
				command: Command,
			) => {
				const globals = resolveGlobals(command);
				const presenter = new Presenter(globals);
				const client = createClient(globals);

				const email = resolveEmail(flags.email);
				const password = resolvePassword(flags.password);

				const { data } = await loginRequest(client, {
					email,
					password,
					rememberMe: Boolean(flags.remember),
					deviceName: flags.deviceName ?? 'm5-burner-cli',
				}).catch((error: unknown) => {
					if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
						// The generic "get a token with auth login" hint is circular here.
						throw new CliError(error.message, {
							code: error.code,
							exitCode: error.exitCode,
							details: error.details,
							hint: 'Check the email and password. In CI, set M5_AUTH_EMAIL and M5_AUTH_PASSWORD.',
							cause: error,
						});
					}
					throw error;
				});

				if (globals.json) {
					presenter.emit(data, () => {});
					return;
				}

				process.stdout.write(`${data.accessToken}\n`);
			},
		);

	auth
		.command('whoami')
		.description('Show the account behind the current token')
		.action(async (_flags: unknown, command: Command) => {
			const globals = resolveGlobals(command);
			const presenter = new Presenter(globals);
			const client = createClient(globals, true);

			const { data: user } = await whoamiRequest(client);

			presenter.emit({ user }, () => {
				const identity = user.nickname ?? user.username ?? user.email ?? 'unknown';
				const details = [
					user.email ? `<${user.email}>` : undefined,
					user.userId ? `id ${user.userId}` : undefined,
					user.roleKey ?? user.roleName,
				].filter(Boolean);
				presenter.line(details.length > 0 ? `${identity} · ${details.join(' · ')}` : identity);
			});
		});
}

/** Explicit flags win over environment variables; interactive input is never used. */
function resolveEmail(flag: string | undefined): string {
	const value = flag !== undefined ? flag.trim() : envValue('M5_AUTH_EMAIL')?.trim();
	if (!value) {
		throw new CliError('Email is required', {
			code: 'MISSING_EMAIL',
			exitCode: 5,
			hint: 'Pass --email <email> or set M5_AUTH_EMAIL.',
		});
	}
	return value;
}

function resolvePassword(flag: string | undefined): string {
	const value = flag ?? envValue('M5_AUTH_PASSWORD');
	if (!value) {
		throw new CliError('Password is required', {
			code: 'MISSING_PASSWORD',
			exitCode: 5,
			hint: 'Pass --password or set M5_AUTH_PASSWORD.',
		});
	}
	return value;
}

function envValue(name: string): string | undefined {
	const value = process.env[name];
	return value === undefined || value === '' ? undefined : value;
}
