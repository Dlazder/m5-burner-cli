import type { Command } from 'commander';
import { ApiClient } from './api.js';
import { CliError } from './errors.js';

const API_URL = 'https://burner.m5stack.com/api/v1';

export type Language = 'EN' | 'CN' | 'JP';

export interface GlobalOptions {
	json: boolean;
	quiet: boolean;
	verbose: boolean;
	lang: Language;
	token?: string;
}

export function resolveGlobals(command: Command): GlobalOptions {
	const flags = command.optsWithGlobals() as Record<string, unknown>;

	const lang = String(flags.lang ?? 'EN').toUpperCase();
	if (lang !== 'EN' && lang !== 'CN' && lang !== 'JP') {
		throw new CliError(`Unsupported language "${lang}"`, {
			code: 'INVALID_LANGUAGE',
			exitCode: 5,
			hint: 'Use one of: EN, CN, JP.',
		});
	}

	const token = readToken(flags.token) ?? readToken(process.env.M5_BURNER_TOKEN);

	return {
		json: Boolean(flags.json),
		quiet: Boolean(flags.quiet),
		verbose: Boolean(flags.verbose),
		lang,
		token,
	};
}

export function createClient(globals: GlobalOptions, requireAuth = false): ApiClient {
	if (requireAuth && !globals.token) {
		throw new CliError('This command requires an access token', {
			code: 'AUTH_REQUIRED',
			exitCode: 3,
			hint: 'Pass --token <token>, set M5_BURNER_TOKEN, or get a token with "m5burner auth login".',
		});
	}

	return new ApiClient({
		baseUrl: API_URL,
		token: globals.token,
		language: globals.lang,
	});
}

function readToken(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const token = value.trim();
	return token.length > 0 ? token : undefined;
}

